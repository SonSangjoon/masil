import { Mic } from "lucide-react";
import dynamic from "next/dynamic";
import type { RefObject } from "react";
import { useRotatingPromptIndex } from "../use-rotating-prompt";

import { CalligraphyCharacterPrompt } from "@/features/calligraphy/components/character-prompt";
import type { AirCalligraphyCanvasHandle } from "@/features/calligraphy/components/air-calligraphy-canvas";
import type { PendingCameraRequest } from "@/features/calligraphy/runtime/camera-source";
import type { JanggiGridPoint } from "@/features/janggi/model/game";
import type {
  MasilActivity as Activity,
  MasilLanguage as Language,
  MasilPresence as Presence,
  WebMcpProviderStatus as WebMcpStatus,
} from "@/features/webmcp/types";

import { ACTIVITY_CAPTIONS, DEFAULT_CHARACTER_CHOICES } from "../localization";
import {
  INITIAL_SESSION,
  type CharacterChoice,
  type CharacterChoiceRequest,
  type DemoSession,
} from "../session";
import { ConnectionGuideLink } from "./experience-controls";

const AirCalligraphyCanvas = dynamic(() =>
  import("@/features/calligraphy/components/air-calligraphy-canvas").then(
    (module) => module.AirCalligraphyCanvas,
  ),
);
const JanggiBoard = dynamic(() =>
  import("@/features/janggi/components/janggi-board").then(
    (module) => module.JanggiBoard,
  ),
);

type AgentPrompt = {
  announcement: string;
  fragment: string;
};

const AGENT_PROMPTS: Record<Language, readonly AgentPrompt[]> = {
  ko: [
    {
      announcement: "에이전트에게 서예를 시작해 줄 수 있는지 물어보세요.",
      fragment: "“서예를 시작해 줄래?”",
    },
    {
      announcement: "에이전트에게 장기 한 판 둘 수 있는지 물어보세요.",
      fragment: "“장기 한 판 둘래?”",
    },
    {
      announcement: "에이전트에게 추석을 한자로 써 달라고 물어보세요.",
      fragment: "“추석을 한자로 써 줄래?”",
    },
    {
      announcement: "에이전트에게 왼쪽 차를 움직여 달라고 물어보세요.",
      fragment: "“왼쪽 차를 움직여 줄래?”",
    },
    {
      announcement: "에이전트에게 새해 인사를 써 달라고 물어보세요.",
      fragment: "“새해 인사를 써 줄래?”",
    },
  ],
  en: [
    {
      announcement: "Ask your Agent to start a calligraphy session.",
      fragment: "start calligraphy",
    },
    {
      announcement: "Ask your Agent to play a game of Janggi.",
      fragment: "play a game of Janggi",
    },
    {
      announcement: "Ask your Agent to write Chuseok in Hanja.",
      fragment: "write Chuseok in Hanja",
    },
    {
      announcement: "Ask your Agent to move the left chariot.",
      fragment: "move the left chariot",
    },
    {
      announcement: "Ask your Agent to write a New Year greeting.",
      fragment: "write a New Year greeting",
    },
  ],
};

const AGENT_PROMPT_INTERVAL_MS = 2800;
const MASIL_HOME_CONTEXT_CLASS =
  "text-[clamp(1.05rem,2vw,1.25rem)] leading-[1.35] font-medium tracking-[-0.035em]";

