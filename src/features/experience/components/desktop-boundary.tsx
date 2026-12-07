"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { MasilLanguage } from "@/features/webmcp/types";
import {
  type DesktopRestriction,
  getDesktopRestriction,
  MIN_DESKTOP_HEIGHT,
  MIN_DESKTOP_WIDTH,
} from "../desktop-support";
import { readStoredLanguage } from "../localization";

const DesktopState = createContext<"checking" | "running" | "suspended">(
  "running",
);

export function useDesktopStarted() {
  return useContext(DesktopState) !== "checking";
}

export function useDesktopSuspended() {
  return useContext(DesktopState) === "suspended";
}

function DesktopNotice({
  restriction,
  started,
}: {
  restriction: DesktopRestriction;
  started: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [language] = useState<MasilLanguage>(() => {
    if (started) return document.documentElement.lang === "ko" ? "ko" : "en";
    return (
      readStoredLanguage() ??
      (navigator.language.startsWith("ko") ? "ko" : "en")
    );
  });
  const ko = language === "ko";
  const device = restriction.reason === "device";
  const narrow = !device && restriction.width < MIN_DESKTOP_WIDTH;
  const short = !device && restriction.height < MIN_DESKTOP_HEIGHT;

  // The top layer also blocks the WebMCP drawer, which portals outside the app.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  let title: string;
  if (device) {
    title = ko
      ? "MASIL은 컴퓨터에서 이용할 수 있어요."
      : "MASIL is for desktop and laptop computers.";
  } else if (narrow && short) {
    title = ko
      ? "창을 조금 더 크게 해 주세요."
      : "Enlarge your browser window.";
  } else if (narrow) {
    title = ko
      ? "창을 조금 더 넓혀 주세요."
      : "Make your browser window wider.";
  } else {
    title = ko
      ? "창의 높이를 조금 더 늘려 주세요."
      : "Make your browser window taller.";
  }

  let explanation: string;
  if (device) {
    explanation = ko
      ? "데스크톱이나 노트북에서 이 링크를 열어 주세요."
      : "Open this link on your computer to get started.";
  } else if (started) {
    explanation = ko
      ? "창을 키우면 하던 활동을 이어갈 수 있어요."
      : "Enlarge the window to pick up where you left off.";
  } else {
    explanation = ko
      ? "필요한 크기에 맞추면 MASIL이 열려요."
      : "MASIL will open when the window is large enough.";
  }

  return (
    <dialog
      ref={dialog}
      lang={language}
      aria-labelledby="desktop-notice-title"
      aria-describedby="desktop-notice-description"
      data-testid="desktop-notice"
      onCancel={(event) => event.preventDefault()}
      className="masil-shell fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-y-auto border-0 p-0 text-foreground outline-none"
    >
      <div className="flex min-h-full flex-col px-6 py-6 sm:px-10">
        <span className="text-[0.92rem] font-semibold tracking-[0.32em] text-[#ad5541]">
          MASIL
        </span>
        <div className="my-auto self-center py-8 text-center">
          <h1
            className="masil-balance text-[clamp(1.45rem,4vw,2rem)] leading-tight font-medium tracking-[-0.04em]"
            id="desktop-notice-title"
            aria-live="polite"
          >
            {title}
          </h1>
          <p
            id="desktop-notice-description"
            className="masil-balance mt-3 leading-relaxed text-[#655d57]"
          >
            {explanation}
          </p>
          {!device && (
            <dl className="mx-auto mt-6 flex w-fit flex-wrap justify-center gap-x-8 gap-y-3 rounded-2xl border border-black/[0.06] bg-white/55 px-5 py-3 tabular-nums">
              <div>
                <dt className="text-sm text-[#655d57]">
                  {ko ? "현재 크기" : "Current size"}
                </dt>
                <dd className="font-medium">
                  {restriction.width} × {restriction.height} px
                </dd>
              </div>
              <div>
                <dt className="text-sm text-[#655d57]">
                  {ko ? "최소 크기" : "Minimum size"}
                </dt>
                <dd className="font-medium">
                  {MIN_DESKTOP_WIDTH} × {MIN_DESKTOP_HEIGHT} px
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>
    </dialog>
  );
}

export function DesktopBoundary({ children }: { children: ReactNode }) {
  const [checked, setChecked] = useState(false);
  const [started, setStarted] = useState(false);
  const [restriction, setRestriction] = useState<DesktopRestriction | null>(
    null,
  );
  const previousFocus = useRef<HTMLElement | null>(null);
  const suspended = restriction !== null;

  useLayoutEffect(() => {
    function checkWindow() {
      const next = getDesktopRestriction();
      if (
        next &&
        !previousFocus.current &&
        document.activeElement instanceof HTMLElement
      ) {
        previousFocus.current = document.activeElement;
      }
      if (!next) setStarted(true);
      setRestriction(next);
      setChecked(true);
    }
    checkWindow();
    window.addEventListener("resize", checkWindow);
    return () => window.removeEventListener("resize", checkWindow);
  }, []);

  useLayoutEffect(() => {
    if (started && !suspended) {
      previousFocus.current?.focus({ preventScroll: true });
      previousFocus.current = null;
    }
  }, [started, suspended]);

  return (
    <DesktopState.Provider
      value={!started ? "checking" : suspended ? "suspended" : "running"}
    >
      {(!checked || started) && (
        <div
          inert={!checked || suspended}
          data-desktop-initial={!checked ? "" : undefined}
          className={
            suspended ? "invisible fixed inset-0 overflow-hidden" : undefined
          }
          style={{ minWidth: MIN_DESKTOP_WIDTH, minHeight: MIN_DESKTOP_HEIGHT }}
        >
          {children}
        </div>
      )}
      {restriction && (
        <DesktopNotice restriction={restriction} started={started} />
      )}
    </DesktopState.Provider>
  );
}
