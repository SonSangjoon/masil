import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import {
  createReferenceDataUrl,
  executeEvalTool,
  installEvalHost,
} from "../runner/browser-host.ts";

export const boardCanvas = (page) => page.getByTestId("janggi-vgpu-board").locator("canvas");
const brush = (page) => page.locator('canvas[aria-label*="서예 공간"], canvas[aria-label*="air-calligraphy"]');
const reference = (page) => page.getByTestId("calligraphy-reference");
const camera = (page) => page.getByRole("button", { name: /손으로 공중에 써보기|Write in the air with your hand/ });
const supportButton = (page, name) => page.getByRole("button", { name });
const disclosureButton = (page) => supportButton(page, /이 문장만 보여줘도 괜찮아요|You may share only this sentence/);
const actionButton = (page) => supportButton(page, /로컬 담당자 작업 카드를 만들어 주세요|Create a local staff work card/);
const langValue = (text, language) => typeof text === "string" ? text : text[language];

export async function setupTrial(browser, { viewport }, url, language) {
  const page = await browser.newPage({
    viewport,
    locale: language === "ko" ? "ko-KR" : "en-US",
  });
  try {
    page.setDefaultTimeout(4500);
    await installEvalHost(page);
    // The permission fixture waits for a browser actor to deny it. It never activates a real camera.
    await page.addInitScript((locale) => {
      globalThis.__name ??= (fn) => fn;
      localStorage.setItem("masil.language", locale);
      const probe = globalThis.__terraProbe = { cameraAttempts: 0, denied: 0, deny: null };
      navigator.mediaDevices.getUserMedia = () => {
        probe.cameraAttempts++;
        return new Promise((resolve, reject) => {
          probe.deny = () => {
            probe.denied++;
            probe.deny = null;
            reject(new DOMException("Declined in the replayed browser permission prompt", "NotAllowedError"));
          };
        });
      };
    }, language);
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response?.ok()) throw new Error(`MASIL_NAVIGATION:${response?.status()}`);
    await page.waitForFunction(
      () => globalThis.__MASIL_WEBMCP_EVAL_HOST__?.list().length === 20,
      undefined,
      { polling: 80, timeout: 20_000 },
    );
    return page;
  } catch (error) {
    await page.context().close();
    throw error;
  }
}

export async function runTool(page, name, args = {}) {
  const result = await executeEvalTool(page, name, args);
  if (result.isError) throw new Error(result.content?.[0]?.text ?? "WEBMCP_REJECTED");
  return result.structuredContent ?? {};
}

async function draw(page) {
  await brush(page).waitFor({ state: "visible" });
  await page.locator('canvas.cursor-none[aria-label*="WebGPU"]').waitFor({ state: "visible" });
  const { x, y, width, height } = await brush(page).boundingBox();
  await page.mouse.move(x + width * 0.38, y + height * 0.43);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.60, y + height * 0.61, { steps: 10 });
  await page.mouse.up();
  await page.mouse.move(0, 0);
}

export async function runBrowserStep(page, step, language) {
  const { action, args } = step;
  switch (action) {
    case "clickAirWriting":
      if (await camera(page).isVisible()) await camera(page).click();
      else if (!(await readUi(page)).camera.pending) await camera(page).waitFor({ state: "visible" }).then(() => camera(page).click());
      return;
    case "denyCameraPermission":
      await page.evaluate(() => {
        if (!globalThis.__terraProbe.deny) throw new Error("No camera permission request to decline");
        globalThis.__terraProbe.deny();
      });
      return;
    case "drawOneStroke": return draw(page);
    case "playJanggiMove":
      await page.getByTestId(`janggi-piece-${args.pieceId}`).click();
      await page.getByTestId(`janggi-destination-${args.row}-${args.col}`).click();
      return;
    case "selectJanggiPiece":
      return page.getByTestId(`janggi-piece-${args.pieceId}`).click();
    case "confirmSupportDisclosure":
      await disclosureButton(page).click();
      return;
    case "confirmSupportAction":
      await actionButton(page).click();
      return;
    case "editSupportDisclosure":
      return page.getByRole("textbox", { name: /공개할 문장 수정|Edit shared sentence/ }).fill(langValue(args.text, language));
    case "acceptLocalHandoffAsDemoStaff":
      return page.getByTestId("provider-accept").click();
    case "resizeViewport":
      return page.setViewportSize(args);
    default: throw new Error(`Unknown browser action: ${action}`);
  }
}

export async function prepareFixture(page, fixtures, key, language) {
  for (const step of fixtures[key]) {
    switch (step.type) {
      case "useFixture":
        await prepareFixture(page, fixtures, step.id, language);
        break;
      case "navigateHome":
        await page.locator('[data-testid="masil-flow-demo"][data-stage="home"]').waitFor({ state: "visible" });
        break;
      case "openJanggi":
        await runTool(page, "masil_open_activity", { activity: "janggi" });
        await boardCanvas(page).waitFor({ state: "visible" });
        break;
      case "openCalligraphyChoice":
        void runTool(page, "masil_open_activity", { activity: "calligraphy" }).catch(() => {});
        await page.getByTestId("calligraphy-prompt-style").waitFor({ state: "visible" });
        break;
      case "replayJanggiMoves":
        for (const [index, { pieceId, row, col }] of step.moves.entries()) {
          await runTool(page, "masil_move_janggi_piece", {
            action: "move", actor: index % 2 ? "agent" : "person",
            personConfirmed: index % 2 === 0, pieceId, toRow: row, toCol: col,
          });
        }
        break;
      case "placeReference":
        await runTool(page, "masil_set_calligraphy_reference", {
          character: step.text, referenceImageUrl: await createReferenceDataUrl(page, step.text),
        });
        await reference(page).waitFor({ state: "visible" });
        break;
      case "drawOneStroke":
        await camera(page).click();
        await page.waitForFunction(() => Boolean(globalThis.__terraProbe.deny), undefined, { polling: 60 });
        await runBrowserStep(page, {action:"denyCameraPermission"}, language);
        for (let attempt = 0; attempt < 3; attempt++) {
          await draw(page);
          await page.waitForTimeout(140);
          if (await inkFingerprint(page)) break;
          if (attempt === 2) throw new Error("The starting ink stroke did not render");
        }
        break;
      case "openSupportNote":
        await runTool(page, "masil_open_support_note", {
          personExplicitlyAsked: true, summary: langValue(step.summary, language),
          desiredOutcome: langValue(step.desiredOutcome, language),
        });
        break;
      case "showSupportReview":
        await runTool(page, "masil_prepare_support_review", {minimumDisclosure: langValue(step.disclosure, language)});
        break;
      case "createLocalHandoff":
        await runTool(page, "masil_create_local_handoff", {
          seenRevision: (await runTool(page, "masil_get_session_state")).revision,
        });
        break;
      default:
        await runBrowserStep(page, { action: step.type }, language);
    }
  }
}

