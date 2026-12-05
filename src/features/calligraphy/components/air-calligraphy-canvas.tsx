"use client";

import { Camera, CameraOff, Hand, MousePointer2, RotateCcw } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import type { PendingCameraRequest } from "@/features/calligraphy/runtime/camera-source";
import { CameraUnavailableError } from "@/features/calligraphy/runtime/camera-source";
import {
  createCameraRenderer,
  type CameraRenderer,
} from "@/features/calligraphy/runtime/ort-runtime";
import {
  createPointerRenderer,
  type PointerRenderer,
} from "@/features/calligraphy/runtime/pointer-runtime";

type Language = "ko" | "en";
type InputMode = "idle" | "requesting" | "hand" | "fallback" | "error";

export type AirCalligraphyCanvasHandle = {
  clear: () => void;
  stopCamera: () => void;
};

type AirCalligraphyCanvasProps = {
  paused: boolean;
  cameraRequest?: PendingCameraRequest | null;
  character: string;
  language: Language;
  onCameraStateChange?: (
    state: "requesting" | "hand" | "fallback",
    reason?: string,
  ) => void;
  onClear?: () => void;
  onRequestCamera?: () => void;
  onStopCamera?: () => void;
  onWritingStateChange?: (active: boolean) => void;
  referenceImageAlt?: string;
  referenceImageId?: string;
  referenceImageUrl?: string;
};

function referenceTextSize(characterCount: number) {
  if (characterCount <= 1) return "min(52cqw, 72cqh)";
  if (characterCount === 2) return "min(34cqw, 62cqh)";
  if (characterCount === 3) return "min(24cqw, 54cqh)";
  return "min(18cqw, 46cqh)";
}

function normalizedPoint(
  canvas: HTMLCanvasElement,
  event: React.PointerEvent<HTMLCanvasElement>,
) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  };
}

export const AirCalligraphyCanvas = forwardRef<
  AirCalligraphyCanvasHandle,
  AirCalligraphyCanvasProps
