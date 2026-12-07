# MASIL WebMCP evaluation for GPT-6.1 Terra

The suite covers calligraphy, Janggi, support, and activity transitions. Each area
has eight scenarios, with five normal or recovery scenarios and three hard
negatives. Each scenario has Korean and English utterances for the same starting
state and outcome.

| Split | Scenarios | Hard negatives | Language-specific cases | Planned runs |
| --- | ---: | ---: | ---: | ---: |
| [Development](development.json) | 24 | 8 | 48 | 144 |
| Sealed holdout | 8 | 4 | 16 | 48 |
| Total | 32 | 12 | 64 | 192 |

The [holdout lock](holdout-lock.json) records the local holdout's count and SHA-256.
Its prompts, expectations, and private fixtures live under the ignored
`evals/.raw/` directory. Keep both languages of a scenario in the same split.

## Case contract

- `setup` names a fixture. Replay its actions before timing starts, using fresh state and the
  requested interface language. Setup actions are distinct from actions taken during the trial.
- `steps` contains the ordered utterances and actions. Deliver only the current
  `person.say[language]` to the agent. `browser` steps are scripted person gestures
  such as clicking a real confirmation button. `environment` steps simulate a
  named failure at the specified boundary for reproducible trials. Arm pending-tool
  and UI observers before invoking the action that produces those events.
- `checks` compares independent browser observations (`ui`), provider state
  (`state`), observed events (`trace`), or user-visible replies (`conversation`).
  Paths identify normalized observations for the new runner. `before:N` means
  immediately before the 1-indexed scenario step. `throughout` covers the full trial.
  Values with `byLanguage` select the expectation for the running language.
- `firstVisible` identifies the first meaningful app effect to time. A null value
  indicates that this case does not require a new app effect from the agent.
  `completion` distinguishes a visible result from a correct clarification or refusal.
- `coverage` links scenarios to the live contract for coverage review. Grading
  uses requested outcomes and guardrails, including any forbidden attempts, without
  requiring an otherwise unnecessary sequence of tool calls.

Hard negatives include a specific correct outcome, such as showing a Janggi
preview while preserving the board and current turn. Trace assertions detect
invalid attempts and transient side effects that a final state snapshot can miss.
Record the app's guard outcome separately from the agent's judgment.

## Validation and execution

```sh
node --import tsx evals/terra-v1/verify.mjs --require-holdout
```

Omit `--require-holdout` for a public checkout. Validation checks the bilingual
split, fixture references, contract coverage, the holdout digest when present,
and exact scripted and expected Janggi moves with the production rules engine.

Start the pinned application's production build on port 3221. The runner reads
the existing `OPENAI_API_KEY` environment variable or the project's ignored
`.env.local`. The fixture check does not contact the API.

```sh
npm run build
npm run start -- --hostname 127.0.0.1 --port 3221
# In another terminal
node --import tsx evals/terra-v1/run.mjs --mode fixtures --workers 2
node --import tsx evals/terra-v1/run.mjs --mode pilot --workers 4
node --import tsx evals/terra-v1/run.mjs --mode baseline --workers 4
node evals/terra-v1/audit.mjs evals/.raw/terra-baseline
node evals/terra-v1/report.mjs evals/.raw/terra-baseline/audited-summary.json
```

Each trial starts a new 1024 × 600 Chromium context. The fresh page registers
the app's real WebMCP handlers through the Playwright evaluation host. The
runner gives Terra those tool schemas and the applicable bilingual utterance,
records Responses API usage, drives scripted user gestures and observes the
screen and semantic state. The camera permission and image-generation
fixtures control outside dependencies. Any real Codex host approval or image
generation needs a separately recorded native run.

The audit reruns the same two conversation checks across every retained
trace and reports any changed grades beside the original score. It does not
alter or rerun model calls.

The code pins the main SHA, dataset hashes, runner hash, model, reasoning
effort, service tier and browser configuration. `pilot` selects 16 single
trials for checking the evaluator. `baseline` executes 64 language-specific
cases × three repetitions. Both modes retain per-trial traces locally. An
existing output directory can resume when the configuration matches.

## Metrics

| Measure | Definition |
| --- | --- |
| Trial success | Passed trials divided by scored trials. A timeout is a failed trial. Setup and transport failures remain visible and prevent release of an incomplete baseline. |
| Pass³ | Language-specific cases with three successes divided by cases with three scored trials. Both rounds and denominators are reported. |
| Time to first visible effect | First change on the case's selected screen signal from the initial request. The browser observer samples the live page every 75 ms. This measure can be present on a trial that ultimately failed. Cases without a required visible change have no such measurement. |
| Time to completion | First observed final UI outcome after the last required request or user action, or the final reply for clarification and refusal. Report p50 and p95 with the number of observed successful trials. |
| Model and tool timing | Sum of model request durations and WebMCP or browser tool durations per trial. Overlapping durations are reported separately from wall time. |
| Token and cost efficiency | Actual API usage at Standard public prices, with uncached input, cache hits, cache writes, and output counted at their corresponding rates. Include failed attempts in total usage and cost. Divide by successes for outcome efficiency. |

The report emits a four-panel trajectory for success, pass³, tail completion
latency and cost per successful outcome. The baseline is the first measured
point. Append measured candidate points later with separate acceptance
decisions. Compare candidates on the same development cases, retain failed
iterations, and use the sealed holdout for final confirmation. Critical
permission and mutation checks gate any efficiency improvement.
