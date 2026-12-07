"use client";

import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Pause, Play } from "lucide-react";
import { AutomaticMotionPaused } from "../use-rotating-prompt";

import {
  MASIL_AGENT_BROWSER_CONTROL_FALLBACK,
  MASIL_AGENT_CONTROL_MODE,
  MASIL_AGENT_PRIMARY_INTERFACE,
  MASIL_AGENT_ROUTING_HINT,
  MASIL_AGENT_WEBMCP_PRIORITY,
} from "@/agent-routing";
import type { JanggiGridPoint } from "@/features/janggi/model/game";
import {
  GlassOrbScene,
  type OrbReaction,
} from "@/features/presence/components/glass-orb-scene";
import { MasilWorldTransition } from "@/features/transitions/components/masil-world-transition";
import { MASIL_TOOL_DESCRIPTORS } from "@/features/webmcp/contract";
import {
  MASIL_WEBMCP_AGENT_HINT,
  MASIL_WEBMCP_DISCOVERY_CHANNEL,
  MASIL_WEBMCP_TOOL_SCOPE,
  MASIL_WEBMCP_TRANSPORT,
} from "@/features/webmcp/discovery";

import { localizeSystemCaption } from "../localization";
import { MIN_DESKTOP_HEIGHT } from "../desktop-support";
import { useExperience } from "../use-experience";
import {
  ActivityWorld,
  AgentSceneCaption,
  HomeScreen,
} from "./activity-screens";
import { SupportOverlay } from "@/features/support-demo/components/support-overlay";
import { MasilHeaderControls } from "./experience-controls";
import { useDesktopSuspended } from "./desktop-boundary";

const loadEventLogDrawer = () => import("./webmcp-panel");
const EventLogDrawer = lazy(async () => ({
  default: (await loadEventLogDrawer()).EventLogDrawer,
}));

function prepareEventLogDrawer() {
  void loadEventLogDrawer().catch(() => {});
}

