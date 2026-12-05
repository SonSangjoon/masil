import { expect, test, type Locator } from "@playwright/test";

import {
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

test.use({ deviceScaleFactor: 2 });

async function countFrames(canvas: Locator) {
  // Count frames acquired for this canvas, independent of any other GPU work.
  const frames = await canvas.evaluateHandle((node) => {
    const context = (node as HTMLCanvasElement).getContext("webgpu")!;
    const original = context.getCurrentTexture.bind(context);
    const counter = { count: 0 };
    context.getCurrentTexture = () => {
      counter.count++;
      return original();
    };
    return counter;
  });
  const count = () => frames.evaluate((counter) => counter.count);
  const overEightFrames = () =>
    frames.evaluate(async (counter) => {
      const before = counter.count;
      for (let i = 0; i < 8; i++) {
        await new Promise(requestAnimationFrame);
      }
      return counter.count - before;
    });

  return { count, overEightFrames };
}

test("the Orb keeps full resolution and redraws on demand for reduced motion @webgpu", async ({
  page,
}) => {
  const orbRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/examples/glass-fractal/")) orbRequests.push(path);
  });

  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  const canvas = page.locator(".masil-orb-canvas");
  await expect(canvas).toHaveCSS("opacity", "1");
  expect(orbRequests).toEqual([
    "/examples/glass-fractal/studio-cubemap-prefiltered.png",
  ]);

  const { count, overEightFrames } = await countFrames(canvas);
  await expect.poll(overEightFrames).toBeGreaterThan(0);
  await executeBrowserTool(page, "masil_set_language", { language: "ko" });
  const pause = page.getByRole("button", { name: "자동 움직임 멈추기" });
  await pause.press("Space");
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  await expect.poll(overEightFrames).toBe(0);
  await pause.press("Enter");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect.poll(overEightFrames).toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(overEightFrames).toBe(0);
  const before = await count();
  await executeBrowserTool(page, "masil_project_agent_presence", {
    phase: "listening",
  });
  await expect.poll(count).toBeGreaterThan(before);
  await expect.poll(overEightFrames).toBe(0);

  await page.setViewportSize({ width: 1024, height: 600 });
  await expect
    .poll(() =>
      canvas.evaluate((node) => {
        const surface = node as HTMLCanvasElement;
        return (
          surface.width === surface.clientWidth * 2 &&
          surface.height === surface.clientHeight * 2
        );
      }),
    )
    .toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(overEightFrames).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1023, height: 600 });
  await expect(canvas).toBeHidden();
  await expect.poll(overEightFrames).toBe(0);
  await page.setViewportSize({ width: 1024, height: 600 });
  await expect(canvas).toBeVisible();
  await expect.poll(overEightFrames).toBeGreaterThan(0);

  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  await executeBrowserTool(page, "masil_open_support_note", {
    personExplicitlyAsked: true,
  });
  await expect(canvas).toBeHidden();
  await expect.poll(overEightFrames).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(canvas).toBeVisible();
  await expect.poll(overEightFrames).toBeGreaterThan(0);
});

test("Janggi sleeps at rest and confirms consecutive reduced-motion moves @webgpu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  const canvas = page.getByTestId("janggi-vgpu-board").locator("canvas");
  await expect(canvas).toHaveCSS("opacity", "1");
  const { count, overEightFrames } = await countFrames(canvas);
  await expect.poll(overEightFrames).toBe(0);

  const personMove = {
    actor: "person",
    pieceId: "cho-king",
    toRow: 7,
    toCol: 5,
    personConfirmed: true,
  };
  await executeBrowserTool(page, "masil_move_janggi_piece", {
    action: "preview",
    ...personMove,
  });
  await expect.poll(overEightFrames).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(overEightFrames).toBe(0);

  for (const move of [
    personMove,
    { actor: "agent", pieceId: "han-king", toRow: 2, toCol: 5 },
  ]) {
    const before = await count();
    const result = await executeBrowserTool(page, "masil_move_janggi_piece", {
      action: "move",
      ...move,
    });
    expect(result.structuredContent?.animation).toBe("completed");
    expect(await count()).toBeGreaterThan(before);
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(overEightFrames).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).width / node.clientWidth))
    .toBe(2);
  await expect.poll(overEightFrames).toBe(0);
});
