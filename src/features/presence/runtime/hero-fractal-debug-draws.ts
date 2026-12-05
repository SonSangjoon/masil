import type { Draw, GeometryBufferOptions, Gpu, Surface } from "vgpu";
import { draw, geometry } from "vgpu";
import { sphere } from "vgpu/scene";

import heroDebugAxesWgsl from "./hero-debug-axes.wgsl";
import heroFractalWireframeWgsl from "./hero-fractal-wireframe.wgsl";
import heroGlassEnvironmentDebugWgsl from "./hero-glass-environment-debug.wgsl";
import {
  HERO_FRACTAL_MESH_URL,
  HERO_GLASS_MESH_URL,
} from "./hero-glass-asset-urls";

const MESH_HEADER_SIZE = 40;
import heroGlassWireframeWgsl from "./hero-glass-wireframe.wgsl";

export interface HeroFractalDebugDraws {
  readonly glassMesh: ReturnType<typeof decodeMesh>;
  readonly fractalMesh: ReturnType<typeof decodeMesh>;
  readonly glassWireframe: Draw;
  readonly fractalWireframe: Draw;
  readonly environmentSphere: Draw;
  readonly worldAxes: Draw;
  readonly cameraTargetAxes: Draw;
}

export async function createHeroFractalDebugDraws(
  gpu: Gpu,
  canvasSurface: Surface,
  signal: AbortSignal,
): Promise<HeroFractalDebugDraws> {
  // The live Orb uses a procedural icosphere. Only the debug overlays
  // need the tetrahedron meshes and their deduplicated triangle edges.
  const loadMesh = async (url: string) => {
    const response = await fetch(url, { signal });
    if (!response.ok)
      throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
    return response.arrayBuffer();
  };
  const [glass, fractal] = await Promise.all([
    loadMesh(HERO_GLASS_MESH_URL),
    loadMesh(HERO_FRACTAL_MESH_URL),
  ]);
  signal.throwIfAborted();
  const glassMesh = decodeMesh(gpu, glass, "glass-pyramid");
  const fractalMesh = decodeMesh(gpu, fractal, "fractal-pyramid-face-l7");
  const environmentSphereGeometry = geometry(
    gpu,
    sphere({
      radius: 0.82,
      widthSegments: 48,
      heightSegments: 24,
    }),
  );
  const debugAxesGeometry = createDebugAxesGeometry(gpu);
  const draws = {
    glassMesh,
    fractalMesh,
    glassWireframe: draw(gpu, {
      shader: heroGlassWireframeWgsl,
      geometry: glassMesh.wireframeGeometry,
      cull: "none",
      depth: false,
      blend: "premultiplied",
      label: "homepage-light-glass-wireframe",
    }),
    fractalWireframe: draw(gpu, {
      shader: heroFractalWireframeWgsl,
      geometry: fractalMesh.wireframeGeometry,
      instances: 4,
      cull: "none",
      depth: false,
      blend: "premultiplied",
      label: "homepage-light-fractal-mesh-wireframe",
    }),
    environmentSphere: draw(gpu, {
      shader: heroGlassEnvironmentDebugWgsl,
      geometry: environmentSphereGeometry,
      cull: "back",
      depth: false,
      label: "homepage-light-glass-environment-debug",
    }),
    worldAxes: draw(gpu, {
      shader: heroDebugAxesWgsl,
      geometry: debugAxesGeometry,
      cull: "none",
      depth: false,
      blend: "premultiplied",
      label: "homepage-light-world-axes-debug",
    }),
    cameraTargetAxes: draw(gpu, {
      shader: heroDebugAxesWgsl,
      geometry: debugAxesGeometry,
      cull: "none",
      depth: false,
      blend: "premultiplied",
      label: "homepage-light-camera-target-axes-debug",
    }),
  } satisfies HeroFractalDebugDraws;

  await Promise.all([
    draws.glassWireframe.compile({ colors: [canvasSurface.format] }),
    draws.fractalWireframe.compile({ colors: [canvasSurface.format] }),
    draws.environmentSphere.compile({ colors: [canvasSurface.format] }),
    draws.worldAxes.compile({ colors: [canvasSurface.format] }),
    draws.cameraTargetAxes.compile({ colors: [canvasSurface.format] }),
  ]);

  return draws;
}

