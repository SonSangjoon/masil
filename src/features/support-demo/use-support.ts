import { useMemo } from "react";

import {
  SUPPORT_EXAMPLE,
  MINIMUM_DISCLOSURE_EXAMPLE,
  LOCAL_HANDOFF_DETAILS,
  type ProviderStatus,
  type LocalHandoff,
} from "./model";
import { stagePresence } from "@/features/experience/session";
import {
  type ExperienceTools,
  type SessionControls,
  textInput,
  toolResult,
} from "@/features/experience/tool-handlers";

export function useSupport({
  sessionRef,
  languageRef,
  updateSession,
  setPresence,
}: SessionControls<"support" | "handoff" | "stage">) {
  const tools = useMemo(
    () =>
      ({
        masil_open_support_note(input) {
          const current = sessionRef.current;
          if (current.stage !== "activity" || !current.activity) {
            throw new Error("ACTIVE_ACTIVITY_REQUIRED");
          }
          if (input.personExplicitlyAsked !== true) {
            throw new Error("EXPLICIT_REQUEST_REQUIRED");
          }
          const activeLanguage = languageRef.current;
          const supportExample = SUPPORT_EXAMPLE[activeLanguage];
          const next = updateSession((state) => ({
            stage: "private",
            revision: state.revision + 1,
            caption:
              activeLanguage === "ko"
                ? "말씀하신 내용을 먼저 어르신에게만 보이는 메모로 정리했어요."
                : "I organized what you shared into a note only you can see first.",
            support: {
              summary: textInput(input, "summary", supportExample.summary),
              desiredOutcome: textInput(
                input,
                "desiredOutcome",
                supportExample.desiredOutcome,
              ),
              minimumDisclosure: "",
              disclosureConfirmed: false,
              actionConfirmed: false,
            },
          }));
          setPresence(stagePresence(next.stage));
          return toolResult("Opened a private, no-action support note.", {
            stage: next.stage,
            revision: next.revision,
            providerPayloadCreated: false,
            externalTransmissionOccurred: false,
          });
        },

        masil_prepare_support_review(input) {
          const current = sessionRef.current;
          if (current.stage !== "private" || !current.support) {
            throw new Error("PRIVATE_NOTE_NOT_OPEN");
          }
          const activeLanguage = languageRef.current;
          const minimumDisclosure = textInput(
            input,
            "minimumDisclosure",
            MINIMUM_DISCLOSURE_EXAMPLE[activeLanguage],
          );
          const next = updateSession((state) => ({
            stage: "review",
            revision: state.revision + 1,
            caption:
              activeLanguage === "ko"
                ? "보낼 내용과 다음 행동을 하나씩 확인해 주세요."
                : "Review what will be shared, then confirm the next step.",
            support: state.support
              ? {
                  ...state.support,
                  minimumDisclosure,
                  disclosureConfirmed: false,
                  actionConfirmed: false,
                }
              : null,
          }));
          setPresence("awaiting");
          return toolResult("Prepared a visible support review.", {
            stage: next.stage,
            revision: next.revision,
            recipient: "주민센터 복지 상담 창구 · 로컬 데모",
            minimumDisclosure,
            requestCreated: false,
          });
        },

        masil_create_local_handoff(input) {
          const current = sessionRef.current;
          if (current.stage !== "review" || !current.support) {
            throw new Error("SUPPORT_REVIEW_NOT_OPEN");
          }
          if (
            !current.support.disclosureConfirmed ||
            !current.support.actionConfirmed
          ) {
            throw new Error("TWO_CONFIRMATIONS_REQUIRED");
          }
          if (input.seenRevision !== current.revision) {
            throw new Error(`STALE_REVISION:${current.revision}`);
          }
          const activeLanguage = languageRef.current;
          const handoffDetails = LOCAL_HANDOFF_DETAILS[activeLanguage];
          const handoff: LocalHandoff = {
            id: `MASIL-${String(1042 + current.revision).padStart(4, "0")}`,
            status: "waiting",
            ...handoffDetails,
          };
          const next = updateSession((state) => ({
            stage: "handoff",
            revision: state.revision + 1,
            caption:
              activeLanguage === "ko"
                ? "정리한 내용이 로컬 담당자 화면에 도착했어요."
                : "The confirmed details reached the local staff view.",
            handoff,
          }));
          setPresence("connected");
          return toolResult("Created a local-only handoff card.", {
            stage: next.stage,
            revision: next.revision,
            handoff,
            localDemoOnly: true,
            externalTransmissionOccurred: false,
            governmentRequestCreated: false,
          });
        },

        masil_get_handoff_status() {
          const current = sessionRef.current;
          if (current.stage !== "handoff" || !current.handoff) {
            throw new Error("NO_HANDOFF");
          }
          return toolResult("Read the local handoff status.", {
            revision: current.revision,
            handoff: current.handoff,
          });
        },

        masil_return_to_activity() {
          const current = sessionRef.current;
          if (!current.activity || current.stage === "home") {
            throw new Error("NO_ACTIVITY_TO_RETURN_TO");
          }
          const next = updateSession((state) => ({
            stage: "activity",
            revision: state.revision + 1,
            caption:
              languageRef.current === "ko"
                ? state.activity === "calligraphy"
                  ? "서예는 그대로 남아 있어요. 이어서 써볼까요?"
                  : "장기판은 그대로 남아 있어요. 이어서 둘까요?"
                : state.activity === "calligraphy"
                  ? "Your calligraphy is still here. Shall we keep writing?"
                  : "The Janggi board is still here. Shall we continue?",
          }));
          setPresence("ready");
          return toolResult("Returned to the preserved activity.", {
            stage: next.stage,
            activity: next.activity,
            revision: next.revision,
            handoff: next.handoff,
          });
        },
      }) satisfies Partial<ExperienceTools>,
    [sessionRef, languageRef, updateSession, setPresence],
  );

  // These controls are available only through the visible review and staff UI.
  const confirmDisclosure = () => {
    updateSession((current) => ({
      revision: current.revision + 1,
      support: current.support
        ? {
            ...current.support,
            disclosureConfirmed: true,
            actionConfirmed: false,
          }
        : null,
    }));
  };

  const confirmAction = () => {
    updateSession((current) => ({
      revision: current.revision + 1,
      support: current.support
        ? { ...current.support, actionConfirmed: true }
        : null,
    }));
  };

  const updateDisclosure = (minimumDisclosure: string) => {
    updateSession((current) => ({
      revision: current.revision + 1,
      support: current.support
        ? {
            ...current.support,
            minimumDisclosure,
            disclosureConfirmed: false,
            actionConfirmed: false,
          }
        : null,
    }));
  };

  const setProviderStatus = (status: ProviderStatus) => {
    updateSession((current) => ({
      revision: current.revision + 1,
      caption:
        languageRef.current === "ko"
          ? status === "accepted"
            ? "담당자가 오늘 오후 첫 전화를 맡았어요. 이제 원래 활동으로 돌아가도 돼요."
            : "담당자가 확인할 질문 하나를 남겼어요."
          : status === "accepted"
            ? "A staff member took today's first call. You can return to your activity now."
            : "The staff member left one question to confirm.",
      handoff: current.handoff
        ? { ...current.handoff, status }
        : current.handoff,
    }));
  };

  return {
    tools,
    confirmDisclosure,
    confirmAction,
    updateDisclosure,
    setProviderStatus,
  };
}
