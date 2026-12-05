export const MIN_DESKTOP_WIDTH = 1024;
export const MIN_DESKTOP_HEIGHT = 600;

export type DesktopRestriction =
  { reason: "device" } | { reason: "size"; width: number; height: number };

export function getDesktopRestriction(): DesktopRestriction | null {
  const hints = (
    navigator as Navigator & {
      userAgentData?: { mobile: boolean; platform: string };
    }
  ).userAgentData;
  // iPadOS can report a desktop Mac identity. Touch alone would also
  // exclude Windows laptops, so only use this signal on Mac hardware.
  if (
    hints?.mobile ||
    /Android|iOS/i.test(hints?.platform ?? "") ||
    /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\//i.test(
      navigator.userAgent,
    ) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  ) {
    return { reason: "device" };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  return width < MIN_DESKTOP_WIDTH || height < MIN_DESKTOP_HEIGHT
    ? { reason: "size", width, height }
    : null;
}
