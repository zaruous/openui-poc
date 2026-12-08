# web — Confluence Insight (Next.js + OpenUI)

전체 설명과 실행 방법은 저장소 루트의 [README.md](../README.md)를 보세요.
OpenUI 코딩 에이전트용 가이드는 [AGENTS.md](AGENTS.md)에 있습니다.

| 경로 | 역할 |
|---|---|
| `src/lib/library.tsx` | OpenUI 컴포넌트 라이브러리 (Intelligent UI 키트 + Dashboard/Panel/Kpi/PlanActual/Insight) |
| `src/lib/layouts.ts` | 레이아웃 프리셋 (1열 2행, 2열 2행, 카드형 등) |
| `src/generated/spec.json` | `npm run generate`가 만드는 프롬프트 스펙 |
| `src/server/research.ts` | 자료조사 → 화면 생성 → 검증 파이프라인 |
| `src/server/agy.ts`, `agy-client.cjs` | agy(Antigravity CLI) 서비스 모드 래퍼 |
| `src/server/confluence.ts` | Confluence REST v1 클라이언트 |
| `src/app/api/research/route.ts` | NDJSON 스트리밍 API |
| `src/components/research-app.tsx` | 화면 (검색, 햄버거 메뉴: 레이아웃 설정·예시·조사 과정, 렌더러) |
| `src/components/reference-panel.tsx` | 도킹 레퍼런스 패널 (출처·첨부, 더보기, 도킹·크기 조절·접기) |
