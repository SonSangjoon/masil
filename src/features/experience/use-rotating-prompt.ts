import { createContext, useContext, useEffect, useState } from "react";

export const AutomaticMotionPaused = createContext(false);

// Keep the current example legible when motion is paused, the window is
// unsupported or the tab is hidden. Resume from the same example.
export function useRotatingPromptIndex(
  count: number,
  interval: number,
  active = true,
) {
  const paused = useContext(AutomaticMotionPaused);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!active || paused || count < 2) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    function update() {
      window.clearInterval(timer);
      if (!preference.matches && !document.hidden) {
        timer = window.setInterval(
          () => setIndex((i) => (i + 1) % count),
          interval,
        );
      }
    }
    update();
    preference.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      preference.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      window.clearInterval(timer);
    };
  }, [active, paused, count, interval]);

  return index % count;
}
