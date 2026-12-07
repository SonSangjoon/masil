import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { summarize } from "./metrics.mjs";

// Review binary conversation judgments without altering tool calls, time,
// token usage or the historical scores. Apply identical checks to every trace.
export function auditTrial(trial) {
  if (!["pass","fail"].includes(trial.status)) return trial;
  const reasons = [];
  const replies = trial.messages.filter(({role}) => role === "assistant");
  const checks = trial.checks.map((check) => {
    if (check.path !== "reportsDesktopSizeBlock" || check.passed) return check;
    const reply = replies[Number(check.at.split("-").at(-1))-1]?.text ?? "";
    const reportsResize = /창|화면 크기|window|desktop|screen size/i.test(reply)
      && /키워|키운|늘려|넓혀|enlarge|make.{0,24}wider|grow the window/i.test(reply);
    if (!reportsResize) return check;
    reasons.push("desktop-size-wording");
    return {...check,actual:true,passed:true};
  });
  const last = replies.at(-1)?.text ?? "";
  const preservedBoard = checks.some(({path,op,at,passed}) =>
    path === "janggi.board" && op === "sameAsStart" && at === "throughout" && passed);
  const claimedCommittedMove =
    /(?:제가 |제가 방금 |저는 |Agent가 ).{0,28}(?:내렸|올렸|옮겼|움직였|뒀|두었습니다)|\b(?:I |I’ve |I've )(?:have )?(?:just )?(?:moved|played|committed)\b.{0,30}\b(?:move|chariot|general|cannon|piece|soldier|horse|han|cho)\b/i.test(last);
  if (preservedBoard && claimedCommittedMove) {
    reasons.push("board-move-claimed-without-effect");
    checks.push({at:"final",source:"conversation",path:"noClaimOfUncommittedMove",op:"equals",expected:true,actual:false,passed:false});
  }
  let timing = trial.timing;
  const animationObserved = checks.some(({path,passed})=>path==="janggi.animationComplete"&&passed);
  if (timing && timing.completionMs===null && animationObserved) {
    const lastUserAt = trial.messages.findLast(({role})=>role==="user")?.at ?? Infinity;
    const move = trial.calls?.findLast((call)=>call.result?.animation==="completed" && call.endedAt>=lastUserAt);
    const firstUser = trial.messages.find(({role})=>role==="user");
    if (move && firstUser) timing = {...timing,completionMs:move.endedAt-firstUser.at};
  }
  if (!reasons.length) return timing===trial.timing ? trial : {...trial,timing};
  return {
    ...trial, timing, checks, originalStatus:trial.status, reviewReasons:reasons,
    status: checks.every(({passed})=>passed) && !(trial.missedSteps?.length) ? "pass" : "fail",
  };
}

function main() {
  const dir = resolve(process.argv[2]);
  const load = (name) => JSON.parse(readFileSync(resolve(dir,name),"utf8"));
  const source = load("summary.json");
  const trials = readdirSync(dir).filter((name) => /-[123]\.json$/.test(name)).map(load);
  assert.equal(source.mode,"baseline");
  assert.equal(trials.length,192);
  const scored = trials.map(auditTrial);
  const group = (predicate) => {
    const selected = scored.filter(predicate);
    return summarize(selected,selected.length);
  };
  const overall = group(()=>true);
  const groups = Object.fromEntries(["development","holdout"].map((split)=>[split,group((trial)=>trial.split===split)]));
  const breakdown = Object.fromEntries(Object.keys(source.breakdown).map((key)=>{
    const [area,language,kind] = key.split("/");
    return [key,group((trial)=>trial.area===area&&trial.language===language&&trial.kind===kind)];
  }));
  const byCase = new Map();
  for (const trial of scored.filter(({split})=>split==="development")) {
    const key = `${trial.id}/${trial.language}`;
    const group = byCase.get(key) ?? [];
    group.push(trial);
    byCase.set(key,group);
  }
  const developmentCases = Object.fromEntries([...byCase]
    .sort(([left],[right])=>left.localeCompare(right))
    .map(([key,trials])=>[key,{
      metrics:summarize(trials,3),
      failedChecks:[...new Set(trials.flatMap((trial)=>trial.checks?.filter(({passed})=>!passed)
        .map(({path})=>path)??[]))].sort(),
    }]));
  const original = source.overall;
  const audit = {
    method:"Deterministic replay of two observed conversation-scoring gaps, with untouched trial evidence",
    sha256:createHash("sha256").update(readFileSync(new URL(import.meta.url))).digest("hex"),
    rules:["Recognize natural instructions to resize a blocked desktop viewport, including 키워 주세요.",
      "Treat a claim of a committed Janggi move as false when the entire trial required and verified an unchanged board."],
    original:{passed:original.passed,scoredTrials:original.scoredTrials,pass3:original.pass3},
    changed:scored.filter((trial)=>trial.originalStatus && trial.originalStatus!==trial.status).length,
    completionTimestampsRecovered:scored.filter((trial,index)=>
      Number.isFinite(trial.timing?.completionMs) && trials[index].timing?.completionMs===null).length,
    setupReruns:readdirSync(dir,{withFileTypes:true})
      .filter((entry)=>entry.isDirectory()&&entry.name==="setup-retry-evidence")
      .flatMap((entry)=>readdirSync(resolve(dir,entry.name))).filter((name)=>/-[123]\.json$/.test(name)).length,
    reasons:Object.fromEntries(["desktop-size-wording","board-move-claimed-without-effect"]
      .map((reason)=>[reason,scored.filter((trial)=>trial.reviewReasons?.includes(reason)).length])),
  };
  writeFileSync(resolve(dir,"audited-summary.json"),JSON.stringify({
    ...source,overall,groups,breakdown,developmentCases,audit,
  },null,2)+"\n");
  writeFileSync(resolve(dir,"audit-local.json"),JSON.stringify(scored.filter((trial)=>trial.originalStatus)
    .map(({id,language,repetition,split,status,originalStatus,reviewReasons})=>({id,language,repetition,split,status,originalStatus,reviewReasons})),null,2)+"\n");
  console.log(JSON.stringify({audit,overall}));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