>(function AirCalligraphyCanvas(
  {
    paused,
    cameraRequest = null,
    character,
    language,
    onCameraStateChange,
    onClear,
    onRequestCamera,
    onStopCamera,
    onWritingStateChange,
    referenceImageAlt,
    referenceImageId,
    referenceImageUrl,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const referenceStageRef = useRef<HTMLDivElement>(null);
  const referenceInputRef = useRef({ character, referenceImageUrl });
  const pointerRendererRef = useRef<PointerRenderer | undefined>(undefined);
  const cameraRendererRef = useRef<CameraRenderer | undefined>(undefined);
  const [mode, setMode] = useState<InputMode>(
    cameraRequest ? "requesting" : "idle",
  );
  const [error, setError] = useState("");
  const [failedReferenceUrl, setFailedReferenceUrl] = useState<string>();
  const writingActiveRef = useRef(false);
  const pausedRef = useRef(paused);
  const updateWritingState = useCallback(
    (active: boolean) => {
      if (writingActiveRef.current === active) return;
      writingActiveRef.current = active;
      onWritingStateChange?.(active);
    },
    [onWritingStateChange],
  );

  // Keep the renderers and their painted masks alive behind the size notice.
  useLayoutEffect(() => {
    pausedRef.current = paused;
    cameraRendererRef.current?.setPaused(paused);
    if (paused) {
      pointerRendererRef.current?.end();
      updateWritingState(false);
    }
  }, [paused, updateWritingState]);

  const startPointerRenderer = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    pointerRendererRef.current?.dispose();
    const renderer = createPointerRenderer(canvas);
    pointerRendererRef.current = renderer;
    void renderer.ready.catch((reason: unknown) => {
      setError(
        language === "ko"
          ? "이 브라우저에서 WebGPU 붓을 열 수 없어요."
          : "The WebGPU brush could not start in this browser.",
      );
      setMode("error");
      console.error(reason);
    });
  }, [language]);

  useEffect(() => {
    let active = true;
    pointerRendererRef.current?.dispose();
    pointerRendererRef.current = undefined;
    cameraRendererRef.current?.dispose();
    cameraRendererRef.current = undefined;
    updateWritingState(false);
    queueMicrotask(() => {
      if (active) setError("");
    });

    const fallBackToPointer = (message: string) => {
      if (!active) return;
      setError(message);
      setMode("fallback");
      onCameraStateChange?.("fallback", message);
      startPointerRenderer();
    };

    if (!cameraRequest) {
      queueMicrotask(() => {
        if (!active) return;
        setMode("idle");
      });
      return () => {
        active = false;
        pointerRendererRef.current?.dispose();
        pointerRendererRef.current = undefined;
      };
    }

    queueMicrotask(() => {
      if (!active) return;
      setMode("requesting");
      onCameraStateChange?.("requesting");
    });

    void cameraRequest.source
      .then(async (camera) => {
        if (!active) {
          camera.dispose();
          return;
        }
        const canvas = canvasRef.current;
        if (!canvas) {
          camera.dispose();
          return;
        }
        const renderer = createCameraRenderer({
          canvas,
          camera,
          onWritingStateChange: updateWritingState,
        });
        renderer.setPaused(pausedRef.current);
        renderer.setReferenceMask({
          ...referenceInputRef.current,
          stage: referenceStageRef.current,
        });
        cameraRendererRef.current = renderer;
        await renderer.ready;
        if (!active) {
          renderer.dispose();
          return;
        }
        setMode("hand");
        onCameraStateChange?.("hand");
        void renderer.closed.catch((reason: unknown) => console.error(reason));
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const denied =
          reason instanceof CameraUnavailableError && reason.reason === "denied";
        fallBackToPointer(
          language === "ko"
            ? denied
              ? "카메라 없이도 괜찮아요. 화면을 누른 채 바로 써보세요."
              : "손을 인식하지 못했어요. 화면을 누른 채 바로 써보세요."
            : denied
              ? "That’s okay—press and draw directly on the screen instead."
              : "We couldn’t find your hand. Press and draw directly on the screen instead.",
        );
      });

    return () => {
      active = false;
      updateWritingState(false);
      pointerRendererRef.current?.dispose();
      pointerRendererRef.current = undefined;
      cameraRendererRef.current?.dispose();
      cameraRendererRef.current = undefined;
    };
  }, [
    cameraRequest,
    language,
    onCameraStateChange,
    startPointerRenderer,
    updateWritingState,
  ]);

  useEffect(() => {
    referenceInputRef.current = { character, referenceImageUrl };
    cameraRendererRef.current?.setReferenceMask({
      character,
      referenceImageUrl,
      stage: referenceStageRef.current,
    });
  }, [character, referenceImageUrl]);

  const stopHands = useCallback(() => {
    updateWritingState(false);
    cameraRequest?.abort();
    cameraRendererRef.current?.dispose();
    cameraRendererRef.current = undefined;
    setMode("fallback");
    setError(
      language === "ko"
        ? "카메라를 껐어요. 화면을 누른 채 이어서 써보세요."
        : "Camera off. Press and draw directly on the screen to continue.",
    );
    onCameraStateChange?.("fallback", "person-stopped-camera");
    startPointerRenderer();
  }, [
    cameraRequest,
    language,
    onCameraStateChange,
    startPointerRenderer,
    updateWritingState,
  ]);

  const clear = useCallback(() => {
    updateWritingState(false);
    pointerRendererRef.current?.clear();
    cameraRendererRef.current?.clear();
  }, [updateWritingState]);

  useImperativeHandle(
    ref,
    () => ({ clear, stopCamera: stopHands }),
    [clear, stopHands],
  );

  const pointerActive = !paused && (mode === "fallback" || mode === "error");

  return (
    <div className="relative isolate h-full min-h-0 overflow-hidden bg-[#f8f4ed]">
      <div
        ref={referenceStageRef}
        className="pointer-events-none absolute inset-x-[7%] top-[var(--activity-orb-space)] bottom-[var(--calligraphy-caption-space)] z-0 grid grid-cols-1 grid-rows-1 place-items-center [container-type:size]"
        data-testid="calligraphy-reference-stage"
      >
        {referenceImageUrl && failedReferenceUrl !== referenceImageUrl ? (
          // The source can be a page-local blob URL created from WebMCP data.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={referenceImageId ?? referenceImageUrl}
            src={referenceImageUrl}
            alt={
              language === "ko"
                ? (referenceImageAlt ?? `${character} 서예 글자본`)
                : `Calligraphy reference for ${character}`
            }
            data-testid="calligraphy-reference"
            data-calligraphy-reference-text={character}
            className="size-full min-h-0 min-w-0 select-none object-contain opacity-[0.32] grayscale contrast-150 mix-blend-multiply"
            draggable={false}
            onError={() => setFailedReferenceUrl(referenceImageUrl)}
          />
        ) : character ? (
          <span
            aria-hidden="true"
            data-testid="calligraphy-reference"
            data-calligraphy-reference-text={character}
            className="max-h-full max-w-full select-none whitespace-nowrap text-center leading-none font-semibold tracking-[-0.08em] text-[#261d19]/[0.32]"
            style={{
              fontSize: referenceTextSize(Array.from(character).length),
              fontFamily:
                "STKaiti, KaiTi, Kaiti SC, Noto Serif CJK KR, Noto Serif KR, serif",
            }}
          >
            {character}
          </span>
        ) : null}
      </div>

      <canvas
        ref={canvasRef}
        className={`relative z-10 block h-full min-h-0 w-full touch-none mix-blend-multiply ${
          pointerActive ? "cursor-none" : "cursor-default"
        }`}
        aria-label={
          language === "ko"
            ? `${character} 글자를 공중의 손동작으로 쓰는 WebGPU 서예 공간`
            : `WebGPU air-calligraphy space for writing ${character}`
        }
        onPointerDown={(event) => {
          if (!pointerActive) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointerRendererRef.current?.begin(
            normalizedPoint(event.currentTarget, event),
          );
          updateWritingState(true);
        }}
        onPointerMove={(event) => {
          if (!pointerActive) return;
          pointerRendererRef.current?.move(
            normalizedPoint(event.currentTarget, event),
          );
        }}
        onPointerUp={(event) => {
          if (!pointerActive) return;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          pointerRendererRef.current?.end();
          updateWritingState(false);
        }}
        onLostPointerCapture={() => {
          pointerRendererRef.current?.end();
          updateWritingState(false);
        }}
      />

      <div className="absolute inset-x-0 top-0 z-20 grid min-h-[100px] grid-cols-2 items-center gap-[calc(var(--activity-orb-size)+64px)] px-[28px]">
        <div className="inline-flex min-h-10 items-center gap-2 text-base leading-tight font-medium text-[#5f5852]">
          {mode === "idle" || mode === "requesting" ? (
            <Camera aria-hidden="true" className="size-4 animate-pulse text-[#b75e49]" />
          ) : mode === "hand" ? (
            <Hand aria-hidden="true" className="size-4 text-[#b75e49]" />
          ) : (
            <MousePointer2 aria-hidden="true" className="size-4 text-[#b75e49]" />
          )}
          {language === "ko"
            ? mode === "idle"
              ? "손으로 써볼까요?"
              : mode === "requesting"
              ? "손을 찾고 있어요"
              : mode === "hand"
                ? "주먹을 쥐면 쓰고 · 손을 펴면 멈춰요"
                : "누른 채 쓰고 · 놓으면 멈춰요"
            : mode === "idle"
              ? "Ready to write with your hand?"
              : mode === "requesting"
              ? "Looking for your hand"
              : mode === "hand"
                ? "Close your hand to write · open it to pause"
                : "Press and draw · release to pause"}
        </div>

        <div className="flex items-center justify-end gap-[8px]">
          {mode === "idle" && onRequestCamera ? (
            <Button
              type="button"
              className="h-auto min-h-11 shrink gap-[8px] rounded-full bg-[#211c19] px-[20px] text-base leading-tight font-medium whitespace-normal text-[#fffaf5] hover:bg-[#352a25]"
              onClick={onRequestCamera}
            >
              <Camera aria-hidden="true" className="mr-1 size-4" />
              {language === "ko"
                ? "손으로 공중에 써보기"
                : "Write in the air with your hand"}
            </Button>
          ) : null}
          {mode === "hand" || mode === "requesting" ? (
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              className="size-[min(2.5rem,48px)] rounded-full border-transparent bg-transparent shadow-none hover:bg-black/[0.035]"
              onClick={onStopCamera ?? stopHands}
              aria-label={language === "ko" ? "카메라 끄기" : "Turn camera off"}
            >
              <CameraOff aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="size-[min(2.5rem,48px)] rounded-full border-transparent bg-transparent shadow-none hover:bg-black/[0.035]"
            onClick={onClear ?? clear}
            aria-label={language === "ko" ? "서예 지우기" : "Clear calligraphy"}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>

      <span className="sr-only" role="status">
        {error ||
          (language === "ko"
            ? "화면은 저장하지 않아요. 손의 위치만 이 기기 안에서 붓 자국으로 바뀝니다."
            : "Video is never stored. Only local hand positions become brush marks.")}
      </span>
    </div>
  );
});

AirCalligraphyCanvas.displayName = "AirCalligraphyCanvas";
