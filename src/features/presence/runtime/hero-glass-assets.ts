import type { Gpu } from "vgpu";

import {
  createHeroGlassAssets,
  type HeroGlassAssets,
} from "./hero-glass-assets-core";
export type { HeroGlassAssets } from "./hero-glass-assets-core";

/** Read pixels from the preloaded studio image for the GPU cubemap. */
export async function loadHeroGlassAssets(
  gpu: Gpu,
  environment: Promise<HTMLImageElement>,
  signal?: AbortSignal,
): Promise<HeroGlassAssets> {
  const image = await environment;
  signal?.throwIfAborted();
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = createPixelCanvas(width, height);
  const context = canvas.getContext("2d", {
    willReadFrequently: true,
  }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new Error("Could not decode the hero cubemap atlas.");
  context.drawImage(image, 0, 0);
  return createHeroGlassAssets(gpu, {
    width,
    height,
    data: context.getImageData(0, 0, width, height).data,
  });
}

function createPixelCanvas(
  width: number,
  height: number
): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined")
    return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
