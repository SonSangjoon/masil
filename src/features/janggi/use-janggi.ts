import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  applyJanggiMove,
  createInitialJanggiGame,
  describeJanggiPiece,
  passJanggiTurn,
  previewJanggiMove,
  publicJanggiState,
  type JanggiGameState,
  type JanggiMove,
} from "@/features/janggi/model/game";

import {
  AGENT_JANGGI_SIDE,
  PERSON_JANGGI_SIDE,
} from "@/features/experience/session";
import {
  textInput,
  toolResult,
  type ExperienceTools,
  type SessionControls,
} from "@/features/experience/tool-handlers";

type JanggiAnimationResult = "completed" | "timeout" | "cancelled";

type PendingJanggiAnimation = {
  moveId: string;
  timeoutId: number;
  resolve: (result: JanggiAnimationResult) => void;
};

type PersonJanggiMoveResolution = {
  revision: number;
  move: JanggiMove;
  game: JanggiGameState;
  animation: JanggiAnimationResult;
};

type PendingPersonJanggiMove = {
  timeoutId: number;
  resolve: (result: PersonJanggiMoveResolution | null) => void;
};

function numberInput(input: Record<string, unknown>, key: string) {
  const value = input[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`INVALID_INTEGER:${key}`);
  }
  return value;
}

