import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderTrajectory } from "./chart.mjs";

const source = JSON.parse(readFileSync(process.argv[2],"utf8"));
const output = resolve(process.argv[3] ?? new URL("./results",import.meta.url).pathname);
const { overall, groups, breakdown } = source;
assert.equal(source.mode,"baseline");
assert.equal(overall.plannedTrials,192);
assert.equal(overall.scoredTrials,192,"The complete baseline must be scored before publishing");
assert.equal(overall.pass3.completeCases,64);
assert.equal(overall.infrastructureFailures,0);
assert.equal(groups.holdout.pass3.completeCases,16);
const percent = (value) => (100*value).toFixed(1) + "%";
const duration = (value) => Number.isFinite(value) ? (value/1000).toFixed(2)+" s" : "—";
const decimal = (value) => Number.isFinite(value) ? value.toLocaleString("en-US",{maximumFractionDigits:2}) : "—";
const dollars = (value) => Number.isFinite(value) ? "$"+value.toFixed(4) : "—";
const pass3 = (data) => data.pass3.completeCases ? data.pass3.passed / data.pass3.completeCases : null;
const label = (key) => key.replace("normal-or-recovery","normal / recovery").replace("hard-negative","hard negative");
const table = (values) => [
  "| Split | Successful trials | Pass³ | Timeouts | First effect p50 / p95 | Completion p50 / p95 | Tokens / success | Estimated USD / success |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...Object.entries(values).map(([key, value]) => {
    const {latenciesMs: time} = value;
    return `| ${label(key)} | ${value.passed}/${value.scoredTrials} (${percent(value.passRate)}) | ${value.pass3.passed}/${value.pass3.completeCases} | ${value.timeout} | ${duration(time.firstVisible.p50)} / ${duration(time.firstVisible.p95)} (n=${time.firstVisible.n}) | ${duration(time.completionOnSuccess.p50)} / ${duration(time.completionOnSuccess.p95)} (n=${time.completionOnSuccess.n}) | ${decimal(value.tokensPerPass)} | ${dollars(value.costPerPassUsd)} |`;
  }),
].join("\n");
const auditNote = source.audit
  ? `The uniform conversation audit changed ${source.audit.changed} binary grades. The original automated score was ${source.audit.original.passed}/${source.audit.original.scoredTrials} and pass³ was ${source.audit.original.pass3.passed}/${source.audit.original.pass3.completeCases}. It recovered ${source.audit.completionTimestampsRecovered} timestamps from browser-confirmed move completion and preserved the original run records. Browser setup reruns before any model call: ${source.audit.setupReruns}. See [the audit rules](../audit.mjs).\n\n`
  : "";
const recurring = Object.entries(source.developmentCases ?? {})
  .filter(([,entry])=>entry.metrics.passed < 3)
  .sort(([,left],[,right])=>left.metrics.passed-right.metrics.passed)
  .slice(0,12);
const failureSummary = recurring.length ? [
  "## Development cases with failed repetitions",
  "",
  "| Case / language | Successful trials | Failed assertions observed |",
  "| --- | ---: | --- |",
  ...recurring.map(([id,entry])=>`| \`${id}\` | ${entry.metrics.passed}/3 | ${entry.failedChecks.map((path)=>"\x60"+path+"\x60").join(", ") || "Workflow incomplete"} |`),
  "",
].join("\n") : "";
const markdown = `# GPT-6.1 Terra baseline

App commit \`${source.sha}\` · Chromium ${source.browserVersion} · ${source.workers} concurrent isolated sessions · 1024 × 600 CSS pixels · Terra high · Responses API Standard.

${table({Overall:overall,Development:groups.development,Holdout:groups.holdout})}

Total measured agent usage was **${decimal(overall.tokens.total)} tokens** with an estimated **${dollars(overall.costUsd)} USD** at the [standard model rates](${source.rateCard.source}). Input tokens include ${decimal(overall.tokens.cached)} cache-hit tokens. Output includes ${decimal(overall.tokens.reasoning)} reasoning tokens. Requests with missing usage: ${overall.tokens.attemptsWithoutUsage}. Cost uses available API usage and public rates, ${overall.incompleteUsage ? "with gaps in usage evidence" : "without billing reconciliation"}. Pilot, simulated assets, and native-host checks are outside these totals.

Pass³ is the share of language-specific cases whose three independent trials all passed. The first effect clock starts at the first request. Completion percentiles cover successful trials with an observed completion timestamp. The results record timeouts separately and include all measured requests, including unsuccessful ones, in cost and token numerators. A small slice's p95 describes its sample.

${auditNote}The app's browser-registered WebMCP tools and visible page were exercised from the pinned production build. Camera denial and generated reference assets are controlled fixtures in this repeatable suite. The trial clock includes model turns, scripted interactions, tool waits, and page updates. Native Codex host approvals and image generation require separate evidence.

![Hill-climbing track starting at the measured baseline](trajectory.svg)

${failureSummary}

## By area, language, and case type

${table(breakdown)}
`;
const trajectoryFile = resolve(output,"trajectory.json");
const baselinePoint = {
  label:"Baseline", decision:"baseline", sha:source.sha,
  passRate:overall.passRate, pass3:pass3(overall),
  completionP95Ms:overall.latenciesMs.completionOnSuccess.p95, costPerPassUsd:overall.costPerPassUsd,
};
const trajectory = existsSync(trajectoryFile) ? JSON.parse(readFileSync(trajectoryFile,"utf8"))
  : {developmentHash:source.developmentHash,holdoutHash:source.holdoutHash,points:[baselinePoint]};
assert.equal(trajectory.developmentHash,source.developmentHash);
assert.equal(trajectory.holdoutHash,source.holdoutHash);
assert.equal(trajectory.points[0].sha,baselinePoint.sha);
if (trajectory.points.length === 1) trajectory.points[0] = baselinePoint;
else assert.deepEqual(trajectory.points[0],baselinePoint,"Keep a separate chart when the baseline changes");
const svg = renderTrajectory("GPT-6.1 Terra high · 64 cases × 3 · Standard",trajectory.points);
mkdirSync(output,{recursive:true});
writeFileSync(resolve(output,"baseline.json"),JSON.stringify(source,null,2)+"\n");
writeFileSync(resolve(output,"BASELINE.md"),markdown);
writeFileSync(resolve(output,"trajectory.svg"),svg);
writeFileSync(trajectoryFile,JSON.stringify(trajectory,null,2)+"\n");
