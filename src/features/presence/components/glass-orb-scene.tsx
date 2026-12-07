"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  useDesktopStarted,
  useDesktopSuspended,
} from "@/features/experience/components/desktop-boundary";
import { HERO_ENVIRONMENT_URL } from "../runtime/hero-glass-asset-urls";
import { createRenderer } from "../runtime/renderer";
import { WORLD_TRANSITION_SWAP_PROGRESS } from "@/features/transitions/components/masil-world-transition";

type GlassRenderer = {
  ready: Promise<void>;
  setMotionPaused: (paused: boolean) => void;
  setSphereMix: (value: number) => void;
  setVitality: (value: number) => void;
  setTransition: (value: number) => void;
  setForm: (value: number) => void;
  setBehavior: (value: number) => void;
  react: (kind: OrbReactionKind) => void;
  dispose: () => void;
};

export type OrbMood = "idle" | "ink" | "janggi" | "stories" | "support";
export type OrbLanguage = "ko" | "en";
export type OrbPresence =
  | "ready"
  | "listening"
  | "receiving"
  | "creating"
  | "speaking"
  | "awaiting"
  | "connected";
export type OrbLayoutMode = "hero" | "calligraphy-choice" | "prompt";
export type OrbForm = "body" | "calligraphy-droplet";
export type OrbReactionKind = "recoil" | "celebrate";

export type OrbReaction = {
  id: string;
  kind: OrbReactionKind;
  delayMs?: number;
};

const MOOD_FILTERS: Record<OrbMood, string> = {
  idle: "brightness-100 saturate-100",
  ink: "brightness-[1.02] saturate-[0.98]",
  janggi: "brightness-[0.98] contrast-[1.02] saturate-[1.02]",
  stories: "brightness-[1.04] saturate-[0.98]",
  support: "brightness-[1.04] saturate-[0.82] contrast-[1.03]",
};

const PRESENCE_LABELS: Record<
  OrbLanguage,
  Record<OrbPresence, string>
> = {
  ko: {
    ready: "Agent와 연결됨",
    listening: "Agent가 듣는 중",
    receiving: "WebMCP 요청을 받는 중",
    creating: "공간을 만드는 중",
    speaking: "MASIL이 말하는 중",
    awaiting: "확인을 기다리는 중",
    connected: "로컬 연결 결과가 준비됨",
  },
  en: {
    ready: "Connected to the Agent",
    listening: "The Agent is listening",
    receiving: "Receiving a WebMCP request",
    creating: "Creating the space",
    speaking: "MASIL is speaking",
    awaiting: "Waiting for confirmation",
    connected: "The local connection result is ready",
  },
};

const ORB_COPY: Record<
  OrbLanguage,
  {
    connectedLabel: string;
    waitingLabel: string;
    waitingStatus: string;
    loading: string;
    error: string;
  }
> = {
  ko: {
    connectedLabel: "Agent와 연결되어 말과 선택에 반응하는 MASIL Orb",
    waitingLabel: "Agent 연결을 기다리는 MASIL Orb",
    waitingStatus: "Agent 연결을 기다리는 중",
    loading: "공간을 여는 중…",
    error: "오브 동작을 보려면 WebGPU를 지원하는 브라우저가 필요해요.",
  },
  en: {
    connectedLabel: "MASIL Orb responding to the Agent's words and choices",
    waitingLabel: "MASIL Orb waiting for an Agent connection",
    waitingStatus: "Waiting for an Agent connection",
    loading: "Opening your space…",
    error: "Orb motion needs a browser that supports WebGPU.",
  },
};

const PRESENCE_VITALITY: Record<OrbPresence, number> = {
  ready: 0.92,
  listening: 0.98,
  receiving: 0.82,
  creating: 1,
  speaking: 0.96,
  awaiting: 0.48,
  connected: 0.72,
};

// The renderer treats these as distinct body languages, not as a generic
// speed control: listening leans in, receiving ripples, creating circulates,
// speaking pulses, and awaiting settles into a watchful rhythm.
const PRESENCE_BEHAVIOR: Record<OrbPresence, number> = {
  ready: 0,
  listening: 1,
  receiving: 2,
  creating: 3,
  speaking: 4,
  awaiting: 5,
  connected: 6,
};

