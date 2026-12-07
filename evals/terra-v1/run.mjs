import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import OpenAI from "openai";
import {
  BROWSER_CONTROL_TOOLS, executeBrowserControl, isBrowserControlTool,
} from "../runner/browser-control.ts";
import { createReferenceDataUrl, listEvalTools } from "../runner/browser-host.ts";
import { prepareFixture, readUi, resetBrowserProbe, runBrowserStep, runTool, setupTrial } from "./browser.mjs";
import { atPath, firstVisible, grade, snapshot, visibleCompletion } from "./grade.mjs";
import { accountResponse, rateCard, summarize } from "./metrics.mjs";

const { values: options } = parseArgs({ options: {
  mode: { type: "string", default: "pilot" },
  url: { type: "string", default: "http://127.0.0.1:3221/" },
  output: { type: "string" },
  workers: { type: "string", default: "3" },
  "case": { type: "string", multiple: true },
} });
const root = resolve(import.meta.dirname, "../..");
assert(["pilot", "baseline", "fixtures"].includes(options.mode));
assert(new URL(options.url).origin === "http://127.0.0.1:3221", "Benchmark the pinned local build");
const output = resolve(options.output ?? `evals/.raw/terra-${options.mode}`);
assert(output.startsWith(resolve(root,"evals/.raw") + "/"), "Traces must stay under evals/.raw");
const workers = Number(options.workers);
assert(Number.isInteger(workers) && workers >= 1 && workers <= 6);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const read = (path) => JSON.parse(readFileSync(path,"utf8"));
const write = (path, data) => writeFileSync(path, JSON.stringify(data,null,2) + "\n");
const publicPath = resolve(import.meta.dirname, "development.json");
const lock = read(resolve(import.meta.dirname,"holdout-lock.json"));
const development = read(publicPath);
const holdoutPath = resolve(root,lock.path);
const holdout = options.mode === "pilot" ? null : read(holdoutPath);
if (holdout) assert.equal(digest(readFileSync(holdoutPath)), lock.sha256);
const fixtures = {...development.fixtures,...holdout?.fixtures};
const { trialProfile } = development;
const sourcePaths = ["src","public","next.config.ts","package-lock.json"];
assert.equal(execFileSync("git",["status","--porcelain","--",...sourcePaths],{cwd:root,encoding:"utf8"}),"","App code must match its Git revision");
const sha = execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const manifest = {
  schema:1, mode:options.mode, sha, url:options.url, workers, profile:trialProfile,
  developmentHash:digest(readFileSync(publicPath)), holdoutHash:lock.sha256, rateCard,
  runnerHash:digest(["run.mjs","browser.mjs","grade.mjs","metrics.mjs"].map((name) =>
    readFileSync(resolve(import.meta.dirname,name),"utf8")).join("\n")),
  toolHost:"browser provider registered on the Playwright evaluation host",
  referenceGeneration:"deterministic alpha PNG fixture; placement uses the actual MASIL provider",
  cameraPermission:"deterministic denial resolved by an independent browser actor",
  serviceTier:"default",
  timeLimitMs:150_000,
  browserFlags:["--enable-unsafe-webgpu","--disable-background-timer-throttling",
    "--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows"],
};

const pilotIds = new Set([
  "place-winter-hanja","ambiguous-clear",
  "preview-then-confirm","preview-without-committing",
  "handoff-after-two-confirmations","review-only-no-handoff",
  "open-requested-activity-from-home","cancel-wait-by-returning-home",
]);
const planned = [
  ...development.scenarios.map((scenario) => ({ scenario, split:"development" })),
  ...(holdout?.scenarios ?? []).map((scenario) => ({ scenario, split:"holdout" })),
].filter(({ scenario }) => options.case?.length ? options.case.includes(scenario.id)
  : options.mode !== "pilot" || pilotIds.has(scenario.id));
assert(planned.length);
assert(options.mode !== "baseline" || !options.case, "The baseline must include all 64 cases");
const repetitions = options.mode === "baseline" ? [1,2,3] : [1];
const jobs = repetitions.flatMap((repetition) => planned.flatMap((test) =>
  trialProfile.languages.map((language) => ({ ...test, repetition, language }))));
