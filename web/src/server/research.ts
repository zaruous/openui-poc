/**
 * The research-then-render pipeline.
 *
 *  1. Research: agy is told what the Confluence API can do and answers each turn with a JSON
 *     block of actions (search with CQL, read a page, or done). The server runs them against
 *     Confluence and sends the results back as the next turn. Up to MAX_ROUNDS rounds.
 *  2. Render: agy gets the OpenUI system prompt for the dashboard library and the chosen layout,
 *     and writes OpenUI Lang. Its deltas stream straight to the browser, which renders them.
 *  3. Check: the program is parsed against the library; if it has errors, agy gets them once
 *     and rewrites the program.
 */
import librarySpec from "@/generated/spec.json";
import { createParser, generateSystemPrompt, type LibraryJSONSchema, type SystemPromptOptions } from "@openuidev/lang-core";

import { acquireSession, type AgySessionLike } from "./agy";
import { getPage, listAttachments, listSpaces, search, type Attachment, type PageDoc } from "./confluence";
import { fetchWebPage, naverConfigured, naverSearch, type WebPage } from "./web";
import type { LayoutId } from "@/lib/layouts";
import type { SourceId } from "@/lib/sources";

const MAX_ROUNDS = Number(process.env.RESEARCH_MAX_ROUNDS) || 5;
const MAX_ACTIONS = 6;
const PAGE_CHARS = 14000;

export type ResearchEvent =
  | { type: "status"; phase: "boot" | "research" | "render" | "repair"; text: string }
  | { type: "thought"; round: number; text: string }
  | { type: "search"; round: number; cql: string; total: number; hits: { id: string; title: string; space: string; url: string }[] }
  | {
      type: "page";
      round: number;
      id: string;
      title: string;
      space: string;
      url: string;
      updated: string;
      attachments: Attachment[];
    }
  | { type: "web_search"; round: number; engine: "naver"; query: string; total: number; hits: { title: string; url: string }[] }
  | { type: "web_page"; round: number; url: string; title: string; site: string }
  | { type: "ui"; delta: string }
  | { type: "ui-reset" }
  | { type: "done"; seconds: number; rounds: number; pages: number }
  | { type: "error"; message: string };

export interface ResearchRequest {
  prompt: string;
  /** Presets the AI may pick from; empty = AI decides freely. */
  layouts: LayoutId[];
  /** Sources the user allowed; the research offers the model only these actions. */
  sources: SourceId[];
}

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec as unknown as {
  promptOptions: SystemPromptOptions;
  schema: LibraryJSONSchema;
  root: string;
  components: Record<string, { signature: string; description?: string }>;
};

const SYSTEM_PROMPT = generateSystemPrompt({ library, promptOptions });

type Action =
  | { action: "search"; cql: string; limit?: number }
  | { action: "get_page"; id: string }
  | { action: "web_search"; query: string; limit?: number }
  | { action: "read_url"; url: string }
  | { action: "done"; summary?: string };

