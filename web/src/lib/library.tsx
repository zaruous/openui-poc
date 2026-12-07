/**
 * Component library for the Confluence research dashboard.
 *
 * It is the OpenUI Intelligent UI kit (Grid, Card, Chart, Table, Badge, Markdown, ...) plus
 * five domain components the model uses to lay out a report:
 *   Dashboard  - the root: title, preset layout, KPI strip, panels, details, evidence
 *   Panel      - one cell of the layout, with a heading
 *   Kpi        - a stat tile
 *   PlanActual - plan-versus-actual bars (the infographic)
 *   Evidence   - the Confluence pages the numbers came from, linked and quoted
 *
 * `openui generate src/lib/library.tsx --spec` writes the prompt spec the server uses.
 */
import {
  library as baseLibrary,
} from "@openuidev/intelligent-ui-library";
import { createLibrary, defineComponent, tagSchemaId } from "@openuidev/react-lang";
import { z } from "zod/v4";

import { LAYOUT_GRID, LAYOUTS } from "./layouts";

// ── shared schema pieces ────────────────────────────────────────────────────

/** Any component or a list of them; printed as `Node` like the kit's own slots. */
const node = z.any();
tagSchemaId(node, "Node");
const children = z.array(node);

const tones = ["neutral", "good", "warn", "bad", "info"] as const;

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("ko-KR") : n.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
}

// ── Dashboard ───────────────────────────────────────────────────────────────

const DashboardSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  layout: z.enum(LAYOUTS),
  panels: children,
  kpis: children.optional(),
  details: children.optional(),
  evidence: node.optional(),
});

const Dashboard = defineComponent({
  name: "Dashboard",
  props: DashboardSchema,
  description:
    'The page root. layout places panels: "1x1" one panel, "1col-2row" two stacked, "2col-1row" two side by side, "2col-2row" four in a 2x2 grid, "3col-1row" three across, "cards" a wrapping grid of small cards. kpis is a row of Kpi tiles above the panels. details holds the detail tables below the panels. evidence is one Evidence block at the bottom.',
  component: ({ props, renderNode }) => {
    const layout = LAYOUT_GRID[props.layout] ? props.layout : "1x1";
    const grid = LAYOUT_GRID[layout];
    const panels = Array.isArray(props.panels) ? props.panels : [];
    const kpis = Array.isArray(props.kpis) ? props.kpis : [];
    const details = Array.isArray(props.details) ? props.details : [];
    return (
      <article className="dash" data-layout={layout}>
        <header className="dash-head">
          <h1>{props.title}</h1>
          {props.subtitle ? <p>{props.subtitle}</p> : null}
        </header>
        {kpis.length > 0 ? <div className="dash-kpis">{renderNode(kpis)}</div> : null}
        <div className="dash-grid" style={{ gridTemplateColumns: grid.cols }}>
          {renderNode(panels)}
        </div>
        {details.length > 0 ? (
          <section className="dash-details">
            <h2>상세 내역</h2>
            {renderNode(details)}
          </section>
        ) : null}
        {props.evidence ? <section className="dash-evidence">{renderNode(props.evidence)}</section> : null}
      </article>
    );
  },
});

// ── Panel ───────────────────────────────────────────────────────────────────

const Panel = defineComponent({
  name: "Panel",
  props: z.object({
    title: z.string(),
    children,
    description: z.string().optional(),
    span: z.number().optional(),
  }),
  description:
    "One cell of the Dashboard layout: a heading, an optional one-line description, then its content (Chart, Table, PlanActual, Markdown...). span makes it cover that many columns.",
  component: ({ props, renderNode }) => (
    <section className="panel" style={props.span && props.span > 1 ? { gridColumn: `span ${props.span}` } : undefined}>
      <header>
        <h3>{props.title}</h3>
        {props.description ? <p>{props.description}</p> : null}
      </header>
      <div className="panel-body">{renderNode(props.children)}</div>
    </section>
  ),
});

// ── Kpi ─────────────────────────────────────────────────────────────────────

const Kpi = defineComponent({
  name: "Kpi",
  props: z.object({
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    unit: z.string().optional(),
    delta: z.string().optional(),
    tone: z.enum(tones).optional(),
    caption: z.string().optional(),
  }),
  description:
    'A stat tile: label, big value with unit, a delta like "-12.1%p" coloured by tone (good, warn, bad, info, neutral), and a short caption such as the source or the plan value.',
  component: ({ props }) => (
    <div className="kpi" data-tone={props.tone ?? "neutral"}>
      <span className="kpi-label">{props.label}</span>
      <span className="kpi-value">
        {typeof props.value === "number" ? fmt(props.value) : props.value}
        {props.unit ? <small>{props.unit}</small> : null}
      </span>
      {props.delta ? <span className="kpi-delta">{props.delta}</span> : null}
      {props.caption ? <span className="kpi-caption">{props.caption}</span> : null}
    </div>
  ),
});

