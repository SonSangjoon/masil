"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";

type HeroDestination = "calligraphy" | "janggi" | null;

const WORLD_TRANSITION_DURATION_MS = 400;
export const WORLD_TRANSITION_SWAP_PROGRESS = 0.59;

export interface MasilWorldTransitionHandle {
  play(destination: HeroDestination, onReveal: () => void): Promise<boolean>;
  cancel(): void;
}

type Motion = {
  progress: number;
  destination: HeroDestination;
};
const REST: Motion = { progress: 0, destination: null };

// Only the Orb consumes per-frame progress. The rest of the experience
// updates once at reveal, when the activity can already accept input.
export const MasilWorldTransition = forwardRef<
  MasilWorldTransitionHandle,
  { children: (motion: Motion) => ReactNode; motionPaused: boolean }
>(function MasilWorldTransition({ children, motionPaused }, forwardedRef) {
  const paused = useRef(motionPaused);
  useEffect(() => {
    paused.current = motionPaused;
  }, [motionPaused]);
  const [motion, setMotion] = useState(REST);
  const cancelFrame = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelFrame.current?.(), []);

  const cancel = useCallback(() => {
    cancelFrame.current?.();
    cancelFrame.current = null;
    setMotion(REST);
  }, []);

  const play = useCallback(
    (destination: HeroDestination, onReveal: () => void) => {
      cancel();
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );
      const skipMotion = () =>
        paused.current || reducedMotion.matches || document.hidden;
      if (destination === null || skipMotion()) {
        onReveal();
        return Promise.resolve(true);
      }
      const startedAt = performance.now();

      return new Promise<boolean>((resolve) => {
        let revealed = false;
        let frame = 0;
        cancelFrame.current = () => {
          cancelAnimationFrame(frame);
          document.removeEventListener("visibilitychange", finishWhenHidden);
          if (!revealed) resolve(false);
        };

        const animate = (time: number) => {
          const progress = skipMotion()
              ? 1
              : Math.min(
                  1,
                  Math.max(
                    0,
                    (time - startedAt) / WORLD_TRANSITION_DURATION_MS,
                  ),
                );
          if (!revealed && progress >= WORLD_TRANSITION_SWAP_PROGRESS) {
            revealed = true;
            onReveal();
            resolve(true);
          }

          if (progress < 1) {
            setMotion({ progress, destination });
            frame = requestAnimationFrame(animate);
          } else {
            document.removeEventListener("visibilitychange", finishWhenHidden);
            setMotion(REST);
            cancelFrame.current = null;
          }
        };

        function finishWhenHidden() {
          if (!document.hidden) return;
          cancelAnimationFrame(frame);
          animate(performance.now());
        }
        document.addEventListener("visibilitychange", finishWhenHidden);
        frame = requestAnimationFrame(animate);
      });
    },
    [cancel],
  );

  useImperativeHandle(forwardedRef, () => ({ play, cancel }), [cancel, play]);

  return children(motion);
});
