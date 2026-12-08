/**
 * Confluence REST v1 client (the mock in tools/confluence-mock speaks the same shape).
 * Point CONFLUENCE_BASE_URL at a real site to swap the mock out; add auth there if needed.
 */

const BASE_URL = (process.env.CONFLUENCE_BASE_URL || "http://localhost:8090").replace(/\/+$/, "");

export interface SearchHit {
  id: string;
  title: string;
  space: string;
  excerpt: string;
  url: string;
  lastModified: string;
}

export interface PageDoc {
  id: string;
  title: string;
  space: string;
  author: string;
  updated: string;
  url: string;
  labels: string[];
  text: string;
}

export interface Attachment {
  id: string;
  title: string;
  mediaType: string;
  fileSize: number;
  created: string;
  url: string;
}

export interface Space {
  key: string;
  name: string;
  description: string;
}

const PUBLIC_URL = (process.env.NEXT_PUBLIC_CONFLUENCE_URL || BASE_URL).replace(/\/+$/, "");

/** Public page URL a browser can open (the reference links). */
export function pageUrl(space: string, id: string): string {
  return `${PUBLIC_URL}/wiki/spaces/${space}/pages/${id}`;
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { signal, headers: { accept: "application/json" } });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`Confluence ${res.status} ${path}: ${body.slice(0, 200)}`);
  }
  return JSON.parse(body) as T;
}

export async function listSpaces(signal?: AbortSignal): Promise<Space[]> {
  const data = await getJson<{ results: { key: string; name: string; description?: { plain?: { value?: string } } }[] }>(
    "/wiki/rest/api/space",
    signal,
  );
  return data.results.map((s) => ({ key: s.key, name: s.name, description: s.description?.plain?.value ?? "" }));
}

export async function search(cql: string, limit = 10, signal?: AbortSignal): Promise<{ total: number; hits: SearchHit[] }> {
  const qs = new URLSearchParams({ cql, limit: String(Math.min(Math.max(limit, 1), 25)) });
  const data = await getJson<{
    totalSize: number;
    results: { content: { id: string; title: string; space: { key: string } }; excerpt: string; lastModified: string }[];
  }>(`/wiki/rest/api/search?${qs}`, signal);
  return {
    total: data.totalSize,
    hits: data.results.map((r) => ({
      id: r.content.id,
      title: r.content.title,
      space: r.content.space.key,
      excerpt: r.excerpt,
      url: pageUrl(r.content.space.key, r.content.id),
      lastModified: r.lastModified.slice(0, 10),
    })),
  };
}

export async function getPage(id: string, signal?: AbortSignal): Promise<PageDoc> {
  if (!/^\d+$/.test(id)) throw new Error(`잘못된 페이지 id: ${id}`);
  const data = await getJson<{
    id: string;
    title: string;
    space: { key: string };
    version?: { when: string; by: { displayName: string } };
    metadata?: { labels: { results: { name: string }[] } };
    body: { storage: { value: string } };
  }>(`/wiki/rest/api/content/${id}?expand=body.storage,version,space,metadata.labels`, signal);
  return {
    id: data.id,
    title: data.title,
    space: data.space.key,
    author: data.version?.by.displayName ?? "",
    updated: data.version?.when.slice(0, 10) ?? "",
    url: pageUrl(data.space.key, data.id),
    labels: data.metadata?.labels.results.map((l) => l.name) ?? [],
    text: storageToText(data.body.storage.value),
  };
}

/** Storage-format XHTML to compact text an LLM reads well: headings, paragraphs, pipe tables. */
export function storageToText(html: string): string {
  return html
    .replace(/<h(\d)[^>]*>/gi, (_, n) => `\n${"#".repeat(Number(n))} `)
    .replace(/<\/h\d>/gi, "\n")
    .replace(/<tr[^>]*>/gi, "\n|")
    .replace(/<\/(td|th)>/gi, " |")
    .replace(/<\/p>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** Files attached to a page (metadata and a browser download link; contents are not read). */
export async function listAttachments(pageId: string, signal?: AbortSignal): Promise<Attachment[]> {
  if (!/^\d+$/.test(pageId)) throw new Error(`잘못된 페이지 id: ${pageId}`);
  const data = await getJson<{
    results: {
      id: string;
      title: string;
      extensions?: { mediaType?: string; fileSize?: number };
      version?: { when?: string };
      _links: { download: string };
    }[];
  }>(`/wiki/rest/api/content/${pageId}/child/attachment?limit=50`, signal);
  return data.results.map((a) => ({
    id: a.id,
    title: a.title,
    mediaType: a.extensions?.mediaType ?? "",
    fileSize: a.extensions?.fileSize ?? 0,
    created: a.version?.when?.slice(0, 10) ?? "",
    url: `${PUBLIC_URL}/wiki${a._links.download}`,
  }));
}
