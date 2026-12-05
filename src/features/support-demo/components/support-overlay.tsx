import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  LockKeyhole,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
  UserRoundCheck,
  Workflow,
} from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { MasilLanguage as Language } from "@/features/webmcp/types";

import type { DemoSession } from "@/features/experience/session";
import type { ProviderStatus } from "../model";

function focusStep(panel: HTMLDivElement | null) {
  panel?.focus({ preventScroll: true });
}

function revealIfNeeded(row: HTMLDivElement | null) {
  row?.scrollIntoView({ block: "nearest" });
}

export function SupportOverlay({
  language,
  session,
  onClose,
  onPrepare,
  onUpdateDisclosure,
  onConfirmDisclosure,
  onConfirmAction,
  onCreateHandoff,
  onProviderStatus,
  onReturn,
}: {
  language: Language;
  session: Pick<DemoSession, "activity" | "stage" | "support" | "handoff">;
  onClose: () => void;
  onPrepare: () => void;
  onUpdateDisclosure: (value: string) => void;
  onConfirmDisclosure: () => void;
  onConfirmAction: () => void;
  onCreateHandoff: () => void;
  onProviderStatus: (status: ProviderStatus) => void;
  onReturn: () => void;
}) {
  const support = session.support;
  const handoff = session.handoff;
  const wide = session.stage === "handoff";
  const titleId = useId();

  return (
    <div className="masil-support-overlay absolute inset-x-0 bottom-0 top-20 z-50 flex items-center justify-center bg-[#2e241e]/16 p-6">
      {/* Each step starts at the top. Edits, status changes and resizes keep the current panel. */}
      <div
        key={session.stage}
        ref={focusStep}
        role="dialog"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`masil-support-panel max-h-[calc(100svh-128px)] w-full overflow-y-auto overscroll-contain rounded-[1.8rem] border border-white/70 bg-[#fbf9f4]/96 shadow-[0_32px_110px_rgba(40,28,21,0.24)] break-keep [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[#92503f] ${
          wide ? "max-w-[1040px]" : "max-w-[808px]"
        }`}
        data-testid={`support-${session.stage}`}
      >
        {session.stage === "private" && support ? (
          <div className="p-6">
            <PanelEyebrow
              icon={LockKeyhole}
              label={language === "ko" ? "비공개 대화" : "Private conversation"}
            />
            <h2
              id={titleId}
              className="mt-3 text-3xl font-medium tracking-[-0.045em] text-balance"
            >
              {language === "ko"
                ? "이렇게 이해했어요. 맞을까요?"
                : "Here’s what I understood. Did I get it right?"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#716963]">
              {language === "ko"
                ? "방금 말씀하신 도움 요청만 정리했어요. 확인하기 전에는 누구에게도 보내지 않아요."
                : "This note contains only the help you just asked for. Nothing is shared before you confirm it."}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <SummaryBlock
                label={language === "ko" ? "지금 겪는 일" : "What happened"}
                value={support.summary}
              />
              <SummaryBlock
                label={language === "ko" ? "원하는 결과" : "What you want"}
                value={support.desiredOutcome}
              />
            </div>

            <div className="mt-4 flex justify-between gap-2 border-t border-black/[0.06] pt-4">
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-full px-4 text-[#6f6761]"
                onClick={onClose}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {language === "ko" ? "조금 더 이야기할게요" : "Keep talking"}
              </Button>
              <Button
                type="button"
                className="h-11 rounded-full bg-[#1d1a18] px-5 text-[#fbf7f1] hover:bg-[#1d1a18]/90"
                onClick={onPrepare}
                data-testid="prepare-review"
              >
                {language === "ko" ? "도움받을 곳 보기" : "See available help"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}

        {session.stage === "review" && support ? (
          <div className="p-6">
            <PanelEyebrow
              icon={ShieldCheck}
              label={language === "ko" ? "당사자 확인" : "Person review"}
            />
            <h2
              id={titleId}
              className="mt-3 text-3xl font-medium tracking-[-0.045em] text-balance"
            >
              {language === "ko"
                ? "보낼 내용과 다음 행동을 하나씩 확인해 주세요."
                : "Review what will be shared, then confirm the next step."}
            </h2>

            <div className="mt-4 grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3">
              <div className="rounded-2xl bg-[#1d1a18] p-5 text-[#fbf7f1]">
                <p className="text-[0.64rem] tracking-[0.13em] text-white/48 uppercase">
                  {language === "ko" ? "현재 가능한 창구" : "Available route"}
                </p>
                <p className="mt-2 text-lg font-medium">
                  {language === "ko"
                    ? "주민센터 복지 상담 창구"
                    : "Community welfare desk"}
                </p>
                <p className="mt-3 text-xs leading-5 text-white/58">
                  {language === "ko"
                    ? "오늘 오후 4시 30분 · 생활지원 매니저가 먼저 전화"
                    : "4:30 PM today · support manager calls first"}
                </p>
                <p className="mt-5 flex items-start gap-2 border-t border-white/10 pt-4 text-xs leading-5 text-white/52">
                  <Workflow
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0"
                  />
                  {language === "ko"
                    ? "MASIL 제공자가 Agent에게 실제 가능한 창구·시간·입력 형식을 구조적으로 알려줍니다."
                    : "MASIL declares the available route, time, and input shape directly to the Agent."}
                </p>
              </div>

              <label className="rounded-2xl border border-black/[0.07] bg-white/55 p-4">
                <span className="text-[0.64rem] font-semibold tracking-[0.12em] text-[#92503f] uppercase">
                  {language === "ko" ? "보낼 문장" : "What will be shared"}
                </span>
                <Textarea
                  className="mt-3 min-h-28 w-full resize-none break-keep rounded-xl border border-black/[0.08] bg-[#fbf9f4] p-3 text-sm leading-6 outline-none transition focus:border-[#b65f49]/40 focus:ring-2 focus:ring-[#b65f49]/12"
                  value={support.minimumDisclosure}
                  onChange={(event) => onUpdateDisclosure(event.target.value)}
                  aria-label={
                    language === "ko"
                      ? "공개할 문장 수정"
                      : "Edit shared sentence"
                  }
                />
                <span className="mt-2 block text-xs leading-5 text-[#7b736d]">
                  {language === "ko"
                    ? "문장을 고치면 다시 확인할 수 있어요."
                    : "If you edit this sentence, you’ll be asked to confirm it again."}
                </span>
              </label>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <ConfirmationRow
                checked={support.disclosureConfirmed}
                disabled={support.disclosureConfirmed}
                onClick={onConfirmDisclosure}
                title={
                  language === "ko"
                    ? "이 문장만 보여줘도 괜찮아요"
                    : "You may share only this sentence"
                }
                description={
                  language === "ko"
                    ? "보낼 내용 확인"
                    : "Confirm what is shared"
                }
              />
              <ConfirmationRow
                checked={support.actionConfirmed}
                disabled={
                  !support.disclosureConfirmed || support.actionConfirmed
                }
                onClick={onConfirmAction}
                title={
                  language === "ko"
                    ? "로컬 담당자 작업 카드를 만들어 주세요"
                    : "Create a local staff work card"
                }
                description={
                  language === "ko" ? "다음 행동 확인" : "Confirm the next step"
                }
              />
            </div>

            <div
              ref={support.actionConfirmed ? revealIfNeeded : undefined}
              className="mt-4 flex scroll-mb-6 justify-between gap-2"
            >
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-full px-4 text-[#6f6761]"
                onClick={onClose}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {language === "ko" ? "돌아가기" : "Go back"}
              </Button>
              <Button
                type="button"
                className="h-11 rounded-full bg-[#b65f49] px-5 text-white hover:bg-[#a6523f] disabled:bg-[#bdb3ac]"
                disabled={
                  !support.disclosureConfirmed || !support.actionConfirmed
                }
                onClick={onCreateHandoff}
                data-testid="create-handoff"
              >
                {language === "ko"
                  ? "확인하고 연결하기"
                  : "Confirm and connect"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}

        {session.stage === "handoff" && support && handoff ? (
          <div className="grid grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
            <div className="border-r border-black/[0.06] p-6">
              <PanelEyebrow
                icon={PhoneCall}
                label={language === "ko" ? "어르신 화면" : "Person view"}
                tone="green"
              />
              <h2
                id={titleId}
                className="mt-3 text-3xl font-medium tracking-[-0.045em] text-balance"
              >
                {handoff.status === "accepted"
                  ? language === "ko"
                    ? "오늘 첫 전화를 맡을 사람이 정해졌어요."
                    : "Someone now owns the first call today."
                  : language === "ko"
                    ? "담당자가 볼 작업 카드가 준비됐어요."
                    : "A staff work card is ready."}
              </h2>
              <div className="mt-6 space-y-3 rounded-2xl border border-black/[0.065] bg-white/55 p-5">
                <ResultRow
                  label={language === "ko" ? "상태" : "Status"}
                  value={
                    handoff.status === "accepted"
                      ? language === "ko"
                        ? "첫 전화 수락"
                        : "First call accepted"
                      : handoff.status === "needs-info"
                        ? language === "ko"
                          ? "질문 1개 확인 필요"
                          : "One question needed"
                        : language === "ko"
                          ? "담당자 확인 대기"
                          : "Waiting for staff"
                  }
                />
                <ResultRow
                  label={language === "ko" ? "담당자" : "Owner"}
                  value={handoff.owner}
                />
                <ResultRow
                  label={language === "ko" ? "예정" : "Time"}
                  value={handoff.callbackAt}
                />
                <ResultRow
                  label={language === "ko" ? "번호" : "ID"}
                  value={handoff.id}
                  mono
                />
              </div>
              <div className="mt-4 flex items-start gap-2 rounded-2xl bg-[#e7f0e8] p-4 text-sm leading-6 text-[#295238]">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0"
                />
                <p>
                  {language === "ko"
                    ? "해커톤 로컬 데모입니다. 외부 기관 전송이나 실제 민원 생성은 전혀 일어나지 않았어요."
                    : "This is a local hackathon demo. Nothing was sent and no real case was created."}
                </p>
              </div>

              <Button
                type="button"
                className="mt-5 h-11 w-full rounded-full bg-[#1d1a18] text-[#fbf7f1] hover:bg-[#1d1a18]/90"
                onClick={onReturn}
                data-testid="return-to-activity"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {session.activity === "calligraphy"
                  ? language === "ko"
                    ? "서예로 돌아가기"
                    : "Return to calligraphy"
                  : language === "ko"
                    ? "장기로 돌아가기"
                    : "Return to janggi"}
              </Button>
            </div>

            <div className="bg-[#f0ebe3] p-6">
              <PanelEyebrow
                icon={UserRoundCheck}
                label={
                  language === "ko" ? "담당자 화면 · 데모" : "Staff view · demo"
                }
              />
              <div className="mt-5 flex items-start justify-between gap-5">
                <div>
                  <h3 className="text-xl font-medium tracking-[-0.035em] text-balance">
                    {language === "ko"
                      ? "처음부터 다시 듣지 않아도 되는 작업 카드"
                      : "A work card without starting the story over"}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#716963]">
                    {language === "ko"
                      ? "Agent가 대화를 요약한 것이 아니라, 당사자가 직접 확인한 최소 내용만 도착합니다."
                      : "This contains only the minimum details the person reviewed—not a hidden transcript summary."}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#dcd3c8] px-3 py-1.5 text-[0.65rem] font-semibold text-[#655c55]">
                  LOCAL ONLY
                </span>
              </div>

              <div className="mt-5 rounded-2xl bg-[#fbf9f4] p-5 shadow-[0_12px_40px_rgba(52,36,27,0.06)]">
                <WorkItem
                  label={
                    language === "ko" ? "당사자가 확인한 말" : "Confirmed words"
                  }
                  value={support.minimumDisclosure}
                />
                <WorkItem
                  label={language === "ko" ? "원하는 결과" : "Desired result"}
                  value={support.desiredOutcome}
                />
                <WorkItem
                  label={
                    language === "ko" ? "선호 연락 방식" : "Contact preference"
                  }
                  value={
                    language === "ko"
                      ? "방문 전, 오늘 오후 전화"
                      : "Phone first this afternoon"
                  }
                />
                <WorkItem
                  label={language === "ko" ? "첫 업무" : "First task"}
                  value={handoff.firstStep}
                  last
                />
              </div>

              {handoff.status === "accepted" ? (
                <div
                  key="accepted"
                  ref={revealIfNeeded}
                  role="status"
                  className="masil-confirm-ready mt-4 flex scroll-mb-6 items-start gap-3 rounded-2xl bg-[#dfece2] p-4 text-[#285238]"
                >
                  <CheckCircle2
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0"
                  />
                  <div>
                    <p className="text-sm font-semibold">
                      {language === "ko"
                        ? "김하늘 매니저가 첫 전화를 수락했습니다."
                        : "Kim Haneul accepted the first call."}
                    </p>
                    <p className="mt-1 text-xs leading-5 opacity-75">
                      {language === "ko"
                        ? "이 상태는 WebMCP로 다시 읽혀 어르신 화면에도 같은 결과가 보입니다."
                        : "WebMCP exposes the same status back to the person's screen."}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-full border-black/10 bg-white/45 px-4 shadow-none"
                    disabled={handoff.status === "needs-info"}
                    onClick={() => onProviderStatus("needs-info")}
                  >
                    <MessageCircle aria-hidden="true" className="size-4" />
                    {handoff.status === "needs-info"
                      ? language === "ko"
                        ? "질문 1개 요청됨"
                        : "Question requested"
                      : language === "ko"
                        ? "질문 1개 요청"
                        : "Ask one question"}
                  </Button>
                  <Button
                    type="button"
                    className="h-11 rounded-full bg-[#b65f49] px-5 text-white hover:bg-[#a6523f]"
                    onClick={() => onProviderStatus("accepted")}
                    data-testid="provider-accept"
                  >
                    <Check aria-hidden="true" className="size-4" />
                    {language === "ko" ? "첫 전화 수락" : "Accept first call"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PanelEyebrow({
  icon: Icon,
  label,
  tone = "terracotta",
}: {
  icon: typeof LockKeyhole;
  label: string;
  tone?: "terracotta" | "green";
}) {
  return (
    <Badge
      variant="outline"
      className={`h-auto gap-2 rounded-md px-3 py-1.5 text-[0.66rem] font-semibold tracking-[0.1em] uppercase ${
        tone === "green"
          ? "bg-[#dfece2] text-[#2e6840]"
          : "bg-[#ead9cf] text-[#934936]"
      }`}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </Badge>
  );
}

function SummaryBlock({ label, value }: { label: string; value: string }) {
  return (
    <Card
      size="sm"
      className="rounded-xl border-black/[0.065] bg-white/55 shadow-none"
    >
      <CardContent className="p-4">
        <p className="text-[0.65rem] font-semibold tracking-[0.12em] text-[#8b827b] uppercase">
          {label}
        </p>
        <p className="mt-2 text-sm leading-6 text-[#37322e]">{value}</p>
      </CardContent>
    </Card>
  );
}

function ConfirmationRow({
  checked,
  disabled,
  onClick,
  title,
  description,
}: {
  checked: boolean;
  disabled: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className={`h-auto w-full justify-start gap-3 rounded-xl p-3.5 text-left whitespace-normal transition focus-visible:ring-[#b65f49]/35 disabled:cursor-default ${
        checked
          ? "border-emerald-700/15 bg-emerald-50 disabled:opacity-100"
          : disabled
            ? "border-black/[0.05] bg-black/[0.025] opacity-45"
            : "border-black/[0.08] bg-white/62 hover:border-[#b65f49]/20"
      }`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={checked}
    >
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full ${
          checked
            ? "bg-emerald-700 text-white"
            : "border border-black/10 bg-[#fbf9f4] text-transparent"
        }`}
      >
        <Check aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-[0.68rem] text-[#807871]">
          {description}
        </span>
      </span>
    </Button>
  );
}

function ResultRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-5 border-b border-black/[0.055] pb-3 last:border-0 last:pb-0">
      <span className="text-xs text-[#807871]">{label}</span>
      <span
        className={`max-w-[70%] text-right text-sm font-medium ${
          mono ? "font-mono text-xs" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function WorkItem({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div className={last ? "" : "mb-4 border-b border-black/[0.06] pb-4"}>
      <p className="text-[0.63rem] font-semibold tracking-[0.11em] text-[#928981] uppercase">
        {label}
      </p>
      <p className="mt-1.5 text-sm leading-6 text-[#3d3733]">{value}</p>
    </div>
  );
}