export function useJanggi({
  sessionRef,
  languageRef,
  setPresence,
  updateSession,
}: SessionControls<"janggiGame" | "janggiMove" | "janggiActiveMove">) {
  const pendingJanggiAnimationRef = useRef<PendingJanggiAnimation | null>(null);
  const pendingPersonJanggiMoveRef = useRef<PendingPersonJanggiMove | null>(
    null,
  );

  const cancelPendingJanggiAnimation = useCallback(
    (result: JanggiAnimationResult = "cancelled") => {
      const pending = pendingJanggiAnimationRef.current;
      if (!pending) return;
      window.clearTimeout(pending.timeoutId);
      pendingJanggiAnimationRef.current = null;
      pending.resolve(result);
    },
    [],
  );

  const waitForJanggiAnimation = useCallback(
    (moveId: string) =>
      new Promise<JanggiAnimationResult>((resolve) => {
        cancelPendingJanggiAnimation();
        const timeoutId = window.setTimeout(() => {
          const pending = pendingJanggiAnimationRef.current;
          if (!pending || pending.moveId !== moveId) return;
          pendingJanggiAnimationRef.current = null;
          resolve("timeout");
        }, 4_500);
        pendingJanggiAnimationRef.current = {
          moveId,
          timeoutId,
          resolve,
        };
      }),
    [cancelPendingJanggiAnimation],
  );

  const completeJanggiAnimation = useCallback((moveId: string) => {
    const pending = pendingJanggiAnimationRef.current;
    if (!pending || pending.moveId !== moveId) return;
    window.clearTimeout(pending.timeoutId);
    pendingJanggiAnimationRef.current = null;
    pending.resolve("completed");
  }, []);

  const cancelPendingPersonJanggiMove = useCallback(() => {
    const pending = pendingPersonJanggiMoveRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timeoutId);
    pendingPersonJanggiMoveRef.current = null;
    pending.resolve(null);
  }, []);

  const waitForPersonJanggiMove = useCallback(
    () =>
      new Promise<PersonJanggiMoveResolution | null>((resolve) => {
        cancelPendingPersonJanggiMove();
        const timeoutId = window.setTimeout(() => {
          const pending = pendingPersonJanggiMoveRef.current;
          if (!pending || pending.resolve !== resolve) return;
          pendingPersonJanggiMoveRef.current = null;
          resolve(null);
        }, 45_000);
        pendingPersonJanggiMoveRef.current = { timeoutId, resolve };
      }),
    [cancelPendingPersonJanggiMove],
  );

  const resolvePendingPersonJanggiMove = useCallback(
    (result: PersonJanggiMoveResolution) => {
      const pending = pendingPersonJanggiMoveRef.current;
      if (!pending) return false;
      window.clearTimeout(pending.timeoutId);
      pendingPersonJanggiMoveRef.current = null;
      pending.resolve(result);
      return true;
    },
    [],
  );

  const cancelPendingMoves = useCallback(() => {
    cancelPendingJanggiAnimation();
    cancelPendingPersonJanggiMove();
  }, [cancelPendingJanggiAnimation, cancelPendingPersonJanggiMove]);

  useEffect(() => cancelPendingMoves, [cancelPendingMoves]);

  const tools = useMemo(
    () =>
      ({
        masil_get_janggi_state() {
          const current = sessionRef.current;
          if (current.stage !== "activity" || current.activity !== "janggi") {
            throw new Error("JANGGI_NOT_OPEN");
          }
          const janggiGame = current.janggiGame;
          return toolResult("Read the live Janggi position and legal moves.", {
            revision: current.revision,
            personSide: PERSON_JANGGI_SIDE,
            agentSide: AGENT_JANGGI_SIDE,
            turnOwner:
              janggiGame.turn === PERSON_JANGGI_SIDE ? "person" : "agent",
            ...publicJanggiState(janggiGame),
          });
        },

        async masil_wait_for_person_janggi_move() {
          const current = sessionRef.current;
          if (current.stage !== "activity" || current.activity !== "janggi") {
            throw new Error("JANGGI_NOT_OPEN");
          }
          if (current.janggiGame.turn !== PERSON_JANGGI_SIDE) {
            throw new Error("JANGGI_PERSON_TURN_NOT_ACTIVE");
          }
          setPresence("awaiting");
          const resolution = await waitForPersonJanggiMove();
          if (!resolution) {
            setPresence("ready");
            return toolResult(
              "The bounded wait ended without a board gesture.",
              {
                timedOutOrCancelled: true,
                personSide: PERSON_JANGGI_SIDE,
                turn: sessionRef.current.janggiGame.turn,
                idleAgentWasNotWoken: true,
              },
            );
          }
          setPresence("creating");
          return toolResult(
            "Received one person-controlled board move after its visible animation completed.",
            {
              revision: resolution.revision,
              move: resolution.move,
              game: publicJanggiState(resolution.game),
              animation: resolution.animation,
              shouldAgentReply: resolution.game.status !== "checkmate",
              nextTurnOwner:
                resolution.game.turn === PERSON_JANGGI_SIDE
                  ? "person"
                  : "agent",
              gesture: "click-tap-or-drag",
              idleAgentWasNotWoken: true,
            },
          );
        },

        async masil_move_janggi_piece(input, source) {
          const current = sessionRef.current;
          if (current.stage !== "activity" || current.activity !== "janggi") {
            throw new Error("JANGGI_NOT_OPEN");
          }
          const janggiGame = current.janggiGame;
          const action = textInput(input, "action", "preview");
          const actor = textInput(input, "actor", "person");
          if (actor !== "person" && actor !== "agent") {
            throw new Error("INVALID_JANGGI_ACTOR");
          }
          if (!["preview", "move", "pass", "reset"].includes(action)) {
            throw new Error("INVALID_JANGGI_ACTION");
          }
          if (action === "reset") {
            if (actor !== "person" || input.personConfirmed !== true) {
              throw new Error("PERSON_CONFIRMATION_REQUIRED");
            }
            const next = updateSession((state) => ({
              revision: state.revision + 1,
              janggiMove: "idle",
              janggiActiveMove: null,
              janggiGame: createInitialJanggiGame(),
              caption:
                languageRef.current === "ko"
                  ? "장기판을 처음 상태로 되돌렸어요."
                  : "The Janggi board is back at its starting position.",
            }));
            setPresence("ready");
            return toolResult("Reset the Janggi board.", {
              revision: next.revision,
              action,
              actor,
              personSide: PERSON_JANGGI_SIDE,
              agentSide: AGENT_JANGGI_SIDE,
              turnOwner: "person",
              ...publicJanggiState(next.janggiGame),
            });
          }
          const actorSide =
            actor === "person" ? PERSON_JANGGI_SIDE : AGENT_JANGGI_SIDE;
          if (janggiGame.turn !== actorSide) {
            throw new Error(
              `JANGGI_ACTOR_OUT_OF_TURN:${actor}:${janggiGame.turn}`,
            );
          }
          if (action === "pass") {
            if (actor === "person" && input.personConfirmed !== true) {
              throw new Error("PERSON_CONFIRMATION_REQUIRED");
            }
            const nextGame = passJanggiTurn(janggiGame);
            const next = updateSession((state) => ({
              revision: state.revision + 1,
              janggiMove: "idle",
              janggiActiveMove: null,
              janggiGame: nextGame,
              caption:
                languageRef.current === "ko"
                  ? actor === "person"
                    ? "한 수 쉬었어요. 이제 제가 둘게요."
                    : "저도 한 수 쉬었어요. 이제 어르신 차례예요."
                  : actor === "person"
                    ? "You passed. I'll make the next move."
                    : "I passed too. It's your turn now.",
            }));
            setPresence("ready");
            return toolResult("Validated and executed a Janggi pass.", {
              revision: next.revision,
              action,
              actor,
              game: publicJanggiState(next.janggiGame),
              rulesValidated: true,
              shouldAgentReply:
                actor === "person" && next.janggiGame.status !== "checkmate",
              awaitingPersonSpeech:
                actor === "agent" && next.janggiGame.status !== "checkmate",
              nextTurnOwner:
                next.janggiGame.turn === PERSON_JANGGI_SIDE
                  ? "person"
                  : "agent",
            });
          }

          const pieceId = textInput(input, "pieceId");
          const destination = {
            row: numberInput(input, "toRow"),
            col: numberInput(input, "toCol"),
          };
          const spokenMove = textInput(input, "spokenMove", pieceId);
          const preview = previewJanggiMove(
            janggiGame,
            pieceId,
            destination,
            spokenMove,
          );
          if (
            action === "move" &&
            actor === "person" &&
            input.personConfirmed !== true
          ) {
            throw new Error("PERSON_CONFIRMATION_REQUIRED");
          }
          const nextGame =
            action === "move"
              ? applyJanggiMove(janggiGame, pieceId, destination, spokenMove)
              : janggiGame;
          const movedPiece = nextGame.pieces.find(
            (piece) => piece.id === pieceId,
          );
          const moveLabel = movedPiece
            ? describeJanggiPiece(movedPiece)
            : pieceId;
          const moveLabelEnglish = movedPiece
            ? describeJanggiPiece(movedPiece, "en")
            : pieceId;
          const animationPromise =
            action === "move" && nextGame.lastMove
              ? waitForJanggiAnimation(nextGame.lastMove.id)
              : null;
          const next = updateSession((state) => ({
            revision: state.revision + 1,
            janggiMove: action === "move" ? "moved" : "suggested",
            janggiActiveMove: action === "move" ? nextGame.lastMove : preview,
            janggiGame: nextGame,
            caption:
              languageRef.current === "ko"
                ? action === "preview"
                  ? `${moveLabel}의 길을 보여드릴게요.`
                  : actor === "person"
                    ? `${moveLabel}을 옮겼어요. 이제 제가 둘게요.`
                    : `${moveLabel}을 두었어요. 이제 어르신 차례예요.`
                : action === "preview"
                  ? `I'll show the path for ${moveLabelEnglish}.`
                  : actor === "person"
                    ? `You moved ${moveLabelEnglish}. I'll make the next move.`
                    : `I moved ${moveLabelEnglish}. It's your turn now.`,
          }));
          const animation = animationPromise
            ? await animationPromise
            : ("completed" as const);
          if (action === "move" && animation !== "completed") {
            updateSession((state) => ({
              revision: state.revision + 1,
              janggiMove: "idle",
              janggiActiveMove: null,
              janggiGame,
              caption:
                languageRef.current === "ko"
                  ? "화면 움직임을 확인하지 못해 수를 두기 전 상태로 되돌렸어요."
                  : "The move animation could not be confirmed, so the board returned to its previous position.",
            }));
            setPresence("ready");
            throw new Error(`JANGGI_ANIMATION_NOT_CONFIRMED:${animation}`);
          }
          if (
            source === "person" &&
            actor === "person" &&
            action === "move" &&
            next.janggiActiveMove
          ) {
            resolvePendingPersonJanggiMove({
              revision: next.revision,
              move: next.janggiActiveMove,
              game: next.janggiGame,
              animation,
            });
          }
          setPresence("ready");
          return toolResult(
            action === "move"
              ? "Validated and executed the confirmed Janggi move."
              : "Validated and projected the Janggi move without changing the position.",
            {
              revision: next.revision,
              action,
              actor,
              move: next.janggiActiveMove,
              game: publicJanggiState(next.janggiGame),
              rulesValidated: true,
              animation,
              toolResolvedAfterVisibleAnimation:
                action === "move" && animation === "completed",
              shouldAgentReply:
                action === "move" &&
                actor === "person" &&
                next.janggiGame.status !== "checkmate",
              awaitingPersonSpeech:
                action === "move" &&
                actor === "agent" &&
                next.janggiGame.status !== "checkmate",
              nextTurnOwner:
                next.janggiGame.turn === PERSON_JANGGI_SIDE
                  ? "person"
                  : "agent",
              futureSpeechStartsNewAgentTurn: true,
            },
          );
        },
      }) satisfies Partial<ExperienceTools>,
    [
      languageRef,
      resolvePendingPersonJanggiMove,
      sessionRef,
      setPresence,
      updateSession,
      waitForJanggiAnimation,
      waitForPersonJanggiMove,
    ],
  );

  return {
    tools,
    completeJanggiAnimation,
    cancelPendingMoves,
  };
}
