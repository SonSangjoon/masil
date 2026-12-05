import { Mic } from "lucide-react";
import { useEffect, useState } from "react";
import type { MasilLanguage as Language } from "@/features/webmcp/types";
import { localizeSystemCaption } from "@/features/experience/localization";
import type {
  CharacterChoice,
  CharacterChoiceRequest,
} from "@/features/experience/session";

type CalligraphyPromptFragments = {
  words: readonly string[];
  styles: readonly string[];
};

const CALLIGRAPHY_PROMPT_INTERVALS = {
  word: 2800,
  style: 4300,
} as const;
const CALLIGRAPHY_PROMPT_FRAGMENTS: Record<
  Language,
  CalligraphyPromptFragments
> = {
  ko: {
    words: [
      "추석을",
      "福을",
      "사랑을",
      "平安을",
      "봄을",
      "春을",
      "가족을",
      "한가위를",
      "和를",
    ],
    styles: [
      "힘찬 붓결로",
      "고요한 흘림체로",
      "부드러운 붓글씨로",
      "단정한 정자체로",
      "거친 마른붓으로",
      "여백이 넉넉하게",
    ],
  },
  en: {
    words: [
      "Chuseok",
      "福",
      "love",
      "平安",
      "spring",
      "春",
      "family",
      "harvest moon",
      "和",
    ],
    styles: [
      "with bold brushwork",
      "in a calm flowing hand",
      "with soft flowing strokes",
      "in a poised square hand",
      "with dry-brush texture",
      "with breathing room",
    ],
  },
};

export function CalligraphyCharacterPrompt({
  language,
  request,
}: {
  language: Language;
  request: CharacterChoiceRequest;
  onChoose: (choice: CharacterChoice) => void;
}) {
  return (
    <div className="relative grid h-full min-h-[calc(100svh-76px)] place-items-center overflow-hidden bg-transparent px-5 pb-10 text-center sm:px-8">
      <div className="masil-copy-enter relative z-10 mt-[4.5rem] flex w-full max-w-5xl flex-col items-center sm:mt-[5.25rem]">
        <p className="masil-balance max-w-none whitespace-nowrap text-[clamp(1.2rem,2.5vw,1.7rem)] leading-[1.3] font-medium tracking-[-0.04em] text-[#5f5751]">
          {localizeSystemCaption(request.question, language)}
        </p>

        <CalligraphyRequestProjection language={language} />
      </div>
    </div>
  );
}

function useRotatingPromptIndex(itemCount: number, intervalMs: number) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (itemCount < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % itemCount);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [intervalMs, itemCount]);

  return index % itemCount;
}

function CalligraphyPromptSlot({
  animationDurationMs,
  testId,
  toneClassName,
  value,
  widthClassName,
}: {
  animationDurationMs: number;
  testId: string;
  toneClassName: string;
  value: string;
  widthClassName: string;
}) {
  return (
    <span
      className={`relative inline-grid h-8 shrink-0 place-items-center overflow-hidden [perspective:500px] ${widthClassName}`}
      data-testid={testId}
    >
      <span
        key={value}
        className={`masil-calligraphy-slot-spin absolute inset-0 grid place-items-center whitespace-nowrap font-semibold ${toneClassName}`}
        style={{ animationDuration: `${animationDurationMs}ms` }}
      >
        {value}
      </span>
    </span>
  );
}

function CalligraphyRequestProjection({ language }: { language: Language }) {
  const fragments = CALLIGRAPHY_PROMPT_FRAGMENTS[language];
  const wordIndex = useRotatingPromptIndex(
    fragments.words.length,
    CALLIGRAPHY_PROMPT_INTERVALS.word,
  );
  const styleIndex = useRotatingPromptIndex(
    fragments.styles.length,
    CALLIGRAPHY_PROMPT_INTERVALS.style,
  );
  const word = fragments.words[wordIndex];
  const style = fragments.styles[styleIndex];
  const announcement =
    language === "ko"
      ? `에이전트에게 ${word} ${style} 써 달라고 말해보세요.`
      : `Ask your Agent to write ${word} ${style}.`;

  return (
    <div
      className={`mt-11 inline-flex min-h-[5.25rem] w-[calc(100vw-2rem)] items-center justify-center gap-3 rounded-[1.75rem] border border-black/[0.055] bg-white/64 px-4 py-3 text-[#2b2724] shadow-[0_18px_52px_rgba(76,52,39,0.1)] backdrop-blur-md sm:mt-14 sm:rounded-full sm:px-5 ${language === "ko" ? "sm:max-w-[44rem]" : "sm:max-w-[40rem]"}`}
      role="heading"
      aria-level={1}
      aria-label={announcement}
    >
      <span
        aria-hidden="true"
        className="masil-mic-active grid size-12 shrink-0 place-items-center rounded-xl border border-[#b65f49]/10 bg-[#b65f49]/[0.08] text-[#a44f3b] sm:size-14 sm:rounded-full"
      >
        <Mic className="size-6 sm:size-7" strokeWidth={1.8} />
      </span>

      <span
        aria-hidden="true"
        className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[clamp(0.96rem,2vw,1.16rem)] leading-8 font-medium tracking-[-0.035em]"
      >
        <span className="shrink-0 whitespace-nowrap text-[#5f5751]">
          {language === "ko" ? "에이전트에게" : "Ask your Agent to write"}
        </span>
        <CalligraphyPromptSlot
          animationDurationMs={440}
          testId="calligraphy-prompt-word"
          toneClassName="text-[#a34e3a]"
          value={word}
          widthClassName={
            language === "ko"
              ? "w-[5.75rem] sm:w-[7rem]"
              : "w-[6.5rem] sm:w-[8rem]"
          }
        />
        <CalligraphyPromptSlot
          animationDurationMs={560}
          testId="calligraphy-prompt-style"
          toneClassName="text-[#433e3a]"
          value={style}
          widthClassName="w-[8.75rem] sm:w-[10.5rem]"
        />
        {language === "ko" ? (
          <span className="shrink-0 whitespace-nowrap text-[#5f5751]">
            써 달라고 말해보세요
          </span>
        ) : null}
      </span>
    </div>
  );
}
