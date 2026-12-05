import type { Effect, Geometry, Gpu, Surface, Target, Texture } from "vgpu";
import {
  draw,
  effect,
  frame,
  geometry,
  init,
  sampler,
  storage,
  surface,
  target,
} from "vgpu";
import { box, cylinder, perspectiveCamera, torus } from "vgpu/scene";

import presentWgsl from "@/features/presence/runtime/hero-fractal-present.wgsl";
import type {
  JanggiGameState,
  JanggiGridPoint,
  JanggiMove,
  JanggiMoveState,
} from "@/features/janggi/model/game";
import boardWgsl from "./janggi-board.wgsl";
import piecesWgsl from "./janggi-pieces.wgsl";
import { createJanggiGlyphAtlas } from "./glyph-atlas";
import { janggiMoveTravel } from "./motion";

type JanggiRenderer = {
  ready: Promise<void>;
  setPaused: (value: boolean) => void;
  setMotionPaused: (value: boolean) => void;
  setBoardState: (
    game: JanggiGameState,
    state: JanggiMoveState,
    move: JanggiMove | null,
  ) => void;
  dispose: () => void;
};

export type JanggiVisualState = {
  move: JanggiMove | null;
  cameraFocus: number;
  moveProgress: number;
};

type RendererOptions = {
  canvas: HTMLCanvasElement;
  game: JanggiGameState;
  onVisualState?: (state: JanggiVisualState) => void;
};

const OVERVIEW_CAMERA_POSITION = [0, 10.8, 2.3] as const;
const OVERVIEW_CAMERA_TARGET = [0, 0, 0] as const;
const CAMERA_UP = [0, 1, 0] as const;
const OVERVIEW_CAMERA_FOV = 39;
const FOCUS_CAMERA_FOV = 29;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function easeInOut(value: number) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function lerp(start: number, end: number, amount: number) {
  return start + (end - start) * amount;
}

function lerpVector(
  start: readonly [number, number, number],
  end: readonly [number, number, number],
  amount: number,
) {
  return [
    lerp(start[0], end[0], amount),
    lerp(start[1], end[1], amount),
    lerp(start[2], end[2], amount),
  ] as const;
}

function numericMoveState(state: JanggiMoveState) {
  if (state === "suggested") return 1;
  if (state === "moved") return 2;
  return 0;
}

function gridToWorld(point: JanggiGridPoint) {
  return {
    x: (point.col - 4) * 0.58,
    z: (point.row - 4.5) * 0.61,
  };
}

function cameraFor(
  aspect: number,
  focus = 0,
  move: JanggiMove | null = null,
  moveProgress = 0,
) {
  const easedFocus = easeInOut(focus);
  const start = gridToWorld(move?.from ?? { row: 7, col: 2 });
  const end = gridToWorld(move?.to ?? { row: 7, col: 2 });
  const travel = janggiMoveTravel(moveProgress);
  const subject = {
    x: lerp(start.x, end.x, travel),
    z: lerp(start.z, end.z, travel),
  };
  const angleSeed = move ? ((move.pieceIndex % 7) - 3) * 0.075 : 0;
  const orbit = -0.62 + angleSeed + moveProgress * 0.52;
  const radius = 4.75;
  const focusCameraPosition = [
    subject.x + Math.sin(orbit) * radius,
    3.65 + Math.sin(moveProgress * Math.PI) * 0.2,
    subject.z + Math.cos(orbit) * radius,
  ] as const;
  const focusCameraTarget = [subject.x, 0.2, subject.z] as const;
  return perspectiveCamera({
    fov: lerp(OVERVIEW_CAMERA_FOV, FOCUS_CAMERA_FOV, easedFocus),
    aspect,
    near: 0.05,
    far: 30,
    position: lerpVector(
      OVERVIEW_CAMERA_POSITION,
      focusCameraPosition,
      easedFocus,
    ),
    target: lerpVector(
      OVERVIEW_CAMERA_TARGET,
      focusCameraTarget,
      easedFocus,
    ),
    up: CAMERA_UP,
  });
}

