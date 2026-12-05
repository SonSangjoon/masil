import { localizeKnownDemoValue } from "@/features/support-demo/model";
import type {
  CharacterChoice,
  DemoSession,
} from "@/features/experience/session";
import type { MasilLanguage } from "@/features/webmcp/types";

const LANGUAGE_STORAGE_KEY = "masil.language";

export function readStoredLanguage(): MasilLanguage | null {
  try {
    const value = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return value === "ko" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

export function storeLanguage(language: MasilLanguage): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Language switching still works when storage is unavailable.
  }
}

export const ACTIVITY_CAPTIONS = {
  calligraphy: { ko: "어떤 글자를 써볼까요?", en: "What shall we write?" },
  janggi: {
    ko: "좋아요. 장기판을 같이 볼게요.",
    en: "Great. Let's look at the Janggi board together.",
  },
} as const;

const SYSTEM_CAPTION_PAIRS = [
  {
    ko: "오늘은 무엇을 같이 해볼까요?",
    en: "What would you like to do together?",
  },
  ACTIVITY_CAPTIONS.calligraphy,
  ACTIVITY_CAPTIONS.janggi,
  {
    ko: "카메라 권한을 확인하고 있어요.",
    en: "Checking camera permission…",
  },
  {
    ko: "주먹을 쥔 채 공중에 천천히 써보세요.",
    en: "Close your hand and write slowly in the air.",
  },
  {
    ko: "카메라를 껐어요. 화면을 누른 채 이어서 써보세요.",
    en: "Camera off. Press and draw directly on the screen to continue.",
  },
  {
    ko: "카메라를 껐어요. 화면에 직접 이어서 써보세요.",
    en: "Camera off. Continue by drawing directly on the screen.",
  },
  {
    ko: "손을 인식하지 못했어요. 화면을 누른 채 써보세요.",
    en: "We couldn't find your hand. Press and draw directly on the screen.",
  },
  {
    ko: "붓 자국만 지웠어요. 글자본은 그대로 두었어요.",
    en: "The brush marks are cleared. The reference stays in place.",
  },
  {
    ko: "장기판을 처음 상태로 되돌렸어요.",
    en: "The Janggi board is back at its starting position.",
  },
  {
    ko: "한 수 쉬었어요. 이제 제가 둘게요.",
    en: "You passed. I'll make the next move.",
  },
  {
    ko: "저도 한 수 쉬었어요. 이제 어르신 차례예요.",
    en: "I passed too. It's your turn now.",
  },
  {
    ko: "화면 움직임을 확인하지 못해 수를 두기 전 상태로 되돌렸어요.",
    en: "The move animation could not be confirmed, so the board returned to its previous position.",
  },
  {
    ko: "말씀하신 내용을 먼저 어르신에게만 보이는 메모로 정리했어요.",
    en: "I organized what you shared into a note only you can see first.",
  },
  {
    ko: "보낼 내용과 다음 행동을 하나씩 확인해 주세요.",
    en: "Review what will be shared, then confirm the next step.",
  },
  {
    ko: "정리한 내용이 로컬 담당자 화면에 도착했어요.",
    en: "The confirmed details reached the local staff view.",
  },
  {
    ko: "서예는 그대로 남아 있어요. 이어서 써볼까요?",
    en: "Your calligraphy is still here. Shall we keep writing?",
  },
  {
    ko: "장기판은 그대로 남아 있어요. 이어서 둘까요?",
    en: "The Janggi board is still here. Shall we continue?",
  },
  {
    ko: "담당자가 오늘 오후 첫 전화를 맡았어요. 이제 원래 활동으로 돌아가도 돼요.",
    en: "A staff member took today's first call. You can return to your activity now.",
  },
  {
    ko: "담당자가 확인할 질문 하나를 남겼어요.",
    en: "The staff member left one question to confirm.",
  },
] as const;

export function localizeSystemCaption(
  value: string,
  language: MasilLanguage,
): string {
  const exact = SYSTEM_CAPTION_PAIRS.find(
    (pair) => pair.ko === value || pair.en === value,
  );
  if (exact) return exact[language];

  if (language === "en") {
    const choice = value.match(
      /^(.*?) 좋네요\. 준비되면 공중 쓰기를 시작해보세요\.$/u,
    );
    if (choice?.[1]) {
      const labels: Record<string, string> = {
        복: "Blessing",
        봄: "Spring",
        편안: "Harmony",
      };
      return `${labels[choice[1]] ?? choice[1]} looks good. Start air writing when you're ready.`;
    }
    const reference = value.match(
      /^(.*?) 글자본을 만들었어요\. 손으로 따라 써보세요\.$/u,
    );
    if (reference?.[1]) {
      return `Your ${reference[1]} reference is ready. Trace it with your hand.`;
    }
  } else {
    const choice = value.match(
      /^(Blessing|Spring|Harmony) looks good\. Start air writing when you're ready\.$/u,
    );
    if (choice?.[1]) {
      const labels: Record<string, string> = {
        Blessing: "복",
        Spring: "봄",
        Harmony: "편안",
      };
      return `${labels[choice[1]]} 좋네요. 준비되면 공중 쓰기를 시작해보세요.`;
    }
    const reference = value.match(
      /^Your (.*?) reference is ready\. Trace it with your hand\.$/u,
    );
    if (reference?.[1]) {
      return `${reference[1]} 글자본을 만들었어요. 손으로 따라 써보세요.`;
    }
  }

  return value;
}

export const DEFAULT_CHARACTER_CHOICES: Record<
  MasilLanguage,
  CharacterChoice[]
> = {
  ko: [
    {
      character: "福",
      label: "복",
      reading: "복 복",
      meaning: "좋은 일이 머무는 마음",
    },
    {
      character: "春",
      label: "봄",
      reading: "봄 춘",
      meaning: "새로 시작하는 계절",
    },
    {
      character: "和",
      label: "편안",
      reading: "화할 화",
      meaning: "서로 어울리는 편안함",
    },
  ],
  en: [
    {
      character: "福",
      label: "Blessing",
      reading: "fortune · blessing",
      meaning: "A wish for good things to stay",
    },
    {
      character: "春",
      label: "Spring",
      reading: "spring",
      meaning: "The season of new beginnings",
    },
    {
      character: "和",
      label: "Harmony",
      reading: "harmony · peace",
      meaning: "The ease of being together",
    },
  ],
};

export function localizeSessionState(
  state: DemoSession,
  language: MasilLanguage,
): DemoSession {
  return {
    ...state,
    caption: localizeSystemCaption(state.caption, language),
    support: state.support
      ? {
          ...state.support,
          summary: localizeKnownDemoValue(state.support.summary, language),
          desiredOutcome: localizeKnownDemoValue(
            state.support.desiredOutcome,
            language,
          ),
          minimumDisclosure: localizeKnownDemoValue(
            state.support.minimumDisclosure,
            language,
          ),
        }
      : null,
    handoff: state.handoff
      ? {
          ...state.handoff,
          owner: localizeKnownDemoValue(state.handoff.owner, language),
          callbackAt: localizeKnownDemoValue(
            state.handoff.callbackAt,
            language,
          ),
          firstStep: localizeKnownDemoValue(state.handoff.firstStep, language),
        }
      : null,
  };
}
