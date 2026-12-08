"use client";

import { useState, type PointerEvent as ReactPointerEvent } from "react";

export interface AttachmentRef {
  id: string;
  title: string;
  mediaType: string;
  fileSize: number;
  created: string;
  url: string;
}

/**
 * One source behind the result: a Confluence page or a web page. SQL results or API responses
 * will be added as new `kind`s with their own fields.
 */
export type Reference =
  | {
      kind: "confluence";
      id: string;
      title: string;
      url: string;
      space: string;
      updated: string;
      attachments: AttachmentRef[];
    }
  | { kind: "web"; id: string; title: string; url: string; site: string };

export type Dock = "right" | "bottom" | "left";

const PAGE_SIZE = 15;
const MIN_SIZE = 220;

const DOCK_LABELS: Record<Dock, string> = { left: "왼쪽", bottom: "아래", right: "오른쪽" };

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "FILE";
}

interface Props {
  refs: Reference[];
  running: boolean;
  dock: Dock;
  onDock: (dock: Dock) => void;
  size: number;
  onSize: (size: number) => void;
  collapsed: boolean;
  onCollapsed: (collapsed: boolean) => void;
}

/** Docked side panel listing the sources: dock left/bottom/right, drag the edge to resize, collapse. */
export function ReferencePanel({ refs, running, dock, onDock, size, onSize, collapsed, onCollapsed }: Props) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const attachmentCount = refs.reduce((n, r) => n + (r.kind === "confluence" ? r.attachments.length : 0), 0);

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const raw = dock === "right" ? window.innerWidth - ev.clientX : dock === "left" ? ev.clientX : window.innerHeight - ev.clientY;
      const max = (dock === "bottom" ? window.innerHeight : window.innerWidth) * 0.7;
      onSize(Math.round(Math.min(Math.max(raw, MIN_SIZE), max)));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };

  if (collapsed) {
    return (
      <aside className={`refs refs-${dock} collapsed`}>
        <button type="button" className="refs-tab" onClick={() => onCollapsed(false)} aria-label="레퍼런스 펼치기">
          레퍼런스 {refs.length}
        </button>
      </aside>
    );
  }

  return (
    <aside className={`refs refs-${dock}`} style={{ [dock === "bottom" ? "height" : "width"]: size }} aria-label="레퍼런스">
      <div
        className="refs-resize"
        role="separator"
        aria-orientation={dock === "bottom" ? "horizontal" : "vertical"}
        onPointerDown={startResize}
      />
      <header className="refs-head">
        <strong>레퍼런스</strong>
        <span className="refs-count">
          출처 {refs.length} · 첨부 {attachmentCount}
        </span>
        <span className="refs-tools">
          {(["left", "bottom", "right"] as Dock[]).map((d) => (
            <button
              key={d}
              type="button"
              className={dock === d ? "dock-btn on" : "dock-btn"}
              onClick={() => onDock(d)}
              aria-label={`${DOCK_LABELS[d]}에 붙이기`}
              aria-pressed={dock === d}
              title={`${DOCK_LABELS[d]}에 붙이기`}
            >
              <i data-dock={d} />
            </button>
          ))}
          <button type="button" className="dock-btn" onClick={() => onCollapsed(true)} aria-label="접기" title="접기">
            ✕
          </button>
        </span>
      </header>

      <div className="refs-body">
        {refs.length === 0 ? (
          <p className="muted">{running ? "AI가 읽은 문서가 여기에 쌓입니다." : "참고한 문서가 없습니다."}</p>
        ) : null}
        <ol className="refs-list">
          {refs.slice(0, shown).map((ref) =>
            ref.kind === "web" ? (
              <li key={`web-${ref.id}`} className="ref-web">
                <span className="ref-kind">웹 · {ref.site}</span>
                <a href={ref.url} target="_blank" rel="noreferrer" className="ref-title">
                  {ref.title}
                </a>
                <span className="ref-meta">{ref.url}</span>
              </li>
            ) : (
              <li key={`${ref.kind}-${ref.id}`}>
                <span className="ref-kind">Confluence · {ref.space}</span>
                <a href={ref.url} target="_blank" rel="noreferrer" className="ref-title">
                  {ref.title}
                </a>
                <span className="ref-meta">
                  #{ref.id}
                  {ref.updated ? ` · 수정 ${ref.updated}` : ""}
                </span>
                {ref.attachments.length > 0 ? (
                  <ul className="ref-files">
                    {ref.attachments.map((a) => (
                      <li key={a.id}>
                        <span className="file-ext">{extension(a.title)}</span>
                        <a href={a.url} target="_blank" rel="noreferrer">
                          {a.title}
                        </a>
                        <small>{formatSize(a.fileSize)}</small>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ),
          )}
        </ol>
        {refs.length > shown ? (
          <button type="button" className="btn ghost sm refs-more" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            더보기 ({refs.length - shown}개 남음)
          </button>
        ) : null}
      </div>
    </aside>
  );
}
