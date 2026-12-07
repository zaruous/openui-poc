"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { Renderer } from "@openuidev/react-lang";
import { useCallback, useMemo, useRef, useState } from "react";

import { LAYOUT_GRID, LAYOUT_LABELS, LAYOUTS, type LayoutId } from "@/lib/layouts";
import { library } from "@/lib/library";

type LayoutChoice = LayoutId | "auto";

type ResearchEvent =
  | { type: "status"; phase: string; text: string }
  | { type: "thought"; round: number; text: string }
  | { type: "search"; round: number; cql: string; total: number; hits: { id: string; title: string; space: string; url: string }[] }
  | { type: "page"; round: number; id: string; title: string; space: string; url: string; updated: string }
  | { type: "ui"; delta: string }
  | { type: "ui-reset" }
  | { type: "done"; seconds: number; rounds: number; pages: number }
  | { type: "error"; message: string };

const EXAMPLES: { text: string; layout: LayoutChoice }[] = [
  { text: "테스트주식회사 사이트에서 WBS 계획상 계획대비 구현한 결과를 인포그래픽으로 보여줘", layout: "auto" },
  { text: "테스트주식회사 계획대비 공수 진행현황, 월별 투입인원을 차트로 보여줘", layout: "1col-2row" },
  { text: "테스트주식회사 모듈별 기능 구현율과 테스트율, 지연 작업, 이슈를 한 화면에서 비교해줘", layout: "2col-2row" },
  { text: "테스트주식회사 프로젝트의 일정 지연 원인과 이슈/리스크를 카드형으로 정리해줘", layout: "cards" },
];

/** Strips code fences or chatter the model may wrap around the program. */
function cleanProgram(text: string): string {
  let out = text.replace(/^\s*```[a-zA-Z-]*\s*\n?/, "");
  out = out.replace(/\n?```\s*$/, "");
  const at = out.indexOf("root =");
  return at > 0 ? out.slice(at) : out;
}

