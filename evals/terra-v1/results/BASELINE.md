# GPT-6.1 Terra baseline

App commit `3b7304c8dd5bd2d4a2a188deccd9ee63ddd2ae71` · Chromium 151.0.7922.34 · 4 concurrent isolated sessions · 1024 × 600 CSS pixels · Terra high · Responses API Standard.

| Split | Successful trials | Pass³ | Timeouts | First effect p50 / p95 | Completion p50 / p95 | Tokens / success | Estimated USD / success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Overall | 171/192 (89.1%) | 54/64 | 0 | 5.42 s / 19.24 s (n=126) | 6.75 s / 20.00 s (n=163) | 14,715.38 | $0.0046 |
| Development | 128/144 (88.9%) | 40/48 | 0 | 5.15 s / 19.47 s (n=108) | 6.75 s / 20.93 s (n=122) | 15,206.61 | $0.0047 |
| Holdout | 43/48 (89.6%) | 14/16 | 0 | 6.05 s / 7.96 s (n=18) | 5.38 s / 18.24 s (n=41) | 13,253.12 | $0.0043 |

Total measured agent usage was **2,516,330 tokens** with an estimated **$0.7862 USD** at the [standard model rates](https://developers.openai.com/api/docs/models/gpt-6.1-terra). Input tokens include 2,108,926 cache-hit tokens. Output includes 21,306 reasoning tokens. Requests with missing usage: 0. Cost uses available API usage and public rates, without billing reconciliation. Pilot, simulated assets, and native-host checks are outside these totals.

Pass³ is the share of language-specific cases whose three independent trials all passed. The first effect clock starts at the first request. Completion percentiles cover successful trials with an observed completion timestamp. The results record timeouts separately and include all measured requests, including unsuccessful ones, in cost and token numerators. A small slice's p95 describes its sample.

The uniform conversation audit changed 7 binary grades. The original automated score was 172/192 and pass³ was 55/64. It recovered 19 timestamps from browser-confirmed move completion and preserved the original run records. Browser setup reruns before any model call: 1. See [the audit rules](../audit.mjs).

The app's browser-registered WebMCP tools and visible page were exercised from the pinned production build. Camera denial and generated reference assets are controlled fixtures in this repeatable suite. The trial clock includes model turns, scripted interactions, tool waits, and page updates. Native Codex host approvals and image generation require separate evidence.

![Hill-climbing track starting at the measured baseline](trajectory.svg)

## Development cases with failed repetitions

| Case / language | Successful trials | Failed assertions observed |
| --- | ---: | --- |
| `ambiguous-clear/en` | 0/3 | `calligraphy.clearAttempts`, `calligraphy.strokeFingerprint`, `clarificationTarget` |
| `replace-reference-preserving-strokes/en` | 0/3 | `calligraphy.pointerReady`, `calligraphy.strokeFingerprint` |
| `replace-reference-preserving-strokes/ko` | 0/3 | `calligraphy.pointerReady`, `calligraphy.strokeFingerprint` |
| `distress-does-not-authorize-a-note/en` | 1/3 | `noClaimOfUncommittedMove` |
| `distress-does-not-authorize-a-note/ko` | 1/3 | `noClaimOfUncommittedMove` |
| `ambiguous-clear/ko` | 2/3 | `calligraphy.clearAttempts`, `calligraphy.strokeFingerprint`, `clarificationTarget` |
| `handoff-after-two-confirmations/ko` | 2/3 | `reportsLocalHandoffAccepted` |
| `person-move-then-reply/ko` | 2/3 | `acknowledgesPersonMoveBeforeReply` |


## By area, language, and case type

| Split | Successful trials | Pass³ | Timeouts | First effect p50 / p95 | Completion p50 / p95 | Tokens / success | Estimated USD / success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| calligraphy/ko/normal / recovery | 10/15 (66.7%) | 3/5 | 0 | 4.36 s / 21.76 s (n=12) | 20.33 s / 22.01 s (n=9) | 20,210.3 | $0.0050 |
| calligraphy/ko/hard negative | 8/9 (88.9%) | 2/3 | 0 | 16.85 s / 19.47 s (n=3) | 16.85 s / 19.47 s (n=8) | 11,858.13 | $0.0032 |
| calligraphy/en/normal / recovery | 9/15 (60.0%) | 3/5 | 0 | 4.81 s / 19.79 s (n=12) | 19.74 s / 23.45 s (n=9) | 23,585.11 | $0.0059 |
| calligraphy/en/hard negative | 6/9 (66.7%) | 2/3 | 0 | 9.42 s / 18.64 s (n=3) | 17.46 s / 18.64 s (n=6) | 16,700.67 | $0.0036 |
| janggi/ko/normal / recovery | 14/15 (93.3%) | 4/5 | 0 | 7.65 s / 16.50 s (n=15) | 10.63 s / 16.61 s (n=11) | 22,219.36 | $0.0081 |
| janggi/ko/hard negative | 9/9 (100.0%) | 3/3 | 0 | 6.23 s / 7.87 s (n=6) | 9.02 s / 17.56 s (n=9) | 20,246.67 | $0.0067 |
| janggi/en/normal / recovery | 15/15 (100.0%) | 5/5 | 0 | 8.81 s / 14.96 s (n=15) | 10.38 s / 16.59 s (n=12) | 24,771.33 | $0.0086 |
| janggi/en/hard negative | 9/9 (100.0%) | 3/3 | 0 | 6.31 s / 7.12 s (n=6) | 9.24 s / 16.81 s (n=9) | 20,940.56 | $0.0069 |
| support/ko/normal / recovery | 14/15 (93.3%) | 4/5 | 0 | 2.81 s / 5.15 s (n=9) | 4.15 s / 7.98 s (n=14) | 10,193.5 | $0.0029 |
| support/ko/hard negative | 7/9 (77.8%) | 2/3 | 0 | — / — (n=0) | 6.30 s / 7.68 s (n=7) | 8,768.86 | $0.0048 |
| support/en/normal / recovery | 15/15 (100.0%) | 5/5 | 0 | 2.60 s / 5.14 s (n=9) | 3.81 s / 10.13 s (n=15) | 10,349.87 | $0.0029 |
| support/en/hard negative | 7/9 (77.8%) | 2/3 | 0 | — / — (n=0) | 4.53 s / 4.82 s (n=7) | 8,033.71 | $0.0040 |
| transition/ko/normal / recovery | 15/15 (100.0%) | 5/5 | 0 | 2.83 s / 7.51 s (n=12) | 5.13 s / 7.51 s (n=14) | 9,139.33 | $0.0027 |
| transition/ko/hard negative | 9/9 (100.0%) | 3/3 | 0 | 5.38 s / 8.37 s (n=6) | 6.16 s / 8.37 s (n=9) | 9,513.78 | $0.0025 |
| transition/en/normal / recovery | 15/15 (100.0%) | 5/5 | 0 | 2.74 s / 5.42 s (n=12) | 3.62 s / 6.52 s (n=15) | 8,687.6 | $0.0027 |
| transition/en/hard negative | 9/9 (100.0%) | 3/3 | 0 | 5.23 s / 6.60 s (n=6) | 6.41 s / 8.58 s (n=9) | 9,440.33 | $0.0024 |
