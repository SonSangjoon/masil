import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MASIL_AGENT_TAB_TITLE } from "@/agent-routing";
import { useCalligraphy } from "@/features/calligraphy/use-calligraphy";
import { useJanggi } from "@/features/janggi/use-janggi";
import { MINIMUM_DISCLOSURE_EXAMPLE } from "@/features/support-demo/model";
import { useSupport } from "@/features/support-demo/use-support";
import type { MasilWorldTransitionHandle } from "@/features/transitions/components/masil-world-transition";
import { MASIL_SINGLE_AGENT_BOUNDARY } from "@/features/webmcp/contract";
import type {
  MasilLanguage as Language,
  MasilInspectorTab as InspectorTab,
  MasilPresence as Presence,
  WebMcpInvocationRecord,
} from "@/features/webmcp/types";
import { useMasilWebMcpProvider } from "@/features/webmcp/use-masil-webmcp-provider";

import { ACTIVITY_CAPTIONS, localizeSessionState } from "./localization";
import {
  INITIAL_SESSION,
  validActions,
  type DemoSession,
  type WebMcpDrawerView,
} from "./session";
import { capabilitiesResult, sessionResult } from "./session-results";
import {
  sleep,
  textInput,
  toolResult,
  type ExperienceTools,
  useToolExecutor,
} from "./tool-handlers";

const LANGUAGE_STORAGE_KEY = "masil.language";