export function GlassOrbScene({
  calligraphyWriting = false,
  connected,
  form = "body",
  language = "ko",
  mood,
  presence,
  reaction = null,
  mode = "hero",
  motionPaused = false,
  showcase = false,
  transitionTargetMode = "prompt",
  transitionProgress = 0,
}: {
  calligraphyWriting?: boolean;
  connected: boolean;
  form?: OrbForm;
  language?: OrbLanguage;
  mood: OrbMood;
  presence: OrbPresence;
  reaction?: OrbReaction | null;
  mode?: OrbLayoutMode;
  motionPaused?: boolean;
  showcase?: boolean;
  transitionTargetMode?: Exclude<OrbLayoutMode, "hero">;
  transitionProgress?: number;
}) {
  const started = useDesktopStarted();
  const suspended = useDesktopSuspended();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reactionRef = useRef<HTMLDivElement>(null);
  const reactionAnimationRef = useRef<Animation | null>(null);
  const reactionTimeoutRef = useRef<number | null>(null);
  const handledReactionRef = useRef<string | null>(null);
  const rendererRef = useRef<GlassRenderer | null>(null);
  const presenceRef = useRef(presence);
  const connectedRef = useRef(connected);
  const calligraphyWritingRef = useRef(calligraphyWriting);
  const formRef = useRef(form);
  const modeRef = useRef(mode);
  const motionPausedRef = useRef(motionPaused);
  const transitionRef = useRef(transitionProgress);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      const paused = motionPaused || preference.matches;
      motionPausedRef.current = paused;
      rendererRef.current?.setMotionPaused(paused);
      if (paused) {
        reactionAnimationRef.current?.cancel();
        if (reactionTimeoutRef.current !== null) {
          window.clearTimeout(reactionTimeoutRef.current);
          reactionTimeoutRef.current = null;
        }
      }
    };
    updateMotion();
    preference.addEventListener("change", updateMotion);
    return () => preference.removeEventListener("change", updateMotion);
  }, [motionPaused]);

  // Start once the desktop is eligible. Keep the renderer and its clock on
  // the same canvas through activity changes and temporary viewport restrictions.
  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    let renderer: GlassRenderer | null = null;

    const start = async () => {
      try {
        if (!navigator.gpu) {
          throw new Error("WebGPU is not available in this browser.");
        }

        const canvas = canvasRef.current;
        if (!canvas) return;

        // Match the image preload in the document. The GPU can initialize
        // and compile shaders while the browser finishes decoding the atlas.
        const image = new Image();
        image.src = HERO_ENVIRONMENT_URL;
        const environment = image.decode().then(() => image);
        void environment.catch(() => {});
        renderer = createRenderer({
          canvas,
          environment,
          transparent: true,
        });
        rendererRef.current = renderer;
        renderer.setMotionPaused(motionPausedRef.current);
        renderer.setSphereMix(1);
        renderer.setVitality(
          connectedRef.current
            ? calligraphyWritingRef.current
              ? 1
              : PRESENCE_VITALITY[presenceRef.current]
            : 0.28,
        );
        renderer.setBehavior(
          modeRef.current === "calligraphy-choice" ||
            calligraphyWritingRef.current
            ? 7
            : PRESENCE_BEHAVIOR[presenceRef.current],
        );
        renderer.setForm(formRef.current === "calligraphy-droplet" ? 1 : 0);
        renderer.setTransition(transitionRef.current);
        await renderer.ready;

        if (!cancelled) setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        console.warn("MASIL orb scene could not start", error);
        setStatus("error");
      }
    };

    queueMicrotask(() => {
      if (!cancelled) void start();
    });

    return () => {
      cancelled = true;
      rendererRef.current = null;
      renderer?.dispose();
    };
  }, [started]);

  useEffect(() => {
    connectedRef.current = connected;
    calligraphyWritingRef.current = calligraphyWriting;
    presenceRef.current = presence;
    formRef.current = form;
    modeRef.current = mode;
    transitionRef.current = transitionProgress;
    rendererRef.current?.setVitality(
      connected
        ? calligraphyWriting
          ? 1
          : PRESENCE_VITALITY[presence]
        : 0.28,
    );
    rendererRef.current?.setBehavior(
      mode === "calligraphy-choice" || calligraphyWriting
        ? 7
        : PRESENCE_BEHAVIOR[presence],
    );
    rendererRef.current?.setForm(form === "calligraphy-droplet" ? 1 : 0);
    rendererRef.current?.setTransition(
      Math.min(1, Math.max(0, transitionProgress)),
    );
  }, [calligraphyWriting, connected, form, mode, presence, transitionProgress]);

  const reactionId = reaction?.id;
  const reactionKind = reaction?.kind;
  const reactionDelayMs = reaction?.delayMs ?? 0;

  useEffect(() => {
    if (!reactionId || !reactionKind) {
      handledReactionRef.current = null;
      return;
    }
    if (handledReactionRef.current === reactionId) return;
    handledReactionRef.current = reactionId;
    if (motionPausedRef.current) return;

    const playReaction = () => {
      reactionTimeoutRef.current = null;
      if (motionPausedRef.current) return;
      rendererRef.current?.react(reactionKind);

      const element = reactionRef.current;
      if (!element) return;
      reactionAnimationRef.current?.cancel();
      const keyframes: Keyframe[] =
        reactionKind === "recoil"
          ? [
              { offset: 0, transform: "translate3d(0, 0, 0) scale(1)" },
              {
                offset: 0.1,
                transform: "translate3d(-5%, 2%, 0) scale(.9, .94)",
              },
              {
                offset: 0.2,
                transform: "translate3d(4%, -1.5%, 0) scale(.94, .91)",
              },
              {
                offset: 0.31,
                transform: "translate3d(-4.5%, 1%, 0) scale(.92, .95)",
              },
              {
                offset: 0.43,
                transform: "translate3d(3.4%, -1%, 0) scale(.95, .93)",
              },
              {
                offset: 0.58,
                transform: "translate3d(-2.2%, .7%, 0) scale(.965, .97)",
              },
              {
                offset: 0.74,
                transform: "translate3d(1.2%, -.35%, 0) scale(.985)",
              },
              { offset: 1, transform: "translate3d(0, 0, 0) scale(1)" },
            ]
          : [
              { offset: 0, transform: "translate3d(0, 0, 0) scale(1)" },
              {
                offset: 0.17,
                transform: "translate3d(0, -24%, 0) scale(.94, 1.09)",
              },
              {
                offset: 0.32,
                transform: "translate3d(0, 3%, 0) scale(1.06, .92)",
              },
              {
                offset: 0.51,
                transform: "translate3d(0, -15%, 0) scale(.97, 1.06)",
              },
              {
                offset: 0.66,
                transform: "translate3d(0, 1.5%, 0) scale(1.035, .96)",
              },
              {
                offset: 0.82,
                transform: "translate3d(0, -6%, 0) scale(.99, 1.025)",
              },
              { offset: 1, transform: "translate3d(0, 0, 0) scale(1)" },
            ];

      reactionAnimationRef.current = element.animate(keyframes, {
        duration: reactionKind === "recoil" ? 920 : 1220,
        easing: "cubic-bezier(.22,.7,.2,1)",
      });
    };

    if (reactionDelayMs > 0) {
      reactionTimeoutRef.current = window.setTimeout(
        playReaction,
        reactionDelayMs,
      );
    } else {
      playReaction();
    }

    return () => {
      if (reactionTimeoutRef.current !== null) {
        window.clearTimeout(reactionTimeoutRef.current);
        reactionTimeoutRef.current = null;
      }
    };
  }, [reactionDelayMs, reactionId, reactionKind]);

  useEffect(
    () => () => {
      reactionAnimationRef.current?.cancel();
      if (reactionTimeoutRef.current !== null) {
        window.clearTimeout(reactionTimeoutRef.current);
      }
    },
    [],
  );

  const visualFilter = connected
    ? MOOD_FILTERS[mood]
    : "grayscale saturate-[0.08] brightness-[1.03] contrast-[0.9]";
  const copy = ORB_COPY[language];
  const showMotionError = showcase && status === "error";
  const travelling =
    transitionProgress > 0 && (mode === "hero" || showcase) && !showMotionError;
  // Finish the move before the next question appears. The glass itself
  // continues to morph for the full transition, including in the motion lab.
  const progress = Math.min(
    1,
    transitionProgress / (showcase ? 1 : WORLD_TRANSITION_SWAP_PROGRESS),
  );
  const travel = progress * progress * (3 - 2 * progress);

  return (
    <div
      className={`masil-orb-stage pointer-events-none left-1/2 -translate-x-1/2 ${
        showcase ? "relative order-1 shrink-0" : "absolute"
      } ${travelling ? "z-[100]" : "z-20"} ${
        mode === "prompt" ? "opacity-95" : "opacity-100"
      }`}
      style={travelling ? ({ "--orb-travel": travel } as CSSProperties) : undefined}
      data-target={travelling ? transitionTargetMode : undefined}
      data-testid="glass-orb-scene"
      hidden={suspended}
      data-mode={mode}
      data-form={form}
      data-reaction={reaction?.kind ?? "none"}
      data-presence={presence}
      data-connected={connected}
      data-calligraphy-writing={calligraphyWriting}
      data-showcase={showcase}
    >
      {showMotionError ? (
        <p role="status" className="masil-balance absolute inset-0 grid place-items-center text-center text-base leading-6 text-muted-foreground">
          {copy.error}
        </p>
      ) : null}
      <div ref={reactionRef} className="masil-orb-reaction absolute inset-0">
        <div className="masil-orb-life absolute inset-0">
          <canvas
            ref={canvasRef}
            className={`masil-orb-canvas block h-full w-full touch-none transition-[filter,opacity,transform] duration-[1200ms,80ms,1200ms] ease-[cubic-bezier(.16,1,.3,1)] ${visualFilter} ${
              status === "ready" ? "opacity-100" : "opacity-0"
            } ${calligraphyWriting ? "scale-[1.12]" : presence === "receiving" || presence === "listening" ? "scale-[1.025]" : "scale-100"}`}
            aria-label={connected ? copy.connectedLabel : copy.waitingLabel}
          />

          {status === "ready" ? (
            <div className="absolute inset-0 grid place-items-center">
              <span className="sr-only" role="status">
                {connected
                  ? PRESENCE_LABELS[language][presence]
                  : copy.waitingStatus}
              </span>
            </div>
          ) : null}

          {status === "loading" ? (
            <p
              className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm tracking-[-0.01em] text-muted-foreground"
              role="status"
            >
              {copy.loading}
            </p>
          ) : null}

          {status === "error" && !showcase ? (
            <div role="status" className="absolute inset-0 grid place-items-center">
              <span
                aria-hidden="true"
                className={`size-[54%] rounded-full bg-[radial-gradient(circle_at_32%_22%,#f9dfd2,#cb8063_47%,#934832)] ${visualFilter}`}
              />
              <span className="sr-only">{copy.error}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
