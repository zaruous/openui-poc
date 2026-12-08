/**
 * Web research: Naver web document search (NAVER API HUB) and reading the pages it returns.
 *
 * Pages are fetched only for URLs a search returned in the same research run (the caller enforces that),
 * only over http(s), never to private or loopback addresses, with a size and time cap.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const NAVER_SEARCH_URL = process.env.NAVER_SEARCH_URL || "https://naverapihub.apigw.ntruss.com/search/v1/webkr";
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
/** Only for the local mock, whose pages live on localhost. */
const ALLOW_PRIVATE = process.env.WEB_ALLOW_PRIVATE === "1";

export interface WebHit {
  title: string;
  url: string;
  snippet: string;
}

export interface WebPage {
  url: string;
  title: string;
  site: string;
  text: string;
}

export function naverConfigured(): boolean {
  return !!(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, "")).trim();

export async function naverSearch(query: string, limit = 10, signal?: AbortSignal): Promise<{ total: number; hits: WebHit[] }> {
  if (!naverConfigured()) throw new Error("네이버 검색 키(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)가 설정되지 않았습니다.");
  const qs = new URLSearchParams({ query, display: String(Math.min(Math.max(limit, 1), 20)), start: "1", format: "json" });
  const res = await fetch(`${NAVER_SEARCH_URL}?${qs}`, {
    signal,
    headers: {
      "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID!,
      "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET!,
      accept: "application/json",
    },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`네이버 검색 ${res.status}: ${body.slice(0, 200)}`);
  const data = JSON.parse(body) as { total: number; items: { title: string; link: string; description: string }[] };
  return {
    total: data.total,
    hits: data.items.map((i) => ({ title: stripTags(i.title), url: i.link, snippet: stripTags(i.description) })),
  };
}

// ── page fetch ──────────────────────────────────────────────────────────────

/** True for loopback, private, link-local, CGNAT, multicast and unspecified addresses (v4, v6, v4-mapped v6). */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb") || v6.startsWith("ff");
}

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`http(s) 주소만 읽을 수 있습니다: ${raw}`);
  if (ALLOW_PRIVATE) return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new Error(`내부망 주소는 읽을 수 없습니다: ${url.hostname}`);
  return url;
}

function charsetOf(contentType: string, head: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  return (fromHeader || fromMeta || "utf-8").toLowerCase();
}

/** HTML to readable text: drops scripts, styles and markup, keeps block breaks. */
export function htmlToText(html: string): { title: string; text: string } {
  const title = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const text = decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|head|nav|footer)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|h\d|li|tr|section|article|br)>|<br\s*\/?>/gi, "\n")
      .replace(/<(td|th)[^>]*>/gi, " | ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return { title, text };
}

export async function fetchWebPage(raw: string, signal?: AbortSignal): Promise<WebPage> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = await assertPublicUrl(raw);
  let res: Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    res = await fetch(url, { signal: both, redirect: "manual", headers: { accept: "text/html,text/plain;q=0.9", "user-agent": "BrainInsight/0.1" } });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) break;
    await res.body?.cancel();
    url = await assertPublicUrl(new URL(next, url).toString());
    res = null;
  }
  if (!res) throw new Error(`리다이렉트가 너무 많습니다: ${raw}`);
  if (!res.ok) throw new Error(`웹 페이지 ${res.status}: ${url}`);
  const type = res.headers.get("content-type") || "";
  if (!/text\/html|text\/plain|application\/xhtml/i.test(type)) {
    await res.body?.cancel();
    throw new Error(`읽을 수 없는 형식(${type || "알 수 없음"}): ${url}`);
  }

  // Read at most MAX_BYTES, then decode with the page's charset (many Korean sites are still EUC-KR).
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body!.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size >= MAX_BYTES) {
      await reader.cancel();
      break;
    }
  }
  const bytes = Buffer.concat(chunks).subarray(0, MAX_BYTES);
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charsetOf(type, bytes.subarray(0, 2048).toString("latin1")));
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  const html = decoder.decode(bytes);
  const { title, text } = /html/i.test(type) ? htmlToText(html) : { title: "", text: html.trim() };
  return { url: url.toString(), title: title || url.hostname, site: url.hostname, text };
}
