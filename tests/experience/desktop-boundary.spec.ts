import { expect, test } from "@playwright/test";

import {
  executeBrowserTool,
  installWebMcpTestHost,
  registeredBrowserTools,
  waitForRegisteredTools,
} from "../webmcp/host";

const minimum = { width: 1024, height: 600 };

test("the initial desktop content paints without the application scripts", async ({
  page,
}) => {
  await page.setViewportSize(minimum);
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, (route) =>
    route.abort(),
  );
  await page.goto("/");
  const initial = page.locator("[data-desktop-initial]");
  await expect(initial.locator("h1")).toBeVisible();
  await expect(initial).toHaveAttribute("inert", "");

  await page.setViewportSize({ ...minimum, width: 1023 });
  await expect(initial).toBeHidden();
});

test("opening an activity in a hidden tab does not wait for an animation frame", async ({
  page,
}) => {
  await page.setViewportSize(minimum);
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true });
    window.requestAnimationFrame = () => 0;
  });

  const result = await executeBrowserTool(page, "masil_open_activity", {
    activity: "janggi",
  });
  expect(result.structuredContent).toMatchObject({
    activity: "janggi",
    stage: "activity",
  });
});

test("the home question clears the animated orb on short desktop windows", async ({
  page,
}) => {
  await page.setViewportSize(minimum);
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  const prompt = page.getByTestId("agent-prompt-fragment");
  for (const language of ["한국어", "English"]) {
    await page.getByLabel(language, { exact: true }).click();
    for (const size of [minimum, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size);
      await expect(prompt).toBeInViewport({ ratio: 1 });
      // Include the drift and scale of the canvas, not just its wrapper.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const orb = document
              .querySelector(".masil-orb-canvas")!
              .getBoundingClientRect();
            const copy = document
              .querySelector(".masil-home-copy")!
              .getBoundingClientRect();
            return copy.top - orb.bottom;
          }),
        )
        .toBeGreaterThanOrEqual(32);
    }
  }
});

test("each viewport limit gates startup and resizing preserves the WebMCP session", async ({
  page,
}) => {
  await installWebMcpTestHost(page);
  await page.setViewportSize({ width: 1023, height: 600 });
  await page.goto("/");
  const notice = page.getByTestId("desktop-notice");
  await expect(notice).toContainText("1023 × 600 px");
  await expect(page.getByTestId("masil-flow-demo")).toHaveCount(0);
  expect(await registeredBrowserTools(page)).toHaveLength(0);

  await page.setViewportSize(minimum);
  await expect(notice).toHaveCount(0);
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_set_language", { language: "en" });
  await executeBrowserTool(page, "masil_set_webmcp_panel", {
    open: true,
    tab: "tools",
  });
  const tab = page.getByTestId("webmcp-tab-tools");
  await tab.focus();
  const state = async () =>
    (await executeBrowserTool(page, "masil_get_session_state"))
      .structuredContent;
  const before = await state();

  await page.setViewportSize({ width: 1024, height: 599 });
  await expect(notice).toContainText("taller");
  await page.keyboard.press("Escape");
  await expect(notice).toBeVisible();
  await expect(
    executeBrowserTool(page, "masil_go_home", { personConfirmed: true }),
  ).rejects.toThrow("DESKTOP_REQUIRED");
  expect(await state()).toEqual(before);
  await page.setViewportSize(minimum);
  await expect(notice).toHaveCount(0);
  await expect(tab).toBeFocused();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  expect(await registeredBrowserTools(page)).toHaveLength(20);
  await executeBrowserTool(page, "masil_set_language", { language: "ko" });
  await page.setViewportSize({ width: 1023, height: 599 });
  await expect(notice).toContainText("창을 조금 더 크게");
});

for (const [device, agent, platform] of [
  ["Android tablet", "Mozilla/5.0 (Linux; Android 14)", "Linux armv8l"],
  ["iPhone", "Mozilla/5.0 (iPhone) Mobile Safari", "iPhone"],
  [
    "iPad in desktop mode",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
    "MacIntel",
  ],
  ["touch laptop", "Mozilla/5.0 (Windows NT 10.0)", "Win32"],
]) {
  test(`identifies ${device} even with a desktop-sized viewport`, async ({
    page,
  }) => {
    await page.addInitScript(
      ({ agent, platform }) => {
        Object.defineProperties(navigator, {
          userAgent: { value: agent },
          platform: { value: platform },
          maxTouchPoints: { value: 5 },
        });
        localStorage.setItem("masil.language", "ko");
      },
      { agent, platform },
    );
    await page.setViewportSize({ width: 1366, height: 1024 });
    await page.goto("/");
    if (device === "touch laptop") {
      await expect(page.getByTestId("masil-flow-demo")).toBeVisible();
    } else {
      await expect(page.getByTestId("desktop-notice")).toContainText(
        "컴퓨터에서 이용",
      );
      await expect(page.getByTestId("masil-flow-demo")).toHaveCount(0);
    }
  });
}
