# OpenUI Confluence Insight — 소개

> Confluence에 흩어진 프로젝트 문서를 AI가 직접 조사하고, 사용자가 원하는 모양의 화면으로 그려 주는 PoC
> 저장소: https://github.com/zaruous/openui-poc · 기능 테스트 내역: [feature-test.md](feature-test.md), [GitHub 이슈 #1](https://github.com/zaruous/openui-poc/issues/1)

![미리보기 — 공수 진행현황과 월별 투입인원 (1열 2행)](screenshots/02-effort-viewport.png)

## 1. 왜 만들었나 (목적)

- **문서는 많은데 현황판이 없다.** WBS 계획서, 월간 보고, 투입인력 표, 이슈 대장이 Confluence 여러 페이지에 나뉘어 있습니다. "계획 대비 얼마나 왔나?"에 답하려면 사람이 여러 페이지를 열어 숫자를 맞춰 봐야 합니다.
- **질문마다 보고 싶은 화면이 다르다.** 공수 추이는 라인차트, WBS 진척은 인포그래픽, 이슈는 카드가 낫습니다. 화면을 미리 다 만들어 둘 수는 없습니다.
- **그래서 확인하고 싶었던 것:** LLM이 (1) 문서를 스스로 찾아 읽고, (2) 질문에 맞는 화면을 그때그때 생성하고, (3) 숫자의 근거를 함께 보여 줄 수 있는가. 화면 생성은 OpenUI, LLM은 agy(Antigravity CLI)로 검증했습니다.

## 2. 한눈에 보는 흐름

```
질문 + 레이아웃 선택
   → ① 자료조사: agy가 "이 CQL로 검색", "이 페이지 읽기"를 요청 → 서버가 Confluence 조회 → 결과 전달 (최대 5턴)
   → ② 화면 생성: agy가 OpenUI Lang(화면 코드)을 작성 → 브라우저가 바로 렌더링
   → ③ 검증: 화면 코드를 파서로 검사, 오류가 있으면 한 번 다시 작성
   → KPI · 차트 · 상세 내역 · 근거 링크가 있는 대시보드
```

## 3. 주요 기능

| 기능 | 설명 |
|---|---|
| AI 자료조사 | agy가 검색어와 읽을 페이지를 스스로 정합니다. 키워드가 안 맞아 0건이면 다른 키워드로 다시 찾습니다. |
| 질문에 맞춘 화면 생성 | 추이는 라인차트, 항목 비교는 막대차트나 계획/실적 막대(인포그래픽), 현황은 KPI 타일, 이슈는 카드로 그립니다. |
| 레이아웃 프리셋 | 자동(AI 판단), 1열 1행, 1열 2행, 2열 1행, 2열 2행, 3열 1행, 카드형. 고르면 결과가 오기 전에 빈 틀이 먼저 보입니다. |
| 상세 내역 | 차트 아래에 원본 행(WBS별, 월별)을 표로 붙여 숫자를 직접 확인할 수 있습니다. |
| 근거 제시 | 사용한 Confluence 페이지를 제목, 인용, 용도와 함께 링크로 보여 줍니다. |
| 조사 과정 기록 | 왼쪽 패널에 agy의 판단, 실행한 CQL과 결과 건수, 읽은 페이지가 차례로 남습니다. |
| 화면 코드 보기 | "OpenUI Lang 보기"로 AI가 만든 화면 코드를 그대로 볼 수 있습니다. |
| 가상 Confluence | 실제 Confluence 없이 시험할 수 있는 REST API 서버입니다. 주소만 바꾸면 실제 사이트로 전환할 수 있습니다. |

## 4. 미리보기

| 첫 화면 (레이아웃 미리보기) | 인포그래픽 (자동 레이아웃) |
|---|---|
| ![home](screenshots/01-home.png) | ![infographic](screenshots/03-infographic-viewport.png) |

| 모듈별 비교 (2열 2행) | 지연 원인·이슈 (카드형) |
|---|---|
| ![grid](screenshots/04-grid2x2-viewport.png) | ![cards](screenshots/05-cards-viewport.png) |

## 5. 구성 요소

| 구성 | 역할 |
|---|---|
| `tools/confluence-mock` | 가상 Confluence REST API. 가상 고객사 "테스트주식회사"의 MES 고도화 프로젝트 문서 14건(WBS, 투입인력, 월간보고, 구현 현황, 이슈, 회의록) |
| `web/src/server/research.ts` | 자료조사 → 화면 생성 → 검증 파이프라인, NDJSON 스트리밍 |
| `web/src/server/agy.ts` | agy 서비스 모드. 다음 요청용 프로세스를 미리 띄워 기동 대기를 없앰 |
| `web/src/lib/library.tsx` | OpenUI 컴포넌트: Dashboard, Panel, Kpi, PlanActual, Insight, Evidence + Intelligent UI 키트(Chart, Table 등) |
| `web/src/components/research-app.tsx` | 화면: 질문 입력, 레이아웃 선택, 조사 과정, 렌더러 |

## 6. 실행 방법

```bash
cd web
npm install
npm run dev:all     # 가상 Confluence(8090) + 웹(3000)
```

필요한 것: Node.js 20 이상, `agy` CLI 설치와 로그인. 모델은 `AGY_MODEL` 환경변수로 바꿉니다.

## 7. 현재 한계와 다음 단계

- 요청 하나에 40~55초가 걸립니다(조사 3턴 + 생성 1턴). 더 빠른 모델과 조사 턴 수 조절을 비교해 볼 예정입니다.
- agy가 화면 코드를 거의 끝에 몰아서 보내서, 조금씩 그려지는 효과는 작습니다.
- 가상 Confluence 검색은 단어 포함 여부만 봅니다. 실제 Confluence에 붙이면 인증과 권한 필터를 추가해야 합니다.
- 회사명, 인명, 수치는 모두 가상입니다.
