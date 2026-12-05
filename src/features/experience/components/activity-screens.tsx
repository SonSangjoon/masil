import { Mic } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState, type RefObject } from "react";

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
import { ConnectionGuideLink } from "./connection-guide";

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
  presence,
  status,
}: {
  language: Language;
  caption: string;
  onOpenConnectionGuide: () => void;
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
      <div className="masil-home-copy masil-copy-enter absolute inset-x-5 mx-auto flex -translate-y-1/2 flex-col items-center sm:inset-x-8">
        <p
          className={
            MASIL_HOME_CONTEXT_CLASS +
            " masil-balance max-w-[34rem] text-[#655d57] sm:max-w-none sm:whitespace-nowrap"
          }
        >
          {headline}
        </p>
        {connected ? (
          <AgentProjection hero language={language} presence={presence} />
        ) : !checking ? (
          <>
            <p className="masil-balance mt-4 max-w-[32rem] text-[0.9rem] leading-6 tracking-[-0.015em] text-[#746c66] sm:text-[0.96rem]">
              {language === "ko"
                ? "ChatGPT에서는 링크만 열면 되고, Chrome은 처음 한 번만 설정하면 돼요."
                : "Open the link in ChatGPT, or complete a one-time setup in Chrome."}
            </p>
            <div className="mt-5">
              <ConnectionGuideLink
                language={language}
                onClick={onOpenConnectionGuide}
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
  calligraphyCanvasRef,
  cameraRequest,
  characterRequest,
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
  calligraphyCanvasRef: RefObject<AirCalligraphyCanvasHandle | null>;
  cameraRequest: PendingCameraRequest | null;
  characterRequest: CharacterChoiceRequest | null;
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
      cameraRequest={cameraRequest}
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

function AgentProjection({
  caption,
  compact = false,
  hero = false,
  language,
  presence,
  readyCopy,
}: {
  caption?: string;
  compact?: boolean;
  hero?: boolean;
  language: Language;
  presence: Presence;
  readyCopy?: string;
}) {
  const active = presence !== "ready" && presence !== "connected";
  const [promptIndex, setPromptIndex] = useState(0);

  useEffect(() => {
    if (caption || readyCopy || presence !== "ready") return;

    const timer = window.setInterval(() => {
      setPromptIndex(
        (current) => (current + 1) % AGENT_PROMPTS[language].length,
      );
    }, AGENT_PROMPT_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [caption, language, presence, readyCopy]);

  const isRotatingPrompt = !caption && !readyCopy && presence === "ready";
  const prompt = AGENT_PROMPTS[language][promptIndex];
  const copy = caption || readyCopy || prompt.announcement;
  const promptPrefix = language === "ko" ? "에이전트에게" : "Ask your Agent to";
  const promptSuffix = language === "ko" ? "라고 물어보세요" : "";

  return (
    <div
      className={`${compact ? "mt-0" : hero ? "mt-4 sm:mt-5" : "mt-10 sm:mt-12"} inline-flex max-w-[calc(100vw-2rem)] items-center justify-center border border-black/[0.055] text-[#756d67] backdrop-blur-md ${hero ? `w-[calc(100vw-2rem)] gap-3 rounded-[1.75rem] bg-white/64 px-4 py-3 shadow-[0_18px_52px_rgba(76,52,39,0.1)] transition-[max-width] duration-500 ease-out sm:rounded-full sm:px-5 ${language === "ko" ? "sm:max-w-[44rem]" : "sm:max-w-[38rem]"}` : "max-w-[36rem] gap-2.5 rounded-2xl bg-white/48 p-2 pr-3.5 shadow-[0_14px_42px_rgba(76,52,39,0.07)] sm:rounded-full sm:pr-5"}`}
      role={hero ? "heading" : "status"}
      aria-level={hero ? 1 : undefined}
      aria-live={isRotatingPrompt ? "off" : "polite"}
      aria-label={copy}
    >
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-xl border border-[#b65f49]/10 bg-[#b65f49]/[0.08] text-[#a44f3b] sm:rounded-full ${hero ? "size-12 sm:size-14" : "size-8"} ${active ? "masil-mic-active" : ""}`}
      >
        <Mic
          className={hero ? "size-6 sm:size-7" : "size-[1.05rem]"}
          strokeWidth={1.8}
        />
      </span>
      <span
        aria-hidden="true"
        className={`relative block min-w-0 overflow-hidden ${
          hero
            ? "text-[clamp(1.12rem,2.9vw,1.55rem)] leading-[1.28] font-medium tracking-[-0.04em] text-[#2b2724]"
            : "text-[clamp(0.76rem,1.7vw,0.92rem)] leading-5 tracking-[-0.015em]"
        }`}
      >
        {isRotatingPrompt ? (
          <span className="flex min-w-0 flex-col items-center justify-center gap-0.5 sm:flex-row sm:gap-2">
            <span className="shrink-0 whitespace-nowrap text-[#5f5751]">
              {promptPrefix}
            </span>
            <span
              className={`relative grid h-7 shrink-0 place-items-center overflow-hidden sm:h-8 ${
                language === "ko"
                  ? "w-[min(17.5rem,calc(100vw-8.5rem))] sm:w-[17.5rem]"
                  : "w-[min(16rem,calc(100vw-8.5rem))] sm:w-[18rem]"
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
          <span className="masil-balance block max-w-[calc(100vw-6.5rem)] overflow-hidden text-ellipsis whitespace-nowrap">
            {copy}
          </span>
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
  return (
    <div className="pointer-events-none absolute inset-x-5 bottom-6 z-40 flex justify-center sm:bottom-8">
      <div className="bg-[#f7f4ed]/56 px-4 py-2 backdrop-blur-sm">
        <AgentProjection
          caption={caption}
          compact
          language={language}
          presence={presence}
        />
      </div>
    </div>
  );
}
