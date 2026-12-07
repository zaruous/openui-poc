/** Preset dashboard layouts, shared by the component library, the page and the API route. */
export const LAYOUTS = ["1x1", "1col-2row", "2col-1row", "2col-2row", "3col-1row", "cards"] as const;
export type LayoutId = (typeof LAYOUTS)[number];

export const LAYOUT_LABELS: Record<LayoutId | "auto", string> = {
  auto: "자동 (AI 판단)",
  "1x1": "1열 1행",
  "1col-2row": "1열 2행",
  "2col-1row": "2열 1행",
  "2col-2row": "2열 2행",
  "3col-1row": "3열 1행",
  cards: "카드형",
};

/** Grid template and how many cells the preset holds (cards grow freely). */
export const LAYOUT_GRID: Record<LayoutId, { cols: string; cells: number }> = {
  "1x1": { cols: "1fr", cells: 1 },
  "1col-2row": { cols: "1fr", cells: 2 },
  "2col-1row": { cols: "repeat(2, minmax(0, 1fr))", cells: 2 },
  "2col-2row": { cols: "repeat(2, minmax(0, 1fr))", cells: 4 },
  "3col-1row": { cols: "repeat(3, minmax(0, 1fr))", cells: 3 },
  cards: { cols: "repeat(auto-fill, minmax(340px, 1fr))", cells: 6 },
};

/**
 * Request value → preset ids the AI may use. Accepts one id or a list; empty (or any "auto") means the AI decides freely.
 * Unknown ids are dropped.
 */
export function normalizeLayouts(input: unknown): LayoutId[] {
  const list = Array.isArray(input) ? input : [input];
  if (list.includes("auto")) return [];
  return LAYOUTS.filter((id) => list.includes(id));
}
