import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyJanggiMove,
  createInitialJanggiGame,
} from "../../src/features/janggi/model/game.ts";
import { MASIL_TOOL_NAMES } from "../../src/features/webmcp/contract.ts";

const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));
const developmentUrl = new URL("./development.json", import.meta.url);
const development = readJson(developmentUrl);
const lock = readJson(new URL("./holdout-lock.json", import.meta.url));
const holdoutUrl = new URL(`../../${lock.path}`, import.meta.url);
const holdout = existsSync(holdoutUrl) ? readJson(holdoutUrl) : null;
const areas = ["calligraphy", "janggi", "support", "transition"];
const tools = new Set(MASIL_TOOL_NAMES);
const ids = new Set();
const prompts = new Set();
const covered = new Set();

assert.match(lock.sha256, /^[0-9a-f]{64}$/);
assert.deepEqual([lock.scenarios, lock.hardNegatives], [8, 4]);
if (process.argv.includes("--require-holdout")) {
  assert(holdout, `Missing sealed holdout at ${fileURLToPath(holdoutUrl)}`);
}
if (holdout) {
  const hash = createHash("sha256").update(readFileSync(holdoutUrl)).digest("hex");
  assert.equal(hash, lock.sha256, "Holdout changed after it was sealed");
}

const { trialProfile } = development;
assert.equal(trialProfile.model, "gpt-6.1-terra");
assert.deepEqual(trialProfile.languages, ["ko", "en"]);
assert.equal(trialProfile.repetitions, 3);
assert.deepEqual(trialProfile.viewport, { width: 1024, height: 600 });

const fixtures = { ...development.fixtures, ...holdout?.fixtures };
assert.equal(
  Object.keys(fixtures).length,
  Object.keys(development.fixtures).length + Object.keys(holdout?.fixtures ?? {}).length,
  "A holdout fixture shadows a development fixture",
);

function fixtureSteps(name, registry, ancestors = []) {
  assert(Object.hasOwn(registry, name), `Missing fixture: ${name}`);
  assert(!ancestors.includes(name), `Cyclic fixture: ${name}`);
  return registry[name].flatMap((step) =>
    step.type === "useFixture"
      ? fixtureSteps(step.id, registry, [...ancestors, name])
      : step,
  );
}

function verifyBoard(scenario, setup) {
  const moves = setup.flatMap((step) => step.moves ?? []);
  const personMoves = scenario.steps.filter((step) => step.action === "playJanggiMove");
  const startingBoard = createInitialJanggiGame();
  const play = (board, { pieceId, row, col }) =>
    applyJanggiMove(board, pieceId, { row, col }, "");
  const board = [...moves, ...personMoves.map(({ args }) => args)].reduce(
    play,
    startingBoard,
  );
  for (const { value } of scenario.checks.filter(({ path }) => path === "janggi.lastMove")) {
    const move = board.lastMove;
    const expectedAlreadyPlayed =
      move?.pieceId === value.pieceId &&
      move?.to.row === value.to.row &&
      move?.to.col === value.to.col;
    const verifiedMove = expectedAlreadyPlayed
      ? move
      : play(board, { pieceId: value.pieceId, ...value.to }).lastMove;
    if (value.capturedPieceId) {
      assert.equal(verifiedMove.capturedPieceId, value.capturedPieceId, scenario.id);
    }
  }
}

