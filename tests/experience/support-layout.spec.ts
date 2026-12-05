import { expect, test } from "@playwright/test";

import {
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

// The orb keeps its layout box without a WebGPU adapter. Exercise that path
// consistently on hosted runners that may expose a partial software adapter.
test.use({
  launchOptions: {
    channel: "chromium",
    args: ["--disable-gpu", "--disable-software-rasterizer"],
  },
});

test("support cards stay clear of the orb and preserve the activity across viewport changes", async ({
  page,
}) => {
  page.on("pageerror", (error) => console.error(error.message));
  const phone = { width: 390, height: 844 };
  await page.setViewportSize(phone);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  await executeBrowserTool(page, "masil_move_janggi_piece", {
    action: "pass",
    actor: "person",
    personConfirmed: true,
  });

  const orb = page.getByTestId("glass-orb-scene");
  await expect(orb).toBeVisible();
  await executeBrowserTool(page, "masil_open_support_note", {
    personExplicitlyAsked: true,
    summary: "반찬 배달이 멈췄어요.",
    desiredOutcome: "전화로 확인하고 싶어요.",
  });
  await expect(page.getByTestId("support-private")).toBeVisible();
  await expect(orb).toBeHidden();
  await page.getByTestId("prepare-review").click();
  const review = page.getByTestId("support-review");
  await expect(review).toBeVisible();
  await expect(orb).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(orb).toBeVisible();
  const orbBottom = await orb.evaluate((el) => el.getBoundingClientRect().bottom);
  const reviewTop = await review.evaluate((el) => el.getBoundingClientRect().top);
  expect(reviewTop).toBeGreaterThan(orbBottom);
  await expect(review).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(orb).toBeHidden();
  await page.setViewportSize(phone);
  await review.getByRole("button", { name: "이 문장만 보여줘도 괜찮아요" }).click();
  await review
    .getByRole("button", { name: "로컬 담당자 작업 카드를 만들어 주세요" })
    .click();
  await page.getByTestId("create-handoff").click();
  await expect(page.getByTestId("support-handoff")).toBeVisible();
  await expect(orb).toBeHidden();

  await page.getByTestId("return-to-activity").click();
  await expect(orb).toBeVisible();
  await expect(page.getByTestId("janggi-vgpu-board")).toHaveAttribute(
    "data-janggi-turn",
    "han",
  );
});
