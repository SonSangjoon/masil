import { expect, test, type Page } from "@playwright/test";

import {
  createReferenceDataUrl,
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

const minimum = { width: 1024, height: 600 };

test.use({ viewport: minimum });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_set_language", { language: "en" });
});

async function placeReference(page: Page, caption?: string) {
  await executeBrowserTool(page, "masil_set_calligraphy_reference", {
    character: "春",
    referenceImageUrl: await createReferenceDataUrl(page, "valid"),
    caption,
  });
  await expect(page.getByTestId("calligraphy-reference")).toBeVisible();
}

test("the full reference, writing controls and long prompts fit on desktop", async ({
  page,
}) => {
  const question = "가족에게 어떤 마음을 전하고 싶으신가요? ".repeat(8).trim();
  const opening = executeBrowserTool(page, "masil_open_activity", {
    activity: "calligraphy",
    question,
  });
  const prompt = page.getByText(question, { exact: true });
  const style = page.getByTestId("calligraphy-prompt-style");
  const orb = page.getByTestId("glass-orb-scene");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(style).toHaveText("with soft flowing strokes", {
    timeout: 15_000,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(prompt).toBeInViewport({ ratio: 1 });
  await expect(style).toBeInViewport({ ratio: 1 });
  expect(
    await style.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  expect(
    await prompt.evaluate((el) => el.getBoundingClientRect().top),
  ).toBeGreaterThan(
    await orb.evaluate((el) => el.getBoundingClientRect().bottom),
  );

  const caption = "붓을 천천히 움직이며 한 획씩 따라 써 보세요. "
    .repeat(7)
    .slice(0, 180)
    .trim();
  await placeReference(page, caption);
  await opening;
  const image = page.getByTestId("calligraphy-reference");
  const note = page.getByRole("status", { name: caption });
  const start = page.getByRole("button", {
    name: "Write in the air with your hand",
  });
  await image.evaluate((el) => (el as HTMLImageElement).decode());
  await expect(image).toHaveCSS("object-fit", "contain");
  for (const size of [
    minimum,
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    await expect(page.getByTestId("stage-activity")).toHaveCSS(
      "height",
      `${size.height}px`,
    );
    // Intrinsic image height used to expand the grid row past the visible stage.
    const { bounds, stage } = await image.evaluate((el) => ({
      bounds: el.getBoundingClientRect().toJSON(),
      stage: el
        .closest('[data-testid="calligraphy-reference-stage"]')!
        .getBoundingClientRect()
        .toJSON(),
    }));
    expect(bounds.height).toBeCloseTo(stage.height);
    expect(bounds.width).toBeCloseTo(stage.width);
    await expect(image).toBeInViewport({ ratio: 1 });
    await expect(note).toBeInViewport({ ratio: 1 });
    expect(
      await note.evaluate((el) => el.getBoundingClientRect().top),
    ).toBeGreaterThanOrEqual(bounds.bottom);
    expect(
      await start.evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(bounds.top);
  }
});

test("the moving Orb clears both questions and the writing guide at double text size", async ({
  page,
}) => {
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const gaps = await page.evaluateHandle(() => {
    let minimum = Infinity;
    let frame: number;
    const sample = () => {
      const orb = document.querySelector(".masil-orb-canvas")!;
      const copy = document.querySelector(
        '.masil-copy-enter h1, [data-testid="calligraphy-reference-stage"]',
      );
      if (copy) {
        minimum = Math.min(
          minimum,
          copy.getBoundingClientRect().top - orb.getBoundingClientRect().bottom,
        );
      }
      frame = requestAnimationFrame(sample);
    };
    sample();
    return () => {
      cancelAnimationFrame(frame);
      return minimum;
    };
  });

  const opening = executeBrowserTool(page, "masil_open_activity", {
    activity: "calligraphy",
  });
  const orb = page.getByTestId("glass-orb-scene");
  await expect(orb).toHaveAttribute("data-mode", "calligraphy-choice");
  const caption = "Follow the guide one stroke at a time. ".repeat(4).trim();
  await placeReference(page, caption);
  await opening;
  const guide = page.getByTestId("calligraphy-reference-stage");
  await expect(guide).toBeInViewport({ ratio: 1 });
  const bounds = await guide.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(bounds.height).toBeGreaterThan(100);
  const note = page.getByRole("status", { name: caption });
  expect(await note.evaluate((el) => el.getBoundingClientRect().top))
    .toBeGreaterThan(bounds.bottom);
  await executeBrowserTool(page, "masil_go_home", { personConfirmed: true });
  await expect(orb).toHaveAttribute("data-mode", "hero");
  expect(await gaps.evaluate((stop) => stop())).toBeGreaterThanOrEqual(24);
});

test(
  "shrinking and restoring the window pauses the camera on the same canvas",
  {
    tag: "@webgpu",
  },
  async ({ page }) => {
    // Observe a synthetic track without depending on a physical camera.
    const track = await page.evaluateHandle(() => {
      const source = document.createElement("canvas");
      source.width = 960;
      source.height = 540;
      const stream = source.captureStream();
      source.getContext("2d")!.fillRect(0, 0, 960, 540);
      navigator.mediaDevices.getUserMedia = async () => stream;
      return stream.getVideoTracks()[0];
    });
    const opening = executeBrowserTool(page, "masil_open_activity", {
      activity: "calligraphy",
    });
    await expect(page.getByTestId("calligraphy-prompt-style")).toBeVisible();
    await placeReference(page);
    await opening;
    const canvas = await page
      .getByTestId("stage-activity")
      .locator("canvas")
      .elementHandle();
    await page
      .getByRole("button", { name: "Write in the air with your hand" })
      .click();
    await expect(
      page.getByText("Close your hand to write", { exact: false }),
    ).toBeVisible({ timeout: 20_000 });
    await page.setViewportSize({ width: 900, height: 500 });
    await expect(page.getByTestId("desktop-notice")).toBeVisible();
    expect(await track.evaluate((media) => media.enabled)).toBe(false);
    await page.setViewportSize(minimum);
    await expect(page.getByTestId("desktop-notice")).toBeHidden();
    expect(await track.evaluate((media) => media.enabled)).toBe(true);
    expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true);
    await page.getByRole("button", { name: "Turn camera off" }).click();
    await expect
      .poll(() => track.evaluate((media) => media.readyState))
      .toBe("ended");
  },
);
