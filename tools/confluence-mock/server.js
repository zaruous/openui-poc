'use strict';

/**
 * 가상 Confluence REST API (의존성 없음).
 *
 * Confluence Cloud REST v1 의 일부 모양을 흉내 낸다.
 *   GET /wiki/rest/api/space
 *   GET /wiki/rest/api/search?cql=...&limit=10&start=0
 *   GET /wiki/rest/api/content/search?cql=...
 *   GET /wiki/rest/api/content/{id}?expand=body.storage,version,space,metadata.labels
 *   GET /wiki/rest/api/content/{id}/child/attachment   첨부 목록 (메타데이터)
 *   GET /wiki/download/attachments/{id}/{파일명}         첨부 다운로드 (자리표시 텍스트)
 *   GET /wiki/spaces/{key}/pages/{id}            사람이 보는 HTML 화면 (근거 링크용)
 *
 * CQL 은 자주 쓰는 일부만 해석한다: text ~, title ~, title =, space =, space in (...),
 * label =, label in (...), type =, AND / OR, ORDER BY 는 무시.
 *
 * 실행: node tools/confluence-mock/server.js   (PORT 기본 8090)
 */

const http = require('http');
const { URL } = require('url');
const { SPACES, pages } = require('./data');

const PORT = Number(process.env.CONFLUENCE_MOCK_PORT || process.env.PORT || 8090);
const BASE_URL = process.env.CONFLUENCE_MOCK_BASE_URL || `http://localhost:${PORT}`;

// ── 텍스트 ──────────────────────────────────────────────────────────────────

