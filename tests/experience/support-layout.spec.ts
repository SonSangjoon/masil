import { expect, type Locator, test } from "@playwright/test";

import {
  createReferenceDataUrl,
  executeBrowserTool,
  installWebMcpTestHost,
  waitForRegisteredTools,
} from "../webmcp/host";

const compact = { width: 1024, height: 600 };
const desktop = { width: 1280, height: 720 };
const small = { width: 844, height: 390 };
const referenceCode = "DEMO" + "ABC0123456".repeat(18);

// The orb keeps its layout box without a WebGPU adapter. Exercise that path
// consistently on hosted runners that may expose a partial software adapter.
test.use({
  viewport: compact,
  launchOptions: {
    channel: "chromium",
    args: ["--disable-gpu", "--disable-software-rasterizer"],
  },
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installWebMcpTestHost(page);
  await page.goto("/");
  await waitForRegisteredTools(page);
  await executeBrowserTool(page, "masil_set_language", { language: "ko" });
});

async function expectStepStart(panel: Locator) {
  await expect(panel).toBeFocused();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
  await expect(panel).toHaveJSProperty("scrollTop", 0);
}

async function expectTextFits(panel: Locator) {
  // Check the text itself too. An overflow-hidden card can clip its contents
  // without widening the panel's scrollable area.
  const overflow = await panel.evaluate((element) =>
    [element, ...element.querySelectorAll("p, textarea, button, button span")]
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.tagName),
  );
  expect(overflow).toEqual([]);
}

test("support steps show their headings and preserve edits, status and board across resizes", async ({
  page,
}) => {
  await executeBrowserTool(page, "masil_open_activity", { activity: "janggi" });
  await executeBrowserTool(page, "masil_move_janggi_piece", {
    action: "pass",
    actor: "person",
    personConfirmed: true,
  });

  const board = page.getByTestId("janggi-vgpu-board");
  const orb = page.getByTestId("glass-orb-scene");
  const notice = page.getByTestId("desktop-notice");
  await expect(board).toBeVisible();
  await executeBrowserTool(page, "masil_open_support_note", {
    personExplicitlyAsked: true,
    summary: "반찬 배달이 멈췄어요. " + referenceCode,
    desiredOutcome: "전화로 확인하고 싶어요.",
  });
  const note = page.getByTestId("support-private");
  await expectStepStart(note);
  await expectTextFits(note);
  await expect(board).toBeHidden();
  await expect(orb).toBeHidden();
  await page.getByTestId("prepare-review").click();

  const review = page.getByTestId("support-review");
  await expectStepStart(review);
  await page.setViewportSize(desktop);
  await expect(orb).toBeVisible();
  const orbBottom = await orb.locator("canvas").evaluate(
    (el) => el.getBoundingClientRect().bottom,
  );
  const reviewTop = await review.evaluate(
    (el) => el.getBoundingClientRect().top,
  );
  expect(reviewTop - orbBottom).toBeGreaterThanOrEqual(24);
  await expect(review).toBeInViewport({ ratio: 1 });

  const disclosure = review.getByRole("textbox");
  await disclosure.fill(referenceCode);
  await expectTextFits(review);
  await review
    .getByRole("button", { name: "이 문장만 보여줘도 괜찮아요" })
    .click();

  await page.setViewportSize(small);
  await expect(notice).toBeVisible();
  await page.setViewportSize(compact);
  await expect(notice).toBeHidden();
  await expect(disclosure).toHaveValue(referenceCode);
  await expect(page.getByTestId("create-handoff")).toBeDisabled();
  await review
    .getByRole("button", { name: "로컬 담당자 작업 카드를 만들어 주세요" })
    .click();
  await expect(page.getByTestId("create-handoff")).toBeInViewport({ ratio: 1 });
  await page.getByTestId("create-handoff").click();

  const handoff = page.getByTestId("support-handoff");
  await expectStepStart(handoff);
  await expectTextFits(handoff);
  await expect(handoff.getByText("담당자 확인 대기")).toBeInViewport();
  await handoff.getByRole("button", { name: "질문 1개 요청" }).click();
  await expect(
    handoff.getByRole("button", { name: "질문 1개 요청됨" }),
  ).toBeDisabled();
  await page.getByTestId("provider-accept").click();
  await expect(handoff.getByRole("status")).toBeInViewport({ ratio: 1 });
  const result = await executeBrowserTool(page, "masil_get_handoff_status");
  expect(result.structuredContent?.handoff).toMatchObject({
    status: "accepted",
  });

  await page.setViewportSize(small);
  await expect(notice).toBeVisible();
  await page.setViewportSize(desktop);
  await expect(handoff.getByText(referenceCode, { exact: true })).toBeVisible();
  await expect(
    handoff.getByText("첫 전화 수락", { exact: true }),
  ).toBeVisible();
  const restored = await executeBrowserTool(page, "masil_get_handoff_status");
  expect(restored.structuredContent?.handoff).toEqual(
    result.structuredContent?.handoff,
  );

  await page.getByTestId("return-to-activity").click();
  await expect(board).toBeVisible();
  await expect(board).toHaveAttribute("data-janggi-turn", "han");
});

test("calligraphy controls stay out of keyboard navigation during support", async ({
  page,
}) => {
  const referenceImageUrl = await createReferenceDataUrl(page, "valid");
  const opening = executeBrowserTool(page, "masil_open_activity", {
    activity: "calligraphy",
    question: "어떤 글자를 써볼까요?",
  });
  await expect(
    page.getByText("어떤 글자를 써볼까요?", { exact: true }),
  ).toBeVisible();
  await executeBrowserTool(page, "masil_set_calligraphy_reference", {
    character: "福",
    referenceImageUrl,
  });
  await opening;

  const clear = page.getByLabel("서예 지우기");
  await expect(clear).toBeVisible();
  await executeBrowserTool(page, "masil_open_support_note", {
    personExplicitlyAsked: true,
  });
  const note = page.getByTestId("support-private");
  await expectStepStart(note);
  await expect(clear).toBeAttached();
  await expect(clear).toBeHidden();
  await page.keyboard.press("Shift+Tab");
  await expect(clear).not.toBeFocused();
  await expect(page.getByText("손으로 공중에 써보기")).not.toBeFocused();

  await note.getByRole("button", { name: "조금 더 이야기할게요" }).click();
  await expect(clear).toBeVisible();
  await expect(page.getByTestId("calligraphy-reference")).toHaveAttribute(
    "data-calligraphy-reference-text",
    "福",
  );
});