export function HomeScreen({
  language,
  caption,
  onOpenConnectionGuide,
  onPrepareConnectionGuide,
  presence,
  status,
}: {
  language: Language;
  caption: string;
  onOpenConnectionGuide: () => void;
  onPrepareConnectionGuide: () => void;
  presence: Presence;
  status: WebMcpStatus;
}) {
  const connected = status === "connected";
  const checking = status === "checking";
  const isDefaultHeadline =
    caption === INITIAL_SESSION.caption ||
    caption === "오늘은 무엇을\n같이 해볼까요?";
  const headline = checking
    ? language === "ko"
      ? "연결을 확인하고 있어요"
      : "Checking the connection"
    : !connected
      ? language === "ko"
        ? "에이전트와 MASIL을 연결해 주세요"
        : "Connect your Agent to MASIL"
      : isDefaultHeadline
        ? language === "ko"
          ? INITIAL_SESSION.caption
          : "What would you like to do together?"
        : caption;

  return (
    <section className="relative z-10 min-h-[100svh] px-5 pt-20 text-center sm:px-8">
      <div className="masil-home-copy masil-copy-enter absolute inset-x-8 mx-auto max-h-[calc(100svh-var(--masil-home-anchor))] flex flex-col items-center">
        <h1
          aria-live="polite"
          className={
            MASIL_HOME_CONTEXT_CLASS +
            " masil-balance max-w-5xl wrap-anywhere text-[#655d57]"
          }
        >
          {headline}
        </h1>
        {connected ? (
          <HomePrompt language={language} presence={presence} />
        ) : !checking ? (
          <>
            <p className="masil-balance mt-4 max-w-[32rem] text-[0.9rem] leading-6 tracking-[-0.015em] text-[#655e58] sm:text-[0.96rem]">
              {language === "ko"
                ? "ChatGPT에서는 링크만 열면 되고, Chrome은 처음 한 번만 설정하면 돼요."
                : "Open the link in ChatGPT, or complete a one-time setup in Chrome."}
            </p>
            <div className="mt-5">
              <ConnectionGuideLink
                language={language}
                onClick={onOpenConnectionGuide}
                onPreparePanel={onPrepareConnectionGuide}
                testId="home-connection-guide"
              />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

export function ActivityWorld({
  activity,
  paused,
  calligraphyCanvasRef,
  cameraRequest,
  characterRequest,
  drawWithoutCamera,
  language,
  session,
  onCalligraphyWritingStateChange,
  onCameraStateChange,
  onCharacterChoice,
  onClearCalligraphy,
  onJanggiMoveAnimationComplete,
  onJanggiPersonMove,
  onRequestCamera,
  onStopCamera,
}: {
  activity: Activity;
  paused: boolean;
  calligraphyCanvasRef: RefObject<AirCalligraphyCanvasHandle | null>;
  cameraRequest: PendingCameraRequest | null;
  characterRequest: CharacterChoiceRequest | null;
  drawWithoutCamera: boolean;
  language: Language;
  session: DemoSession;
  onCalligraphyWritingStateChange: (active: boolean) => void;
  onCameraStateChange: (
    state: "requesting" | "hand" | "fallback",
    reason?: string,
  ) => void;
  onCharacterChoice: (choice: CharacterChoice) => void;
  onClearCalligraphy: () => void;
  onJanggiMoveAnimationComplete: (moveId: string) => void;
  onJanggiPersonMove: (
    pieceId: string,
    destination: JanggiGridPoint,
    spokenMove: string,
  ) => Promise<void>;
  onRequestCamera: () => void;
  onStopCamera: () => void;
}) {
  if (activity === "janggi") {
    return (
      <JanggiBoard
        paused={paused}
        activeMove={session.janggiActiveMove}
        game={session.janggiGame}
        language={language}
        moveState={session.janggiMove}
        onMoveAnimationComplete={onJanggiMoveAnimationComplete}
        onPersonMove={onJanggiPersonMove}
      />
    );
  }

  if (characterRequest || !session.calligraphy.character) {
    return (
      <CalligraphyCharacterPrompt
        language={language}
        request={
          characterRequest ?? {
            question: ACTIVITY_CAPTIONS.calligraphy[language],
            choices: DEFAULT_CHARACTER_CHOICES[language],
          }
        }
        onChoose={onCharacterChoice}
      />
    );
  }

  return (
    <AirCalligraphyCanvas
      ref={calligraphyCanvasRef}
      paused={paused}
      cameraRequest={cameraRequest}
      drawWithoutCamera={drawWithoutCamera}
      character={session.calligraphy.character}
      language={language}
      onWritingStateChange={onCalligraphyWritingStateChange}
      onCameraStateChange={onCameraStateChange}
      onClear={onClearCalligraphy}
      onRequestCamera={onRequestCamera}
      onStopCamera={onStopCamera}
      referenceImageAlt={session.calligraphy.referenceImageAlt}
      referenceImageUrl={session.calligraphy.referenceImageUrl ?? undefined}
    />
  );
}

function HomePrompt({
  language,
  presence,
}: {
  language: Language;
  presence: Presence;
}) {
  const active = presence !== "ready" && presence !== "connected";
  const isRotatingPrompt = presence === "ready";
  const promptIndex = useRotatingPromptIndex(
    AGENT_PROMPTS[language].length, AGENT_PROMPT_INTERVAL_MS, isRotatingPrompt,
  );

  const prompt = AGENT_PROMPTS[language][promptIndex];
  const promptPrefix = language === "ko" ? "에이전트에게" : "Ask your Agent to";
  const promptSuffix = language === "ko" ? "라고 물어보세요" : "";

  return (
    <div
      className={`masil-home-tip mt-5 inline-flex w-full items-center justify-center gap-3 rounded-full border border-black/[0.055] bg-white/64 px-5 py-3 shadow-[0_18px_52px_rgba(76,52,39,0.1)] backdrop-blur-md ${language === "ko" ? "max-w-[44rem]" : "max-w-[38rem]"}`}
    >
      <span className="sr-only">{prompt.announcement}</span>
      <span
        aria-hidden="true"
        className={`masil-home-tip-icon grid size-14 shrink-0 place-items-center rounded-full border border-[#b65f49]/10 bg-[#b65f49]/[0.08] text-[#a44f3b] ${active ? "masil-mic-active" : ""}`}
      >
        <Mic className="size-7" strokeWidth={1.8} />
      </span>
      <span
        aria-hidden="true"
        className="relative block min-w-0 text-[1.55rem] leading-[1.28] font-medium tracking-[-0.04em] text-[#2b2724]"
      >
        {isRotatingPrompt ? (
          <span className="flex min-w-0 flex-wrap items-center justify-center gap-2">
            <span className="shrink-0 whitespace-nowrap text-[#5f5751]">
              {promptPrefix}
            </span>
            <span
              className={`relative grid h-8 shrink-0 place-items-center overflow-hidden ${
                language === "ko" ? "w-[17.5rem]" : "w-[18rem]"
              }`}
              data-testid="agent-prompt-fragment"
            >
              <span
                key={`${language}-${prompt.fragment}`}
                className="masil-prompt-swap absolute inset-x-0 whitespace-nowrap text-center font-semibold text-[#a34e3a]"
              >
                {prompt.fragment}
              </span>
            </span>
            {promptSuffix ? (
              <span className="shrink-0 whitespace-nowrap text-[#5f5751]">
                {promptSuffix}
              </span>
            ) : null}
          </span>
        ) : (
          <span className="masil-balance block">{prompt.announcement}</span>
        )}
      </span>
    </div>
  );
}

export function AgentSceneCaption({
  caption,
  language,
  presence,
}: {
  caption: string;
  language: Language;
  presence: Presence;
}) {
  const active = presence !== "ready" && presence !== "connected";
  return (
    <div className="pointer-events-none absolute inset-x-8 bottom-[20px] z-40 flex justify-center">
      <div
        role="status"
        lang={language}
        aria-label={caption}
        className="flex min-w-0 max-w-4xl items-center gap-3 rounded-3xl border border-black/[0.055] bg-white/70 p-[8px] pr-5 text-[#5f5751] shadow-[0_14px_42px_rgba(76,52,39,0.07)] backdrop-blur-md"
      >
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-items-center rounded-full border border-[#b65f49]/10 bg-[#b65f49]/[0.08] text-[#a44f3b] ${active ? "masil-mic-active" : ""}`}
        >
          <Mic className="size-4" strokeWidth={1.8} />
        </span>
        <span
          className="pointer-events-auto max-h-[calc(var(--calligraphy-caption-space)-50px)] min-w-0 overflow-y-auto text-base leading-[1.375] text-balance wrap-anywhere"
        >
          {caption}
        </span>
      </div>
    </div>
  );
}