function htmlToText(html) {
  return String(html)
    .replace(/<\/(p|h\d|tr|li)>/gi, '\n')
    .replace(/<(td|th)[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

const spaceByKey = new Map(SPACES.map(s => [s.key, s]));
const indexed = pages.map(p => ({
  page: p,
  title: p.title.toLowerCase(),
  labels: p.labels.map(l => l.toLowerCase()),
  text: htmlToText(p.body),
}));
indexed.forEach(i => { i.lower = i.text.toLowerCase(); });

// ── CQL ─────────────────────────────────────────────────────────────────────

const CLAUSE = /([a-zA-Z.]+)\s*(!=|!~|~|=|\bnot in\b|\bin\b)\s*("([^"]*)"|'([^']*)'|\(([^)]*)\)|([^\s)]+))/gi;

function parseCql(cql) {
  const source = String(cql || '').replace(/\border\s+by\b.*$/i, '');
  const clauses = [];
  let match;
  CLAUSE.lastIndex = 0;
  while ((match = CLAUSE.exec(source))) {
    const field = match[1].toLowerCase();
    const op = match[2].toLowerCase();
    let values;
    if (match[6] !== undefined) {
      values = match[6].split(',').map(v => v.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else {
      values = [match[4] ?? match[5] ?? match[7]];
    }
    clauses.push({ field, op, values });
  }
  const anyOr = /\bOR\b/.test(source);
  return { clauses, anyOr };
}

function terms(value) {
  return String(value).toLowerCase().split(/\s+/).map(t => t.replace(/[*?"]/g, '')).filter(Boolean);
}

/** 텍스트 절수 점수. 0 이면 불일치. */
function scoreText(item, value, titleOnly) {
  let score = 0;
  for (const term of terms(value)) {
    if (item.title.includes(term)) score += 3;
    if (titleOnly) continue;
    if (item.labels.some(l => l.includes(term))) score += 2;
    if (item.lower.includes(term)) score += 1;
  }
  return score;
}

function matchFilter(item, clause) {
  const { field, op, values } = clause;
  const p = item.page;
  const negate = op === '!=' || op === 'not in';
  let hit;
  if (field === 'space' || field === 'space.key') hit = values.some(v => v.toUpperCase() === p.space);
  else if (field === 'label') hit = values.some(v => item.labels.includes(v.toLowerCase()));
  else if (field === 'type') hit = values.some(v => v.toLowerCase() === 'page');
  else if (field === 'id' || field === 'content') hit = values.includes(p.id);
  else if (field === 'ancestor' || field === 'parent') hit = values.includes(String(p.parentId));
  else if (field === 'title' && op === '=') hit = values.some(v => v.toLowerCase() === item.title);
  else return true; // 모르는 필드는 거르지 않는다
  return negate ? !hit : hit;
}

function search(cql) {
  const { clauses, anyOr } = parseCql(cql);
  const textClauses = clauses.filter(c => (c.field === 'text' || c.field === 'title' || c.field === 'siteSearch'.toLowerCase()) && (c.op === '~'));
  const filters = clauses.filter(c => !textClauses.includes(c));

  const results = [];
  for (const item of indexed) {
    if (!filters.every(f => matchFilter(item, f))) continue;
    let score = 0;
    let ok = true;
    for (const c of textClauses) {
      const s = scoreText(item, c.values[0], c.field === 'title');
      score += s;
      if (s === 0 && !anyOr) ok = false;
    }
    if (textClauses.length && (score === 0 || !ok)) continue;
    results.push({ item, score });
  }
  results.sort((a, b) => b.score - a.score || b.item.page.updated.localeCompare(a.item.page.updated));
  const firstTerm = textClauses.length ? terms(textClauses[0].values[0]) : [];
  return results.map(r => ({ ...r, excerpt: excerpt(r.item, firstTerm) }));
}

function excerpt(item, keyTerms) {
  const text = item.text.replace(/\s+/g, ' ');
  let at = -1;
  for (const t of keyTerms) {
    at = text.toLowerCase().indexOf(t);
    if (at >= 0) break;
  }
  const start = Math.max(0, at - 60);
  return (start > 0 ? '…' : '') + text.slice(start, start + 220) + '…';
}

// ── 응답 모양 ───────────────────────────────────────────────────────────────

function webui(p) {
  return `/spaces/${p.space}/pages/${p.id}`;
}

function contentJson(p, expand = []) {
  const space = spaceByKey.get(p.space);
  const out = {
    id: p.id,
    type: 'page',
    status: 'current',
    title: p.title,
    space: { key: p.space, name: space ? space.name : p.space },
    _links: { webui: webui(p), self: `${BASE_URL}/wiki/rest/api/content/${p.id}`, base: `${BASE_URL}/wiki` },
  };
  if (expand.includes('version')) out.version = { number: 1, when: `${p.updated}T09:00:00.000Z`, by: { displayName: p.author } };
  if (expand.includes('history')) out.history = { createdDate: `${p.created}T09:00:00.000Z`, createdBy: { displayName: p.author } };
  if (expand.includes('metadata.labels')) {
    out.metadata = { labels: { results: p.labels.map(name => ({ prefix: 'global', name })) } };
  }
  if (expand.includes('ancestors')) out.ancestors = p.parentId ? [{ id: p.parentId }] : [];
  if (expand.includes('body.storage')) out.body = { ...(out.body || {}), storage: { value: p.body.trim(), representation: 'storage' } };
  if (expand.includes('body.view')) out.body = { ...(out.body || {}), view: { value: p.body.trim(), representation: 'view' } };
  return out;
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'content-type': type,
    'access-control-allow-origin': '*',
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body, null, 2));
}

function pageHtml(p) {
  const space = spaceByKey.get(p.space);
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${p.title} - Confluence (mock)</title>
<style>
body{font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif;margin:0;color:#172b4d;background:#fff}
header{background:#0c66e4;color:#fff;padding:10px 24px;font-weight:600}
main{max-width:960px;margin:24px auto;padding:0 24px}
.meta{color:#626f86;font-size:13px;margin-bottom:16px}
table{border-collapse:collapse;margin:12px 0;font-size:14px}
th,td{border:1px solid #dcdfe4;padding:6px 10px;text-align:left}
th{background:#f7f8f9}
.lbl{display:inline-block;background:#e9f2ff;color:#0c66e4;border-radius:3px;padding:1px 6px;margin-right:4px;font-size:12px}
</style></head><body><header>Confluence (가상) · ${space ? space.name : p.space}</header><main>
<h1>${p.title}</h1>
<div class="meta">작성 ${p.author} · 생성 ${p.created} · 수정 ${p.updated} · 페이지 ID ${p.id}</div>
<div>${p.labels.map(l => `<span class="lbl">${l}</span>`).join('')}</div>
${p.body}
</main></body></html>`;
}

// ── 라우팅 ──────────────────────────────────────────────────────────────────

function handle(req, res) {
  const url = new URL(req.url, BASE_URL);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.method !== 'GET') return send(res, 405, { statusCode: 405, message: 'Method not allowed' });

  if (path === '/' || path === '/wiki') {
    const list = pages.map(p => `<li>[${p.space}] <a href="/wiki/spaces/${p.space}/pages/${p.id}">${p.title}</a> (id ${p.id})</li>`).join('');
    return send(res, 200, `<!DOCTYPE html><meta charset="utf-8"><title>Confluence mock</title><h1>가상 Confluence</h1><ul>${list}</ul>`, 'text/html; charset=utf-8');
  }

  if (path === '/wiki/rest/api/space') {
    return send(res, 200, {
      results: SPACES.map(s => ({ key: s.key, name: s.name, type: 'global', description: { plain: { value: s.description } } })),
      size: SPACES.length,
    });
  }

  if (path === '/wiki/rest/api/search' || path === '/wiki/rest/api/content/search') {
    const cql = url.searchParams.get('cql');
    if (!cql) return send(res, 400, { statusCode: 400, message: 'cql 파라미터가 필요합니다.' });
    const limit = Math.min(Number(url.searchParams.get('limit')) || 10, 50);
    const start = Number(url.searchParams.get('start')) || 0;
    const all = search(cql);
    const slice = all.slice(start, start + limit);
    const expand = String(url.searchParams.get('expand') || '').split(',');
    if (path === '/wiki/rest/api/content/search') {
      return send(res, 200, { results: slice.map(r => contentJson(r.item.page, expand)), start, limit, size: slice.length, totalSize: all.length, cqlQuery: cql });
    }
    return send(res, 200, {
      results: slice.map(r => ({
        content: contentJson(r.item.page),
        title: r.item.page.title,
        excerpt: r.excerpt,
        url: webui(r.item.page),
        resultGlobalContainer: { title: spaceByKey.get(r.item.page.space)?.name, displayUrl: `/spaces/${r.item.page.space}` },
        lastModified: `${r.item.page.updated}T09:00:00.000Z`,
        score: r.score,
      })),
      start, limit, size: slice.length, totalSize: all.length, cqlQuery: cql,
      _links: { base: `${BASE_URL}/wiki` },
    });
  }

  let m = path.match(/^\/wiki\/rest\/api\/content\/(\d+)$/);
  if (m) {
    const p = pages.find(x => x.id === m[1]);
    if (!p) return send(res, 404, { statusCode: 404, message: `No content found with id ${m[1]}` });
    const expand = String(url.searchParams.get('expand') || '').split(',').map(s => s.trim());
    return send(res, 200, contentJson(p, expand));
  }

  m = path.match(/^\/wiki\/rest\/api\/content\/(\d+)\/child\/attachment$/);
  if (m) {
    const p = pages.find(x => x.id === m[1]);
    if (!p) return send(res, 404, { statusCode: 404, message: `No content found with id ${m[1]}` });
    const results = p.attachments.map(a => ({
      id: a.id,
      type: 'attachment',
      status: 'current',
      title: a.title,
      metadata: { mediaType: a.mediaType },
      extensions: { mediaType: a.mediaType, fileSize: a.fileSize },
      version: { number: 1, when: `${a.created}T09:00:00.000Z`, by: { displayName: p.author } },
      _links: { download: `/download/attachments/${p.id}/${encodeURIComponent(a.title)}?version=1&api=v2` },
    }));
    return send(res, 200, { results, start: 0, limit: 50, size: results.length, _links: { base: `${BASE_URL}/wiki` } });
  }

  m = path.match(/^\/wiki\/download\/attachments\/(\d+)\/(.+)$/);
  if (m) {
    const p = pages.find(x => x.id === m[1]);
    const name = decodeURIComponent(m[2]);
    const a = p && p.attachments.find(x => x.title === name);
    if (!a) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    return send(res, 200, `가상 첨부파일입니다 (실제 내용 없음).\n파일: ${a.title}\n페이지: ${p.title} (${p.id})\n크기: ${a.fileSize} bytes\n`, 'text/plain; charset=utf-8');
  }

  m = path.match(/^\/wiki\/spaces\/([A-Z]+)\/pages\/(\d+)/);
  if (m) {
    const p = pages.find(x => x.id === m[2]);
    if (!p) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    return send(res, 200, pageHtml(p), 'text/html; charset=utf-8');
  }

  return send(res, 404, { statusCode: 404, message: 'Not found' });
}

if (require.main === module) {
  http.createServer(handle).listen(PORT, () => {
    console.log(`가상 Confluence: ${BASE_URL}/wiki  (페이지 ${pages.length}개, 공간 ${SPACES.map(s => s.key).join(', ')})`);
  });
}

module.exports = { handle, search, htmlToText };
