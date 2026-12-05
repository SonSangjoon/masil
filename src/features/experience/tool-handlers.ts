import { useCallback, useMemo, type RefObject } from "react";

import type { MasilWebMcpAdapter } from "@/features/webmcp/adapter";
import { MASIL_TOOL_DESCRIPTORS } from "@/features/webmcp/contract";
import { createInstrumentedMasilExecutor } from "@/features/webmcp/provider";
import type {
  MasilToolExecutor,
  MasilInvocationSource,
  MasilLanguage,
  MasilPresence,
  MasilToolInputMap,
  MasilToolName,
  MasilWebMcpToolResult,
} from "@/features/webmcp/types";
import { stagePresence, type DemoSession } from "./session";
import {
  getDesktopRestriction,
  MIN_DESKTOP_HEIGHT,
  MIN_DESKTOP_WIDTH,
} from "./desktop-support";

// Each activity may update its own fields plus the shared caption and revision.
type SessionPatch<Fields extends keyof DemoSession> = {
  [Key in keyof DemoSession]?: Key extends Fields | "revision" | "caption"
    ? DemoSession[Key]
    : never;
};

export type SessionControls<Fields extends keyof DemoSession> = {
  sessionRef: Readonly<RefObject<Readonly<DemoSession>>>;
  languageRef: Readonly<RefObject<MasilLanguage>>;
  updateSession: (
    updater: (current: Readonly<DemoSession>) => SessionPatch<Fields>,
  ) => DemoSession;
  setPresence: (phase: MasilPresence) => void;
};

export type ExperienceTools = {
  [Name in MasilToolName]: (
    input: MasilToolInputMap[Name],
    source: MasilInvocationSource,
  ) => MasilWebMcpToolResult | Promise<MasilWebMcpToolResult>;
};

export function sleep(milliseconds: number) {
  return new Promise<void>((resolve) =>
    window.setTimeout(resolve, milliseconds),
  );
}

export function textInput(
  input: Record<string, unknown>,
  key: string,
  fallback = "",
) {
  const value = input[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function toolResult(
  text: string,
  structuredContent: Record<string, unknown>,
) {
  return { content: [{ type: "text" as const, text }], structuredContent };
}

const READ_ONLY_TOOLS = new Set(
  MASIL_TOOL_DESCRIPTORS.filter((tool) => tool.annotations?.readOnlyHint).map(
    (tool) => tool.name,
  ),
);

function requireVisibleActivity(name: MasilToolName) {
  if (READ_ONLY_TOOLS.has(name) || name === "masil_stop_calligraphy_camera") {
    return;
  }
  if (getDesktopRestriction()) {
    throw new Error(
      `DESKTOP_REQUIRED: Enlarge the desktop browser window to at least ${MIN_DESKTOP_WIDTH} × ${MIN_DESKTOP_HEIGHT} CSS pixels before continuing.`,
    );
  }
}

export function useToolExecutor(
  handlers: ExperienceTools,
  sessionRef: RefObject<DemoSession>,
  setPresence: (phase: MasilPresence) => void,
  recordInvocation: MasilWebMcpAdapter["onInvocation"],
) {
  const executeSemanticTool = useCallback<MasilWebMcpAdapter["execute"]>(
    async (name, input, source) => {
      if (source === "webmcp") requireVisibleActivity(name);
      try {
        if (
          source === "webmcp" &&
          !READ_ONLY_TOOLS.has(name) &&
          name !== "masil_project_agent_presence"
        ) {
          setPresence("receiving");
          await sleep(220);
          setPresence("creating");
          await sleep(220);
          requireVisibleActivity(name);
        }

        if (!Object.hasOwn(handlers, name)) {
          throw new Error(`UNKNOWN_TOOL:${name}`);
        }
        return await handlers[name](input, source);
      } catch (error) {
        setPresence(stagePresence(sessionRef.current.stage));
        throw error;
      }
    },
    [handlers, sessionRef, setPresence],
  );

  const adapter = useMemo<MasilWebMcpAdapter>(
    () => ({
      getRevision: () => sessionRef.current.revision,
      execute: executeSemanticTool,
      onInvocation: recordInvocation,
    }),
    [executeSemanticTool, recordInvocation, sessionRef],
  );
  return useCallback<MasilToolExecutor>(
    (name, input, source) =>
      createInstrumentedMasilExecutor(adapter)(name, input, source),
    [adapter],
  );
}
