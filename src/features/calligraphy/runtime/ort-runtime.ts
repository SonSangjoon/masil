import { surface, type Gpu, type Surface } from "vgpu";

import type { CameraSource } from "./camera-source";
import {
  createInferenceScheduler,
  type InferenceScheduler,
} from "./inference-scheduler";
import {
  DETECTOR_BOXES_OUTPUT,
  DETECTOR_INPUT_DIMS,
  DETECTOR_INPUT_NAME,
  DETECTOR_SCORES_OUTPUT,
  DETECTOR_URL,
  LANDMARK_INPUT_DIMS,
  LANDMARK_INPUT_NAME,
  LANDMARK_POINTS_DIMS,
  LANDMARK_POINTS_OUTPUT,
  LANDMARK_PRESENCE_OUTPUT,
  LANDMARK_URL,
  MAX_HANDS,
} from "./hand-model-contract";
import {
  computeLetterbox,
  decodeDetections,
  detectionToSquareRoi,
  roiToSource,
  ssdAnchors,
  weightedNms,
} from "./hand-pipeline";
import {
  createHandTracker,
  type HandCandidate,
  type HandTracker,
} from "./hand-tracker";
import {
  assertGpuTensor,
  createSharedDeviceSession,
  createSiblingSession,
  OrtInitCancelled,
  withWrappedTensors,
  type OrtTensor,
  type SharedDeviceSession,
  type SiblingSession,
} from "./ort-webgpu";
import {
  createVisualPipeline,
  type HandResultInput,
  type VisualPipeline,
} from "./visual-pipeline";
import {
  createCalligraphyReferenceMask,
  type CalligraphyReferenceMask,
} from "./reference-mask";
import { resolveCalligraphyRenderSize } from "./render-resolution";

export interface CameraRenderer {
  readonly ready: Promise<void>;
  /** Rejects live failures only after teardown completes. */
  readonly closed: Promise<void>;
  setPaused(paused: boolean): void;
  clear(): void;
  dispose(): void;
  setReferenceMask(options: {
    readonly character: string;
    readonly referenceImageUrl?: string;
    readonly stage?: HTMLElement | null;
  }): void;
}

interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  readonly camera: CameraSource;
  readonly onWritingStateChange?: (active: boolean) => void;
}

