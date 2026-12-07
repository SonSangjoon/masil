import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type {
  MasilLanguage as Language,
  WebMcpProviderStatus as WebMcpStatus,
} from "@/features/webmcp/types";

export function MasilHeaderControls({
  language,
  onLanguageChange,
  onOpenPanel,
  onPreparePanel,
  open,
  status,
  testId,
}: {
  language: Language;
  onLanguageChange: (language: Language) => void;
  onOpenPanel: () => void;
  onPreparePanel: () => void;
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
        onPointerEnter={onPreparePanel}
        onFocus={onPreparePanel}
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

export function ConnectionGuideLink({
  language,
  onClick,
  onPreparePanel,
  testId,
}: {
  language: Language;
  onClick: () => void;
  onPreparePanel: () => void;
  testId: string;
}) {
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto px-0 text-[0.84rem] font-medium text-[#6f6761]"
      onClick={onClick}
      onPointerEnter={onPreparePanel}
      onFocus={onPreparePanel}
      data-testid={testId}
    >
      {language === "ko" ? "에이전트 연결하기" : "Connect your Agent"}
      <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
    </Button>
  );
}
