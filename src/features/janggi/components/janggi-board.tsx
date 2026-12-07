"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  createJanggiRenderer,
  createJanggiProjection,
  type JanggiVisualState,
} from "@/features/janggi/runtime/renderer";
import {
  describeJanggiPiece,
  getLegalJanggiMoves,
  type JanggiGameState,
  type JanggiGridPoint,
  type JanggiMove,
  type JanggiMoveState,
  type JanggiPieceKind,
} from "@/features/janggi/model/game";
import { Button } from "@/components/ui/button";
import { AutomaticMotionPaused } from "@/features/experience/use-rotating-prompt";
import styles from "./janggi-board.module.css";

type Language = "ko" | "en";

type PersonMoveHandler = (
  pieceId: string,
  destination: JanggiGridPoint,
  spokenMove: string,
) => Promise<void>;

type PieceDrag = {
  pieceId: string;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
};

const BOARD_SURFACE_OFFSET = -0.19;

function pieceFaceOffset(kind: JanggiPieceKind) {
  if (kind === "king") return 0.02;
  if (kind === "soldier" || kind === "sa") return -0.042;
  return -0.02;
}

function pieceHitSize(kind: JanggiPieceKind, boardWidth: number) {
  const small = kind === "soldier" || kind === "sa";
  const ratio = kind === "king" ? 0.098 : small ? 0.082 : 0.087;
  const maximum = kind === "king" ? 72 : small ? 58 : 64;
  return Math.min(maximum, boardWidth * ratio);
}