// ── PlanActual ──────────────────────────────────────────────────────────────

const PlanActualItem = z.object({
  label: z.string(),
  plan: z.number(),
  actual: z.number(),
  note: z.string().optional(),
});

const PlanActual = defineComponent({
  name: "PlanActual",
  props: z.object({
    items: z.array(PlanActualItem),
    unit: z.string().optional(),
    max: z.number().optional(),
    higherIsBetter: z.boolean().optional(),
  }),
  description:
    'Infographic of plan versus actual per item: a plan bar and an actual bar on one track, the gap as a coloured badge. unit is "%", "MD", "건"... max is the scale (default: the largest value, 100 for %). higherIsBetter false for cost-like values (actual above plan is bad), default true.',
  component: ({ props }) => {
    const items = Array.isArray(props.items) ? props.items.filter(Boolean) : [];
    const unit = props.unit ?? "";
    const higherIsBetter = props.higherIsBetter !== false;
    const max =
      props.max ??
      (unit === "%" ? 100 : Math.max(1, ...items.map((i) => Math.max(toNumber(i.plan), toNumber(i.actual)))));
    return (
      <div className="pa">
        <div className="pa-legend">
          <span className="pa-key pa-key-plan" />계획
          <span className="pa-key pa-key-actual" />실적
        </div>
        {items.map((item, idx) => {
          const plan = toNumber(item.plan);
          const actual = toNumber(item.actual);
          const gap = actual - plan;
          const ok = higherIsBetter ? gap >= 0 : gap <= 0;
          const tone = Math.abs(gap) < (unit === "%" ? 1 : max * 0.01) ? "neutral" : ok ? "good" : Math.abs(gap) > max * 0.15 ? "bad" : "warn";
          return (
            <div className="pa-row" key={`${item.label}-${idx}`}>
              <div className="pa-label">
                <span>{item.label}</span>
                {item.note ? <small>{item.note}</small> : null}
              </div>
              <div className="pa-track">
                <div className="pa-bar pa-plan" style={{ width: `${Math.min(100, (plan / max) * 100)}%` }} />
                <div className="pa-bar pa-actual" data-tone={tone} style={{ width: `${Math.min(100, (actual / max) * 100)}%` }} />
              </div>
              <div className="pa-nums">
                <span>
                  {fmt(actual)}
                  {unit} / {fmt(plan)}
                  {unit}
                </span>
                <span className="pa-gap" data-tone={tone}>
                  {gap > 0 ? "+" : ""}
                  {fmt(Math.round(gap * 10) / 10)}
                  {unit === "%" ? "%p" : unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  },
});

// ── Insight ─────────────────────────────────────────────────────────────────

const Insight = defineComponent({
  name: "Insight",
  props: z.object({
    text: z.string(),
    title: z.string().optional(),
    tone: z.enum(tones).optional(),
  }),
  description: "A short highlighted finding or warning drawn from the sources (one or two sentences, markdown bold allowed).",
  component: ({ props }) => (
    <div className="insight" data-tone={props.tone ?? "info"}>
      {props.title ? <strong>{props.title}</strong> : null}
      <span dangerouslySetInnerHTML={{ __html: inlineMarkdown(props.text ?? "") }} />
    </div>
  ),
});

function inlineMarkdown(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

// ── Evidence ────────────────────────────────────────────────────────────────

const EvidenceItem = z.object({
  pageId: z.string(),
  title: z.string(),
  quote: z.string(),
  space: z.string().optional(),
  usedFor: z.string().optional(),
});

const CONFLUENCE_URL = (process.env.NEXT_PUBLIC_CONFLUENCE_URL || "http://localhost:8090").replace(/\/+$/, "");

const Evidence = defineComponent({
  name: "Evidence",
  props: z.object({
    items: z.array(EvidenceItem),
    title: z.string().optional(),
  }),
  description:
    "The sources: one item per Confluence page used, with its pageId, exact title, a short verbatim quote of the figures used, and usedFor naming which panel or KPI it backs.",
  component: ({ props }) => {
    const items = Array.isArray(props.items) ? props.items.filter(Boolean) : [];
    return (
      <div className="evidence">
        <h2>{props.title ?? "근거 (Confluence)"}</h2>
        <ol>
          {items.map((item, idx) => (
            <li key={`${item.pageId}-${idx}`}>
              <a href={`${CONFLUENCE_URL}/wiki/spaces/${item.space || "TEST"}/pages/${item.pageId}`} target="_blank" rel="noreferrer">
                {item.title}
              </a>
              <span className="evidence-id">#{item.pageId}</span>
              {item.usedFor ? <span className="evidence-use">{item.usedFor}</span> : null}
              <blockquote>{item.quote}</blockquote>
            </li>
          ))}
        </ol>
      </div>
    );
  },
});

// ── library ─────────────────────────────────────────────────────────────────

const own = [Dashboard, Panel, Kpi, PlanActual, Insight, Evidence];

export const library = createLibrary({
  root: "Dashboard",
  components: [...own, ...Object.values(baseLibrary.components)],
  componentGroups: [
    {
      name: "Report",
      components: own.map((c) => c.name),
      notes: [
        "- Every answer is one Dashboard. Put each chart or infographic in its own Panel inside panels.",
        "- Fill the layout: \"1col-2row\" and \"2col-1row\" take 2 panels, \"2col-2row\" 4, \"3col-1row\" 3, \"1x1\" 1, \"cards\" 3 to 6 small panels.",
      ],
    },
    ...(baseLibrary.componentGroups ?? []),
  ],
  functions: Object.values(baseLibrary.functions ?? {}),
});

export const promptOptions = {
  preamble:
    "You build a one-page project status dashboard in Korean from Confluence research that is already in this conversation. Every number on the page must come from the pages you read.",
  additionalRules: [
    "Write only openui-lang statements. No prose before or after, no code fences.",
    "root = Dashboard(...). Use the layout the user asked for; when it is \"auto\", pick the one that fits the number of views the request needs.",
    'For trends over months use Chart("line", data, "month", [series...]); for comparisons per item Chart("bar", ...) or PlanActual; for shares Chart("donut", ...). Chart data is an array of objects with the x key and one numeric key per series, series names in Korean.',
    "When the user asks for an infographic, lead with Kpi tiles and PlanActual bars rather than tables.",
    "details holds Table(columns, rows) with the line items behind the charts (for example the WBS rows or the monthly rows), so a reader can check every figure.",
    "evidence is one Evidence listing every page you used: its numeric pageId, exact title, a short verbatim quote with the figures, and usedFor.",
    "Add one or two Insight blocks for the main finding (causes, risks) only when the sources state them.",
    "Keep statements short: define data arrays as their own statements and reference them by name.",
  ],
  examples: [
    `Example (sample project, illustrative numbers only): plan vs actual effort with monthly headcount, layout "1col-2row":

root = Dashboard("샘플 프로젝트 공수 현황", "기준일 2026-05-31 · 월간 진척보고", "1col-2row", [p1, p2], [k1, k2, k3], [t1], ev)
k1 = Kpi("누적 실적 공수", 410, "MD", "계획 400MD 대비 +10MD", "warn", "투입인력 현황")
k2 = Kpi("누적 실적 진척률", "31.5", "%", "-3.5%p", "warn", "계획 35.0%")
k3 = Kpi("5월 투입 인원", 7, "명", "계획 6명", "info")
p1 = Panel("월별 누적 공수 (계획 vs 실적)", [Chart("line", md, "month", ["누적 계획", "누적 실적"])], "단위 MD")
p2 = Panel("월별 투입 인원", [Chart("bar", hc, "month", ["계획 인원", "실적 인원"])])
md = [{month: "2026-04", "누적 계획": 200, "누적 실적": 190}, {month: "2026-05", "누적 계획": 400, "누적 실적": 410}]
hc = [{month: "2026-04", "계획 인원": 5, "실적 인원": 5}, {month: "2026-05", "계획 인원": 6, "실적 인원": 7}]
t1 = Table(["월", "계획 인원", "실적 인원", "계획 MD", "실적 MD"], [["2026-04", 5, 5, 200, 190], ["2026-05", 6, 7, 200, 220]])
ev = Evidence([{pageId: "100999", title: "[샘플] 월별 투입인력 현황", quote: "2026-05 | 6 | 7 | 200 | 220", usedFor: "월별 인원·공수 차트"}])`,
  ],
};
