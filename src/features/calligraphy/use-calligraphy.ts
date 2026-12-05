import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AirCalligraphyCanvasHandle } from "@/features/calligraphy/components/air-calligraphy-canvas";
import {
  createPendingCameraRequest,
  type PendingCameraRequest,
} from "@/features/calligraphy/runtime/camera-source";
import {
  CALLIGRAPHY_REFERENCE_SPEC,
  validateCalligraphyReferenceImage,
} from "@/features/calligraphy/runtime/reference-image";
import type {
  MasilCalligraphyInputMode,
  MasilLanguage,
  MasilToolInputMap,
} from "@/features/webmcp/types";

import { DEFAULT_CHARACTER_CHOICES } from "@/features/experience/localization";
import {
  MAX_CALLIGRAPHY_CHARACTERS,
  publicCalligraphyState,
  referenceTransport,
  validActions,
  type CharacterChoice,
  type CharacterChoiceRequest,
  type CharacterChoiceResolution,
  type DemoSession,
} from "@/features/experience/session";
import {
  sleep,
  textInput,
  toolResult,
  type ExperienceTools,
  type SessionControls,
} from "@/features/experience/tool-handlers";

function characterChoices(
  input: MasilToolInputMap["masil_open_activity"],
  language: MasilLanguage,
): CharacterChoice[] {
  const supplied = Array.isArray(input.suggestions) ? input.suggestions : [];
  const parsed = supplied.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const character = textInput(value, "character").slice(
      0,
      MAX_CALLIGRAPHY_CHARACTERS,
    );
    if (!character) return [];
    return [
      {
        character,
        label: textInput(value, "label", character).slice(0, 18),
        reading: textInput(value, "reading", character).slice(0, 40),
        meaning: textInput(value, "meaning", "").slice(0, 80),
      },
    ];
  });
  return (parsed.length ? parsed : DEFAULT_CHARACTER_CHOICES[language]).slice(
    0,
    3,
  );
}