function VgpuJanggiBoard({
  activeMove,
  game,
  language,
  moveState,
  paused,
  onError,
  onMoveAnimationComplete,
  onPersonMove,
}: {
  activeMove: JanggiMove | null;
  game: JanggiGameState;
  language: Language;
  moveState: JanggiMoveState;
  paused: boolean;
  onError: () => void;
  onMoveAnimationComplete?: (moveId: string) => void;
  onPersonMove?: PersonMoveHandler;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const firstDestination = useRef<HTMLButtonElement>(null);
  const keyboardSelection = useRef(false);
  const rendererRef = useRef<ReturnType<typeof createJanggiRenderer> | null>(
    null,
  );
  const motionPaused = useContext(AutomaticMotionPaused);
  const dragRef = useRef<PieceDrag | null>(null);
  const suppressClickRef = useRef(false);
  const [size, setSize] = useState({ width: 640, height: 640 });
  const [ready, setReady] = useState(false);
  const [visualState, setVisualState] = useState<JanggiVisualState>({
    move: null,
    cameraFocus: 0,
    moveProgress: 0,
  });
  const [selection, setSelection] = useState<{
    pieceId: string;
    moveNumber: number;
  } | null>(null);
  const [personMovePending, setPersonMovePending] = useState(false);
  const selectedPieceId =
    selection?.moveNumber === game.moveNumber ? selection.pieceId : null;
  useEffect(() => {
    if (keyboardSelection.current) {
      firstDestination.current?.focus({ preventScroll: true });
      keyboardSelection.current = false;
    }
  }, [selection]);
  const moveAnimating =
    moveState === "moved" &&
    (visualState.move !== activeMove || visualState.moveProgress < 1);
  const interactionEnabled =
    ready &&
    game.status !== "checkmate" &&
    game.turn === "cho" &&
    !moveAnimating &&
    !personMovePending;
  const selectedPiece = selectedPieceId
    ? game.pieces.find(
        (piece) =>
          piece.id === selectedPieceId &&
          piece.active &&
          piece.side === game.turn,
      ) ?? null
    : null;
  const legalDestinations = useMemo(
    () => (selectedPiece ? getLegalJanggiMoves(game, selectedPiece.id) : []),
    [game, selectedPiece],
  );

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      // The activity animates in with a CSS transform. Measure in board
      // coordinates so a temporary scale doesn't persist in the hit boxes.
      if (board.clientWidth && board.clientHeight) {
        setSize({ width: board.clientWidth, height: board.clientHeight });
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(board);
    update();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const renderer = createJanggiRenderer({
      canvas,
      game,
      onVisualState: setVisualState,
    });
    rendererRef.current = renderer;
    void renderer.ready
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn("MASIL vGPU Janggi scene could not start", error);
        onError();
      });
    return () => {
      cancelled = true;
      rendererRef.current = null;
      renderer.dispose();
    };
    // The renderer owns subsequent game updates; recreating it would interrupt a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rendererRef.current?.setBoardState(game, moveState, activeMove);
  }, [activeMove, game, moveState]);

  useEffect(() => {
    rendererRef.current?.setPaused(paused);
    if (paused) dragRef.current = null;
  }, [paused]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () =>
      rendererRef.current?.setMotionPaused(motionPaused || preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, [motionPaused]);

  useEffect(() => {
    // A reduced-motion move may have only one frame. Match the exact move
    // that the renderer submitted, even after a reset reuses the same ID.
    if (moveState === "moved" && activeMove && !moveAnimating) {
      onMoveAnimationComplete?.(activeMove.id);
    }
  }, [activeMove, moveState, onMoveAnimationComplete, moveAnimating]);

  const projected = createJanggiProjection(size.width, size.height, visualState);

  const commitPersonMove = useCallback(
    async (pieceId: string, destination: JanggiGridPoint) => {
      if (!onPersonMove || personMovePending) return;
      const piece = game.pieces.find(
        (candidate) =>
          candidate.id === pieceId &&
          candidate.active &&
          candidate.side === game.turn,
      );
      if (!piece) return;
      const spokenMove =
        language === "ko"
          ? `${describeJanggiPiece(piece)}을 손으로 ${destination.row}행 ${destination.col}열에 둠`
          : `Moved ${describeJanggiPiece(piece, "en")} by hand to row ${destination.row}, column ${destination.col}`;
      setPersonMovePending(true);
      setSelection(null);
      try {
        await onPersonMove(pieceId, destination, spokenMove);
      } catch (error) {
        console.error("MASIL direct Janggi move failed", error);
        setSelection({ pieceId, moveNumber: game.moveNumber });
      } finally {
        setPersonMovePending(false);
      }
    }, [
      game.moveNumber,
      game.pieces,
      game.turn,
      language,
      onPersonMove,
      personMovePending,
    ]);

  const beginPieceDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    pieceId: string,
  ) => {
    if (!interactionEnabled) return;
    event.stopPropagation();
    const next: PieceDrag = {
      pieceId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
    setSelection({ pieceId, moveNumber: game.moveNumber });
    dragRef.current = next;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const updatePieceDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const distance = Math.hypot(
      event.clientX - current.startX,
      event.clientY - current.startY,
    );
    const next = {
      ...current,
      dragging: current.dragging || distance > 7,
    };
    if (next.dragging) event.preventDefault();
    dragRef.current = next;
  };

  const endPieceDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!current.dragging) return;

    event.preventDefault();
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);

    const board = boardRef.current;
    if (!board) return;
    const rect = board.getBoundingClientRect();
    const dragLegalDestinations = getLegalJanggiMoves(game, current.pieceId);
    const nearest = dragLegalDestinations
      .map((destination) => {
        const point = projected(
          destination.col,
          destination.row,
          BOARD_SURFACE_OFFSET,
        );
        const x = rect.left + (point.left / 100) * rect.width;
        const y = rect.top + (point.top / 100) * rect.height;
        return {
          destination,
          distance: Math.hypot(event.clientX - x, event.clientY - y),
        };
      })
      .sort((first, second) => first.distance - second.distance)[0];
    const hitRadius = Math.max(34, Math.min(rect.width, rect.height) * 0.055);
    if (nearest && nearest.distance <= hitRadius) {
      void commitPersonMove(current.pieceId, nearest.destination);
    }
  };

  const cancelPieceDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
  };

  return (
    <div
      ref={boardRef}
      className="relative aspect-square w-full touch-none overflow-hidden [contain:layout_paint]"
      role="group"
      aria-label={
        language === "ko"
          ? `Agent와 함께 두는 입체 장기판. 현재 ${game.turn === "cho" ? "초" : "한"}의 차례.`
          : `A shared 3D Janggi board. It is ${game.turn === "cho" ? "Cho" : "Han"}'s turn.`
      }
      data-testid="janggi-vgpu-board"
      data-janggi-turn={game.turn}
      data-janggi-move-number={game.moveNumber}
      data-janggi-move-state={moveState}
      data-janggi-last-piece={game.lastMove?.pieceId ?? ""}
      data-janggi-last-from={
        game.lastMove
          ? `${game.lastMove.from.row},${game.lastMove.from.col}`
          : ""
      }
      data-janggi-last-to={
        game.lastMove ? `${game.lastMove.to.row},${game.lastMove.to.col}` : ""
      }
      data-janggi-active-piece={activeMove?.pieceId ?? ""}
      data-janggi-active-to={
        activeMove ? `${activeMove.to.row},${activeMove.to.col}` : ""
      }
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !selectedPiece) return;
        event.stopPropagation();
        boardRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        setSelection(null);
      }}
      onClick={() => setSelection(null)}
    >
      <div className="pointer-events-none absolute inset-x-[12%] bottom-[5%] h-[17%] rounded-[50%] bg-[#8d6b45]/14 blur-3xl" />
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute inset-0 block h-full w-full bg-transparent transition-opacity duration-100 ${
          ready ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />

      {!ready ? (
        <p className="absolute inset-0 grid place-items-center text-sm text-[#756b63]">
          {language === "ko" ? "장기판을 놓는 중…" : "Setting the board…"}
        </p>
      ) : null}

      {interactionEnabled
        ? game.pieces
            .filter((piece) => piece.active && piece.side === "cho")
            .map((piece) => {
              const point = projected(
                piece.col,
                piece.row,
                pieceFaceOffset(piece.kind),
              );
              const hitSize = pieceHitSize(piece.kind, size.width);
              const isSelected = piece.id === selectedPieceId;
              return (
                <Button
                  key={`hit-${piece.id}`}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute z-30 touch-none rounded-[32%] border border-transparent bg-transparent p-0 hover:bg-transparent focus-visible:ring-[#d78a62]/70 focus-visible:ring-offset-2"
                  style={{
                    left: `${point.left}%`,
                    top: `${point.top}%`,
                    width: hitSize,
                    height: hitSize,
                    transform: `translate(-50%, -50%) scale(${Math.max(0.82, point.scale)})`,
                  }}
                  aria-label={
                    language === "ko"
                      ? `${describeJanggiPiece(piece)} 선택, ${piece.row}행 ${piece.col}열`
                      : `Select ${describeJanggiPiece(piece, "en")}, row ${piece.row}, column ${piece.col}`
                  }
                  aria-pressed={isSelected}
                  data-testid={`janggi-piece-${piece.id}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (suppressClickRef.current) return;
                    keyboardSelection.current = event.detail === 0;
                    setSelection({
                      pieceId: piece.id,
                      moveNumber: game.moveNumber,
                    });
                  }}
                  onPointerDown={(event) => beginPieceDrag(event, piece.id)}
                  onPointerMove={updatePieceDrag}
                  onPointerUp={endPieceDrag}
                  onPointerCancel={cancelPieceDrag}
                />
              );
            })
        : null}

      {interactionEnabled && selectedPiece
        ? legalDestinations.map((destination, index) => {
            const point = projected(
              destination.col,
              destination.row,
              BOARD_SURFACE_OFFSET,
            );
            return (
              <Button
                ref={index === 0 ? firstDestination : undefined}
                key={`destination-${destination.row}-${destination.col}`}
                type="button"
                variant="ghost"
                size="icon"
                className="group/destination absolute z-40 grid size-[min(8.7%,4rem)] place-items-center rounded-full p-0 hover:bg-transparent focus-visible:ring-[#bd684d]/65 focus-visible:ring-offset-2"
                style={{
                  left: `${point.left}%`,
                  top: `${point.top}%`,
                  transform: `translate(-50%, -50%) scale(${Math.max(0.82, point.scale)})`,
                }}
                aria-label={
                  language === "ko"
                    ? `${destination.row}행 ${destination.col}열로 이동`
                    : `Move to row ${destination.row}, column ${destination.col}`
                }
                data-testid={`janggi-destination-${destination.row}-${destination.col}`}
                onClick={(event) => {
                  event.stopPropagation();
                  if (event.detail === 0) boardRef.current?.focus({ preventScroll: true });
                  void commitPersonMove(selectedPiece.id, destination);
                }}
              >
                <span className="size-[clamp(0.72rem,1.4vw,1rem)] rounded-full border border-[#bc765b]/65 bg-[#f8dcc5]/55 shadow-[0_0_0_7px_rgba(188,118,91,0.11),0_4px_14px_rgba(98,52,31,0.18)] transition-transform duration-200 group-hover/destination:scale-125" />
              </Button>
            );
          })
        : null}

    </div>
  );
}

export function JanggiBoard({
  activeMove,
  game,
  language,
  moveState,
  paused,
  onMoveAnimationComplete,
  onPersonMove,
}: {
  activeMove: JanggiMove | null;
  game: JanggiGameState;
  language: Language;
  moveState: JanggiMoveState;
  paused: boolean;
  onMoveAnimationComplete?: (moveId: string) => void;
  onPersonMove?: PersonMoveHandler;
}) {
  const movedPiece = activeMove
    ? game.pieces.find((piece) => piece.id === activeMove.pieceId)
    : null;
  const movedName = movedPiece
    ? describeJanggiPiece(movedPiece, language)
    : "";
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <div
        role="status"
        data-testid="janggi-vgpu-board"
        data-janggi-turn={game.turn}
        className="masil-board-error mx-auto flex h-full max-w-xl flex-col items-center justify-center gap-4 px-6 pt-[var(--activity-orb-space)] text-center"
      >
        <h2 className="masil-balance text-3xl font-medium tracking-tight">
          {language === "ko"
            ? "입체 장기판을 열 수 없어요."
            : "Couldn’t open the 3D board."}
        </h2>
        <p className="masil-balance text-base leading-7 text-[#716963]">
          {language === "ko"
            ? "WebGPU를 지원하는 브라우저에서 다시 시도해 주세요."
            : "Please try again in a browser that supports WebGPU."}
        </p>
      </div>
    );
  }

  return (
    <div className={`${styles.layout} h-full py-8`}>
      <div className={`${styles.grid} mx-auto grid h-full grid-rows-2 items-center gap-x-8 xl:gap-x-12`}>
        <div className="row-span-2 mx-auto w-[min(100cqh,54rem)] max-w-full">
          <VgpuJanggiBoard
            activeMove={activeMove}
            game={game}
            language={language}
            moveState={moveState}
            paused={paused}
            onError={() => setUnavailable(true)}
            onMoveAnimationComplete={onMoveAnimationComplete}
            onPersonMove={onPersonMove}
          />
        </div>

        <aside aria-live="polite" aria-atomic="true" className="col-start-2 row-start-2 self-start text-center">
          <h2 className="masil-balance text-[clamp(1.45rem,2.8vw,2.55rem)] leading-[1.16] font-medium tracking-[-0.06em] text-[#1d1a18]">
            {moveState === "moved" && movedName
              ? language === "ko"
                ? `${movedName}, 이렇게 두었어요.`
                : `${movedName} is moving.`
              : moveState === "suggested"
                ? language === "ko"
                  ? "이 수를 볼까요?"
                  : "Shall we look at this move?"
                : language === "ko"
                  ? "수를 말씀해 주세요."
                  : "Tell me your move."}
          </h2>
          <p className="mt-4 text-base tracking-[-0.015em] text-[#716963]">
            {language === "ko"
              ? game.turn === "cho"
                ? "어르신 차례"
                : "제가 둘 차례"
              : `${game.turn === "cho" ? "Cho" : "Han"} to move`}
          </p>
        </aside>
      </div>
    </div>
  );
}

export type { JanggiMoveState } from "@/features/janggi/model/game";
