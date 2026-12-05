import { expect, test, type Locator } from "@playwright/test";

import {
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

const sizes = [
  { width: 1024, height: 600 },
  { width: 1920, height: 600 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const box = (element: Locator) =>
  element.evaluate((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    return { left, top, right, bottom };
  });

test("a missing WebGPU adapter leaves one readable board error", async ({
  page,
}) => {
  await page.setViewportSize(sizes[0]);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  const board = page.getByTestId("janggi-vgpu-board");
  const orb = page.getByTestId("glass-orb-scene");
  for (const language of ["ko", "en"]) {
    await executeBrowserTool(page, "masil_set_language", { language });
    await expect(board.getByText(/WebGPU/)).toBeInViewport({ ratio: 1 });
    expect((await box(board.getByRole("heading"))).top).toBeGreaterThan(
      (await box(orb)).bottom,
    );
    await expect(page.locator("aside")).toHaveCount(0);
  }
});

test.describe("3D board", () => {
  test.use({ hasTouch: true });

  test("preview clears the Orb and taps select the intended grid point @webgpu", async ({
    page,
  }) => {
    await page.setViewportSize(sizes[0]);
    await installWebMcpTestHost(page);
    await page.goto("/");
    await waitForRegisteredTools(page);
    const orb = page.getByTestId("glass-orb-scene");
    await expect(orb.locator("canvas")).toHaveCSS("opacity", "1");
    for (const size of [...sizes].reverse()) {
      await page.setViewportSize(size);
      await expect
        .poll(
          async () =>
            (await box(page.locator(".masil-home-copy"))).top -
            (await box(orb.locator("canvas"))).bottom,
        )
        .toBeGreaterThanOrEqual(32);
    }
    await executeBrowserTool(page, "masil_open_activity", {
      activity: "janggi",
    });
    const board = page.getByTestId("janggi-vgpu-board");
    const king = page.getByTestId("janggi-piece-cho-king");
    const title = page.locator("aside h2");
    await expect(king).toBeVisible();
    await king.tap();
    const targets = board.locator('[data-testid^="janggi-destination-"]');
    await expect(targets).toHaveCount(6);

    // Wide but shallow boards used to have destination buttons wider than
    // a whole column. Check the face of every target, including adjacent ones.
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect
        .poll(() =>
          targets.evaluateAll((buttons) =>
            buttons.every((button) => {
              const r = button.getBoundingClientRect();
              return [-10, 0, 10].every((dx) =>
                button.contains(
                  document.elementFromPoint(
                    r.x + r.width / 2 + dx,
                    r.y + r.height / 2,
                  ),
                ),
              );
            }),
          ),
        )
        .toBe(true);
    }

    await executeBrowserTool(page, "masil_set_language", { language: "en" });
    await executeBrowserTool(page, "masil_move_janggi_piece", {
      action: "preview",
      actor: "person",
      pieceId: "cho-king",
      toRow: 7,
      toCol: 5,
    });
    await expect(board).toHaveAttribute("data-janggi-move-state", "suggested");
    for (const size of [...sizes].reverse()) {
      await page.setViewportSize(size);
      const canvas = await box(orb.locator("canvas"));
      expect(canvas.left).toBeGreaterThan((await box(board)).right);
      expect((await box(title)).top - canvas.bottom).toBeGreaterThanOrEqual(24);
      await expect(title).toBeInViewport({ ratio: 1 });
    }
    const wait = executeBrowserTool(page, "masil_wait_for_person_janggi_move");
    await expect(orb).toHaveAttribute("data-presence", "awaiting");
    await page.getByTestId("janggi-destination-7-5").tap();
    await expect(board).toHaveAttribute("data-janggi-last-piece", "cho-king");
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(board).toBeHidden();
    expect((await wait).structuredContent?.animation).toBe("completed");
    await page.setViewportSize(sizes[0]);
    await expect(board).toBeVisible();
    await expect(board).toHaveAttribute("data-janggi-last-to", "7,5");
    await expect(board).toHaveAttribute("data-janggi-turn", "han");
  });
});

test("the motion lab reserves space for the Orb, labels and controls", async ({
  page,
}) => {
  await page.setViewportSize(sizes[0]);
  await page.addInitScript(() => localStorage.setItem("masil.language", "en"));
  await page.goto("/orb-lab");
  await page.getByRole("button", { name: "Pause auto-play" }).click();
  const last = page.getByRole("button", { name: /Person capture/ });
  await last.click();
  const orb = page.getByTestId("glass-orb-scene");
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollHeight - innerHeight,
        ),
      )
      .toBeLessThanOrEqual(1);
    expect((await box(orb)).bottom).toBeLessThan(
      (await box(page.locator("section p").first())).top,
    );
  }
});