function LayoutThumb({ layout }: { layout: LayoutChoice }) {
  if (layout === "auto") {
    return (
      <span className="thumb thumb-auto" aria-hidden>
        AI
      </span>
    );
  }
  const { cols, cells } = LAYOUT_GRID[layout];
  const count = layout === "cards" ? 6 : cells;
  return (
    <span className="thumb" style={{ gridTemplateColumns: layout === "cards" ? "repeat(3, 1fr)" : cols }} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

function Skeleton({ layout, label }: { layout: LayoutChoice; label: string }) {
  const preset = layout === "auto" ? "2col-2row" : layout;
  const { cols, cells } = LAYOUT_GRID[preset];
  return (
    <div className="skeleton">
      <div className="sk-title" />
      <div className="sk-kpis">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} />
        ))}
      </div>
      <div className="sk-grid" style={{ gridTemplateColumns: cols }}>
        {Array.from({ length: cells }, (_, i) => (
          <div key={i}>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="sk-table" />
    </div>
  );
}

export default function ResearchApp() {
  const [prompt, setPrompt] = useState(EXAMPLES[1].text);
  const [selected, setSelected] = useState<LayoutChoice[]>(["auto"]);
  const [multi, setMulti] = useState(false);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<ResearchEvent[]>([]);
  const [program, setProgram] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<{ seconds: number; rounds: number; pages: number } | null>(null);
  const [showCode, setShowCode] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // One pick previews that preset; "auto" or several candidates preview the generic grid.
  const layout: LayoutChoice = selected.length === 1 ? selected[0] : "auto";
  const layoutLabel = selected.map((id) => LAYOUT_LABELS[id]).join(" · ");

  const pickLayout = (id: LayoutChoice) => {
    if (!multi || id === "auto") return setSelected([id]);
    const rest = selected.filter((x) => x !== "auto" && x !== id);
    const next = selected.includes(id) ? rest : [...rest, id];
    setSelected(next.length ? next : ["auto"]);
  };

  const toggleMulti = (on: boolean) => {
    setMulti(on);
    if (!on) setSelected((list) => list.slice(0, 1));
  };

  const run = useCallback(
    async (text: string, chosen: LayoutChoice[]) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      setEvents([]);
      setProgram("");
      setError("");
      setSummary(null);
      setStatus("요청 전송");
      try {
        const res = await fetch("/api/research", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt: text, layout: chosen }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error?.message || `HTTP ${res.status}`);
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let nl = buffer.indexOf("\n");
          while (nl >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            nl = buffer.indexOf("\n");
            if (!line) continue;
            const event = JSON.parse(line) as ResearchEvent;
            if (event.type === "ui") setProgram((p) => p + event.delta);
            else if (event.type === "ui-reset") setProgram("");
            else if (event.type === "status") setStatus(event.text);
            else if (event.type === "error") setError(event.message);
            else if (event.type === "done") setSummary(event);
            if (event.type !== "ui" && event.type !== "ui-reset") setEvents((list) => [...list, event]);
          }
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (abortRef.current === controller) {
          setRunning(false);
          setStatus("");
        }
      }
    },
    [],
  );

  const stop = () => {
    abortRef.current?.abort();
    setRunning(false);
    setStatus("");
  };

  const cleaned = useMemo(() => cleanProgram(program), [program]);
  const streamingUi = running && cleaned.length > 0;

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <span className="brand-dot" />
          <div>
            <strong>Confluence Insight</strong>
            <small>OpenUI × agy 생성형 대시보드</small>
          </div>
        </div>

        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim() && !running) void run(prompt.trim(), selected);
          }}
        >
          <label htmlFor="prompt">무엇을 보여드릴까요?</label>
          <textarea
            id="prompt"
            value={prompt}
            rows={4}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && prompt.trim() && !running) void run(prompt.trim(), selected);
            }}
          />

          <div className="field-row">
            <span className="field-label">레이아웃</span>
            <label className="multi-toggle">
              <input type="checkbox" checked={multi} onChange={(e) => toggleMulti(e.target.checked)} />
              여러 개 선택
            </label>
          </div>
          <div className="layouts" role={multi ? "group" : "radiogroup"} aria-label="레이아웃">
            {(["auto", ...LAYOUTS] as LayoutChoice[]).map((id) => (
              <button
                type="button"
                key={id}
                role={multi ? "checkbox" : "radio"}
                aria-checked={selected.includes(id)}
                className={selected.includes(id) ? "layout on" : "layout"}
                onClick={() => pickLayout(id)}
              >
                <LayoutThumb layout={id} />
                <span>{LAYOUT_LABELS[id]}</span>
              </button>
            ))}
          </div>
          {multi ? <p className="hint">고른 후보 중에서 AI가 하나를 고릅니다. 자동을 고르면 제한 없이 AI가 판단합니다.</p> : null}

          <div className="actions">
            {running ? (
              <button type="button" className="btn ghost" onClick={stop}>
                중단
              </button>
            ) : null}
            <button type="submit" className="btn primary" disabled={running || !prompt.trim()}>
              {running ? "조사 중…" : "조사하고 화면 만들기"}
            </button>
          </div>
        </form>

        <div className="examples">
          <span className="field-label">예시 요청</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.text}
              type="button"
              disabled={running}
              onClick={() => {
                setPrompt(ex.text);
                setSelected([ex.layout]);
              }}
            >
              {ex.text}
              <em>{LAYOUT_LABELS[ex.layout]}</em>
            </button>
          ))}
        </div>

        <div className="trace">
          <span className="field-label">조사 과정</span>
          {events.length === 0 && !running ? <p className="muted">요청하면 agy가 Confluence를 검색하고 읽은 과정이 여기에 남습니다.</p> : null}
          <ol>
            {events.map((ev, i) => {
              if (ev.type === "status") return <li key={i} className="t-status">{ev.text}</li>;
              if (ev.type === "thought") return <li key={i} className="t-thought">💭 {ev.text}</li>;
              if (ev.type === "search")
                return (
                  <li key={i} className="t-search">
                    <code>{ev.cql}</code>
                    <span>{ev.total}건</span>
                  </li>
                );
              if (ev.type === "page")
                return (
                  <li key={i} className="t-page">
                    📄{" "}
                    <a href={ev.url} target="_blank" rel="noreferrer">
                      {ev.title}
                    </a>
                  </li>
                );
              if (ev.type === "done")
                return (
                  <li key={i} className="t-done">
                    완료 · {ev.seconds}초 · 조사 {ev.rounds}턴 · 페이지 {ev.pages}개
                  </li>
                );
              if (ev.type === "error") return <li key={i} className="t-error">{ev.message}</li>;
              return null;
            })}
          </ol>
        </div>
      </aside>

      <main className="canvas">
        <div className="canvas-bar">
          <span className={running ? "pulse on" : "pulse"} />
          <span className="canvas-status">
            {status || (summary ? `완료 · ${summary.seconds}초 · 근거 페이지 ${summary.pages}개` : "대기 중")}
          </span>
          <button type="button" className="btn ghost sm" onClick={() => setShowCode((v) => !v)} disabled={!cleaned}>
            {showCode ? "화면 보기" : "OpenUI Lang 보기"}
          </button>
        </div>

        {error ? <div className="error">⚠ {error}</div> : null}

        {showCode && cleaned ? (
          <pre className="code">{cleaned}</pre>
        ) : cleaned ? (
          <div className="render">
            <ThemeProvider mode="light">
              <Renderer response={cleaned} library={library} isStreaming={streamingUi} />
            </ThemeProvider>
          </div>
        ) : running ? (
          <Skeleton layout={layout} label={status || "준비 중"} />
        ) : (
          <div className="empty">
            <Skeleton layout={layout} label={layoutLabel} />
            <p>
              왼쪽에서 요청과 레이아웃을 고르면, agy가 Confluence에서 자료를 찾아 읽고 OpenUI로 화면을 그립니다.
              <br />
              선택한 레이아웃이 위처럼 미리 잡히고, 차트 아래에 상세 내역과 근거 문서가 붙습니다.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