interface RenderSize {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

const MAX_CAMERA_RENDER_PIXELS = 1920 * 1080;

export function createCameraRenderer({
  canvas,
  camera,
  onWritingStateChange,
}: RendererOptions): CameraRenderer {
  let disposed = false;
  let shared: SharedDeviceSession | undefined;
  let detector: SiblingSession | undefined;
  let gpu: Gpu | undefined;
  let output: Surface | undefined;
  let pipeline: VisualPipeline | undefined;
  let tracker: HandTracker | undefined;
  let scheduler: InferenceScheduler<number> | undefined;
  let detectorInput: OrtTensor | undefined;
  const landmarkInputs: OrtTensor[] = [];
  let observer: ResizeObserver | undefined;
  let displayFrame = 0;
  let resizeFrame = 0;
  let pendingSize: RenderSize | undefined;
  let renderPixelRatio = 1;
  let lastDpr = typeof window === "undefined" ? 1 : window.devicePixelRatio;
  let lastResultMs: number | undefined;
  let pendingReset = false;
  let paused = false;
  let lastPausedToken = -1;
  let analysisCopiedToken = -1;
  let displayCopiedToken = -1;
  let painting = false;
  let referenceStage: HTMLElement | undefined;
  let referenceVersion = 0;
  let pendingReferenceMask: CalligraphyReferenceMask | undefined;
  let draining: Promise<void> | undefined;
  let shutdown: Promise<void> | undefined;
  let resolveClosed!: () => void;
  let rejectClosed!: (error: unknown) => void;
  const closed = new Promise<void>((resolve, reject) => {
    resolveClosed = resolve;
    rejectClosed = reject;
  });
  const anchors = ssdAnchors();
  const setPainting = (active: boolean) => {
    if (painting === active) return;
    painting = active;
    onWritingStateChange?.(active);
  };
  const requestDisplayFrame = () => {
    if (!disposed && !displayFrame) {
      displayFrame = requestAnimationFrame(draw);
    }
  };
  const updateReferenceBounds = () => {
    if (!pipeline || !referenceStage) return;
    const canvasRect = canvas.getBoundingClientRect();
    const stageRect = referenceStage.getBoundingClientRect();
    if (!(canvasRect.width > 0) || !(canvasRect.height > 0)) return;
    pipeline.setReferenceBounds({
      left: (stageRect.left - canvasRect.left) / canvasRect.width,
      top: (stageRect.top - canvasRect.top) / canvasRect.height,
      right: (stageRect.right - canvasRect.left) / canvasRect.width,
      bottom: (stageRect.bottom - canvasRect.top) / canvasRect.height,
    });
  };
  const applyPendingReferenceMask = () => {
    if (!pipeline || !pendingReferenceMask) return;
    const mask = pendingReferenceMask;
    pendingReferenceMask = undefined;
    try {
      pipeline.setReferenceMask(mask.bitmap, mask.width, mask.height);
    } finally {
      mask.bitmap.close();
    }
    updateReferenceBounds();
    requestDisplayFrame();
  };
  const setReferenceMask: CameraRenderer["setReferenceMask"] = ({
    character,
    referenceImageUrl,
    stage,
  }) => {
    referenceStage = stage ?? undefined;
    updateReferenceBounds();
    const version = ++referenceVersion;
    if (!character) {
      pendingReferenceMask?.bitmap.close();
      pendingReferenceMask = undefined;
      pipeline?.clearReferenceMask();
      requestDisplayFrame();
      return;
    }
    void createCalligraphyReferenceMask(character, referenceImageUrl)
      .then((mask) => {
        if (!mask) return;
        if (disposed || version !== referenceVersion) {
          mask.bitmap.close();
          return;
        }
        pendingReferenceMask?.bitmap.close();
        pendingReferenceMask = mask;
        applyPendingReferenceMask();
      })
      .catch((error: unknown) => {
        if (!disposed && version === referenceVersion) console.error(error);
      });
  };

  const applyResize = () => {
    resizeFrame = 0;
    const size = pendingSize;
    pendingSize = undefined;
    if (disposed || !size || !output) return;
    try {
      renderPixelRatio = size.pixelRatio;
      output.resize([size.width, size.height]);
      pipeline?.resizeDisplay(size.width, size.height);
      requestDisplayFrame();
    } catch (error) {
      fail(error);
    }
  };
  const resize = (size: RenderSize) => {
    if (disposed || size.width <= 0 || size.height <= 0) return;
    pendingSize = size;
    if (!resizeFrame) resizeFrame = requestAnimationFrame(applyResize);
  };
  const measure = () => {
    const { width, height } = canvas.getBoundingClientRect();
    resize(
      resolveCalligraphyRenderSize(
        width,
        height,
        window.devicePixelRatio,
        MAX_CAMERA_RENDER_PIXELS,
      ),
    );
    updateReferenceBounds();
  };
  const onWindowResize = () => {
    if (window.devicePixelRatio === lastDpr) return;
    lastDpr = window.devicePixelRatio;
    measure();
  };
  const copyAnalysisFrame = (token: number) => {
    if (!pipeline || token === analysisCopiedToken) return;
    analysisCopiedToken = token;
    pipeline.copyAnalysisFrame(camera.frame);
  };
  const copyDisplayFrame = () => {
    if (!pipeline || camera.token === displayCopiedToken) return;
    displayCopiedToken = camera.token;
    pipeline.copyDisplayFrame(camera.frame);
  };
  const draw = () => {
    displayFrame = 0;
    if (disposed || paused || !pipeline || !output) return;
    try {
      copyDisplayFrame();
      pipeline.renderVisualFrame(output, {
        dpr: renderPixelRatio,
        showCursor: painting,
        showCamera: true,
      });
    } catch (error) {
      fail(error);
    }
  };

  async function runDetector(): Promise<void> {
    if (!pipeline || !detector || !tracker || !detectorInput || !gpu) return;
    pipeline.cropDetectorInput();
    await gpu.device.queue.flush();
    if (disposed) return;
    const tensors = await detector.session.run(
      { [detector.inputNames[0] ?? DETECTOR_INPUT_NAME]: detectorInput },
      [DETECTOR_BOXES_OUTPUT, DETECTOR_SCORES_OUTPUT]
    );
    const boxes = tensors[DETECTOR_BOXES_OUTPUT];
    const scores = tensors[DETECTOR_SCORES_OUTPUT];
    try {
      if (disposed) return;
      const boxData = boxes?.data as Float32Array | undefined;
      const scoreData = scores?.data as Float32Array | undefined;
      if (!boxData || !scoreData)
        throw new Error("The palm detector returned no output.");
      const letterbox = computeLetterbox(
        pipeline.sourceWidth,
        pipeline.sourceHeight
      );
      const detections = weightedNms(
        decodeDetections(boxData, scoreData, anchors),
        MAX_HANDS
      );
      const candidates: HandCandidate[] = detections.map((detection) => {
        const roi = roiToSource(detectionToSquareRoi(detection), letterbox);
        return { roi, centroid: { x: roi.cx, y: roi.cy } };
      });
      for (const slot of tracker.acquire(candidates)) {
        const roi = tracker.slots[slot]?.pendingRoi;
        if (roi) {
          pipeline.writeRoi(slot, roi);
          tracker.clearPending(slot);
        }
      }
    } finally {
      boxes?.dispose();
      scores?.dispose();
    }
  }

  async function runOnce(token: number): Promise<void> {
    if (disposed || !shared || !gpu || !pipeline || !tracker) return;
    if (paused || token <= lastPausedToken) return;
    // Detector and landmark crops must use one latched frame. The preview has
    // its own texture, so a newly decoded frame cannot invalidate an in-flight
    // ROI and make the brush jump away from the visible hand.
    copyAnalysisFrame(token);
    if (tracker.needsDetector()) {
      await runDetector();
      if (disposed) return;
    }

    const slots = tracker.activeSlots();
    const outputs: (OrtTensor | undefined)[] = [];
    const results: HandResultInput[] = Array.from(
      { length: MAX_HANDS },
      () => ({
        presence: 0,
      })
    );
    try {
      for (const slot of slots) {
        const input = landmarkInputs[slot];
        if (!input) continue;
        pipeline.cropLandmarkInput(slot);
        await gpu.device.queue.flush();
        if (disposed) return;
        const tensors = await shared.session.run(
          { [shared.inputNames[0] ?? LANDMARK_INPUT_NAME]: input },
          [LANDMARK_POINTS_OUTPUT, LANDMARK_PRESENCE_OUTPUT]
        );
        const points = tensors[LANDMARK_POINTS_OUTPUT];
        const presence = tensors[LANDMARK_PRESENCE_OUTPUT];
        if (disposed) {
          points?.dispose();
          presence?.dispose();
          return;
        }
        outputs[slot] = points;
        const confidence = Number(
          (presence?.data as Float32Array | undefined)?.[0] ?? 0
        );
        presence?.dispose();
        results[slot] = { presence: confidence };
        tracker.noteResult(slot, confidence);
      }
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        if (!slots.includes(slot)) tracker.noteMissing(slot);
      }
      tracker.endFrame();

      // A frame can finish inference after the canvas was hidden and restored.
      if (paused || token <= lastPausedToken) return;
      const now = performance.now();
      const dt =
        lastResultMs === undefined ? 1 / 30 : (now - lastResultMs) / 1000;
      lastResultMs = now;
      const reset = pendingReset;
      pendingReset = false;
      const raws: GPUBuffer[] = [];
      const wrappedSlots: number[] = [];
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const tensor = outputs[slot];
        if (!tensor) continue;
        raws.push(
          assertGpuTensor(
            tensor,
            LANDMARK_POINTS_DIMS,
            `landmarks slot ${slot}`
          )
        );
        wrappedSlots.push(slot);
      }
      await withWrappedTensors(gpu, raws, (wrapped) => {
        const consumed = results.map((result, slot) => {
          const index = wrappedSlots.indexOf(slot);
          return index < 0 ? result : { ...result, landmarks: wrapped[index] };
        });
        pipeline!.consumeHandLandmarks(consumed, dt, { reset });
      });
      if (paused || token <= lastPausedToken) return;
      setPainting(tracker.activeSlots().length > 0);
      requestDisplayFrame();
    } finally {
      for (const tensor of outputs) tensor?.dispose();
    }
  }

  const initialize = async () => {
    shared = await createSharedDeviceSession({
      modelUrl: LANDMARK_URL,
      label: "hand landmarks",
      isCancelled: () => disposed,
      preferredOutputLocation: {
        [LANDMARK_POINTS_OUTPUT]: "gpu-buffer",
        [LANDMARK_PRESENCE_OUTPUT]: "cpu",
      },
    });
    if (disposed) throw new OrtInitCancelled();
    detector = await createSiblingSession(shared, {
      modelUrl: DETECTOR_URL,
      label: "palm detector",
      isCancelled: () => disposed,
      preferredOutputLocation: "cpu",
    });
    if (disposed) throw new OrtInitCancelled();

    gpu = shared.gpu;
    output = surface(gpu, canvas, { autoResize: false });
    pipeline = createVisualPipeline(gpu, {
      sourceWidth: camera.width,
      sourceHeight: camera.height,
    });
    applyPendingReferenceMask();
    tracker = createHandTracker({
      sourceWidth: camera.width,
      sourceHeight: camera.height,
    });
    detectorInput = shared.ort.Tensor.fromGpuBuffer(
      pipeline.detectorInput.gpu,
      {
        dataType: "float32",
        dims: [...DETECTOR_INPUT_DIMS],
      }
    );
    for (let slot = 0; slot < MAX_HANDS; slot++) {
      landmarkInputs.push(
        shared.ort.Tensor.fromGpuBuffer(pipeline.landmarkInput(slot).gpu, {
          dataType: "float32",
          dims: [...LANDMARK_INPUT_DIMS],
        })
      );
    }
    scheduler = createInferenceScheduler({ run: runOnce, onError: fail });
    measure();
    observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(measure)
        : undefined;
    observer?.observe(canvas);
    window.addEventListener("resize", onWindowResize);
    // The source already emits exactly once per decoded video frame. Drawing
    // from that clock avoids compositing duplicate camera frames at 60 fps.
    camera.start((token) => {
      if (paused) return;
      scheduler?.request(token);
      requestDisplayFrame();
    });
    requestDisplayFrame();
  };

  const initialization = initialize();
  const cleanup = async () => {
    let failed = false;
    let failure: unknown;
    try {
      await draining;
    } catch (error) {
      failed = true;
      failure = error;
    }
    for (const tensor of landmarkInputs) {
      try {
        tensor.dispose();
      } catch {}
    }
    try {
      detectorInput?.dispose();
    } catch {}
    try {
      pendingReferenceMask?.bitmap.close();
      pendingReferenceMask = undefined;
    } catch {}
    try {
      pipeline?.dispose();
    } catch {}
    for (const release of [
      () => detector?.release(),
      () => shared?.release(),
    ]) {
      try {
        await release();
      } catch {}
    }
    if (failed) throw failure;
  };
  const teardown = () => {
    let failed = false;
    let failure: unknown;
    const attempt = (action: () => void) => {
      try {
        action();
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    };

    if (disposed) return { failed, failure };
    disposed = true;
    referenceVersion += 1;
    setPainting(false);
    attempt(() => {
      if (displayFrame) cancelAnimationFrame(displayFrame);
    });
    attempt(() => {
      if (resizeFrame) cancelAnimationFrame(resizeFrame);
    });
    // Release the canvas before the pointer renderer binds it. Outstanding
    // inference owns model buffers, and can drain without a display surface.
    attempt(() => output?.dispose());
    attempt(() => observer?.disconnect());
    attempt(() => {
      if (typeof window !== "undefined")
        window.removeEventListener("resize", onWindowResize);
    });
    attempt(() => camera.dispose());
    attempt(() => {
      draining = scheduler?.stop();
    });
    attempt(() => {
      shutdown ??= initialization.catch(() => undefined).then(cleanup);
      void shutdown.then(resolveClosed, rejectClosed);
    });
    return { failed, failure };
  };
  const dispose = () => {
    const result = teardown();
    if (result.failed) throw result.failure;
  };
  function fail(error: unknown): never {
    teardown();
    throw error;
  }
  const ready = initialization.catch((error: unknown) => {
    if (error instanceof OrtInitCancelled || disposed) return;
    fail(error);
  });

  return {
    ready,
    closed,
    setPaused(next) {
      if (disposed || paused === next) return;
      paused = next;
      camera.setPaused(paused);
      if (paused) {
        lastPausedToken = camera.token;
        pendingReset = true;
        setPainting(false);
      }
    },
    clear() {
      if (disposed) return;
      try {
        pipeline?.clearMask();
        pendingReset = true;
        requestDisplayFrame();
      } catch (error) {
        fail(error);
      }
    },
    setReferenceMask,
    dispose,
  };
}