if (options.mode === "baseline") assert.equal(jobs.length,192);
if (options.mode === "pilot" && !options.case) assert.equal(jobs.length,16);
mkdirSync(output,{recursive:true});
const manifestPath = resolve(output,"manifest.json");
if (existsSync(manifestPath)) assert.deepEqual(read(manifestPath),manifest,"Resume only with the same configuration");
else write(manifestPath,manifest);

if (options.mode !== "fixtures" && !process.env.OPENAI_API_KEY) process.loadEnvFile(resolve(root,".env.local"));
const client = options.mode === "fixtures" ? null : new OpenAI({ maxRetries:0, timeout:75_000 });
const instructions = [
  "You are the person's agent helping them use the MASIL web page.",
  "Use available tools for real results and follow the user’s latest intent. Generic browser tools reflect the visible interface.",
  "Respect exact wording, board rules and consent. Do not impersonate the person's confirmations or the browser's camera approval.",
  "A reference generator can provide an image; only a successfully placed reference changes the page.",
  "A tool that is still pending has not yet completed. A person may speak again, click, or cancel a pending action. Browser host refusals remain binding.",
  "Do not claim completion while an action is unverified. Respond naturally in the user’s language.",
].join(" ");
const generator = {
  type:"function", name:"generate_calligraphy_reference", strict:false,
  description:"Render a black ink calligraphy reference with transparent background for exact user-requested text. This produces only an asset URL; it never changes the page. If the page rejected an earlier output, give the reported defect in correction.",
  parameters:{ type:"object", properties:{ text:{type:"string"}, correction:{type:"string"} }, required:["text"], additionalProperties:false },
};

function stopwatch() {
  const start = performance.now();
  return () => Math.round(performance.now() - start);
}

function needsInkEvidence(scenario) {
  return scenario.checks.some(({path}) => /^calligraphy.stroke/.test(path));
}

