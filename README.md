# MASIL — Reconnecting Korean Elders to Creative Life

**Winner · OpenAI WebMCP Challenge 2026**

[Official winners](https://openai.com/webmcp-challenge/#winning-teams) · [OpenAI Developers on X](https://x.com/OpenAIDevs/status/2104617398980809040) · [Devpost submission](https://devpost.com/software/masil-reconnecting-korean-elders-to-creative-life) · [Live demo](https://masil-webmcp.vercel.app)

**Desktop only.** The demo requires a browser viewport of at least **1024 × 600 CSS pixels**.

[![MASIL home screen with its living Orb and an active WebMCP connection](docs/assets/screenshots/masil-home.jpg)](https://masil-webmcp.vercel.app)

[![OpenAI’s WebMCP Challenge announcement, from the page header to MASIL in the first row of Winning teams](docs/assets/screenshots/masil-openai-webmcp-winner.jpg)](https://openai.com/webmcp-challenge/#winning-teams)

> **Korean elders living alone can lose access to the places that sustained their creative lives.
> The web may be the only path left, yet its interface can become a second closed door.**

**MASIL uses WebMCP to turn Agent access into human participation. Korean elders can return to
meaningful creative activity—and expand what is possible—without first mastering the web
interface.**

`MASIL` (마실) means casually stepping out into the neighborhood—a small trip that is no longer easy
for the people this project serves.

## The problem

Korean elders represented **20.3% of the population** in 2025, according to the
[Ministry of Data and Statistics](https://www.mods.go.kr/board.es?act=view&bid=10820&list_no=438832&mid=a10301010000),
and the [2024 census](https://www.kostat.go.kr/boardDownload.es?bid=203&list_no=437767&seq=3) counted
**2.289 million one-person households** in that age group. Yet the [2025 Digital Divide Survey](https://www.nia.or.kr/site/nia_kor/ex/bbs/View.do?bcIdx=29168&cbIdx=81623)
scored the older-adult group at **95.4 for digital access but only 56.2 for digital capability**.
A device can be within reach while the activity remains out of reach.

For a homebound Korean elder, the exclusion can happen twice: the physical place that sustained
creative and social life becomes unreachable, while the web alternative introduces unfamiliar
menus, modes, coordinates, and controls.

### Why calligraphy and Janggi?

They are two forms of living Korean heritage sustained through practice and shared place.

- **Calligraphy** appears in national [senior-welfare guidance](https://www.kcpass.or.kr/fileDownload?fileDownType=C&fileId=2&paramMenuId=MENU002030702000000&titleId=tAlhPvqA4H)
  and across multiple centers in a [2025 local program guide](https://health.saha.go.kr/edu/Downfiles/sahaedu_info_202509.pdf).
  Each new phrase and style can require a reference traditionally prepared by a teacher.
- **Janggi** has long served as social infrastructure as well as a game. At Seoul's Tapgol Park,
  a [30-year tradition](https://v.daum.net/v/20250825200046781) gathered play, debate, and
  conversation; [later reporting](https://www.hankookilbo.com/news/article/A2026011018500002067)
  described the community dispersing after the boards were removed.

## What MASIL makes possible

> **The Agent expands what is possible. WebMCP turns that capability into a live activity the
> elder can enter and continue without first learning the interface.**

MASIL is a live creative space where the elder begins with familiar language, receives an Agent
contribution through WebMCP, and continues the same activity directly.

| Approach | What it provides | Where it stops |
| --- | --- | --- |
| Voice Agent alone | Language understanding and generation | It can answer or create an asset, but the result remains outside a live activity. |
| Fixed accessible UI alone | Visible state and human-operable controls | The elder must still learn its controls and remain within predetermined content. |
| **Agent + WebMCP + live Web UI** | Generation, interpretation, provider-owned state, and bidirectional interaction | Agent access becomes participation in one visible, continuing activity. |

### Calligraphy: imagination beyond a fixed library

**Need:** A fixed library cannot anticipate every phrase or brush style, and the teacher who once
prepared a reference may no longer be within reach.

**Experience:** The Agent creates the requested reference; WebMCP places it on the live canvas as a
separate layer; the elder writes over it. Every request can become a new starting point, so the
activity is no longer confined to material someone prepared in advance.

![On the MASIL canvas, 설 is traced in black ink and the brush begins 날 over the pale guide for 설날 (Lunar New Year).](docs/assets/screenshots/masil-calligraphy.jpg)

### Janggi: familiar language becomes a complete match

**Need:** Decades of Janggi experience do not teach coordinates, piece IDs, or web-game controls.

**Experience:** WebMCP supplies the live position, turn, and legal moves; the Agent resolves the
elder's familiar shorthand; MASIL validates the move. The Agent takes the other side, and the
elder's direct move returns to it so the same match continues.

![A red Cho soldier captures a blue Han soldier on the 3D Janggi board. The caption beside the board says it is the Agent’s turn.](docs/assets/screenshots/masil-janggi-capture.jpg)

## Why WebMCP is necessary

```text
elder's words
→ Agent interpretation or generation
→ WebMCP tool
→ MASIL validation and visible state
→ elder's direct action
→ waiting Agent continues from the changed state
```

An Agent alone does not own MASIL's canvas, board, rules, turn order, or valid actions. Computer Use
can click visible controls, but it must infer meaning and state from a human-facing interface. A
fixed UI can hold state, but it cannot generate every creative starting point or understand evolving
human language.

WebMCP lets the Agent turn the elder's familiar words and newly generated ideas into a live web
activity, then continue from what happens on the page. The elder no longer has to learn the
interface before creating or playing; the activity can begin in familiar language and keep
expanding through the Agent.

## Verification status

MASIL was evaluated across 25 ordered official iterations using 15 frozen scenarios and two
independent repetitions per scenario. The no-WebMCP control completed 6 of 30 sessions (20.0%);
the retained `iteration-008` WebMCP candidate completed 28 of 30 (93.3%). The evaluation measures
the requested visible activity—not merely whether a tool was called. These results support the
recorded task-completion claim, not accessibility outcomes, adoption, institutional value, or a
reduction in social isolation.

![MASIL WebMCP task success, Agent token, and wall-time trajectory across 25 official iterations](evals/optimization/trajectory.svg)

See [Evaluation](docs/EVALUATION.md) for the complete 001–025 record and evidence, and
[WebMCP design](docs/WEBMCP.md) for the technical contract.

## Built for one continuing experience

MASIL uses the elder's existing Agent rather than embedding a second conversational model. It
registers semantic tools with `document.modelContext.registerTool()` and returns structured state
after each operation. The application uses Next.js, React, and TypeScript; WebGPU and Vercel Labs'
`vGPU` render the creative spaces, while ONNX Runtime Web supports local hand tracking.

## Documentation

- [Documentation guide](docs/README.md) — choose the right document by question
- [Code walkthrough](docs/ARCHITECTURE.md) — trace a board move from the person or Agent through validation, rendering, and the tool response
- [Product definition](docs/PRODUCT.md) — audience, capability, principles, and non-goals
- [Creative service design](docs/SERVICE-DESIGN.md) — calligraphy and Janggi journeys
- [WebMCP design](docs/WEBMCP.md) — tools, state, validation, and bidirectional interaction
- [Evaluation](docs/EVALUATION.md) — frozen tasks, iterations, results, and evidence gate
- [Evidence and Korean context](docs/EVIDENCE.md) — sources, interpretations, and claim ceilings
- [Long-term vision](docs/VISION.md) — conditional social and institutional hypotheses

## Long-term direction

MASIL begins with creative life because it must be valuable before it asks for trust. Only after
that experience proves useful could it become a voluntary path to human support, as described in
the [long-term vision](docs/VISION.md).

The local support demo lets a person edit a request and confirm the wording and next step
separately. It creates a task card in the current browser tab without contacting a support provider.

![A sample request about interrupted side-dish deliveries with separate confirmations for the message and the local task card.](docs/assets/screenshots/masil-support.jpg)

## Quick start

MASIL uses Node.js 24, npm, Next.js App Router, TypeScript, and ESLint.

```bash
npm ci
npm run dev
```

Open the local URL in an Agent host with WebMCP support. To reproduce the
[CI checks](.github/workflows/ci.yml), stop the development server and run the following commands.

```bash
npm run lint
npm run typecheck
npm run eval:webmcp:verify
npm run build
npx playwright install --no-shell chromium
MASIL_TEST_PRODUCTION=1 npm run test:webmcp -- --grep-invert @webgpu
MASIL_TEST_PRODUCTION=1 npm run test:experience -- --grep-invert @webgpu
```

On Linux, add `--with-deps` to the Chromium install command if browser dependencies are missing.
On a machine with WebGPU, omit `-- --grep-invert @webgpu` from both test commands to include
the rendering tests.

Deployment uses Vercel's Git integration. Pull requests create Preview deployments, and `main`
deploys to [masil-webmcp.vercel.app](https://masil-webmcp.vercel.app). No Vercel deployment token
is stored in this repository.

## License

MASIL is licensed under the [MIT License](LICENSE). Third-party software, fonts, and media retain
their own licenses.