function researchBrief(prompt: string, spaces: { key: string; name: string; description: string }[] | null, web: boolean): string {
  const where = [spaces ? "사내 Confluence" : "", web ? "네이버 웹 검색" : ""].filter(Boolean).join("와 ");
  const confluenceActions = spaces
    ? `- Confluence 검색: {"action":"search","cql":"<CQL>","limit":10}
  CQL 예: space = TEST AND text ~ "투입인력"  /  title ~ "WBS" AND space = TEST  /  label = "월간보고"
  text ~ 의 단어는 공백으로 구분된 키워드이며, 모든 절을 AND로 묶으면 각 절이 하나 이상 일치해야 한다. 짧은 핵심 키워드를 쓴다.
- Confluence 페이지 읽기: {"action":"get_page","id":"<숫자 페이지 id>"}  (검색 결과의 id)
`
    : "";
  const webActions = web
    ? `- 웹 검색(네이버): {"action":"web_search","query":"<검색어>","limit":10}
- 웹 페이지 읽기: {"action":"read_url","url":"<웹 검색 결과의 링크>"}  (웹 검색 결과에 나온 링크만 읽을 수 있다)
`
    : "";
  const spaceList = spaces ? `\n## Confluence 공간\n${spaces.map((s) => `- ${s.key}: ${s.name} — ${s.description}`).join("\n")}\n` : "";
  return `너는 자료조사 담당이다. 사용자의 요청에 답할 화면을 만들기 전에, 필요한 수치와 근거를 ${where}에서 찾는다.

중요: 너 자신의 도구(파일 보기, 명령 실행, 웹 검색, 브라우저)는 절대 쓰지 마라. 자료에는 아래 프로토콜로만 접근한다. 서버가 액션을 실행하고 결과를 다음 메시지로 돌려준다.

## 사용할 수 있는 액션
${confluenceActions}${webActions}- 조사 끝: {"action":"done","summary":"찾은 자료와 핵심 수치 요약"}
${spaceList}
## 응답 형식 (매 턴 반드시 이 형식 하나만)
\`\`\`json
{"thought":"이번 턴에 무엇을 왜 하는지 한 문장","actions":[ ...액션 최대 ${MAX_ACTIONS}개... ]}
\`\`\`
- 한 턴에 검색과 페이지 읽기를 여러 개 함께 보내도 된다.
- 요청한 화면에 필요한 페이지(계획서, 최신 보고서, 현황 표, 기사 원문)를 실제로 읽어서 수치를 확인한 뒤 done 을 보낸다. 검색 결과 요약만 보고 끝내지 마라.${web ? "\n- 웹 자료는 출처가 공식적인지 확인하고, 사내 문서와 수치가 다르면 사내 문서를 우선한다." : ""}
- 최대 ${MAX_ROUNDS}턴 안에 done 을 보내야 한다.

## 사용자 요청
${prompt}`;
}

function renderBrief(prompt: string, layouts: LayoutId[]): string {
  const layoutLine =
    layouts.length === 0
      ? 'layout: "auto" — 요청에 필요한 시각화 개수와 성격에 맞춰 Dashboard의 layout을 직접 고른다 (예: 추이 1개+비교 1개는 "1col-2row" 또는 "2col-1row", 관점 4개는 "2col-2row", 요약 지표 위주는 "cards").'
      : layouts.length === 1
        ? `layout: "${layouts[0]}" — 사용자가 이 레이아웃을 골랐다. Dashboard의 layout에 그대로 쓰고 칸 수에 맞게 Panel을 채운다.`
        : `layout 후보: ${layouts.map((id) => `"${id}"`).join(", ")} — 사용자가 이 후보만 허용했다. 요청에 가장 맞는 하나를 골라 Dashboard의 layout에 쓰고 칸 수에 맞게 Panel을 채운다. 후보에 없는 layout은 쓰지 않는다.`;
  return `자료조사를 마쳤다. 이제 위에서 읽은 자료(Confluence 페이지, 웹 페이지)의 수치만 사용해서 화면을 만든다.

${layoutLine}

아래는 화면을 그리는 컴포넌트 라이브러리와 OpenUI Lang 작성 규칙이다. 이 규칙을 그대로 따른다.

<openui-system-prompt>
${SYSTEM_PROMPT}
</openui-system-prompt>

## 사용자 요청
${prompt}

## 출력
OpenUI Lang 문장만 출력한다. 설명, 마크다운, 코드펜스 없이 첫 줄은 \`root = Dashboard(\` 로 시작한다. 화면의 모든 글은 한국어로 쓴다.
상세 내역(details)에는 차트의 원본 행을 표로 넣는다. 출처 목록은 화면 옆 레퍼런스 패널이 따로 보여 주므로 화면에 넣지 않는다.`;
}

function parseActions(reply: string): { thought: string; actions: Action[] } | null {
  const fenced = reply.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
  try {
    const data = JSON.parse(raw) as { thought?: string; actions?: unknown };
    const list = Array.isArray(data.actions) ? data.actions : [data];
    const actions = list
      .filter((a): a is Action => !!a && typeof a === "object" && typeof (a as Action).action === "string")
      .slice(0, MAX_ACTIONS);
    return { thought: String(data.thought ?? ""), actions };
  } catch {
    return null;
  }
}

function formatWebPage(page: WebPage): string {
  const text = page.text.length > PAGE_CHARS ? `${page.text.slice(0, PAGE_CHARS)}\n…(이하 생략)` : page.text;
  return `### [read_url] ${page.title}\n${page.url}\n${text}`;
}

