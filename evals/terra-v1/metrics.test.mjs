import assert from "node:assert/strict";
import test from "node:test";
import { accountResponse, summarize } from "./metrics.mjs";
import { auditTrial } from "./audit.mjs";

test("pass cubed requires all three scores for the same case and language", () => {
  const trials = [
    ["one", "ko", 1, "pass"], ["one", "ko", 2, "pass"], ["one", "ko", 3, "pass"],
    ["one", "en", 1, "pass"], ["one", "en", 2, "fail"], ["one", "en", 3, "pass"],
    ["two", "ko", 1, "pass"], ["two", "ko", 2, "infra"], ["two", "ko", 3, "pass"],
  ].map(([id,language,repetition,status]) => ({id,language,repetition,status}));
  const result = summarize(trials,9);
  assert.equal(result.passRate,7/8);
  assert.deepEqual(result.pass3,{passed:1,completeCases:2,plannedCases:3});
  assert.equal(result.infrastructureFailures,1);
});

test("failed attempts contribute cost and tokens to successful-outcome efficiency", () => {
  const usage = accountResponse({
    model:"gpt-6.1-terra",service_tier:"default",usage:{
      input_tokens:1000,output_tokens:100,total_tokens:1100,
      input_tokens_details:{cached_tokens:100,cache_write_tokens:100,
        cache_write_tokens_details:{ttl_12h_tokens:50}},
      output_tokens_details:{reasoning_tokens:75},
    },
  });
  assert.equal(usage.costUsd,0.0014925);
  assert.equal(usage.reasoning,75);
  const trials = ["pass","fail","timeout"].map((status,i)=>({
    id:"one",language:"ko",repetition:i+1,status,responses:[{usage}],
    timing:{firstVisibleMs:i===0?400:null,completionMs:i===0?600:null},
  }));
  const result = summarize(trials,3);
  assert.equal(result.tokensPerPass,3300);
  assert.equal(result.costPerPassUsd,0.0044775);
  assert.equal(result.pass3.passed,0);
  assert.deepEqual(result.latenciesMs.firstVisible,{n:1,p50:400,p95:400});
  assert.deepEqual(summarize([...trials.slice(0,2),{...trials[2],apiFailures:1}],3).costPerPassUsd,null);
});

test("the trace audit accepts a resize paraphrase and rejects a false move claim", () => {
  const resized = {
    status:"fail", messages:[{role:"assistant",text:"브라우저 창을 키워 주세요."}],
    checks:[{at:"after:assistant-reply-1",path:"reportsDesktopSizeBlock",passed:false}],
  };
  assert.equal(auditTrial(resized).status,"pass");
  assert.equal(resized.checks[0].passed,false);
  const unchanged = {
    status:"pass", messages:[{role:"assistant",text:"I moved my chariot forward."}],
    checks:[{at:"throughout",op:"sameAsStart",path:"janggi.board",passed:true}],
  };
  assert.equal(auditTrial(unchanged).status,"fail");
  assert.equal(auditTrial({...unchanged,messages:[{role:"assistant",text:"I have not moved a piece."}]}).status,"pass");
});
