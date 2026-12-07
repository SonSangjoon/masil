import { MasilExperience } from "@/features/experience/components/masil-experience";
import {
  MIN_DESKTOP_HEIGHT,
  MIN_DESKTOP_WIDTH,
} from "@/features/experience/desktop-support";
import { HERO_ENVIRONMENT_URL } from "@/features/presence/runtime/hero-glass-asset-urls";

export default function Home() {
  return (
    <>
      <link
        rel="preload"
        as="image"
        href={HERO_ENVIRONMENT_URL}
        fetchPriority="low"
        media={`(min-width: ${MIN_DESKTOP_WIDTH}px) and (min-height: ${MIN_DESKTOP_HEIGHT}px) and (any-hover: hover)`}
      />
      <MasilExperience />
    </>
  );
}
