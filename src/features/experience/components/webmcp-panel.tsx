import {
  Activity as ActivityIcon,
  ArrowRight,
  Brush,
  Grid3X3,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  MASIL_TOOL_LABELS as TOOL_COPY,
  MASIL_TOOL_LABELS_EN as TOOL_COPY_EN,
} from "@/features/webmcp/contract";
import type {
  MasilActivity as Activity,
  MasilInspectorTab as InspectorTab,
  MasilLanguage as Language,
  MasilToolName as ToolName,
  WebMcpInvocationRecord,
  WebMcpProviderStatus as WebMcpStatus,
} from "@/features/webmcp/types";

import type { WebMcpDrawerView } from "../session";
import { ConnectionGuidePanel } from "./connection-guide";

export function MasilHeaderControls({
  language,
  onLanguageChange,
  onOpenPanel,
  open,
  status,
  testId,
}: {
  language: Language;
  onLanguageChange: (language: Language) => void;
  onOpenPanel: () => void;
  open: boolean;
  status: WebMcpStatus;
  testId: string;
}) {
  const connected = status === "connected";
  const checking = status === "checking";

  return (
    <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
      <Button
        type="button"
        variant="outline"
        size="default"
        className="h-10 shrink-0 justify-center gap-2 rounded-xl border-black/[0.06] bg-white/44 px-3 text-[0.76rem] font-semibold tracking-[-0.005em] text-[#514b46] shadow-[0_8px_26px_rgba(74,54,42,0.045)] backdrop-blur-md hover:border-black/[0.1] hover:bg-white/70 hover:text-[#211e1b] sm:px-3.5"
        onClick={onOpenPanel}
        aria-expanded={open}
        aria-controls={open ? "webmcp-panel" : undefined}
        aria-haspopup="dialog"
        aria-label={
          language === "ko"
            ? `WebMCP ${connected ? "연결됨" : checking ? "연결 확인 중" : "연결되지 않음"}. 패널 ${open ? "열림" : "열기"}`
            : `WebMCP ${connected ? "connected" : checking ? "connecting" : "not connected"}. ${open ? "Panel open" : "Open panel"}`
        }
        data-testid={testId}
      >
        <span>WebMCP</span>
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${
            connected
              ? "bg-[#3b8a62] shadow-[0_0_0_3px_rgba(59,138,98,0.12)]"
              : checking
                ? "animate-pulse bg-[#b65f49] shadow-[0_0_0_3px_rgba(182,95,73,0.11)]"
                : "bg-[#c34f45] shadow-[0_0_0_3px_rgba(195,79,69,0.1)]"
          }`}
        />
        <span className="hidden whitespace-nowrap text-left text-[0.68rem] font-medium tracking-[0.01em] text-[#615a55] md:inline">
          {connected
            ? language === "ko"
              ? "연결됨"
              : "Connected"
            : checking
              ? language === "ko"
                ? "확인 중"
                : "Checking"
              : language === "ko"
                ? "연결 필요"
                : "Connect"}
        </span>
      </Button>

      <ToggleGroup
        value={[language]}
        onValueChange={(value) => {
          const nextLanguage = value[0];
          if (nextLanguage === "ko" || nextLanguage === "en") {
            onLanguageChange(nextLanguage);
          }
        }}
        variant="outline"
        size="default"
        spacing={0}
        aria-label={language === "ko" ? "언어 선택" : "Choose language"}
        className="h-10 rounded-xl border border-black/[0.06] bg-white/44 p-1 shadow-[0_8px_26px_rgba(74,54,42,0.045)] backdrop-blur-md"
      >
        <ToggleGroupItem
          value="ko"
          aria-label="한국어"
          lang="ko"
          className="h-8 min-w-10 rounded-lg border-0 px-2.5 text-[0.76rem] text-[#615a55] aria-pressed:bg-[#fffdfa]/95 aria-pressed:font-semibold aria-pressed:text-[#211e1b] aria-pressed:shadow-[0_2px_8px_rgba(64,43,32,0.08)] sm:min-w-[3.75rem] sm:px-3"
        >
          <span className="sm:hidden">KO</span>
          <span className="hidden sm:inline">한국어</span>
        </ToggleGroupItem>
        <ToggleGroupItem
          value="en"
          aria-label="English"
          lang="en"
          className="h-8 min-w-10 rounded-lg border-0 px-2.5 text-[0.76rem] text-[#615a55] aria-pressed:bg-[#fffdfa]/95 aria-pressed:font-semibold aria-pressed:text-[#211e1b] aria-pressed:shadow-[0_2px_8px_rgba(64,43,32,0.08)] sm:min-w-[4.25rem] sm:px-3"
        >
          <span className="sm:hidden">EN</span>
          <span className="hidden sm:inline">English</span>
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}

export function EventLogDrawer({
  invocations,
  language,
  onBackToOverview,
  onClose,
  onOpenConnectionGuide,
  onOpenActivity,
  open,
  tab,
  onTabChange,
  status,
  toolCount,
  view,
}: {
  invocations: WebMcpInvocationRecord[];
  language: Language;
  onBackToOverview: () => void;
  onClose: () => void;
  onOpenConnectionGuide: () => void;
  onOpenActivity: (activity: Activity) => void;
  open: boolean;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  status: WebMcpStatus;
  toolCount: number;
  view: WebMcpDrawerView;
}) {
  return (
    <Sheet
      modal={false}
      disablePointerDismissal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <SheetContent
        id="webmcp-panel"
        side="right"
        showCloseButton={false}
        style={{
          top: 0,
          right: 0,
          bottom: 0,
          height: "100%",
        }}
        className="w-[min(94vw,29rem)] border-black/[0.06] bg-[#fbf9f4]/96 pt-20 shadow-[-24px_0_70px_rgba(50,35,27,0.11)] backdrop-blur-xl sm:max-w-[29rem]"
        onOverlayClick={onClose}
      >
        {view === "connection" ? (
          <ConnectionGuidePanel language={language} onBack={onBackToOverview} />
        ) : (
          <>
            <SheetHeader className="shrink-0">
              <SheetTitle>WebMCP</SheetTitle>
              <SheetDescription>
                {status === "connected"
                  ? language === "ko"
                    ? "에이전트와 함께 사용한 기능과 진행 과정을 확인할 수 있어요."
                    : "See what you and your Agent have done together on this page."
                  : status === "checking"
                    ? language === "ko"
                      ? "에이전트가 사용할 기능을 확인하고 있어요."
                      : "Checking which features your Agent can use."
                    : language === "ko"
                      ? "연결하면 에이전트가 아래 기능을 이 화면에서 바로 사용할 수 있어요."
                      : "Connect your Agent to use these features directly on this screen."}
              </SheetDescription>
            </SheetHeader>

            <Tabs
              value={tab}
              onValueChange={(value) => {
                if (value === "history" || value === "tools") {
                  onTabChange(value);
                }
              }}
              className="min-h-0 flex-1 px-4 pb-4"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="history" data-testid="webmcp-tab-history">
                  {status === "connected"
                    ? language === "ko"
                      ? "함께한 기록"
                      : "Activity"
                    : language === "ko"
                      ? "화면 둘러보기"
                      : "Explore"}
                </TabsTrigger>
                <TabsTrigger value="tools" data-testid="webmcp-tab-tools">
                  {language === "ko" ? "사이트 도구" : "Site tools"} {toolCount}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="history" className="min-h-0 overflow-hidden">
                <ScrollArea className="h-full">
                  {status !== "connected" ? (
                    <ItemGroup role="group" className="gap-1 py-2">
                      <Item
                        render={
                          <button
                            type="button"
                            onClick={() => onOpenActivity("calligraphy")}
                          />
                        }
                        className="cursor-pointer hover:bg-muted"
                      >
                        <ItemMedia variant="icon">
                          <Brush />
                        </ItemMedia>
                        <ItemContent>
                          <ItemTitle>
                            {language === "ko" ? "서예" : "Calligraphy"}
                          </ItemTitle>
                          <ItemDescription>
                            {language === "ko"
                              ? "원하는 글자를 손동작으로 따라 써보세요"
                              : "Trace a character with your hand"}
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <ArrowRight className="size-4 text-muted-foreground" />
                        </ItemActions>
                      </Item>

                      <Item
                        render={
                          <button
                            type="button"
                            onClick={() => onOpenActivity("janggi")}
                          />
                        }
                        className="cursor-pointer hover:bg-muted"
                      >
                        <ItemMedia variant="icon">
                          <Grid3X3 />
                        </ItemMedia>
                        <ItemContent>
                          <ItemTitle>
                            {language === "ko" ? "장기" : "Janggi"}
                          </ItemTitle>
                          <ItemDescription>
                            {language === "ko"
                              ? "말을 고르고 직접 한 수 두어보세요"
                              : "Choose a piece and make a move"}
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <ArrowRight className="size-4 text-muted-foreground" />
                        </ItemActions>
                      </Item>
                    </ItemGroup>
                  ) : invocations.length ? (
                    <ItemGroup className="gap-1 py-2">
                      {invocations.map((invocation) => (
                        <Item
                          role="listitem"
                          key={invocation.id}
                          data-event-source={invocation.source}
                        >
                          <ItemMedia variant="icon">
                            <ActivityIcon
                              className={
                                invocation.status === "failed"
                                  ? "text-destructive"
                                  : invocation.status === "succeeded"
                                    ? "text-emerald-600"
                                    : "animate-pulse text-primary"
                              }
                            />
                          </ItemMedia>
                          <ItemContent>
                            <ItemTitle>
                              {language === "ko"
                                ? TOOL_COPY[invocation.tool]
                                : TOOL_COPY_EN[invocation.tool]}
                            </ItemTitle>
                            <ItemDescription className="text-xs uppercase">
                              {invocation.source === "webmcp"
                                ? "WEBMCP"
                                : "PERSON"}
                              {" · "}
                              {invocation.status}
                              {invocation.durationMs === null
                                ? ""
                                : ` · ${Math.round(invocation.durationMs)}ms`}
                              {invocation.revisionAfter === null
                                ? ""
                                : ` · r${invocation.revisionBefore}→r${invocation.revisionAfter}`}
                              {invocation.errorCode
                                ? ` · ${invocation.errorCode}`
                                : ""}
                            </ItemDescription>
                          </ItemContent>
                        </Item>
                      ))}
                    </ItemGroup>
                  ) : (
                    <Item className="mt-2">
                      <ItemContent>
                        <ItemTitle>
                          {language === "ko"
                            ? "아직 함께한 활동이 없어요"
                            : "Nothing here yet"}
                        </ItemTitle>
                        <ItemDescription>
                          {language === "ko"
                            ? "에이전트와 활동을 시작하면 진행 과정이 여기에 남아요."
                            : "Start an activity with your Agent and the progress will appear here."}
                        </ItemDescription>
                      </ItemContent>
                    </Item>
                  )}
                </ScrollArea>
              </TabsContent>

              <TabsContent value="tools" className="min-h-0 overflow-hidden">
                <ScrollArea className="h-full">
                  <ItemGroup className="gap-1 py-2">
                    {(Object.keys(TOOL_COPY) as ToolName[]).map((toolName) => (
                      <Item role="listitem" key={toolName} size="sm">
                        <ItemContent>
                          <ItemTitle className="font-mono text-xs">
                            {toolName}
                          </ItemTitle>
                          <ItemDescription className="text-xs">
                            {language === "ko"
                              ? TOOL_COPY[toolName]
                              : TOOL_COPY_EN[toolName]}
                          </ItemDescription>
                        </ItemContent>
                      </Item>
                    ))}
                  </ItemGroup>
                </ScrollArea>
              </TabsContent>
            </Tabs>

            {status !== "connected" && status !== "checking" ? (
              <SheetFooter className="shrink-0 border-t p-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-between text-muted-foreground"
                  onClick={onOpenConnectionGuide}
                  data-testid="drawer-connection-guide"
                >
                  {language === "ko"
                    ? "에이전트 연결하기"
                    : "Connect your Agent"}
                  <ArrowRight aria-hidden="true" data-icon="inline-end" />
                </Button>
              </SheetFooter>
            ) : null}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
