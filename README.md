# OpenUI Brain Insight (PoC)

Confluence에 흩어진 프로젝트 문서를 **LLM이 직접 조사**하고, 사용자가 요청한 형태(차트, 인포그래픽, 카드형 등)로 **화면을 생성해 그려 주는** 웹 PoC입니다.

- 화면 생성: [OpenUI](https://github.com/thesysdev/openui) (OpenUI Lang + React Renderer, 스트리밍 렌더링)
- LLM: [agy (Antigravity CLI)](https://antigravity.google)를 서비스 방식으로 상시 구동
- 데이터: `tools/confluence-mock`의 가상 Confluence REST API. 가상 고객사 **테스트주식회사**의 MES 고도화 프로젝트 문서가 들어 있습니다.

> 회사명, 인명, 수치는 모두 가상입니다.

![결과 화면 — 공수 진행현황과 월별 투입인원 (1열 2행)](docs/screenshots/02-effort-viewport.png)

## 동작 방식

```
사용자 요청 + 레이아웃 선택
        │
        ▼
┌──────────────── /api/research (NDJSON 스트림) ────────────────┐
│ 1. 자료조사 루프 (최대 5턴)                                     │
│    agy ──JSON 액션──▶ 서버 ──CQL 검색 / 페이지 조회──▶ Confluence│
│    agy ◀──검색 결과·본문────────────────────────────────────┘   │
│ 2. 화면 생성: OpenUI 시스템 프롬프트 + 레이아웃 → OpenUI Lang 스트림 │
│ 3. 검증: lang-core 파서로 검사, 오류가 있으면 agy가 한 번 수정       │
└───────────────────────────────────────────────────────────────┘
        │
        ▼
브라우저 <Renderer/>가 토큰이 도착하는 대로 대시보드를 그림
(KPI → 패널 그리드 → 상세 내역 표, 옆에 레퍼런스 패널)
```

- **LLM이 자료조사를 한다**: agy는 `{"action":"search","cql":"..."}`, `{"action":"get_page","id":"..."}`, `{"action":"done"}` 같은 액션을 JSON으로 내고, 서버가 Confluence에 대신 질의해 결과를 돌려줍니다. agy 자신의 파일·셸 도구는 빈 작업 폴더와 기본 권한 모드에 묶여 있어 쓰지 못합니다.
- **검색형 첫 화면**: 첫 화면은 가운데 검색창 하나뿐이고, 검색하면 검색창이 위쪽 바로 올라가고 결과 화면이 본문 전체 폭에 그려집니다.
- **검색 대상 필터**: 검색창 아래 탭에서 "모두"(기본), "Confluence", "네이버" 중 고릅니다. 네이버는 NAVER API HUB 웹문서 검색으로 찾고, AI가 고른 결과 페이지의 원문을 서버가 읽습니다(그 검색에 나온 링크만, 내부망 주소 차단, 1MB·10초 제한). Google은 신규 사용자가 쓸 수 있는 검색 API가 없어(Custom Search JSON API는 신규 가입 중단, 2027-01-01 종료) 검색어를 담은 "Google에서 검색 ↗" 링크만 제공합니다. 네이버 키가 없으면 "모두"는 웹을 빼고 조사하고, "네이버"만 고르면 오류를 알립니다.
- **레이아웃 프리셋**: 자동(AI 판단), 1열 1행, 1열 2행, 2열 1행, 2열 2행, 3열 1행, 카드형 중에서 고릅니다. 선택은 메인에 보이지 않고 오른쪽 위 햄버거 메뉴(설정·예시 요청·조사 과정) 안에 있으며, 기본은 자동입니다. "여러 개 선택"을 켜면 고른 후보 중에서 AI가 하나를 고릅니다. 고른 레이아웃은 결과가 오기 전에 골격으로 먼저 그려집니다.
- **레퍼런스 패널**: 결과 옆 도킹 패널(오른쪽·왼쪽·아래로 붙이기, 경계를 끌어 크기 조절, 접기)에 AI가 읽은 Confluence 페이지와 그 첨부파일이 링크로 쌓입니다. 기본 15개, "더보기"로 15개씩 늘립니다. 출처 종류(`kind`)로 구분해 두어 추후 SQL 조회 결과나 다른 서비스 API 응답도 같은 패널에 붙일 수 있습니다. 햄버거 메뉴의 "조사 과정"에는 실행한 CQL과 읽은 페이지가 남습니다.
- **커스텀 OpenUI 컴포넌트** (`web/src/lib/library.tsx`): `Dashboard`, `Panel`, `Kpi`, `PlanActual`(계획 대비 실적 인포그래픽), `Insight`. 여기에 OpenUI Intelligent UI 키트의 `Chart`, `Table`, `Grid`, `Badge` 등도 함께 씁니다.

## 화면

| 첫 화면 (레이아웃 미리보기) | 조사 중 |
|---|---|
| ![home](docs/screenshots/01-home.png) | ![progress](docs/screenshots/02-effort-progress.png) |

| WBS 계획 대비 구현 인포그래픽 (자동 레이아웃) | 모듈별 비교 (2열 2행) |
|---|---|
| ![infographic](docs/screenshots/03-infographic-viewport.png) | ![grid](docs/screenshots/04-grid2x2-viewport.png) |

| 지연 원인·이슈/리스크 (카드형) | 근거 링크가 여는 Confluence 페이지 |
|---|---|
| ![cards](docs/screenshots/05-cards-viewport.png) | ![confluence](docs/screenshots/06-confluence-mock-page.png) |

소개 문서: [docs/introduction.md](docs/introduction.md) · 기능 테스트 캡처: [docs/feature-test.md](docs/feature-test.md)

전체 페이지 캡처(상세 내역과 근거 포함): [공수/투입인원](docs/screenshots/02-effort-full.png) · [인포그래픽](docs/screenshots/03-infographic-full.png) · [2열 2행](docs/screenshots/04-grid2x2-full.png) · [카드형](docs/screenshots/05-cards-full.png) · [조사 과정](docs/screenshots/07-research-trace.png)

## 실행

필요한 것: Node.js 20 이상, `agy` CLI 설치 및 로그인 (`agy models`로 확인).

```bash
cd web
npm install
cp .env.example .env.local      # 필요하면 AGY_MODEL 등 수정
npm run dev:all                  # 가상 Confluence(8090) + Next.js(3000) 동시 실행
```

따로 띄우려면 `npm run mock`과 `npm run dev`를 각각 실행합니다. 브라우저에서 http://localhost:3000 을 엽니다.

| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `CONFLUENCE_BASE_URL` | `http://localhost:8090` | Confluence REST 주소. 실제 사이트로 바꾸면 mock 대신 그 사이트를 조회합니다(인증은 `web/src/server/confluence.ts`에 추가). |
| `NEXT_PUBLIC_CONFLUENCE_URL` | `http://localhost:8090` | 레퍼런스 링크(페이지·첨부 다운로드)가 여는 주소 |
| `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | (빈 값) | NAVER API HUB 인증 정보. 비우면 웹 검색을 쓰지 않습니다. |
| `NAVER_SEARCH_URL` | NAVER API HUB 웹문서 검색 | mock으로 시험할 때 `http://localhost:8090/naver/search/v1/webkr` (키는 아무 값) |
| `WEB_ALLOW_PRIVATE` | (빈 값) | `1`이면 원문 읽기가 localhost 등 내부망 주소도 엽니다. mock 시험 전용. |
| `AGY_BIN` / `AGY_MODEL` / `AGY_EFFORT` | CLI 기본값 | agy 실행 파일, 모델(`agy models`), effort |
| `AGY_PREWARM` | `1` | 다음 요청용 agy 프로세스를 미리 띄워 둡니다. `0`이면 끕니다. |
| `RESEARCH_MAX_ROUNDS` | `5` | 자료조사 최대 턴 수 |

컴포넌트 라이브러리를 바꾸면 `npm run generate`로 `src/generated/spec.json`(프롬프트 스펙)을 다시 만듭니다. `npm run dev`는 이 작업을 자동으로 먼저 실행합니다.

### 가상 Confluence API

```
GET /wiki/rest/api/space
GET /wiki/rest/api/search?cql=space = TEST AND text ~ "투입인력"&limit=10
GET /wiki/rest/api/content/{id}?expand=body.storage,version,space,metadata.labels
GET /wiki/rest/api/content/{id}/child/attachment      첨부 목록 (메타데이터)
GET /wiki/download/attachments/{id}/{파일명}           첨부 다운로드 (자리표시 텍스트)
GET /wiki/spaces/{key}/pages/{id}      # 사람이 보는 HTML 화면
GET /naver/search/v1/webkr?query=...   # 네이버 웹문서 검색 mock (키 헤더만 있으면 통과)
GET /web/{slug}                        # 그 검색 결과가 가리키는 가상 웹 페이지
```

CQL은 `text ~`, `title ~`, `space =`, `space in (...)`, `label =`, `type =`, `AND`/`OR`를 지원합니다. 공간은 `TEST`(테스트주식회사 MES 고도화), `SMPL`(샘플물류 WMS, 검색 잡음용), `PMO`(산정 기준) 세 개입니다.

## 구조

```
tools/confluence-mock/   가상 Confluence REST API (의존성 없음)
  data.js                원천 표에서 계산한 일관된 페이지 데이터
  server.js              CQL 검색, 콘텐츠 조회, HTML 페이지
web/                     Next.js 앱
  src/lib/library.tsx    OpenUI 컴포넌트 라이브러리
  src/lib/layouts.ts     레이아웃 프리셋
  src/server/research.ts 조사 → 생성 → 검증 파이프라인
  src/server/agy.ts      agy 서비스 모드 (워밍된 프로세스 풀)
  src/server/agy-client.cjs  agy print 모드 NDJSON 래퍼 (coworks에서 가져옴)
  src/app/api/research/  스트리밍 API
  src/components/research-app.tsx  화면
docs/introduction.md     소개(목적·주요 기능·미리보기)
docs/feature-test.md     기능 테스트 캡처
docs/screenshots/        테스트 캡처
```

## 참고

- 응답 시간은 요청 하나에 약 40~55초입니다(조사 3턴 + 화면 생성 1턴, agy 기본 모델 기준).
- OpenUI Gateway를 쓰면 스트리밍 중 OpenUI Lang 자동 수정, 공급자 폴백 같은 기능을 쓸 수 있습니다. 이 PoC는 요구사항에 따라 agy를 직접 쓰고, 대신 서버에서 파서 검증과 1회 재작성을 합니다.
