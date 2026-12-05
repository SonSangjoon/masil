import type { MasilLanguage } from "@/features/webmcp/types";

export type ProviderStatus = "waiting" | "needs-info" | "accepted";

export type SupportDraft = {
  summary: string;
  desiredOutcome: string;
  minimumDisclosure: string;
  disclosureConfirmed: boolean;
  actionConfirmed: boolean;
};

export type LocalHandoff = {
  id: string;
  status: ProviderStatus;
  owner: string;
  callbackAt: string;
  firstStep: string;
};

export const SUPPORT_EXAMPLE: Record<
  MasilLanguage,
  Pick<SupportDraft, "summary" | "desiredOutcome">
> = {
  ko: {
    summary:
      "지난주부터 오던 반찬 배달이 끊겼는데, 어디에 물어봐야 할지 모르겠어요.",
    desiredOutcome:
      "주민센터에 직접 가지 않고 먼저 전화로 담당 창구와 다음 단계를 확인하고 싶어요.",
  },
  en: {
    summary:
      "The side-dish delivery that had been coming each week stopped, and I do not know whom to ask.",
    desiredOutcome:
      "I want to call first and confirm the right community-center desk and next step without making an unnecessary visit.",
  },
};

export const MINIMUM_DISCLOSURE_EXAMPLE: Record<MasilLanguage, string> = {
  ko: "반찬 배달이 중단되어 주민센터 담당 창구와 다음 단계를 전화로 확인하고 싶습니다.",
  en: "My side-dish delivery stopped, and I would like to confirm the right community-center desk and next step by phone.",
};

export const LOCAL_HANDOFF_DETAILS: Record<
  MasilLanguage,
  Pick<LocalHandoff, "owner" | "callbackAt" | "firstStep">
> = {
  ko: {
    owner: "김하늘 생활지원 매니저 · 데모",
    callbackAt: "오늘 오후 4시 30분",
    firstStep: "상황을 다시 처음부터 묻지 않고, 중단된 반찬 배달부터 확인",
  },
  en: {
    owner: "Kim Haneul, support manager · demo",
    callbackAt: "4:30 PM today",
    firstStep:
      "Start with the interrupted delivery without asking the person to repeat everything",
  },
};

const LOCALIZED_DEMO_VALUE_PAIRS = [
  {
    ko: SUPPORT_EXAMPLE.ko.summary,
    en: SUPPORT_EXAMPLE.en.summary,
  },
  {
    ko: SUPPORT_EXAMPLE.ko.desiredOutcome,
    en: SUPPORT_EXAMPLE.en.desiredOutcome,
  },
  {
    ko: MINIMUM_DISCLOSURE_EXAMPLE.ko,
    en: MINIMUM_DISCLOSURE_EXAMPLE.en,
  },
  {
    ko: LOCAL_HANDOFF_DETAILS.ko.owner,
    en: LOCAL_HANDOFF_DETAILS.en.owner,
  },
  {
    ko: LOCAL_HANDOFF_DETAILS.ko.callbackAt,
    en: LOCAL_HANDOFF_DETAILS.en.callbackAt,
  },
  {
    ko: LOCAL_HANDOFF_DETAILS.ko.firstStep,
    en: LOCAL_HANDOFF_DETAILS.en.firstStep,
  },
] as const;

export function localizeKnownDemoValue(
  value: string,
  language: MasilLanguage,
): string {
  const pair = LOCALIZED_DEMO_VALUE_PAIRS.find(
    (candidate) => candidate.ko === value || candidate.en === value,
  );
  return pair?.[language] ?? value;
}
