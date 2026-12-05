import { expect, test } from "@playwright/test";
import {
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

test.use({ viewport: { width: 1024, height: 600 } });

test("connection help appears while WebMCP is still discovering a late host", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("home-connection-guide")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool() {} },
    });
  });
  await expect(page.getByTestId("masil-flow-demo")).toHaveAttribute(
    "data-webmcp-registration-status",
    "connected",
  );
  await expect(page.getByTestId("home-connection-guide")).toHaveCount(0);
});

test("examples pause from the keyboard or the system motion preference", async ({
  page,
}) => {
  await installWebMcpTestHost(page);
  await page.clock.install();
  await page.goto("/");
  await waitForRegisteredTools(page);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.getByRole("button", { name: "English" }).press("Enter");
  const pause = page.getByRole("button", { name: "Pause automatic motion" });
  await expect(page.getByRole("button", { name: "English" })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "What would you like to do together?",
  );
  const tip = page.getByTestId("agent-prompt-fragment");
  await pause.press("Space");
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  const first = await tip.innerText();
  await page.clock.fastForward(3000);
  await expect(tip).toHaveText(first);
  await pause.press("Enter");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await page.clock.fastForward(3000);
  await expect(tip).not.toHaveText(first);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(pause).toBeHidden();
  await page.clock.runFor(50);
  const stopped = await tip.innerText();
  await page.clock.fastForward(3000);
  await expect(tip).toHaveText(stopped);
});

test("keyboard selection, cancellation and support return keep Janggi focus @webgpu", async ({
  page,
}) => {
  await installWebMcpTestHost(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  const king = page.getByTestId("janggi-piece-cho-king");
  await expect(king).toHaveAccessibleName(/8행 4열/);
  await executeBrowserTool(page, "masil_set_language", { language: "en" });
  await expect(king).toHaveAccessibleName(/row 8, column 4/);
  await king.press("Enter");
  const destination = page
    .locator('[data-testid^="janggi-destination-"]')
    .first();
  await expect(destination).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(king).toBeFocused();
  await expect(king).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(destination).toBeFocused();
  await executeBrowserTool(page, "masil_open_support_note", {
    personExplicitlyAsked: true,
  });
  await expect(page.getByTestId("support-private")).toBeFocused();
  await executeBrowserTool(page, "masil_return_to_activity");
  await expect(destination).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("janggi-vgpu-board")).toHaveAttribute(
    "data-janggi-turn",
    "han",
  );
});
