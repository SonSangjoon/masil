import type { SupportDraft, LocalHandoff } from "@/features/support-demo/model";
import type { CalligraphyReferenceValidation } from "@/features/calligraphy/runtime/reference-image";
import {
  createInitialJanggiGame,
  type JanggiGameState,
  type JanggiMove,
  type JanggiMoveState,
} from "@/features/janggi/model/game";
import { getValidMasilActions } from "@/features/webmcp/contract";
import type {
  MasilActivity,
  MasilCalligraphyInputMode,
  MasilPresence,
  MasilStage,
  MasilToolName,
} from "@/features/webmcp/types";

export type WebMcpDrawerView = "overview" | "connection";
export type DemoSession = {
  stage: MasilStage;
  activity: MasilActivity | null;
  revision: number;
  caption: string;
  calligraphy: {
    character: string;
    reading: string;
    meaning: string;
    referenceImageUrl: string | null;
    referenceImageAlt: string;
    referenceValidation: CalligraphyReferenceValidation | null;
  };
  janggiMove: JanggiMoveState;
  janggiActiveMove: JanggiMove | null;
  janggiGame: JanggiGameState;
  support: SupportDraft | null;
  handoff: LocalHandoff | null;
};

export type CharacterChoice = {
  character: string;
  label: string;
  reading: string;
  meaning: string;
};

export type CharacterChoiceRequest = {
  question: string;
  choices: CharacterChoice[];
};

export type CharacterChoiceResolution = {
  choice: CharacterChoice;
  source: "person-gesture" | "agent-reference";
};

export const MAX_CALLIGRAPHY_CHARACTERS = 4;
export const PERSON_JANGGI_SIDE = "cho" as const;
export const AGENT_JANGGI_SIDE = "han" as const;

export const INITIAL_SESSION: DemoSession = {
  stage: "home",
  activity: null,
  revision: 0,
  caption: "오늘은 무엇을 같이 해볼까요?",
  calligraphy: {
    character: "",
    reading: "",
    meaning: "",
    referenceImageUrl: null,
    referenceImageAlt: "",
    referenceValidation: null,
  },
  janggiMove: "idle",
  janggiActiveMove: null,
  janggiGame: createInitialJanggiGame(),
  support: null,
  handoff: null,
};

export function stagePresence(stage: MasilStage): MasilPresence {
  if (stage === "review") return "awaiting";
  if (stage === "handoff") return "connected";
  return "ready";
}

export function validActions(
  session: DemoSession,
  calligraphyInputMode: MasilCalligraphyInputMode = "idle",
): MasilToolName[] {
  return getValidMasilActions({
    stage: session.stage,
    activity: session.activity,
    hasCalligraphyReference: Boolean(session.calligraphy.character),
    calligraphyInputMode,
    janggiTurn: session.janggiGame.turn,
    supportDisclosureConfirmed: Boolean(session.support?.disclosureConfirmed),
    supportActionConfirmed: Boolean(session.support?.actionConfirmed),
  });
}

export function referenceTransport(referenceImageUrl: string | null) {
  if (!referenceImageUrl) return "none";
  if (referenceImageUrl.startsWith("data:")) return "data-url";
  const parsed = new URL(referenceImageUrl, window.location.href);
  return parsed.origin === window.location.origin
    ? "same-origin-url"
    : "https-url";
}

export function publicCalligraphyState(
  calligraphy: DemoSession["calligraphy"],
) {
  return {
    character: calligraphy.character,
    reading: calligraphy.reading,
    meaning: calligraphy.meaning,
    referenceImageAlt: calligraphy.referenceImageAlt,
    referenceImagePresent: Boolean(calligraphy.referenceImageUrl),
    referenceImageTransport: referenceTransport(calligraphy.referenceImageUrl),
    referenceValidation: calligraphy.referenceValidation,
  };
}
