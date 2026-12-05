// The GUI requests this off-DOM webcam source explicitly; frames stay local.
export class CameraUnavailableError extends Error {
  constructor(
    message: string,
    readonly reason: "insecure" | "unsupported" | "denied" | "failed",
    readonly detail?: unknown
  ) {
    super(message);
    this.name = "CameraUnavailableError";
  }
}

type VideoFrameCallbackHost = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

function abortReason(signal: AbortSignal): unknown {
  return (
    signal.reason ?? new DOMException("Camera request aborted.", "AbortError")
  );
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortReason(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort);
    });
  });
}

function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export async function requestCamera(signal: AbortSignal) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new CameraUnavailableError(
      "The camera is only available in a browser.",
      "unsupported"
    );
  }
  if (!window.isSecureContext) {
    throw new CameraUnavailableError(
      "Camera access needs a secure context (https or localhost).",
      "insecure"
    );
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraUnavailableError(
      "This browser does not expose getUserMedia, so the camera cannot be used.",
      "unsupported"
    );
  }

  const pendingStream = navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: "user",
      // The models immediately reduce this to 256px and 224px crops. A 540p
      // source preserves hand detail while 60fps keeps the tracked brush close
      // to the hand. The coalescing scheduler prevents inference piling.
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 60, max: 60 },
    },
  });
  let stream: MediaStream;
  try {
    stream = await abortable(pendingStream, signal);
  } catch (error) {
    if (signal.aborted) {
      void pendingStream.then(stopStream, () => undefined);
      throw error;
    }
    const name = (error as { name?: string } | undefined)?.name;
    const denied = name === "NotAllowedError" || name === "SecurityError";
    throw new CameraUnavailableError(
      denied
        ? "Camera permission was declined."
        : "The camera could not be started on this device.",
      denied ? "denied" : "failed",
      error
    );
  }

  const video = document.createElement("video") as VideoFrameCallbackHost;
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;

  const stopTracks = () => stopStream(stream);

  try {
    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onFail = () => {
        cleanup();
        reject(
          new CameraUnavailableError(
            "The camera stream failed to produce metadata.",
            "failed"
          )
        );
      };
      const onAbort = () => {
        cleanup();
        reject(abortReason(signal));
      };
      const cleanup = () => {
        video.removeEventListener("loadedmetadata", onReady);
        video.removeEventListener("error", onFail);
        signal.removeEventListener("abort", onAbort);
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      if (video.readyState >= 1 && video.videoWidth > 0) {
        resolve();
        return;
      }
      video.addEventListener("loadedmetadata", onReady, { once: true });
      video.addEventListener("error", onFail, { once: true });
      signal.addEventListener("abort", onAbort, { once: true });
    });
    await abortable(
      video.play().catch(() => undefined),
      signal
    );
  } catch (error) {
    video.srcObject = null;
    stopTracks();
    throw error;
  }

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;

  let token = 0;
  let disposed = false;
  let running = false;
  let rafHandle = 0;
  let videoHandle = 0;
  let lastTime = -1;
  let notify: ((token: number) => void) | undefined;

  const useVideoCallback =
    typeof video.requestVideoFrameCallback === "function";

  const tick = () => {
    if (disposed || !running) return;
    if (useVideoCallback) {
      videoHandle = video.requestVideoFrameCallback!(() => {
        if (disposed || !running) return;
        token++;
        notify?.(token);
        tick();
      });
      return;
    }
    // The fallback also checks currentTime so each decoded frame gets one token.
    rafHandle = requestAnimationFrame(() => {
      if (disposed || !running) return;
      if (video.readyState >= 2 && video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        token++;
        notify?.(token);
      }
      tick();
    });
  };

  const stopNotifications = () => {
    running = false;
    if (rafHandle) cancelAnimationFrame(rafHandle);
    rafHandle = 0;
    if (videoHandle && video.cancelVideoFrameCallback) {
      video.cancelVideoFrameCallback(videoHandle);
    }
    videoHandle = 0;
  };

  return {
    width,
    height,
    frame: video,
    get token() {
      return token;
    },
    start(onFrame: (token: number) => void) {
      if (disposed || running) return;
      notify = onFrame;
      running = true;
      tick();
    },
    setPaused(paused: boolean) {
      if (disposed) return;
      for (const track of stream.getVideoTracks()) track.enabled = !paused;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopNotifications();
      notify = undefined;
      try {
        video.pause();
      } catch {}
      video.srcObject = null;
      stopTracks();
    },
  };
}

export type CameraSource = Awaited<ReturnType<typeof requestCamera>>;

export type PendingCameraRequest = {
  readonly id: string;
  readonly source: Promise<CameraSource>;
  abort: () => void;
};

/**
 * Starts getUserMedia immediately so callers can invoke it inside the exact
 * click that confirms an air-writing choice. The canvas can mount later and
 * consume the same pending source without asking the person to click again.
 */
export function createPendingCameraRequest(): PendingCameraRequest {
  const controller = new AbortController();
  const source = requestCamera(controller.signal);
  // A renderer attaches its own handler after React mounts the canvas. Keep a
  // rejection observed during that short hand-off window.
  void source.catch(() => undefined);
  return {
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `camera-${Date.now()}`,
    source,
    abort: () => controller.abort(),
  };
}
