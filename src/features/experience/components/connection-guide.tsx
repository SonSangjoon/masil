import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  MessageCircle,
  Workflow,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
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
import { Separator } from "@/components/ui/separator";
import {
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MasilLanguage as Language } from "@/features/webmcp/types";

const CHROME_WEBMCP_FLAG_URL = "chrome://flags/#enable-webmcp-testing";
const WEBMCP_GUIDE_URL: Record<Language, string> = {
  ko: "https://learn.chatgpt.com/ko-KR/docs/webmcp",
  en: "https://learn.chatgpt.com/docs/webmcp",
};

export function ConnectionGuideLink({
  language,
  onClick,
  testId,
}: {
  language: Language;
  onClick: () => void;
  testId: string;
}) {
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto px-0 text-[0.84rem] font-medium text-[#6f6761]"
      onClick={onClick}
      data-testid={testId}
    >
      {language === "ko" ? "에이전트 연결하기" : "Connect your Agent"}
      <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
    </Button>
  );
}

export function ConnectionGuidePanel({
  language,
  onBack,
}: {
  language: Language;
  onBack: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [guideTab, setGuideTab] = useState<"chatgpt" | "chrome">("chrome");

  const copyChromeFlagUrl = async () => {
    try {
      await navigator.clipboard.writeText(CHROME_WEBMCP_FLAG_URL);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <SheetHeader className="shrink-0" data-testid="connection-guide">
        <div className="flex items-start gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="-ml-2 shrink-0"
            onClick={onBack}
            aria-label={
              language === "ko"
                ? "WebMCP 상태로 돌아가기"
                : "Back to WebMCP status"
            }
            data-testid="connection-guide-back"
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <SheetTitle>
              {language === "ko"
                ? "에이전트와 MASIL 연결하기"
                : "Connect your Agent to MASIL"}
            </SheetTitle>
            <SheetDescription>
              {language === "ko"
                ? "지금 보고 있는 브라우저를 선택하면 필요한 단계만 안내해 드려요."
                : "Choose the browser you are using and follow only the steps you need."}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <Separator />

      <ScrollArea className="min-h-0 flex-1">
        <div className="px-4 pb-5">
          <Tabs
            value={guideTab}
            onValueChange={(value) => {
              if (value === "chatgpt" || value === "chrome") {
                setGuideTab(value);
              }
            }}
            className="gap-5"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="chatgpt">ChatGPT</TabsTrigger>
              <TabsTrigger value="chrome">Chrome</TabsTrigger>
            </TabsList>

            <TabsContent value="chatgpt">
              <Item
                variant="muted"
                className="border border-[#b65f49]/10 bg-[#b65f49]/[0.045] px-3.5 py-3.5"
              >
                <ItemMedia variant="icon" className="text-[#9f4c38]">
                  <MessageCircle />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {language === "ko"
                      ? "열기만 하면 준비돼요"
                      : "Open it and you’re ready"}
                    <Badge variant="secondary" className="font-normal">
                      {language === "ko" ? "추천" : "Recommended"}
                    </Badge>
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {language === "ko"
                      ? "ChatGPT 안에서 MASIL 링크를 열면 에이전트가 이 화면과 바로 연결됩니다."
                      : "Open the MASIL link inside ChatGPT and your Agent connects to this screen automatically."}
                  </ItemDescription>
                </ItemContent>
              </Item>

              <ItemGroup className="mt-3 gap-0">
                <ConnectionStep
                  number="1"
                  title={
                    language === "ko"
                      ? "ChatGPT 대화에서 MASIL 열기"
                      : "Open MASIL from your ChatGPT conversation"
                  }
                  description={
                    language === "ko"
                      ? "대화 안에서 MASIL 링크를 누르면 새 화면으로 열려요."
                      : "Select the MASIL link in the conversation to open this screen."
                  }
                />
                <ConnectionStep
                  number="2"
                  title={
                    language === "ko"
                      ? "연결 상태 확인하기"
                      : "Check the connection"
                  }
                  description={
                    language === "ko"
                      ? "상단에 ‘연결됨’이 보이면 에이전트에게 바로 말해 보세요."
                      : "When the top bar says ‘Connected,’ you can start asking your Agent."
                  }
                  last
                />
              </ItemGroup>
            </TabsContent>

            <TabsContent value="chrome">
              <Item
                variant="muted"
                className="border border-[#b65f49]/10 bg-[#b65f49]/[0.045] px-3.5 py-3.5"
              >
                <ItemMedia variant="icon" className="text-[#9f4c38]">
                  <Workflow />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {language === "ko"
                      ? "처음 한 번만 켜 주세요"
                      : "Enable it once"}
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none">
                    {language === "ko"
                      ? "Chrome에서 WebMCP를 켜면 다음부터 MASIL이 자동으로 연결됩니다."
                      : "Enable WebMCP in Chrome once and MASIL will connect automatically next time."}
                  </ItemDescription>
                </ItemContent>
              </Item>

              <ItemGroup className="mt-3 gap-0">
                <ConnectionStep
                  number="1"
                  title={
                    language === "ko"
                      ? "설정 주소 복사"
                      : "Copy the setup address"
                  }
                  description={CHROME_WEBMCP_FLAG_URL}
                  code
                  action={
                    <Button
                      type="button"
                      variant={copied ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => void copyChromeFlagUrl()}
                      data-testid="copy-chrome-webmcp-flag"
                    >
                      {copied ? (
                        <Check aria-hidden="true" data-icon="inline-start" />
                      ) : (
                        <Copy aria-hidden="true" data-icon="inline-start" />
                      )}
                      {copied
                        ? language === "ko"
                          ? "복사됨"
                          : "Copied"
                        : language === "ko"
                          ? "복사"
                          : "Copy"}
                    </Button>
                  }
                />
                <ConnectionStep
                  number="2"
                  title={
                    language === "ko"
                      ? "WebMCP Testing 켜기"
                      : "Enable WebMCP Testing"
                  }
                  description={
                    language === "ko"
                      ? "주소창에 붙여넣고 설정을 Enabled로 바꾸세요."
                      : "Paste it into the address bar and change the setting to Enabled."
                  }
                />
                <ConnectionStep
                  number="3"
                  title={
                    language === "ko" ? "Chrome 다시 시작" : "Relaunch Chrome"
                  }
                  description={
                    language === "ko"
                      ? "MASIL로 돌아와 상단에 ‘연결됨’이 보이는지 확인하세요."
                      : "Return to MASIL and check that the top bar says ‘Connected.’"
                  }
                  last
                />
              </ItemGroup>

              <Item
                variant="muted"
                size="xs"
                className="mt-4 bg-[#3b8a62]/[0.055] text-[#2f6f50]"
              >
                <ItemMedia>
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-[#3b8a62] shadow-[0_0_0_3px_rgba(59,138,98,0.1)]"
                  />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle className="text-xs text-[#2f6f50]">
                    {language === "ko"
                      ? "‘연결됨’이 보이면 준비가 끝났어요"
                      : "You’re ready when ‘Connected’ appears"}
                  </ItemTitle>
                </ItemContent>
              </Item>
            </TabsContent>
          </Tabs>
        </div>
      </ScrollArea>

      <SheetFooter className="shrink-0 border-t">
        <Button
          variant="link"
          size="sm"
          className="h-auto self-start px-0 text-muted-foreground"
          nativeButton={false}
          render={
            <a
              href={WEBMCP_GUIDE_URL[language]}
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          {language === "ko"
            ? "OpenAI 사이트 도구 가이드"
            : "OpenAI guide to site tools"}
          <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
        </Button>
      </SheetFooter>
    </>
  );
}

function ConnectionStep({
  action,
  code = false,
  description,
  last = false,
  number,
  title,
}: {
  action?: React.ReactNode;
  code?: boolean;
  description: string;
  last?: boolean;
  number: string;
  title: string;
}) {
  return (
    <Item
      role="listitem"
      size="sm"
      className={`rounded-none border-x-0 border-t-0 px-1 py-4 ${
        last ? "border-b-0" : "border-b border-black/[0.055]"
      }`}
    >
      <ItemMedia>
        <Badge
          variant="outline"
          className="size-6 justify-center rounded-full border-[#b65f49]/15 bg-[#b65f49]/[0.045] p-0 text-[0.68rem] font-medium text-[#9f4c38]"
        >
          {number}
        </Badge>
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription
          className={
            code
              ? "line-clamp-1 font-mono text-[0.68rem]"
              : "line-clamp-none text-[0.78rem]"
          }
          title={code ? description : undefined}
        >
          {description}
        </ItemDescription>
      </ItemContent>
      {action ? <ItemActions>{action}</ItemActions> : null}
    </Item>
  );
}