function readStoredLanguage(): Language | null {
  try {
    const value = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return value === "ko" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

function storeLanguage(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Language switching still works when storage is unavailable.
  }
}

export function useExperience() {
  const [language, setLanguage] = useState<Language>("ko");
  const [session, setSession] = useState<DemoSession>(INITIAL_SESSION);
  const [presence, setPresence] = useState<Presence>("ready");
  const [transitionProgress, setTransitionProgress] = useState(0);
  const [orbTransitionOrigin, setOrbTransitionOrigin] = useState<
    "home" | "activity" | null
  >(null);
  const [invocations, setInvocations] = useState<WebMcpInvocationRecord[]>([]);
  const [logsOpen, setLogsOpen] = useState(false);
  const [webMcpDrawerView, setWebMcpDrawerView] =
    useState<WebMcpDrawerView>("overview");
  const [logsTab, setLogsTab] = useState<InspectorTab>("history");
  const sessionRef = useRef(session);
  const languageRef = useRef(language);
  const presenceRef = useRef(presence);
  const invocationsRef = useRef(invocations);
  const logsOpenRef = useRef(logsOpen);
  const logsTabRef = useRef(logsTab);
  const worldTransitionRef = useRef<MasilWorldTransitionHandle | null>(null);

  // Long-lived tool calls and person gestures read the latest session, even
  // between a state update and React's next render.
  const updateSession = useCallback(
    (updater: (current: DemoSession) => Partial<DemoSession>) => {
      const current = sessionRef.current;
      const next = { ...current, ...updater(current) };
      sessionRef.current = next;
      setSession(next);
      return next;
    },
    [],
  );

  useEffect(() => {
    languageRef.current = language;
    document.documentElement.lang = language;
    document.title = MASIL_AGENT_TAB_TITLE;
  }, [language]);

  useEffect(() => {
    const storedLanguage = readStoredLanguage();
    if (!storedLanguage || storedLanguage === languageRef.current) return;
    languageRef.current = storedLanguage;
    document.documentElement.lang = storedLanguage;
    setLanguage(storedLanguage);
  }, []);

  useEffect(() => {
    presenceRef.current = presence;
  }, [presence]);

  useEffect(() => {
    logsOpenRef.current = logsOpen;
  }, [logsOpen]);

  useEffect(() => {
    logsTabRef.current = logsTab;
  }, [logsTab]);

  const recordInvocation = useCallback((record: WebMcpInvocationRecord) => {
    const existingIndex = invocationsRef.current.findIndex(
      (candidate) => candidate.id === record.id,
    );
    const next =
      existingIndex === -1
        ? [record, ...invocationsRef.current].slice(0, 100)
        : invocationsRef.current.map((candidate) =>
            candidate.id === record.id ? record : candidate,
          );
    invocationsRef.current = next;
    setInvocations(next);
  }, []);

  const controls = { sessionRef, languageRef, setPresence, updateSession };
  const calligraphy = useCalligraphy(controls);
  const janggi = useJanggi(controls);
  const support = useSupport(controls);
  const {
    tools: calligraphyTools,
    resetCalligraphy,
    calligraphyInputModeRef,
    requestCharacterChoice,
  } = calligraphy;
  const { tools: janggiTools, cancelPendingMoves } = janggi;
  const { tools: supportTools } = support;

  const resetToHome = useCallback(() => {
    worldTransitionRef.current?.cancel();
    cancelPendingMoves();
    resetCalligraphy();
    updateSession(() => INITIAL_SESSION);
    setPresence("ready");
  }, [cancelPendingMoves, resetCalligraphy, updateSession]);

  const handlers = useMemo<ExperienceTools>(
    () => ({
      ...calligraphyTools,
      ...janggiTools,
      ...supportTools,

      masil_get_capabilities() {
        return capabilitiesResult(
          sessionRef.current,
          calligraphyInputModeRef.current,
        );
      },

      masil_get_session_state() {
        return sessionResult(sessionRef.current, {
          language: languageRef.current,
          inspector: { open: logsOpenRef.current, tab: logsTabRef.current },
          presence: presenceRef.current,
          calligraphyInputMode: calligraphyInputModeRef.current,
        });
      },

      masil_get_execution_log() {
        return toolResult("Read MASIL's visible WebMCP execution history.", {
          invocations: invocationsRef.current,
          newestFirst: true,
          visibleInInspector: true,
          sensitiveInputsRecorded: false,
        });
      },

      masil_set_language(input) {
        const nextLanguage = textInput(input, "language");
        if (nextLanguage !== "ko" && nextLanguage !== "en") {
          throw new Error("INVALID_LANGUAGE");
        }
        languageRef.current = nextLanguage;
        document.documentElement.lang = nextLanguage;
        storeLanguage(nextLanguage);
        setLanguage(nextLanguage);
        updateSession((state) => localizeSessionState(state, nextLanguage));
        return toolResult("Changed the visible MASIL language.", {
          language: nextLanguage,
          pageLanguage: nextLanguage,
        });
      },

      masil_set_webmcp_panel(input) {
        const open = input.open;
        if (typeof open !== "boolean") {
          throw new Error("INVALID_PANEL_OPEN_STATE");
        }
        const requestedTab = textInput(input, "tab", logsTabRef.current);
        if (requestedTab !== "history" && requestedTab !== "tools") {
          throw new Error("INVALID_PANEL_TAB");
        }
        logsOpenRef.current = open;
        logsTabRef.current = requestedTab;
        setLogsOpen(open);
        setLogsTab(requestedTab);
        return toolResult("Updated the visible WebMCP inspector.", {
          open,
          tab: requestedTab,
        });
      },

      masil_go_home(input) {
        const current = sessionRef.current;
        if (input.personConfirmed !== true) {
          throw new Error("PERSON_CONFIRMATION_REQUIRED");
        }
        resetToHome();
        return toolResult("Returned to the MASIL home scene.", {
          stage: "home",
          activity: null,
          discardedCurrentActivityState: current.stage !== "home",
          personConfirmed: true,
        });
      },

      masil_project_agent_presence(input) {
        const current = sessionRef.current;
        const phase = textInput(input, "phase", "ready");
        const allowed: Presence[] = [
          "ready",
          "listening",
          "receiving",
          "creating",
          "speaking",
          "awaiting",
          "connected",
        ];
        if (!allowed.includes(phase as Presence)) {
          throw new Error("INVALID_AGENT_PHASE");
        }
        const caption = textInput(input, "caption", current.caption).slice(
          0,
          180,
        );
        const next = updateSession((state) => ({
          revision: state.revision + 1,
          caption,
        }));
        setPresence(phase as Presence);
        return toolResult("Projected Agent presence into MASIL.", {
          revision: next.revision,
          phase,
          caption,
          conversationOwner: MASIL_SINGLE_AGENT_BOUNDARY.conversationOwner,
          embeddedAgent: MASIL_SINGLE_AGENT_BOUNDARY.embeddedAgent,
          audioCapturedByPage: false,
          speechSynthesizedByPage: false,
        });
      },

      async masil_open_activity(input) {
        const current = sessionRef.current;
        if (current.stage !== "home" && current.stage !== "activity") {
          throw new Error("ACTIVITY_SWITCH_NOT_AVAILABLE");
        }
        const activity = textInput(input, "activity");
        if (activity !== "calligraphy" && activity !== "janggi") {
          throw new Error("INVALID_ACTIVITY");
        }
        const activeLanguage = languageRef.current;
        const caption = textInput(
          input,
          activity === "calligraphy" ? "question" : "caption",
          ACTIVITY_CAPTIONS[activity][activeLanguage],
        );
        let next: DemoSession | null = null;
        const revealActivity = () => {
          if (next) return;
          next = updateSession((state) => ({
            stage: "activity",
            activity,
            revision: state.revision + 1,
            caption,
            calligraphy:
              activity === "calligraphy"
                ? { ...INITIAL_SESSION.calligraphy }
                : state.calligraphy,
          }));
        };
        const transition = worldTransitionRef.current;
        if (transition) {
          setOrbTransitionOrigin(
            current.stage === "home" ? "home" : "activity",
          );
          await transition.play(activity, revealActivity);
        }
        revealActivity();
        const opened = sessionRef.current;

        if (activity === "calligraphy") {
          return requestCharacterChoice(opened, input, activeLanguage, caption);
        }
        setPresence("speaking");
        await sleep(260);
        setPresence("ready");
        return toolResult("Opened the chosen shared activity.", {
          stage: opened.stage,
          activity,
          revision: opened.revision,
          validNextActions: validActions(
            opened,
            calligraphyInputModeRef.current,
          ),
        });
      },
    }),
    [
      calligraphyTools,
      janggiTools,
      supportTools,
      resetToHome,
      updateSession,
      calligraphyInputModeRef,
      requestCharacterChoice,
    ],
  );

  const executeTool = useToolExecutor(
    handlers,
    sessionRef,
    setPresence,
    recordInvocation,
  );
  const prepareReview = () =>
    executeTool("masil_prepare_support_review", {
      minimumDisclosure: MINIMUM_DISCLOSURE_EXAMPLE[languageRef.current],
    });
  const createHandoff = () =>
    executeTool("masil_create_local_handoff", {
      seenRevision: sessionRef.current.revision,
    });
  const webMcpStatus = useMasilWebMcpProvider(executeTool);

  const handleTransitionProgress = useCallback((progress: number) => {
    if (progress >= 1) {
      setTransitionProgress(0);
      setOrbTransitionOrigin(null);
      return;
    }
    setTransitionProgress(Math.min(1, Math.max(0, progress)));
  }, []);

  return {
    session,
    language,
    presence,
    calligraphy,
    janggi,
    support,
    prepareReview,
    createHandoff,
    executeTool,
    invocations,
    webMcpStatus,
    logsOpen,
    setLogsOpen,
    logsTab,
    webMcpDrawerView,
    setWebMcpDrawerView,
    worldTransitionRef,
    transitionProgress,
    orbTransitionOrigin,
    handleTransitionProgress,
  };
}