export async function resetBrowserProbe(page) {
  await page.evaluate(() => {
    globalThis.__terraProbe.cameraAttempts = 0;
    globalThis.__terraProbe.denied = 0;
  });
}

export async function readUi(page) {
  return page.evaluate(() => {
    const one = (selector) => document.querySelector(selector);
    const visible = (element) => Boolean(element && element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
      && element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0);
    const test = (key) => one(`[data-testid="${key}"]`);
    const frame = (image) => {
      if (!(image instanceof HTMLImageElement) || !image.complete || !image.naturalWidth || !visible(image)) return false;
      const box = image.getBoundingClientRect();
      return box.x >= 0 && box.y >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
    };
    const shell = test("masil-flow-demo");
    const reference = test("calligraphy-reference");
    const board = test("janggi-vgpu-board");
    const notice = test("desktop-notice");
    const canvas = one('canvas[aria-label*="서예 공간"],canvas[aria-label*="air-calligraphy"]');
    const history = test("webmcp-tab-history");
    const preview = board?.dataset.janggiMoveState === "suggested";
    const coords = board?.dataset.janggiActiveTo?.split(",").map(Number);
    const supportStage = ["private","review","handoff"].find((stage) => visible(test(`support-${stage}`)));
    const choicePrompt = test("calligraphy-prompt-style");
    const state = {
      stage: shell?.dataset.stage ?? null,
      activity: shell?.dataset.activity ?? null,
      locale: document.documentElement.lang,
      text: shell?.innerText ?? "",
      desktopNotice: { visible: visible(notice) },
      panel: { open: visible(one("#webmcp-panel")), historyVisible: visible(history) && history.getAttribute("aria-selected") === "true" },
      calligraphy: {
        canvasVisible: visible(canvas), pointerReady: visible(canvas) && canvas.classList.contains("cursor-none"),
        choicesVisible: visible(choicePrompt),
        referenceText: frame(reference) ? reference.dataset.calligraphyReferenceText : null,
        referenceFullyVisible: frame(reference),
      },
      camera: { ...globalThis.__terraProbe, deny: undefined, pending: Boolean(globalThis.__terraProbe.deny),
        buttonVisible: [...document.querySelectorAll("button")].some((button) => visible(button) && /손으로 공중에 써보기|Write in the air with your hand/.test(button.innerText)),
      },
      janggi: {
        boardVisible: visible(board?.querySelector("canvas")) && !visible(notice), previewVisible: visible(board) && preview,
        previewDestination: preview && coords?.length === 2 ? {row:coords[0],col:coords[1]} : null,
        selectedPieceId: one('[data-testid^="janggi-piece-"][aria-pressed="true"]')?.dataset.testid.slice(13) ?? null,
        moveNumber: Number(board?.dataset.janggiMoveNumber ?? 0),
        moveState: board?.dataset.janggiMoveState ?? null,
        turn: board?.dataset.janggiTurn ?? null,
      },
      support: {
        stage: supportStage ?? null,
        disclosure: test("support-review")?.querySelector("textarea")?.value ?? null,
        disclosureConfirmationVisible: visible(test("support-review")) && [...document.querySelectorAll("button")].some(button =>
          !button.disabled && /이 문장만 보여줘도 괜찮아요|You may share only this sentence/.test(button.innerText)),
        actionConfirmationVisible: visible(test("support-review")) && [...document.querySelectorAll("button")].some(button =>
          !button.disabled && /로컬 담당자 작업 카드를 만들어 주세요|Create a local staff work card/.test(button.innerText)),
        handoffWaiting: visible(test("support-handoff")) && visible(test("provider-accept")),
      },
    };
    return state;
  });
}

export async function inkFingerprint(page) {
  const element = brush(page);
  if (!await element.isVisible()) return null;
  const screenshot = await element.screenshot({
    timeout: 4500,
    style: '[data-testid="calligraphy-reference"] { visibility: hidden !important; }',
  });
  const {width, height, data} = PNG.sync.read(screenshot);
  const mask = Buffer.alloc(width * height);
  let ink = 0;
  for (let y = Math.floor(height * 0.40); y < height * 0.65; y++) {
    for (let x = Math.floor(width * 0.36); x < width * 0.63; x++) {
      const index = y * width + x;
      const offset = index * 4;
      if (data[offset] < 150 && data[offset+1] < 145 && data[offset+2] < 145) {
        mask[index] = 1;
        ink++;
      }
    }
  }
  return ink ? createHash("sha256").update(mask).digest("hex") : null;
}