function formatPage(page: PageDoc): string {
  const text = page.text.length > PAGE_CHARS ? `${page.text.slice(0, PAGE_CHARS)}\n…(이하 생략)` : page.text;
  return `### [get_page ${page.id}] ${page.title}\n공간 ${page.space} · 작성 ${page.author} · 수정 ${page.updated} · 라벨 ${page.labels.join(", ")}\n${text}`;
}

/** Strips code fences or prose the model may wrap around the program. */
export function cleanProgram(text: string): string {
  let out = text.replace(/^\s*```[a-zA-Z-]*\s*\n?/, "");
  out = out.replace(/\n?```\s*$/, "");
  const at = out.indexOf("root =");
  return at > 0 ? out.slice(at) : out;
}

function checkProgram(program: string): string[] {
  try {
    const parser = createParser(library.schema, library.root);
    const result = parser.parse(program);
    const errors = result.meta.errors.map((e) => e.message || JSON.stringify(e));
    if (!result.root) errors.unshift("root = Dashboard(...) 문장이 없거나 해석되지 않았다.");
    for (const name of result.meta.unresolved) errors.push(`정의되지 않은 참조: ${name}`);
    return errors.slice(0, 12);
  } catch (error) {
    return [`parser failed: ${error instanceof Error ? error.message : String(error)}`];
  }
}

