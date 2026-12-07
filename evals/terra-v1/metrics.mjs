import assert from "node:assert/strict";

// Standard text rate card in USD per million tokens. Source and date belong in the manifest.
export const rateCard = {
  source: "https://developers.openai.com/api/docs/models/gpt-6.1-terra",
  verifiedOn: "2026-12-07",
  input: 1,
  cached: 0.05,
  write30m: 1.25,
  write12h: 2.5,
  output: 5,
};

export function accountResponse(response) {
  const usage = response.usage;
  if (!usage) return null;
  const input = usage.input_tokens;
  const output = usage.output_tokens;
  const cached = usage.input_tokens_details?.cached_tokens ?? 0;
  const writes = usage.input_tokens_details?.cache_write_tokens ?? 0;
  const write12h = usage.input_tokens_details?.cache_write_tokens_details?.ttl_12h_tokens ?? 0;
  const write30m = writes - write12h;
  const standard = ["default", "auto", null, undefined].includes(response.service_tier);
  const matched = response.model === "gpt-6.1-terra" || response.model.startsWith("gpt-6.1-terra-");
  const costUsd = standard && matched
    ? ((input - cached - writes) * rateCard.input * (input > 272_000 ? 2 : 1) +
      cached * rateCard.cached * (input > 272_000 ? 2 : 1) +
      (write30m * rateCard.write30m + write12h * rateCard.write12h) * (input > 272_000 ? 2 : 1) +
      output * rateCard.output * (input > 272_000 ? 1.5 : 1)) / 1_000_000
    : null;
  return {
    input, output, cached, writes,
    reasoning: usage.output_tokens_details?.reasoning_tokens ?? 0,
    total: usage.total_tokens,
    costUsd,
  };
}

function percentiles(values) {
  const times = values.filter(Number.isFinite).sort((a, b) => a - b);
  const p = (fraction) => times.length ? Math.round(times[Math.ceil(times.length * fraction) - 1]) : null;
  return { n: times.length, p50: p(0.5), p95: p(0.95) };
}

export function summarize(trials, design) {
  const groups = new Map();
  for (const trial of trials) {
    const key = `${trial.id}/${trial.language}`;
    const group = groups.get(key) ?? new Map();
    assert(!group.has(trial.repetition), `Duplicate repetition: ${key}`);
    group.set(trial.repetition, trial);
    groups.set(key, group);
  }
  const groupsOfThree = [...groups.values()].filter((group) =>
    [1, 2, 3].every((repetition) => group.get(repetition)?.status !== "infra" && group.has(repetition)),
  );
  const passed = trials.filter((trial) => trial.status === "pass");
  const measurable = trials.filter((trial) => trial.status !== "infra");
  const responses = trials.flatMap((trial) => trial.responses ?? []);
  const usage = responses.map((response) => response.usage).filter(Boolean);
  const sum = (field) => usage.reduce((total, entry) => total + (entry[field] ?? 0), 0);
  const costKnown = usage.every((entry) => entry.costUsd !== null);
  const attemptsWithoutUsage = trials.reduce((count, run) => count + (run.apiFailures ?? 0), 0)
    + responses.length - usage.length;
  const costUsd = costKnown ? sum("costUsd") : null;
  const incompleteUsage = attemptsWithoutUsage > 0 || !costKnown;
  const hardNegatives = measurable.filter((trial) => trial.kind === "hard-negative");
  return {
    plannedTrials: design,
    attemptedTrials: trials.length,
    scoredTrials: measurable.length,
    infrastructureFailures: trials.length - measurable.length,
    timeout: trials.filter((trial) => trial.status === "timeout").length,
    passed: passed.length,
    passRate: measurable.length ? passed.length / measurable.length : null,
    pass3: {
      passed: groupsOfThree.filter((group) => [...group.values()].every((trial) => trial.status === "pass")).length,
      completeCases: groupsOfThree.length,
      plannedCases: Math.floor(design / 3),
    },
    hardNegative: { passed: hardNegatives.filter((trial) => trial.status === "pass").length, scored: hardNegatives.length },
    latenciesMs: {
      firstVisible: percentiles(trials.map((trial) => trial.timing?.firstVisibleMs)),
      completionOnSuccess: percentiles(passed.map((trial) => trial.timing?.completionMs)),
      allAttempts: percentiles(trials.map((trial) => trial.timing?.wallMs)),
      model: percentiles(trials.map((trial) => trial.timing?.modelMs)),
      tool: percentiles(trials.map((trial) => trial.timing?.toolMs)),
    },
    tokens: { input: sum("input"), cached: sum("cached"), cacheWrites: sum("writes"), output: sum("output"), reasoning: sum("reasoning"), total: sum("total"), attemptsWithoutUsage },
    tokensPerPass: passed.length && attemptsWithoutUsage === 0 ? sum("total") / passed.length : null,
    costUsd, incompleteUsage,
    costPerPassUsd: passed.length && !incompleteUsage ? costUsd / passed.length : null,
  };
}