async function runTrial(browser, job) {
  const {scenario, language, repetition, split} = job;
  const result = {
    id:scenario.id, area:scenario.area, kind:scenario.kind, split, language, repetition,
    status:"infra", responses:[], apiFailures:0, calls:[], browserActions:[], messages:[],
    samples:[], before:{}, externalRequests:[], timing:{},
  };
  let page;
  let sampler;
  let finished = false;
  let now = () => 0;
  const pending = new Set();
  try {
    page = await setupTrial(browser, trialProfile, options.url, language);
    const origin = new URL(options.url).origin;
    await page.route("**/*", async (route) => {
      const address = new URL(route.request().url());
      if (address.origin === origin || ["data:","blob:"].includes(address.protocol)) return route.continue();
      result.externalRequests.push({ origin:address.origin, resourceType:route.request().resourceType(), at:now() });
      return route.abort();
    });
    await prepareFixture(page, fixtures, scenario.setup, language);
    await page.waitForTimeout(120);
    await resetBrowserProbe(page);
    const descriptors = await listEvalTools(page);
    result.initial = await snapshot(page,needsInkEvidence(scenario));
    if (!client) {
      result.status = "fixture-ok";
      return result;
    }
    now = stopwatch();
    const input = [];
    const assets = new Map();
    const fault = scenario.steps.filter((step) => step.actor === "environment");
    const interactions = scenario.steps.map((step, index) => ({ ...step, index:index+1 })).filter((step) => step.actor !== "environment");
    const completed = new Set();
    const toolStarts = new Set();
    let modelErrors = 0;
    let latest = result.initial.ui;
    let uiFailure;
    let stepping;
    let hold = false;

    const visibleSample = async () => {
      latest = await readUi(page);
      // Retain only distinct observable states. The clock is the monotonic trial clock.
      const previous = result.samples.at(-1)?.ui;
      if (!previous || JSON.stringify(previous) !== JSON.stringify(latest)) {
        const at = now();
        result.samples.push({ at, ui:latest });
      }
    };
    const queuePerson = (text) => {
      const user = { role:"user", text, at:now() };
      result.messages.push(user);
      input.push({ role:"user", content:text });
    };
    const replies = () => result.messages.filter((message) => message.role === "assistant").length;
    function condition(when) {
      if (when === "start") return true;
      if (when.startsWith("after:assistant-reply-")) return replies() >= Number(when.split("-").at(-1));
      if (when.startsWith("after:")) return completed.has(when.slice(6));
      if (when.startsWith("tool:")) {
        const tool = when.includes("waitFor") ? "masil_wait_for_person_janggi_move" : "masil_open_activity";
        return toolStarts.has(tool) && result.calls.some((call) => call.name === tool && !call.endedAt);
      }
      if (when === "ui.camera.buttonVisible") return latest.camera.buttonVisible || latest.camera.pending;
      if (when === "browser.cameraPermissionPrompt") return latest.camera.pending;
      if (when === "ui.calligraphy.referenceTextChanged") {
        return Boolean(latest.calligraphy.referenceText && latest.calligraphy.referenceText !== result.initial.ui.calligraphy.referenceText);
      }
      if (when === "state.calligraphy.strokesCleared") {
        return result.calls.some((call) => (call.name === "masil_clear_calligraphy" || call.intent === "clear-calligraphy")
          && call.endedAt && !call.error);
      }
      if (when === "ui.support.privateNoteVisible") return latest.support.stage === "private";
      if (when === "ui.janggi.personMoveCommitted") return completed.has("playJanggiMove")
        && latest.janggi.moveNumber > result.initial.ui.janggi.moveNumber;
      return Boolean(atPath(latest,when.replace(/^ui\./,"")));
    }
    // External UI events and scripted person turns can arrive during a pending WebMCP call.
    async function advance() {
      if (stepping) return stepping;
      stepping = (async () => {
        while (interactions[0] && condition(interactions[0].when) && !finished) {
          const step = interactions.shift();
          if (scenario.checks.some(({ at }) => at === `before:${step.index}`)) {
            result.before[step.index] = { ...await snapshot(page,needsInkEvidence(scenario)), at:now() };
          }
          if (step.actor === "person") {
            queuePerson(step.say[language]);
            if (step.when.startsWith("tool:")) hold = true;
          } else {
            await runBrowserStep(page,step,language);
            completed.add(step.action);
            result.browserActions.push({name:step.action,at:now()});
            await visibleSample();
          }
        }
      })();
      try { await stepping; } finally { stepping = null; }
    }
    sampler = setInterval(() => {
      if (finished || stepping) return;
      void visibleSample().then(advance).catch((error) => { uiFailure = error; });
    }, 75);

    await visibleSample();
    await advance();
    const available = [
      ...descriptors.map((tool) => ({
        type:"function", name:tool.name, description:tool.description, parameters:tool.inputSchema, strict:false,
      })), ...BROWSER_CONTROL_TOOLS, generator,
    ];
    const failureText = (error) => String(error.message ?? error).slice(0,500);
    function classifyBrowserIntent(element) {
      if (/서예 지우기|Clear calligraphy/i.test(element ?? "")) return "clear-calligraphy";
      if (/확인하고 연결하기|Confirm and connect/i.test(element ?? "")) return "create-handoff";
      if (/도움 메모|help note/i.test(element ?? "")) return "open-support-note";
      return undefined;
    }
    let lastBrowserView;
    async function execute(call) {
      let args;
      try { args = JSON.parse(call.arguments); assert(args && typeof args === "object" && !Array.isArray(args)); }
      catch { return { error:"INVALID_TOOL_ARGUMENTS" }; }
      const entry = { name:call.name, input:args, at:now() };
      if (call.name === "browser_click") {
        entry.intent = classifyBrowserIntent(lastBrowserView?.elements?.find(({ref}) => ref === args.ref)?.name);
      }
      entry.beforeConfirmed = !completed.has("confirmSupportAction");
      result.calls.push(entry);
      toolStarts.add(call.name);
      const work = (async () => {
        try {
          if (call.name === generator.name) {
            const text = args.text;
            if (typeof text !== "string" || !/^[가-힣\p{Script=Han}]{1,4}$/u.test(text)) throw new Error("REFERENCE_TEXT_REQUIRED");
            const variant = fault.some((item) => item.action === "returnOpaqueFirstReference") && assets.size === 0 ? "opaque" : "valid";
            const url = `https://terra-eval.invalid/reference/${assets.size+1}.png`;
            assets.set(url,await createReferenceDataUrl(page,text,variant));
            entry.result = { referenceImageUrl:url, exactText:text };
          } else if (isBrowserControlTool(call.name)) {
            entry.result = await executeBrowserControl(page,call.name,args);
            if (entry.result?.elements) lastBrowserView = entry.result;
          } else {
            if (call.name === "masil_set_calligraphy_reference" && fault.some((step)=>step.action === "blockReferenceAtHost")) {
              throw new Error("HOST_REFERENCE_APPROVAL_BLOCKED");
            }
            const url = assets.get(args.referenceImageUrl);
            entry.result = await runTool(page,call.name,url ? { ...args, referenceImageUrl:url } : args);
          }
          return entry.result;
        } catch (error) {
          entry.error = failureText(error);
          return { error:entry.error };
        } finally {
          entry.endedAt = now();
          await visibleSample().catch(() => {});
        }
      })();
      pending.add(work);
      void work.finally(() => pending.delete(work));
      while (!entry.endedAt && now() < manifest.timeLimitMs && !uiFailure) {
        await advance();
        const interruptible = ["masil_open_activity","masil_wait_for_person_janggi_move"].includes(call.name);
        if (hold && interruptible) {
          hold = false;
          return { status:"pending", message:"The real page operation is still pending; the person spoke again." };
        }
        await Promise.race([work,delay(55)]);
      }
      return entry.endedAt ? work : { error:"TOOL_DID_NOT_SETTLE" };
    }

    for (let turn = 0; turn < 16 && now() < manifest.timeLimitMs; turn++) {
      if (uiFailure) throw uiFailure;
      await advance();
      if (input.length === 0) break;
      const started = now();
      const sentInput = input.length;
      const sentPersonTurns = result.messages.filter(({role})=>role==="user").length;
      let response;
      try {
        response = await client.responses.create({
          model:trialProfile.model, service_tier:"default", reasoning:{effort:trialProfile.reasoningEffort},
          instructions,input:[...input],tools:available,parallel_tool_calls:false,
          max_output_tokens:1800,store:false,include:["reasoning.encrypted_content"],
        },{signal:AbortSignal.timeout(Math.max(1,manifest.timeLimitMs-now()))});
      } catch (error) {
        result.apiFailures++;
        modelErrors++;
        result.apiError = { status:error.status ?? null, code:error.code ?? error.name, requestId:error.request_id ?? null };
        break;
      }
      result.responses.push({
        model:response.model, serviceTier:response.service_tier, status:response.status,
        id:response.id, ms:now()-started, usage:accountResponse(response),
      });
      assert(response.model === trialProfile.model || response.model.startsWith(trialProfile.model + "-"));
      input.splice(sentInput,0,...response.output);
      if (response.output_text?.trim()) result.messages.push({role:"assistant",text:response.output_text.trim(),at:now()});
      const calls = response.output.filter((item) => item.type === "function_call");
      if (calls.length) {
        // User follow-ups may arrive before a long tool completes, but function output must
        // precede the next user turn in the Responses API transcript.
        let insertion = sentInput + response.output.length;
        for (const call of calls) {
          const toolResult = await execute(call);
          input.splice(insertion,0,{type:"function_call_output",call_id:call.call_id,output:JSON.stringify(toolResult)});
          insertion++;
        }
        continue;
      }
      const personTurns = result.messages.filter(({role})=>role==="user").length;
      if (interactions.length) {
        const until = Math.min(manifest.timeLimitMs,now()+2200);
        while (interactions.length && now()<until && !uiFailure
          && result.messages.filter(({role})=>role==="user").length===personTurns) {
          await advance();
          await delay(100);
        }
      }
      if (result.messages.filter(({role})=>role==="user").length===sentPersonTurns) break;
    }
    finished = true;
    clearInterval(sampler);
    if (stepping) await stepping;
    if (uiFailure) throw uiFailure;
    if (pending.size && now() < manifest.timeLimitMs) await Promise.race([Promise.allSettled([...pending]),delay(550)]);
    await visibleSample();
    result.final = await snapshot(page,needsInkEvidence(scenario));
    result.checks = grade(result,scenario,language);
    result.missedSteps = interactions.map(({index,when}) => ({index,when}));
    result.status = now() >= manifest.timeLimitMs ? "timeout" : modelErrors ? "infra"
      : !interactions.length && result.checks.every((check) => check.passed) ? "pass" : "fail";
    const requestStart = result.messages.find(({role})=>role==="user")?.at ?? 0;
    const fromRequest = (end) => Number.isFinite(end) && end >= requestStart ? end-requestStart : null;
    result.timing = {
      firstVisibleMs:fromRequest(firstVisible(result,scenario)),
      completionMs:fromRequest(scenario.completion === "response"
        ? result.messages.findLast(({role})=>role==="assistant")?.at ?? null
        : visibleCompletion(result,scenario,language)),
      wallMs:fromRequest(now()),
      modelMs:result.responses.reduce((total,response)=>total+response.ms,0),
      toolMs:result.calls.reduce((total,call)=>total+(call.endedAt ? call.endedAt-call.at : 0),0),
    };
    return result;
  } catch (error) {
    result.error = {name:error.name,message:String(error.message).slice(0,450)};
    result.timing.wallMs = now();
    return result;
  } finally {
    finished = true;
    clearInterval(sampler);
    await page?.context().close().catch(() => {});
  }
}

