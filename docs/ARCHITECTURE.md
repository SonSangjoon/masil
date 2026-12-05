# How MASIL keeps the Agent and the page in sync

The person and their Agent share one browser session. The Agent interprets the request.
MASIL owns the rules, the state on screen, and the result returned to the Agent.

## Where a request goes

The [home page](../src/app/page.tsx) renders
[MasilExperience](../src/features/experience/components/masil-experience.tsx).
Its [useExperience hook](../src/features/experience/use-experience.ts) connects the UI to
the same executor used by the [WebMCP provider](../src/features/webmcp/provider.ts).
The provider registers the [tool contract](../src/features/webmcp/contract.ts) with
`document.modelContext` and records the source, status, and session revision of each call.

`useExperience` combines eight session and navigation handlers with three for Janggi,
four for calligraphy, and five for the local support demo.
[useToolExecutor](../src/features/experience/tool-handlers.ts) dispatches calls by name.
TypeScript checks that every tool has a handler with the corresponding input type.

Each activity reads the same [session](../src/features/experience/session.ts).
The `SessionPatch` type limits which fields the activity can change. `updateSession`
merges the patch and updates a ref so the next tool sees the change even before React
finishes rendering. The
[session results](../src/features/experience/session-results.ts) describe the current
activity and available actions. For a board move, success also depends on what happens on screen.

## Follow one Janggi move

1. The Agent calls `masil_get_janggi_state` to read the position, turn, and legal moves.
   The person plays Cho and the Agent plays Han.
2. A gesture on the [board](../src/features/janggi/components/janggi-board.tsx) and an Agent
   call both reach `masil_move_janggi_piece` in [useJanggi](../src/features/janggi/use-janggi.ts).
   The hook checks the actor and turn. The [game model](../src/features/janggi/model/game.ts)
   validates the destination. A preview leaves the position unchanged. A board gesture
   confirms a Cho move directly. An Agent acting for Cho must supply `personConfirmed: true`.
3. The hook updates the position and waits for the board to report the matching move ID.
   If the animation is cancelled or times out after 4.5 seconds, the hook restores the
   previous position and returns an error.
4. If the Agent already called `masil_wait_for_person_janggi_move`, a completed board gesture
   resolves that call with the new position. The wait expires after 45 seconds. A gesture
   cannot wake an idle Agent.

## Other boundaries

The [calligraphy prompt](../src/features/calligraphy/components/character-prompt.tsx)
cycles through example phrases and brush styles the person can request from the Agent.
[useCalligraphy](../src/features/calligraphy/use-calligraphy.ts) validates the reference
before displaying it. Loading a reference leaves the camera off. Camera input requires
an explicit request and browser permission.

In the **local support demo**, the [review screen](../src/features/support-demo/components/support-overlay.tsx)
asks the person to confirm both the disclosure and the action. Editing the disclosure
clears both confirmations. The [support tools](../src/features/support-demo/use-support.ts)
require the current revision to create a [local handoff](../src/features/support-demo/model.ts).
No request goes to a service provider.

## How to verify a change

The [quick start](../README.md#quick-start) reproduces the [CI checks](../.github/workflows/ci.yml).
Hosted CI excludes tests tagged `@webgpu`. On a WebGPU machine, run both suites without
the filter to check [Janggi animation](../tests/webmcp/provider.spec.ts) and
[drawing on the canvas](../tests/experience/calligraphy-input.spec.ts).

`npm run eval:webmcp:verify` checks the [archived evaluation evidence](EVALUATION.md).
It does not rerun the Agent or measure task completion on the current revision.