function createDebugAxesGeometry(gpu: Gpu) {
  const vertices: number[] = [];
  const corners = [
    [0, -1],
    [0, 1],
    [1, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ] as const;
  const axes = [
    { end: [1, 0, 0], color: [1, 0.08, 0.05] },
    { end: [0, 1, 0], color: [0.1, 0.78, 0.18] },
    { end: [0, 0, 1], color: [0.05, 0.36, 1] },
  ] as const;

  for (const axis of axes) {
    for (const corner of corners) {
      vertices.push(0, 0, 0, ...axis.end, ...axis.color, ...corner);
    }
  }

  return geometry(gpu, {
    label: "homepage-light-debug-axes",
    buffers: [
      {
        data: new Float32Array(vertices),
        stride: 44,
        attributes: {
          line_start: "float32x3",
          line_end: "float32x3",
          axis_color: "float32x3",
          corner: "float32x2",
        },
      },
    ],
  });
}

function decodeMesh(gpu: Gpu, buffer: ArrayBuffer, label: string) {
  if (buffer.byteLength < MESH_HEADER_SIZE)
    throw new Error("Hero glass mesh header is truncated.");
  const view = new DataView(buffer);
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const hasSphereTarget = magic === "HGP2";
  if (magic !== "HGP1" && !hasSphereTarget)
    throw new Error("Unsupported hero glass mesh format.");
  const vertexCount = view.getUint32(4, true);
  const indexCount = view.getUint32(8, true);
  const vertexStride = view.getUint32(12, true);
  const expectedStride = hasSphereTarget ? 24 : 16;
  if (vertexStride !== expectedStride || vertexCount <= 0 || indexCount <= 0)
    throw new Error("Hero glass mesh layout is invalid.");
  const meshMin = [
    view.getFloat32(16, true),
    view.getFloat32(20, true),
    view.getFloat32(24, true),
  ] as const;
  const meshMax = [
    view.getFloat32(28, true),
    view.getFloat32(32, true),
    view.getFloat32(36, true),
  ] as const;
  const vertexByteLength = vertexCount * vertexStride;
  const indexOffset = MESH_HEADER_SIZE + vertexByteLength;
  const expectedLength = indexOffset + indexCount * 2;
  if (expectedLength !== buffer.byteLength)
    throw new Error("Hero glass mesh payload length is invalid.");
  const vertexData = new Uint8Array(buffer, MESH_HEADER_SIZE, vertexByteLength);
  const indices = new Uint16Array(buffer, indexOffset, indexCount);
  const wireframeIndices = triangleEdges(indices);
  const buffers: GeometryBufferOptions[] = [
    {
      data: vertexData,
      stride: vertexStride,
      attributes: hasSphereTarget
        ? {
            packed_position: "unorm16x4",
            packed_normal: "snorm16x4",
            packed_sphere: "snorm16x4",
          }
        : { packed_position: "unorm16x4", packed_normal: "snorm16x4" },
    },
  ];
  return {
    meshMin,
    meshMax,
    wireframeGeometry: geometry(gpu, {
      label: `homepage-light-${label}-wireframe`,
      topology: "line-list",
      buffers,
      indices: wireframeIndices,
    }),
  };
}

function triangleEdges(indices: Uint16Array): Uint16Array {
  const edges = new Set<number>();
  const result: number[] = [];
  const append = (a: number, b: number) => {
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const key = start * 0x10000 + end;
    if (edges.has(key)) return;
    edges.add(key);
    result.push(start, end);
  };
  for (let triangle = 0; triangle < indices.length; triangle += 3) {
    append(indices[triangle]!, indices[triangle + 1]!);
    append(indices[triangle + 1]!, indices[triangle + 2]!);
    append(indices[triangle + 2]!, indices[triangle]!);
  }
  return new Uint16Array(result);
}