// Every piece and destination shares one camera for the current frame.
export function createJanggiProjection(
  width: number,
  height: number,
  { cameraFocus, move, moveProgress }: JanggiVisualState,
) {
  const { viewProjectionMatrix: matrix } = cameraFor(
    width / Math.max(height, 1),
    cameraFocus,
    move,
    moveProgress,
  );
  return (col: number, row: number, lift = 0) => {
    const x = (col - 4) * 0.58;
    const y = 0.31 + lift;
    const z = (row - 4.5) * 0.61;
    const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
    const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
    const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    const ndcX = clipX / clipW;
    const ndcY = clipY / clipW;
    const perspectiveScale = Math.min(1.08, Math.max(0.76, 8.8 / clipW));
    return {
      left: (ndcX * 0.5 + 0.5) * 100,
      top: (1 - (ndcY * 0.5 + 0.5)) * 100,
      scale: perspectiveScale,
    };
  };
}

export function createJanggiRenderer({
  canvas,
  game: initialGame,
  onVisualState,
}: RendererOptions): JanggiRenderer {
  let disposed = false;
  let initialized = false;
  let motionPaused = false;
  let needsResize = true;
  let gpu: Gpu | undefined;
  let output: Surface | undefined;
  let scene: Target | undefined;
  let boardGeometry: Geometry | undefined;
  let pieceGeometry: Geometry | undefined;
  let pieceRingGeometry: Geometry | undefined;
  let pieceStateBuffer: ReturnType<typeof storage> | undefined;
  let glyphAtlas: Texture | undefined;
  let glyphSampler: GPUSampler | undefined;
  let present: Effect | undefined;
  let resizeObserver: ResizeObserver | undefined;
  let visibilityObserver: IntersectionObserver | undefined;
  let frameId = 0;
  let visible = true;
  let paused = false;
  let game = initialGame;
  let moveState: JanggiMoveState = "idle";
  let activeMove: JanggiMove | null = initialGame.lastMove;
  let stateStartedAt = performance.now();
  let cameraFocus = 0;
  let cameraFocusAtChange = 0;
  let moveProgress = 0;
  let moveProgressAtChange = 0;
  let lastReportedMove: JanggiMove | null = null;
  let lastReportedCameraFocus = -1;
  let lastReportedMoveProgress = -1;
  const epoch = performance.now();
  const pieceIndexById = new Map(
    initialGame.pieces.map((piece) => [piece.id, piece.index]),
  );

  const encodePieces = (
    state: JanggiGameState,
    retainedPieceId: string | null = null,
  ) => {
    const data = new Float32Array(32 * 4);
    for (const piece of state.pieces) {
      const offset = piece.index * 4;
      data[offset] = piece.col;
      data[offset + 1] = piece.row;
      data[offset + 2] = piece.side === "cho" ? 1 : 0;
      data[offset + 3] =
        piece.id === retainedPieceId ? 2 : piece.active ? 1 : 0;
    }
    return data;
  };

  const visualStateFor = (time: number) => {
    // Settle in one frame without replaying the move if motion is re-enabled.
    if (motionPaused) stateStartedAt = Number.NEGATIVE_INFINITY;
    const elapsed = Math.max(0, (time - stateStartedAt) * 0.001);
    if (moveState === "suggested") {
      cameraFocus = lerp(
        cameraFocusAtChange,
        1,
        easeInOut(elapsed / 0.95),
      );
      moveProgress = 0;
    } else if (moveState === "moved") {
      const moveDuration = activeMove?.capturedPieceId ? 2.25 : 1.6;
      const cameraReturnAt = activeMove?.capturedPieceId ? 1.98 : 1.45;
      moveProgress = lerp(
        moveProgressAtChange,
        1,
        easeInOut(elapsed / moveDuration),
      );
      if (elapsed < cameraReturnAt) {
        cameraFocus = lerp(
          cameraFocusAtChange,
          1,
          easeInOut(elapsed / 0.38),
        );
      } else {
        cameraFocus = lerp(
          1,
          0,
          easeInOut((elapsed - cameraReturnAt) / 0.95),
        );
      }
    } else {
      cameraFocus = lerp(
        cameraFocusAtChange,
        0,
        easeInOut(elapsed / 0.82),
      );
      moveProgress = lerp(
        moveProgressAtChange,
        0,
        easeInOut(elapsed / 0.55),
      );
    }
  };

  const resize = (surface: Surface, target: Target) => {
    // Use the board's untransformed size, just like its DOM hit targets.
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.round(clientWidth * dpr);
    const height = Math.round(clientHeight * dpr);
    if (width !== surface.size[0] || height !== surface.size[1]) {
      surface.resize([width, height]);
      target.resize(surface.size);
    }
    needsResize = false;
  };

  // A committed move must reach its final frame even if the desktop notice
  // appears, so the pending WebMCP call still receives its confirmation.
  const canRender = () =>
    (visible && !paused) || (moveState === "moved" && moveProgress < 1);

  // Only the suggested piece and target pulse continuously. Otherwise the
  // board settles after the move and the camera's return to the overview.
  const animating = () =>
    !motionPaused &&
    (moveState === "suggested" ||
      cameraFocus !== 0 ||
      moveProgress !== (moveState === "moved" ? 1 : 0));

  const render = (time: number) => {
    frameId = 0;
    if (disposed || !gpu || !output || !scene || !present || !canRender()) return;
    if (needsResize) resize(output, scene);
    visualStateFor(time);
    const camera = cameraFor(
      output.size[0] / Math.max(output.size[1], 1),
      cameraFocus,
      activeMove,
      moveProgress,
    );
    const params = {
      viewProjection: camera.viewProjectionMatrix,
      time: motionPaused ? 0 : (time - epoch) * 0.001,
      moveState: numericMoveState(moveState),
      moveProgress,
      movePieceIndex: activeMove?.pieceIndex ?? -1,
      moveFromCol: activeMove?.from.col ?? 0,
      moveFromRow: activeMove?.from.row ?? 0,
      moveToCol: activeMove?.to.col ?? 0,
      moveToRow: activeMove?.to.row ?? 0,
    };
    const capturedPieceIndex = activeMove?.capturedPieceId
      ? (pieceIndexById.get(activeMove.capturedPieceId) ?? -1)
      : -1;
    const boardBaseDraw = boardBaseDrawRef;
    const boardDraw = boardDrawRef;
    const piecesDraw = piecesDrawRef;
    const pieceRingsDraw = pieceRingsDrawRef;
    if (
      !boardBaseDraw ||
      !boardDraw ||
      !piecesDraw ||
      !pieceRingsDraw ||
      !pieceStateBuffer ||
      !glyphAtlas ||
      !glyphSampler
    )
      return;
    const currentGpu = gpu;
    const currentOutput = output;
    const currentScene = scene;
    const currentPresent = present;
    boardBaseDraw.set({
      params: { ...params, capturedPieceIndex, part: 1 },
      pieceStates: pieceStateBuffer,
    });
    boardDraw.set({
      params: { ...params, capturedPieceIndex, part: 0 },
      pieceStates: pieceStateBuffer,
    });
    piecesDraw.set({
      params: { ...params, part: 0 },
      pieceStates: pieceStateBuffer,
      glyphAtlas,
      glyphSampler,
    });
    pieceRingsDraw.set({
      params: { ...params, part: 1 },
      pieceStates: pieceStateBuffer,
      glyphAtlas,
      glyphSampler,
    });
    currentPresent.set({ sceneTexture: currentScene });
    frame(currentGpu, (currentFrame) => {
      currentFrame.pass(
        { target: currentScene, clear: [0, 0, 0, 0] },
        (pass) => {
          pass.draw(boardBaseDraw);
          pass.draw(boardDraw);
          pass.draw(piecesDraw);
          pass.draw(pieceRingsDraw);
        },
      );
      currentFrame.pass(
        { target: currentOutput, clear: [0, 0, 0, 0] },
        (pass) => pass.draw(currentPresent),
      );
    });
    if (
      onVisualState &&
      (activeMove !== lastReportedMove ||
        Math.abs(cameraFocus - lastReportedCameraFocus) > 0.002 ||
        Math.abs(moveProgress - lastReportedMoveProgress) > 0.002 ||
        (cameraFocus === 0 && lastReportedCameraFocus !== 0) ||
        (moveProgress === 1 && lastReportedMoveProgress !== 1))
    ) {
      lastReportedMove = activeMove;
      lastReportedCameraFocus = cameraFocus;
      lastReportedMoveProgress = moveProgress;
      onVisualState({ cameraFocus, move: activeMove, moveProgress });
    }
    if (animating()) requestDraw();
  };

  let boardBaseDrawRef: ReturnType<typeof draw> | undefined;
  let boardDrawRef: ReturnType<typeof draw> | undefined;
  let piecesDrawRef: ReturnType<typeof draw> | undefined;
  let pieceRingsDrawRef: ReturnType<typeof draw> | undefined;

  const requestDraw = () => {
    if (!frameId && initialized && !disposed && canRender()) {
      frameId = requestAnimationFrame(render);
    }
  };

  const requestResize = () => {
    needsResize = true;
    requestDraw();
  };

  const setMotionPaused = (value: boolean) => {
    if (motionPaused === value) return;
    motionPaused = value;
    requestDraw();
  };

  const setPaused = (value: boolean) => {
    paused = value;
    requestDraw();
  };

  const stopAnimation = () => {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  };

  const initialize = async () => {
    gpu = await init();
    if (disposed) {
      gpu.dispose();
      return;
    }
    output = surface(gpu, canvas, {
      alphaMode: "premultiplied",
      clearColor: [0, 0, 0, 0],
      dpr: [1, 2],
      autoResize: false,
      label: "masil-janggi-output",
    });
    scene = target(gpu, {
      size: output.size,
      format: output.format,
      depth: true,
      msaa: 4,
      clearColor: [0, 0, 0, 0],
      label: "masil-janggi-scene",
    });
    boardGeometry = geometry(gpu, box({ size: 1 }));
    pieceGeometry = geometry(
      gpu,
      cylinder({
        radius: 1,
        height: 1,
        radialSegments: 8,
        heightSegments: 1,
        shading: "flat",
      }),
    );
    pieceRingGeometry = geometry(
      gpu,
      torus({
        radius: 0.79,
        tube: 0.048,
        radialSegments: 12,
        tubularSegments: 8,
        shading: "smooth",
      }),
    );
    pieceStateBuffer = storage(gpu, 32 * 4 * Float32Array.BYTES_PER_ELEMENT, "read");
    pieceStateBuffer.write(
      encodePieces(game, moveState === "moved" ? activeMove?.capturedPieceId : null),
    );
    glyphSampler = sampler(gpu, {
      minFilter: "linear",
      magFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
    });
    boardBaseDrawRef = draw(gpu, {
      shader: boardWgsl,
      geometry: boardGeometry,
      cull: "back",
      label: "masil-janggi-board-base",
    });
    boardDrawRef = draw(gpu, {
      shader: boardWgsl,
      geometry: boardGeometry,
      cull: "back",
      label: "masil-janggi-board",
    });
    piecesDrawRef = draw(gpu, {
      shader: piecesWgsl,
      geometry: pieceGeometry,
      instances: 32,
      cull: "back",
      blend: "premultiplied",
      label: "masil-janggi-pieces",
    });
    pieceRingsDrawRef = draw(gpu, {
      shader: piecesWgsl,
      geometry: pieceRingGeometry,
      instances: 32,
      cull: "back",
      blend: "premultiplied",
      label: "masil-janggi-piece-rings",
    });
    present = effect(gpu, presentWgsl, {
      label: "masil-janggi-present",
    });
    [glyphAtlas] = await Promise.all([
      createJanggiGlyphAtlas(gpu, initialGame.pieces),
      boardBaseDrawRef.compile(scene),
      boardDrawRef.compile(scene),
      piecesDrawRef.compile(scene),
      pieceRingsDrawRef.compile(scene),
      present.compile({ colors: [output.format] }),
    ]);
    if (disposed) {
      glyphAtlas.destroy();
      return;
    }
    initialized = true;
    window.addEventListener("resize", requestResize);
    resizeObserver = new ResizeObserver(requestResize);
    resizeObserver.observe(canvas);
    visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      requestDraw();
    });
    visibilityObserver.observe(canvas);
    render(performance.now());
  };

  const ready = initialize();

  const setBoardState = (
    nextGame: JanggiGameState,
    state: JanggiMoveState,
    move: JanggiMove | null,
  ) => {
    const moveChanged = state !== moveState || move !== activeMove;
    cameraFocusAtChange = cameraFocus;
    moveProgressAtChange = state === "moved" && moveChanged ? 0 : moveProgress;
    if (state === "moved" && moveChanged) moveProgress = 0;
    game = nextGame;
    moveState = state;
    activeMove = move;
    pieceStateBuffer?.write(
      encodePieces(
        game,
        state === "moved" ? (move?.capturedPieceId ?? null) : null,
      ),
    );
    stateStartedAt = performance.now();
    requestDraw();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopAnimation();
    window.removeEventListener("resize", requestResize);
    resizeObserver?.disconnect();
    visibilityObserver?.disconnect();
    (scene as Target & { destroy?: () => void })?.destroy?.();
    boardGeometry?.destroy();
    pieceGeometry?.destroy();
    pieceRingGeometry?.destroy();
    glyphAtlas?.destroy();
    output?.dispose();
    gpu?.dispose();
  };

  return { ready, setBoardState, setPaused, setMotionPaused, dispose };
}