export function useCalligraphy({
  sessionRef,
  languageRef,
  updateSession,
  setPresence,
}: SessionControls<"calligraphy">) {
  const [characterRequest, setCharacterRequest] =
    useState<CharacterChoiceRequest | null>(null);
  const [cameraRequest, setCameraRequest] =
    useState<PendingCameraRequest | null>(null);
  const calligraphyInputModeRef = useRef<MasilCalligraphyInputMode>("idle");
  const calligraphyCanvasRef = useRef<AirCalligraphyCanvasHandle | null>(null);
  const cameraRequestRef = useRef<PendingCameraRequest | null>(null);
  const pendingCharacterChoiceRef = useRef<{
    resolve: (resolution: CharacterChoiceResolution) => void;
    reject: (reason: Error) => void;
  } | null>(null);

  const cancelCharacterChoice = useCallback(() => {
    pendingCharacterChoiceRef.current?.reject(
      new Error("CHARACTER_CHOICE_CANCELLED"),
    );
    pendingCharacterChoiceRef.current = null;
  }, []);

  const resetCamera = useCallback((mode: "idle" | "fallback") => {
    cameraRequestRef.current?.abort();
    cameraRequestRef.current = null;
    setCameraRequest(null);
    calligraphyInputModeRef.current = mode;
  }, []);

  const resetCalligraphy = useCallback(() => {
    resetCamera("idle");
    calligraphyCanvasRef.current = null;
    cancelCharacterChoice();
    setCharacterRequest(null);
  }, [cancelCharacterChoice, resetCamera]);

  useEffect(
    () => () => {
      cameraRequestRef.current?.abort();
      cancelCharacterChoice();
    },
    [cancelCharacterChoice],
  );

  const waitForCharacterChoice = useCallback(
    (request: CharacterChoiceRequest) =>
      new Promise<CharacterChoiceResolution | null>((resolve, reject) => {
        pendingCharacterChoiceRef.current?.reject(
          new Error("CHARACTER_CHOICE_REPLACED"),
        );
        let timeout = 0;
        const settle = (resolution: CharacterChoiceResolution) => {
          window.clearTimeout(timeout);
          resolve(resolution);
        };
        const fail = (reason: Error) => {
          window.clearTimeout(timeout);
          reject(reason);
        };
        // End the tool wait without dismissing the choices on screen.
        timeout = window.setTimeout(() => {
          if (pendingCharacterChoiceRef.current?.resolve !== settle) return;
          pendingCharacterChoiceRef.current = null;
          resolve(null);
        }, 10_000);
        pendingCharacterChoiceRef.current = { resolve: settle, reject: fail };
        setCharacterRequest(request);
      }),
    [],
  );

  const applyCharacterChoice = useCallback(
    (choice: CharacterChoice) => {
      const activeLanguage = languageRef.current;
      return updateSession((state) => ({
        revision: state.revision + 1,
        caption:
          activeLanguage === "ko"
            ? `${choice.label} 좋네요. 준비되면 공중 쓰기를 시작해보세요.`
            : `${choice.label} looks good. Start air writing when you're ready.`,
        calligraphy: {
          character: choice.character,
          reading: choice.reading,
          meaning: choice.meaning,
          referenceImageUrl: null,
          referenceImageAlt:
            activeLanguage === "ko"
              ? `${choice.character} 서예 글자본`
              : `Calligraphy reference for ${choice.character}`,
          referenceValidation: null,
        },
      }));
    },
    [languageRef, updateSession],
  );

  const chooseCharacter = useCallback(
    (choice: CharacterChoice) => {
      const pending = pendingCharacterChoiceRef.current;

      pendingCharacterChoiceRef.current = null;
      setCharacterRequest(null);
      if (pending) {
        pending.resolve({ choice, source: "person-gesture" });
      } else {
        applyCharacterChoice(choice);
      }
    },
    [applyCharacterChoice],
  );

  const requestCharacterChoice = useCallback(
    async (
      opened: DemoSession,
      input: MasilToolInputMap["masil_open_activity"],
      activeLanguage: MasilLanguage,
      caption: string,
    ) => {
      const activity = "calligraphy";
      setPresence("awaiting");
      const resolution = await waitForCharacterChoice({
        question: caption,
        choices: characterChoices(input, activeLanguage),
      });
      if (!resolution) {
        setPresence("awaiting");
        return toolResult(
          "Projected the character question. The active tool window ended, but the person can choose at their own pace; read session state on the next Agent turn.",
          {
            stage: opened.stage,
            activity,
            revision: opened.revision,
            interactionPending: true,
            choicesRemainVisible: true,
            cameraPermissionRequested: false,
            validNextActions: validActions(
              opened,
              calligraphyInputModeRef.current,
            ),
          },
        );
      }
      const { choice, source } = resolution;
      const fromAgent = source === "agent-reference";
      const selected = fromAgent
        ? sessionRef.current
        : applyCharacterChoice(choice);
      if (!fromAgent) {
        setPresence("creating");
        await sleep(180);
      }
      setPresence("ready");
      return toolResult(
        fromAgent
          ? "Opened the Agent-generated reference without claiming a browser user gesture."
          : "Opened air calligraphy after the person's visible choice.",
        {
          stage: selected.stage,
          activity,
          revision: selected.revision,
          selectedCharacter: choice,
          ...(fromAgent ? { selectionSource: source } : {}),
          userGestureReceived: !fromAgent,
          cameraPermissionRequestedFromGesture: false,
          cameraStartTool: "masil_start_calligraphy_camera",
          browserPermissionRemainsPersonControlled: true,
          validNextActions: validActions(
            selected,
            calligraphyInputModeRef.current,
          ),
        },
      );
    },
    [applyCharacterChoice, sessionRef, setPresence, waitForCharacterChoice],
  );

  const handleCameraStateChange = useCallback(
    (state: "requesting" | "hand" | "fallback", reason?: string) => {
      calligraphyInputModeRef.current = state;
      if (state === "requesting") return;
      if (state === "hand") {
        updateSession(() => ({
          caption:
            languageRef.current === "ko"
              ? "주먹을 쥔 채 공중에 천천히 써보세요."
              : "Close your hand and write slowly in the air.",
        }));
      } else {
        updateSession(() => ({
          caption:
            reason === "person-stopped-camera"
              ? languageRef.current === "ko"
                ? "카메라를 껐어요. 화면을 누른 채 이어서 써보세요."
                : "Camera off. Press and draw directly on the screen to continue."
              : languageRef.current === "ko"
                ? "손을 인식하지 못했어요. 화면을 누른 채 써보세요."
                : "We couldn't find your hand. Press and draw directly on the screen.",
        }));
      }
    },
    [languageRef, updateSession],
  );

  const tools = useMemo(
    () =>
      ({
        async masil_set_calligraphy_reference(input) {
          const current = sessionRef.current;
          if (
            current.stage !== "activity" ||
            current.activity !== "calligraphy"
          ) {
            throw new Error("CALLIGRAPHY_NOT_OPEN");
          }
          const character = textInput(
            input,
            "character",
            current.calligraphy.character,
          ).slice(0, MAX_CALLIGRAPHY_CHARACTERS);
          if (!character) {
            throw new Error("CALLIGRAPHY_TEXT_REQUIRED");
          }
          const suppliedUrl = textInput(input, "referenceImageUrl");
          if (!suppliedUrl) {
            throw new Error("AGENT_REFERENCE_IMAGE_REQUIRED");
          }
          const characterCount = Array.from(
            character.replace(/\s/gu, ""),
          ).length;
          if (
            characterCount < 1 ||
            characterCount > MAX_CALLIGRAPHY_CHARACTERS
          ) {
            throw new Error("CALLIGRAPHY_REQUIRES_ONE_TO_FOUR_CHARACTERS");
          }
          const referenceValidation = await validateCalligraphyReferenceImage(
            suppliedUrl,
            characterCount,
          );
          const latest = sessionRef.current;
          if (
            latest.stage !== "activity" ||
            latest.activity !== "calligraphy"
          ) {
            throw new Error("CALLIGRAPHY_CHANGED_DURING_IMAGE_VALIDATION");
          }
          const activeLanguage = languageRef.current;
          const next = updateSession((state) => ({
            revision: state.revision + 1,
            caption: textInput(
              input,
              "caption",
              activeLanguage === "ko"
                ? `${character} 글자본을 만들었어요. 손으로 따라 써보세요.`
                : `Your ${character} reference is ready. Trace it with your hand.`,
            ),
            calligraphy: {
              character,
              reading: textInput(input, "reading", state.calligraphy.reading),
              meaning: textInput(input, "meaning", state.calligraphy.meaning),
              referenceImageUrl: suppliedUrl,
              referenceImageAlt: textInput(
                input,
                "referenceImageAlt",
                activeLanguage === "ko"
                  ? `${character} 서예 글자본`
                  : `Calligraphy reference for ${character}`,
              ),
              referenceValidation,
            },
          }));
          const pending = pendingCharacterChoiceRef.current;
          pendingCharacterChoiceRef.current = null;
          setCharacterRequest(null);
          resetCamera("idle");
          pending?.resolve({
            choice: {
              character,
              label: character,
              reading: next.calligraphy.reading || character,
              meaning: next.calligraphy.meaning,
            },
            source: "agent-reference",
          });
          setPresence("ready");
          return toolResult("Updated the Agent-created reference layer.", {
            revision: next.revision,
            calligraphy: publicCalligraphyState(next.calligraphy),
            acceptedCharacterCount: characterCount,
            generatedByAgent: true,
            imageTransport: referenceTransport(suppliedUrl),
            assetValidation: referenceValidation,
            assetContract: CALLIGRAPHY_REFERENCE_SPEC,
            cameraPermissionRequested: false,
            cameraStartTool: "masil_start_calligraphy_camera",
            browserPermissionRemainsPersonControlled: true,
            humanStrokeLayer: "separate-and-preserved",
          });
        },

        masil_start_calligraphy_camera(input) {
          const current = sessionRef.current;
          if (
            current.stage !== "activity" ||
            current.activity !== "calligraphy" ||
            !current.calligraphy.character
          ) {
            throw new Error("CALLIGRAPHY_REFERENCE_NOT_READY");
          }
          if (input.personExplicitlyAsked !== true) {
            throw new Error("EXPLICIT_REQUEST_REQUIRED");
          }
          if (
            calligraphyInputModeRef.current !== "requesting" &&
            calligraphyInputModeRef.current !== "hand"
          ) {
            cameraRequestRef.current?.abort();
            const nextCameraRequest = createPendingCameraRequest();
            cameraRequestRef.current = nextCameraRequest;
            calligraphyInputModeRef.current = "requesting";
            setCameraRequest(nextCameraRequest);
          }
          const next = updateSession((state) => ({
            revision: state.revision + 1,
            caption:
              languageRef.current === "ko"
                ? "카메라 권한을 확인하고 있어요."
                : "Checking camera permission…",
          }));
          return toolResult("Started the browser-controlled camera request.", {
            revision: next.revision,
            calligraphyInputMode: calligraphyInputModeRef.current,
            explicitPersonRequestReceived: true,
            browserPermissionMayPrompt: true,
            browserPermissionRemainsPersonControlled: true,
            denialFallsBackToDirectDrawing: true,
          });
        },

        masil_stop_calligraphy_camera(input) {
          const current = sessionRef.current;
          if (
            current.stage !== "activity" ||
            current.activity !== "calligraphy"
          ) {
            throw new Error("CALLIGRAPHY_NOT_OPEN");
          }
          if (input.personExplicitlyAsked !== true) {
            throw new Error("EXPLICIT_REQUEST_REQUIRED");
          }
          if (
            calligraphyInputModeRef.current !== "requesting" &&
            calligraphyInputModeRef.current !== "hand"
          ) {
            throw new Error("CALLIGRAPHY_CAMERA_NOT_ACTIVE");
          }
          calligraphyCanvasRef.current?.stopCamera();
          resetCamera("fallback");
          const next = updateSession((state) => ({
            revision: state.revision + 1,
            caption:
              languageRef.current === "ko"
                ? "카메라를 껐어요. 화면에 직접 이어서 써보세요."
                : "Camera off. Continue by drawing directly on the screen.",
          }));
          return toolResult(
            "Stopped camera input and enabled direct drawing.",
            {
              revision: next.revision,
              calligraphyInputMode: "fallback",
              cameraStopped: true,
            },
          );
        },

        masil_clear_calligraphy(input) {
          const current = sessionRef.current;
          if (
            current.stage !== "activity" ||
            current.activity !== "calligraphy" ||
            !current.calligraphy.character
          ) {
            throw new Error("CALLIGRAPHY_NOT_OPEN");
          }
          if (input.personConfirmed !== true) {
            throw new Error("PERSON_CONFIRMATION_REQUIRED");
          }
          if (!calligraphyCanvasRef.current) {
            throw new Error("CALLIGRAPHY_CANVAS_NOT_READY");
          }
          calligraphyCanvasRef.current.clear();
          const next = updateSession((state) => ({
            revision: state.revision + 1,
            caption:
              languageRef.current === "ko"
                ? "붓 자국만 지웠어요. 글자본은 그대로 두었어요."
                : "The brush marks are cleared. The reference stays in place.",
          }));
          return toolResult("Cleared only the human-authored stroke layer.", {
            revision: next.revision,
            personConfirmed: true,
            referenceLayerPreserved: true,
            humanStrokeLayerCleared: true,
          });
        },
      }) satisfies Partial<ExperienceTools>,
    [languageRef, resetCamera, sessionRef, setPresence, updateSession],
  );

  return {
    tools,
    requestCharacterChoice,
    chooseCharacter,
    handleCameraStateChange,
    calligraphyInputModeRef,
    characterRequest,
    cameraRequest,
    calligraphyCanvasRef,
    resetCalligraphy,
  };
}