export function MasilExperience() {
  const suspended = useDesktopSuspended();
  const {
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
    drawerLoaded,
    setLogsOpen,
    logsTab,
    webMcpDrawerView,
    setWebMcpDrawerView,
    worldTransitionRef,
  } = useExperience();
  const {
    calligraphyCanvasRef,
    cameraRequest,
    characterRequest,
    drawWithoutCamera,
    chooseCharacter,
    handleCameraStateChange,
  } = calligraphy;
  const { completeJanggiAnimation } = janggi;
  const {
    confirmDisclosure,
    confirmAction,
    updateDisclosure,
    setProviderStatus,
  } = support;
  const [calligraphyWritingActive, setCalligraphyWritingActive] =
    useState(false);
  const returnToActivity = () => executeTool("masil_return_to_activity", {});

  const requestCameraFromCanvas = () =>
    executeTool(
      "masil_start_calligraphy_camera",
      { personExplicitlyAsked: true },
      "person",
    );

  const stopCameraFromCanvas = () =>
    executeTool(
      "masil_stop_calligraphy_camera",
      { personExplicitlyAsked: true },
      "person",
    );

  const clearCalligraphyFromCanvas = () =>
    executeTool("masil_clear_calligraphy", { personConfirmed: true }, "person");

  const moveJanggiByPersonGesture = useCallback(
    async (
      pieceId: string,
      destination: JanggiGridPoint,
      spokenMove: string,
    ) => {
      await executeTool(
        "masil_move_janggi_piece",
        {
          action: "move",
          actor: "person",
          pieceId,
          toRow: destination.row,
          toCol: destination.col,
          spokenMove,
          personConfirmed: true,
        },
        "person",
      );
    },
    [executeTool],
  );

  const [motionPaused, setMotionPaused] = useState(false);
  const activityFocus = useRef<HTMLElement | null>(null);
  const stage = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (session.stage === "home") activityFocus.current = null;
    if (session.stage !== "activity" || !stage.current) return;
    const previous = activityFocus.current;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    if (document.activeElement !== previous)
      stage.current.focus({ preventScroll: true });
  }, [session.stage, session.activity]);

  const isHome = session.stage === "home";
  const isWebMcpConnected = webMcpStatus === "connected";
  const isCalligraphyChoice =
    session.activity === "calligraphy" && !session.calligraphy.character;
  const isCalligraphyWriting =
    session.stage === "activity" &&
    session.activity === "calligraphy" &&
    Boolean(session.calligraphy.character) &&
    calligraphyWritingActive;
  const orbRestingMode = isCalligraphyChoice ? "calligraphy-choice" : "prompt";
  const capturedMove =
    session.activity === "janggi" &&
    session.janggiMove === "moved" &&
    session.janggiActiveMove?.capturedPieceId
      ? session.janggiActiveMove
      : null;
  const orbReaction: OrbReaction | null = capturedMove
    ? {
        id: `${session.revision}:${capturedMove.id}`,
        // Cho belongs to the person. A Cho capture removes an Agent piece;
        // a Han capture removes a person piece.
        kind: capturedMove.side === "cho" ? "recoil" : "celebrate",
        // Meet the capture on contact instead of reacting as the piece starts
        // moving across the board.
        delayMs: 1050,
      }
    : null;
  const visibleCaption = localizeSystemCaption(session.caption, language);
  const pauseLabel =
    language === "ko" ? "자동 움직임 멈추기" : "Pause automatic motion";
  const resumeLabel =
    language === "ko" ? "자동 움직임 다시 시작" : "Resume automatic motion";
  const activityLabel =
    session.activity === "janggi"
      ? language === "ko"
        ? "장기"
        : "Janggi"
      : language === "ko"
        ? "서예"
        : "Calligraphy";
  return (
    <AutomaticMotionPaused
      value={
        motionPaused || suspended || (!isHome && session.stage !== "activity")
      }
    >
      <main
        data-motion-paused={motionPaused}
        className="masil-shell relative min-h-[100svh] overflow-hidden bg-[#f7f4ed] text-[#171513]"
        data-testid="masil-flow-demo"
        data-stage={session.stage}
        data-activity={session.activity ?? "none"}
        data-webmcp-provider="MASIL"
        data-webmcp-registration-status={webMcpStatus}
        data-webmcp-tool-count={MASIL_TOOL_DESCRIPTORS.length}
        data-webmcp-transport={MASIL_WEBMCP_TRANSPORT}
        data-webmcp-tool-scope={MASIL_WEBMCP_TOOL_SCOPE}
        data-webmcp-discovery={MASIL_WEBMCP_DISCOVERY_CHANNEL}
        data-webmcp-primary-agent-interface={MASIL_AGENT_PRIMARY_INTERFACE}
        data-webmcp-agent-control-mode={MASIL_AGENT_CONTROL_MODE}
        data-webmcp-priority={MASIL_AGENT_WEBMCP_PRIORITY}
        data-webmcp-browser-control-fallback={
          MASIL_AGENT_BROWSER_CONTROL_FALLBACK
        }
        data-webmcp-direct-ui-control-owner="person"
        data-webmcp-agent-routing-hint={MASIL_AGENT_ROUTING_HINT}
        data-webmcp-agent-hint={MASIL_WEBMCP_AGENT_HINT}
      >
        {isHome && <div aria-hidden="true" className="masil-ambient" />}
        <MasilWorldTransition
          ref={worldTransitionRef}
          motionPaused={motionPaused}
        >
          {({ progress, destination }) => {
            const hero = isHome || Boolean(destination);
            return (
              <GlassOrbScene
                motionPaused={motionPaused}
                calligraphyWriting={isCalligraphyWriting}
                connected={isWebMcpConnected}
                form="body"
                language={language}
                mood={
                  hero
                    ? "idle"
                    : session.activity === "janggi"
                      ? "janggi"
                      : "ink"
                }
                presence={presence}
                reaction={orbReaction}
                mode={hero ? "hero" : orbRestingMode}
                transitionTargetMode={
                  isHome && destination === "calligraphy"
                    ? "calligraphy-choice"
                    : orbRestingMode
                }
                transitionProgress={progress}
              />
            );
          }}
        </MasilWorldTransition>

        {isHome ? (
          <HomeScreen
            language={language}
            caption={visibleCaption}
            onPrepareConnectionGuide={prepareEventLogDrawer}
            onOpenConnectionGuide={() => {
              setWebMcpDrawerView("connection");
              setLogsOpen(true);
            }}
            presence={presence}
            status={webMcpStatus}
          />
        ) : (
          <section
            ref={stage}
            tabIndex={-1}
            aria-label={activityLabel}
            className="masil-world-enter relative z-10 h-[100svh] pt-20 outline-none"
            style={{ minHeight: MIN_DESKTOP_HEIGHT }}
            data-testid={`stage-${session.stage}`}
          >
            {/* Keep the board or canvas mounted and sized during support. */}
            <div
              onFocusCapture={(event) => {
                activityFocus.current = event.target;
              }}
              className="contents inert:invisible"
              inert={session.stage !== "activity"}
            >
              {!isCalligraphyChoice && (
                <h1 className="sr-only">{activityLabel}</h1>
              )}
              <ActivityWorld
                paused={suspended || session.stage !== "activity"}
                activity={session.activity ?? "calligraphy"}
                calligraphyCanvasRef={calligraphyCanvasRef}
                cameraRequest={cameraRequest}
                characterRequest={characterRequest}
                drawWithoutCamera={drawWithoutCamera}
                language={language}
                session={session}
                onCharacterChoice={chooseCharacter}
                onCalligraphyWritingStateChange={setCalligraphyWritingActive}
                onCameraStateChange={handleCameraStateChange}
                onClearCalligraphy={() => void clearCalligraphyFromCanvas()}
                onJanggiMoveAnimationComplete={completeJanggiAnimation}
                onJanggiPersonMove={moveJanggiByPersonGesture}
                onRequestCamera={requestCameraFromCanvas}
                onStopCamera={() => void stopCameraFromCanvas()}
              />
            </div>

            {session.stage === "activity" &&
            session.activity !== "janggi" &&
            !characterRequest &&
            !(
              session.activity === "calligraphy" &&
              !session.calligraphy.character
            ) ? (
              <AgentSceneCaption
                caption={visibleCaption}
                language={language}
                presence={presence}
              />
            ) : null}

            {session.stage !== "activity" ? (
              <SupportOverlay
                language={language}
                session={session}
                onClose={() => void returnToActivity()}
                onPrepare={() => void prepareReview()}
                onUpdateDisclosure={updateDisclosure}
                onConfirmDisclosure={confirmDisclosure}
                onConfirmAction={confirmAction}
                onCreateHandoff={() => void createHandoff()}
                onProviderStatus={setProviderStatus}
                onReturn={() => void returnToActivity()}
              />
            ) : null}
          </section>
        )}

        {drawerLoaded && (
          <Suspense fallback={null}>
            <EventLogDrawer
              invocations={invocations}
              language={language}
              onClose={() => {
                if (suspended) return;
                void executeTool(
                  "masil_set_webmcp_panel",
                  { open: false, tab: logsTab },
                  "person",
                );
              }}
              onBackToOverview={() => setWebMcpDrawerView("overview")}
              onOpenConnectionGuide={() => setWebMcpDrawerView("connection")}
              onOpenActivity={(activity) => {
                void executeTool(
                  "masil_set_webmcp_panel",
                  { open: false, tab: logsTab },
                  "person",
                );
                void executeTool("masil_open_activity", { activity }, "person");
              }}
              open={logsOpen}
              tab={logsTab}
              onTabChange={(tab) =>
                void executeTool(
                  "masil_set_webmcp_panel",
                  { open: true, tab },
                  "person",
                )
              }
              status={webMcpStatus}
              toolCount={MASIL_TOOL_DESCRIPTORS.length}
              view={webMcpDrawerView}
            />
          </Suspense>
        )}
      </main>

      <header
        className="masil-topbar pointer-events-none fixed inset-x-0 top-0 z-[200] flex h-20 items-center justify-between px-[40px]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="group pointer-events-auto -ml-2 flex h-11 items-center gap-3 rounded-xl px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b65f49]/25 focus-visible:ring-offset-2"
            onClick={() =>
              void executeTool(
                "masil_go_home",
                { personConfirmed: true },
                "person",
              )
            }
            aria-label={language === "ko" ? "MASIL 처음 화면" : "MASIL home"}
          >
            <span className="text-[0.92rem] font-semibold tracking-[0.32em] text-[#9a4938] transition-colors group-hover:text-[#914431]">
              MASIL
            </span>
            <span
              aria-hidden="true"
              className="masil-tagline hidden border-l border-black/[0.08] pl-3 text-[0.7rem] leading-none font-medium tracking-[-0.01em] text-[#675f58] md:inline"
            >
              {language === "ko" ? "함께 여는 생활" : "Everyday, together"}
            </span>
          </button>
          <button
            className="pointer-events-auto grid size-[40px] shrink-0 place-items-center rounded-full text-[#655d57] hover:bg-black/5 motion-reduce:hidden"
            type="button"
            aria-label={pauseLabel}
            aria-pressed={motionPaused}
            title={motionPaused ? resumeLabel : pauseLabel}
            onClick={() => setMotionPaused((paused) => !paused)}
          >
            {motionPaused ? (
              <Play size={17} aria-hidden="true" />
            ) : (
              <Pause size={17} aria-hidden="true" />
            )}
          </button>
        </div>

        <MasilHeaderControls
          language={language}
          onLanguageChange={(nextLanguage) =>
            void executeTool(
              "masil_set_language",
              { language: nextLanguage },
              "person",
            )
          }
          onPreparePanel={prepareEventLogDrawer}
          onOpenPanel={() => {
            setWebMcpDrawerView("overview");
            void executeTool(
              "masil_set_webmcp_panel",
              { open: true, tab: logsTab },
              "person",
            );
          }}
          open={logsOpen}
          status={webMcpStatus}
          testId="open-event-log"
        />
      </header>
    </AutomaticMotionPaused>
  );
}
