import { CALLIGRAPHY_REFERENCE_SPEC } from "@/features/calligraphy/runtime/reference-image";
import { publicJanggiState } from "@/features/janggi/model/game";
import {
  MASIL_HUMAN_ONLY_ACTIONS,
  MASIL_SINGLE_AGENT_BOUNDARY,
  MASIL_TOOL_LABELS,
  MASIL_TOOL_NAMES,
  MASIL_WEBMCP_CONTRACT_HASH,
  MASIL_WEBMCP_CONTRACT_VERSION,
} from "@/features/webmcp/contract";
import type {
  MasilLanguage,
  MasilPresence,
  MasilInspectorTab,
  MasilCalligraphyInputMode,
} from "@/features/webmcp/types";
import {
  PERSON_JANGGI_SIDE,
  AGENT_JANGGI_SIDE,
  validActions,
  publicCalligraphyState,
  type DemoSession,
} from "./session";
import { toolResult } from "./tool-handlers";

export function capabilitiesResult(
  current: DemoSession,
  calligraphyInputMode: MasilCalligraphyInputMode,
) {
  return toolResult("Read MASIL's declared WebMCP capabilities.", {
    provider: "MASIL",
    purpose:
      "Turn ordinary speech into person-controlled visual activities and explicit, reviewable help workflows.",
    ...MASIL_SINGLE_AGENT_BOUNDARY,
    contractVersion: MASIL_WEBMCP_CONTRACT_VERSION,
    contractHash: MASIL_WEBMCP_CONTRACT_HASH,
    toolCount: MASIL_TOOL_NAMES.length,
    tools: MASIL_TOOL_NAMES.map((toolName) => ({
      name: toolName,
      label: MASIL_TOOL_LABELS[toolName],
    })),
    interface: {
      setLanguage: "masil_set_language",
      inspectWebMcp: "masil_set_webmcp_panel",
      readExecutionLog: "masil_get_execution_log",
      returnHome: "masil_go_home",
    },
    scenarios: {
      calligraphy: {
        discoverAndAsk: "masil_open_activity",
        generateAndPlaceReference: "masil_set_calligraphy_reference",
        startAirWriting: "masil_start_calligraphy_camera",
        stopAirWriting: "masil_stop_calligraphy_camera",
        clearHumanStrokes: "masil_clear_calligraphy",
        referenceAssetContract: CALLIGRAPHY_REFERENCE_SPEC,
        cameraBoundary:
          "The Agent may request air writing only after the person explicitly asks. The browser permission prompt remains person-controlled; denial falls back to direct drawing.",
        requiredSequence: [
          "Open calligraphy only after the person asks.",
          "If the person names a phrase, generate or post-process one 1536x1024 PNG/WebP with real alpha and black ink only.",
          "Call masil_set_calligraphy_reference and wait for its pixel gate. Never claim placement before success.",
          "On a validation error, fix the named alpha, ratio, size, ink, or margin defect and retry.",
          "Call masil_start_calligraphy_camera only after an explicit request to begin air writing.",
        ],
      },
      janggi: {
        open: "masil_open_activity",
        readBoardAndLegalMoves: "masil_get_janggi_state",
        waitForPersonBoardGesture: "masil_wait_for_person_janggi_move",
        previewOrExecuteMove: "masil_move_janggi_piece",
        turnContract: {
          personSide: PERSON_JANGGI_SIDE,
          agentSide: AGENT_JANGGI_SIDE,
          interaction:
            "Each move tool call stays pending until its visible vGPU animation completes. A person move returns shouldAgentReply=true so the same user Agent can choose and play Han's reply. After the Agent reply, the next spoken move begins a new user-Agent turn.",
          futureSpeechBoundary:
            "The page does not keep a WebMCP call open while waiting for a future voice utterance owned by the user Agent.",
        },
        rules:
          "The provider validates turn, blocking paths, palace lines, cannon screens and cannon restrictions, check, captures, bikjang, and pass eligibility before changing the board.",
      },
      support: {
        openPrivateDraft: "masil_open_support_note",
        preparePersonReview: "masil_prepare_support_review",
        createConfirmedDemoHandoff: "masil_create_local_handoff",
      },
    },
    humanOnlyActions: MASIL_HUMAN_ONLY_ACTIONS,
    validNextActions: validActions(current, calligraphyInputMode),
  });
}

export function sessionResult(
  current: DemoSession,
  {
    language,
    inspector,
    presence,
    calligraphyInputMode,
  }: {
    language: MasilLanguage;
    inspector: { open: boolean; tab: MasilInspectorTab };
    presence: MasilPresence;
    calligraphyInputMode: MasilCalligraphyInputMode;
  },
) {
  const janggiGame = current.janggiGame;
  return toolResult("Read the exact shared MASIL page state.", {
    stage: current.stage,
    activity: current.activity,
    revision: current.revision,
    caption: current.caption,
    language,
    inspector,
    presence,
    calligraphy: publicCalligraphyState(current.calligraphy),
    calligraphyInputMode,
    janggiMove: current.janggiMove,
    support: current.support,
    handoff: current.handoff,
    awaitingCharacterChoice:
      current.stage === "activity" &&
      current.activity === "calligraphy" &&
      !current.calligraphy.character,
    janggi:
      current.activity === "janggi"
        ? {
            ...publicJanggiState(janggiGame),
            personSide: PERSON_JANGGI_SIDE,
            agentSide: AGENT_JANGGI_SIDE,
            turnOwner:
              janggiGame.turn === PERSON_JANGGI_SIDE ? "person" : "agent",
          }
        : null,
    validNextActions: validActions(current, calligraphyInputMode),
    humanOnlyActions: MASIL_HUMAN_ONLY_ACTIONS,
    localDemoOnly: true,
  });
}
