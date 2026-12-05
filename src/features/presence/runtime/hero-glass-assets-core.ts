import type { Gpu } from "vgpu";
import type { Texture } from "vgpu/core";
import { cubeView } from "vgpu/core";

const CUBEMAP_COLUMNS = 3;
const CUBEMAP_ROWS = 2;

export interface HeroGlassAssets {
  readonly environment: Texture;
  readonly environmentView: GPUTextureView;
  dispose(): void;
}

export interface RgbaAtlas {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}

/** Upload the studio environment used for the Orb's reflections. */
export function createHeroGlassAssets(
  gpu: Gpu,
  atlas: RgbaAtlas
): HeroGlassAssets {
  const faceSize = atlas.height / CUBEMAP_ROWS;
  const mipLevelCount = Math.floor(Math.log2(faceSize)) + 1;
  let expectedWidth = 0;
  for (let level = 0; level < mipLevelCount; level++)
    expectedWidth += CUBEMAP_COLUMNS * Math.max(1, faceSize >> level);
  if (
    !Number.isInteger(faceSize) ||
    2 ** (mipLevelCount - 1) !== faceSize ||
    atlas.width !== expectedWidth ||
    atlas.data.byteLength !== atlas.width * atlas.height * 4
  ) {
    throw new Error(
      "Hero cubemap atlas must contain a packed spherical mip chain."
    );
  }
  const environment = gpu.device.createTexture({
    size: [faceSize, faceSize, 6],
    format: "rgba8unorm-srgb",
    usage: ["texture_binding", "copy_dst"],
    mipLevelCount,
    label: "homepage-light-glass-studio-cubemap",
  });
  try {
    uploadPackedCubemapMipAtlas(
      gpu,
      environment,
      atlas,
      faceSize,
      mipLevelCount
    );
    return {
      environment,
      environmentView: cubeView(environment, {
        compat: true,
        label: "homepage-light-glass-studio-cubemap-array-view",
      }),
      dispose: () => environment.destroy(),
    };
  } catch (error) {
    environment.destroy();
    throw error;
  }
}

function uploadPackedCubemapMipAtlas(
  gpu: Gpu,
  environment: Texture,
  atlas: RgbaAtlas,
  faceSize: number,
  mipLevelCount: number
): void {
  let levelOffsetX = 0;
  for (let mipLevel = 0; mipLevel < mipLevelCount; mipLevel++) {
    const mipSize = Math.max(1, faceSize >> mipLevel);
    for (let face = 0; face < 6; face++) {
      const tileX = levelOffsetX + (face % CUBEMAP_COLUMNS) * mipSize;
      const tileY = Math.floor(face / CUBEMAP_COLUMNS) * mipSize;
      uploadCubemapMip(
        gpu,
        environment,
        atlas,
        tileX,
        tileY,
        face,
        mipLevel,
        mipSize
      );
    }
    levelOffsetX += CUBEMAP_COLUMNS * mipSize;
  }
}

function uploadCubemapMip(
  gpu: Gpu,
  environment: Texture,
  atlas: RgbaAtlas,
  tileX: number,
  tileY: number,
  face: number,
  mipLevel: number,
  size: number
): void {
  const sourceBytesPerRow = size * 4;
  const bytesPerRow = Math.ceil(sourceBytesPerRow / 256) * 256;
  const upload = new Uint8Array(bytesPerRow * size);
  for (let row = 0; row < size; row++) {
    const sourceStart = ((tileY + row) * atlas.width + tileX) * 4;
    upload.set(
      atlas.data.subarray(sourceStart, sourceStart + sourceBytesPerRow),
      row * bytesPerRow
    );
  }
  gpu.gpu.queue.writeTexture(
    { texture: environment.gpu, mipLevel, origin: [0, 0, face] },
    upload,
    { bytesPerRow, rowsPerImage: size },
    [size, size, 1]
  );
}