export async function* runResearch(req: ResearchRequest, signal: AbortSignal): AsyncGenerator<ResearchEvent> {
  const started = Date.now();
  let session: AgySessionLike | null = null;
  const onAbort = () => session?.kill();
  signal.addEventListener("abort", onAbort);

  try {
    const useConfluence = req.sources.includes("confluence");
    let useNaver = req.sources.includes("naver");
    if (useNaver && !naverConfigured()) {
      // Explicitly chosen: fail loudly. Part of "all": carry on with the other sources.
      if (!useConfluence) throw new Error("네이버 검색 키(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)가 설정되지 않아 웹 검색을 할 수 없습니다.");
      useNaver = false;
      yield { type: "status", phase: "boot", text: "네이버 검색 키가 없어 웹 검색은 제외합니다" };
    }

    yield { type: "status", phase: "boot", text: "agy 세션 준비 중" };
    const [spaces, s] = await Promise.all([useConfluence ? listSpaces(signal) : null, acquireSession()]);
    session = s;

    // ── 1. research ──
    let message = researchBrief(req.prompt, spaces, useNaver);
    let rounds = 0;
    const pagesRead = new Map<string, PageDoc>();
    const webRead = new Map<string, WebPage>();
    // read_url may only open links a web search returned in this run (no arbitrary URLs from the model).
    const webLinks = new Set<string>();
    for (; rounds < MAX_ROUNDS; rounds++) {
      yield { type: "status", phase: "research", text: `자료조사 ${rounds + 1}턴: agy가 다음 조사를 정하는 중` };
      const turn = await session.send(message);
      if (!turn.ok) throw new Error(`agy 오류: ${turn.error || turn.status}`);
      const parsed = parseActions(turn.reply);
      if (!parsed || parsed.actions.length === 0) {
        message = '형식이 맞지 않는다. ```json {"thought":"...","actions":[...]} ``` 하나만 답하라.';
        continue;
      }
      if (parsed.thought) yield { type: "thought", round: rounds + 1, text: parsed.thought };

      if (parsed.actions.some((a) => a.action === "done")) {
        rounds++;
        break;
      }

      const results: string[] = [];
      for (const action of parsed.actions) {
        if (signal.aborted) return;
        try {
          if ((action.action === "search" || action.action === "get_page") && !useConfluence) {
            results.push(`### [오류] ${action.action}: 이번 조사에서는 Confluence를 쓸 수 없다.`);
          } else if ((action.action === "web_search" || action.action === "read_url") && !useNaver) {
            results.push(`### [오류] ${action.action}: 이번 조사에서는 웹 검색을 쓸 수 없다.`);
          } else if (action.action === "search") {
            const { total, hits } = await search(action.cql, action.limit ?? 10, signal);
            yield { type: "search", round: rounds + 1, cql: action.cql, total, hits: hits.map(({ id, title, space, url }) => ({ id, title, space, url })) };
            results.push(
              `### [search] ${action.cql}\n총 ${total}건${hits.length ? "" : " — 결과 없음. 키워드를 줄이거나 바꿔 보라."}\n` +
                hits.map((h) => `- id ${h.id} | ${h.space} | ${h.title} | 수정 ${h.lastModified}\n  ${h.excerpt}`).join("\n"),
            );
          } else if (action.action === "get_page") {
            const id = String(action.id);
            const page = pagesRead.get(id) ?? (await getPage(id, signal));
            if (!pagesRead.has(id)) {
              pagesRead.set(id, page);
              // A failed attachment lookup must not stop the research; the page still counts as a reference.
              const attachments = await listAttachments(page.id, signal).catch(() => []);
              yield { type: "page", round: rounds + 1, id: page.id, title: page.title, space: page.space, url: page.url, updated: page.updated, attachments };
            }
            results.push(formatPage(page));
          } else if (action.action === "web_search") {
            const query = String(action.query);
            const { total, hits } = await naverSearch(query, action.limit ?? 10, signal);
            hits.forEach((h) => webLinks.add(h.url));
            yield { type: "web_search", round: rounds + 1, engine: "naver", query, total, hits: hits.map(({ title, url }) => ({ title, url })) };
            results.push(
              `### [web_search] ${query}\n총 ${total}건${hits.length ? "" : " — 결과 없음. 검색어를 바꿔 보라."}\n` +
                hits.map((h) => `- ${h.title}\n  ${h.url}\n  ${h.snippet}`).join("\n"),
            );
          } else if (action.action === "read_url") {
            const url = String(action.url);
            if (!webLinks.has(url)) {
              results.push(`### [오류] read_url ${url}\n웹 검색 결과에 나온 링크만 읽을 수 있다.`);
              continue;
            }
            const page = webRead.get(url) ?? (await fetchWebPage(url, signal));
            if (!webRead.has(url)) {
              webRead.set(url, page);
              yield { type: "web_page", round: rounds + 1, url: page.url, title: page.title, site: page.site };
            }
            results.push(formatWebPage(page));
          }
        } catch (error) {
          results.push(`### [오류] ${JSON.stringify(action)}\n${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const last = rounds + 1 >= MAX_ROUNDS - 1;
      message = `## 액션 결과\n${results.join("\n\n")}\n\n${last ? "다음 턴이 마지막이다. 필요한 페이지를 읽었으면 done 을 보내라." : "필요하면 더 조사하고, 충분하면 done 을 보내라."}`;
    }

    const sourceCount = pagesRead.size + webRead.size;
    if (sourceCount === 0) {
      throw new Error("관련 자료를 찾지 못했습니다. 프로젝트명이나 문서명, 검색어를 바꿔 다시 요청해 보세요.");
    }

    // ── 2. render ──
    yield { type: "status", phase: "render", text: `화면 생성 중 (자료 ${sourceCount}개 근거)` };
    const queue: string[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let program = "";
    const renderTurn = session
      .send(renderBrief(req.prompt, req.layouts), {
        onDelta: (delta) => {
          queue.push(delta);
          wake?.();
        },
      })
      .finally(() => {
        finished = true;
        wake?.();
      });
    while (!finished || queue.length) {
      if (!queue.length) await new Promise<void>((r) => (wake = r));
      wake = null;
      while (queue.length) {
        const delta = queue.shift()!;
        program += delta;
        yield { type: "ui", delta };
      }
    }
    const turn = await renderTurn;
    if (!turn.ok) throw new Error(`agy 오류: ${turn.error || turn.status}`);
    if (!program.trim()) {
      program = turn.reply;
      yield { type: "ui", delta: program };
    }

    // ── 3. check and repair once ──
    const errors = checkProgram(cleanProgram(program));
    if (errors.length) {
      yield { type: "status", phase: "repair", text: `화면 코드 오류 ${errors.length}건 수정 중` };
      const fix = await session.send(
        `작성한 OpenUI Lang에 다음 오류가 있다. 오류를 고친 전체 프로그램을 다시 출력하라. 설명 없이 root = Dashboard( 로 시작한다.\n${errors.map((e) => `- ${e}`).join("\n")}`,
      );
      if (fix.ok && fix.reply.trim()) {
        yield { type: "ui-reset" };
        yield { type: "ui", delta: fix.reply };
      }
    }

    yield { type: "done", seconds: Math.round((Date.now() - started) / 100) / 10, rounds, pages: sourceCount };
  } catch (error) {
    if (!signal.aborted) yield { type: "error", message: error instanceof Error ? error.message : String(error) };
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (session) void session.close();
  }
}