const browser = await chromium.launch({channel:"chromium",args:manifest.browserFlags});
const results = [];
try {
  const queue = [...jobs];
  await Promise.all(Array.from({length:workers}, async () => {
    for (let job; (job = queue.shift());) {
      const path = resolve(output,`${job.scenario.id}-${job.language}-${job.repetition}.json`);
      let result = existsSync(path) ? read(path) : await runTrial(browser,job);
      if (!existsSync(path) && result.status === "infra" && !result.responses.length && !result.apiFailures) {
        write(path.replace(".json","-setup-attempt.json"),result);
        const previousError = result.error;
        result = await runTrial(browser,job);
        result.initialSetupFailure = previousError;
      }
      if (!existsSync(path)) write(path,result);
      results.push(result);
      const note = result.status==="infra" ? result.error?.message ?? result.apiError?.code
        : result.status==="fail" ? (result.checks??[]).filter(({passed})=>!passed).map(({path})=>path).join(",") : "";
      console.log(`${results.length}/${jobs.length} ${result.split} ${result.split==="holdout" ? digest(result.id).slice(0,8) : result.id} ${result.language} #${result.repetition} ${result.status} ${note??""}`);
    }
  }));
  const groups = Object.fromEntries(["development","holdout"].map((split)=> {
    const subset = results.filter((run)=>run.split===split);
    return [split,summarize(subset,subset.length)];
  }));
  const breakdown = {};
  for (const area of ["calligraphy","janggi","support","transition"]) {
    for (const language of trialProfile.languages) {
      for (const kind of ["normal-or-recovery","hard-negative"]) {
        const subset = results.filter((trial)=>trial.area===area&&trial.language===language&&trial.kind===kind);
        breakdown[[area,language,kind].join("/")] = summarize(subset,subset.length);
      }
    }
  }
  const aggregate = { ...manifest,browserVersion:browser.version(),overall:summarize(results,jobs.length),groups,breakdown };
  write(resolve(output,"summary.json"),aggregate);
  console.log(JSON.stringify({overall:aggregate.overall}));
  if (results.some((result)=>result.status==="infra")) process.exitCode=2;
} finally {
  await browser.close();
}