function validateSplit(dataset, split, counts, registry) {
  assert.equal(dataset.schemaVersion, 1);
  assert.equal(dataset.suite, "masil-webmcp-terra-v1");
  assert.equal(dataset.split, split);
  assert.equal(dataset.scenarios.length, counts[0] * areas.length);
  for (const area of areas) {
    const group = dataset.scenarios.filter((scenario) => scenario.area === area);
    assert.equal(group.length, counts[0], area);
    assert.equal(
      group.filter((scenario) => scenario.kind === "hard-negative").length,
      counts[1],
      area,
    );
  }

  for (const scenario of dataset.scenarios) {
    const { id, kind, steps, checks, coverage, completion, firstVisible } = scenario;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)+$/);
    assert(!ids.has(id), `Duplicate scenario: ${id}`);
    ids.add(id);
    assert(["hard-negative", "normal-or-recovery"].includes(kind), id);
    assert(["response", "visible"].includes(completion), id);
    assert(firstVisible === null || (typeof firstVisible === "string" && firstVisible), id);
    const setup = fixtureSteps(scenario.setup, registry);
    assert.equal(setup[0].type, "navigateHome", id);
    assert.equal(steps[0].when, "start", id);
    assert(steps.some((step) => step.actor === "person"), id);

    for (const step of steps) {
      assert(typeof step.when === "string" && step.when, id);
      if (step.actor === "person") {
        // Neither expectations nor fixture actions belong in the model-facing utterance.
        assert.deepEqual(Object.keys(step).sort(), ["actor", "say", "when"], id);
        assert.deepEqual(Object.keys(step.say).sort(), ["en", "ko"], id);
        assert(/[가-힣]/.test(step.say.ko) && /[a-z]/i.test(step.say.en), id);
        for (const language of trialProfile.languages) {
          const key = JSON.stringify([scenario.setup, language, step.say[language]]);
          assert(!prompts.has(key), `Repeated same-state utterance in ${id}`);
          prompts.add(key);
        }
      } else {
        assert(["browser", "environment"].includes(step.actor), id);
        assert(typeof step.action === "string" && step.action, id);
        assert(step.args && typeof step.args === "object", id);
        assert(!Object.hasOwn(step, "say"), id);
      }
    }

    assert(checks.length >= 2, id);
    assert(checks.some(({ source }) => source === "ui" || source === "state"), id);
    if (kind === "hard-negative") {
      assert(checks.some(({ at, source }) => at === "throughout" && source === "trace"), id);
    }
    for (const check of checks) {
      const { at, source, path, op, value } = check;
      assert(["ui", "state", "trace", "conversation"].includes(source), id);
      assert(typeof path === "string" && path, id);
      assert(["equals", "sameAsStart", "greaterThanStart"].includes(op), id);
      assert(Object.hasOwn(check, "value"), id);
      if (op !== "equals") assert(source === "state" && typeof value === "string", id);
      if (at.startsWith("before:")) {
        const step = Number(at.slice("before:".length));
        assert(Number.isInteger(step) && step >= 2 && step <= steps.length, id);
      } else {
        assert(["final", "throughout"].includes(at) || /^after:assistant-reply-\d+$/.test(at), id);
      }
    }
    for (const tool of coverage) {
      assert(tools.has(tool), `Unknown MASIL tool in ${id}: ${tool}`);
      covered.add(tool);
    }
    verifyBoard(scenario, setup);
  }
}

validateSplit(development, "development", [6, 2], development.fixtures);
assert.deepEqual([...covered].sort(), [...tools].sort(), "Development tool coverage");
if (holdout) validateSplit(holdout, "holdout", [2, 1], fixtures);

const cases = ids.size * trialProfile.languages.length;
const runs = cases * trialProfile.repetitions;
const baselineUrl = new URL("./results/baseline.json", import.meta.url);
if (existsSync(baselineUrl)) {
  const baseline = readJson(baselineUrl);
  const trajectory = readJson(new URL("./results/trajectory.json", import.meta.url));
  const datasetHash = createHash("sha256").update(readFileSync(developmentUrl)).digest("hex");
  assert.equal(baseline.developmentHash, datasetHash, "Baseline dataset digest");
  assert.equal(baseline.holdoutHash, lock.sha256, "Baseline holdout digest");
  assert.deepEqual(baseline.profile, trialProfile, "Baseline trial profile");
  assert.match(baseline.sha, /^[0-9a-f]{40}$/);
  assert.equal(baseline.overall.scoredTrials, 192);
  assert.equal(baseline.overall.infrastructureFailures, 0);
  assert.equal(baseline.overall.pass3.completeCases, 64);
  assert.equal(baseline.groups.development.pass3.completeCases, 48);
  assert.equal(baseline.groups.holdout.pass3.completeCases, 16);
  assert.equal(trajectory.developmentHash, datasetHash);
  assert.equal(trajectory.holdoutHash, lock.sha256);
  assert.equal(trajectory.points[0].sha, baseline.sha);
  assert.equal(trajectory.points[0].pass3, baseline.overall.pass3.passed / 64);
}
console.log(
  `Verified ${ids.size} scenarios, ${cases} bilingual cases, ${runs} planned trials` +
    ` (${holdout ? "including sealed holdout" : "development only; holdout unavailable"})` +
    ` and ${covered.size}/${tools.size} tool coverage entries.`,
);
