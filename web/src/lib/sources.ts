/** Where the research may look. Only Confluence today; SQL and web search are planned as new ids. */
export const SOURCES = ["confluence"] as const;
export type SourceId = (typeof SOURCES)[number];

export const SOURCE_LABELS: Record<SourceId | "all", string> = {
  all: "모두",
  confluence: "Confluence",
};

/** Request value → sources to search. "all", missing or unknown means every source. */
export function normalizeSources(input: unknown): SourceId[] {
  const list = Array.isArray(input) ? input : [input];
  const picked = SOURCES.filter((id) => list.includes(id));
  return picked.length ? picked : [...SOURCES];
}
