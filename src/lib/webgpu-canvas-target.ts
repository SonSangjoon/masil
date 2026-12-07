import { target, type Gpu, type Surface } from "vgpu";

/** Resolve the four samples directly into the canvas at the end of the scene pass. */
export function createMultisampledCanvasTarget(
  gpu: Gpu,
  canvas: Surface,
  label: string,
) {
  const scene = target(gpu, {
    size: canvas.size,
    format: canvas.format,
    depth: true,
    msaa: 4,
    label,
  });
  const describePass = scene.renderPassDescriptor.bind(scene);
  // Keep vGPU's pipeline, depth attachment, resize and lifetime management.
  // Substitute the swap-chain view for the single offscreen resolve destination.
  scene.renderPassDescriptor = (options) => {
    const descriptor = describePass(options);
    const [attachment] = Array.from(descriptor.colorAttachments);
    if (!attachment) {
      throw new Error("The multisampled scene needs a color attachment.");
    }
    return {
      ...descriptor,
      colorAttachments: [
        {
          ...attachment,
          resolveTarget: canvas.context.getCurrentTexture().createView(),
        },
      ],
    };
  };
  return scene;
}
