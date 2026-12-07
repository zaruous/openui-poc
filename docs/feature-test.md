# OpenUI Confluence Insight — 기능 테스트 캡처

테스트 일자: 2026-12-08 · agy CLI 기본 모델 · 로컬 실행 (가상 Confluence 8090, 웹 3100)

## 테스트 결과 요약

| # | 요청 | 레이아웃 | 결과 | 소요 | 근거 페이지 |
|---|---|---|---|---|---|
| 1 | 계획대비 공수 진행현황, 월별 투입인원을 차트로 | 1열 2행 | 라인차트(누적 공수) + 막대차트(인원) + 상세표 + 근거 | 42.8초 | 4 |
| 2 | WBS 계획상 계획대비 구현한 결과를 인포그래픽으로 | 자동 | KPI 4개 + WBS별 계획/실적 막대 + 모듈별 구현 현황 | 40.6초 | 7 |
| 3 | 모듈별 구현율·테스트율, 지연 작업, 이슈 비교 | 2열 2행 | 막대차트 + 지연 WBS + 공수 비교 + 이슈 표 | 40.4초 | 5 |
| 4 | 일정 지연 원인과 이슈/리스크를 카드형으로 | 카드형 | 원인 타임라인 + 이슈/리스크 카드 + 추이 차트 | 39.7초 | 8 |

확인 결과: 4건 모두 정상 완료. 화면 수치(누적 실적 진척률 78.6% 대 계획 90.7%, 누적 실적 1,708MD, 11월 투입 11명 등)가 가상 Confluence 원천 데이터와 일치했습니다.

## T0. 첫 화면 — 레이아웃 미리보기

레이아웃(1열 2행)을 고르면 결과가 오기 전에 KPI 줄, 패널 2칸, 상세 표 자리가 빈 틀로 표시됩니다.

![home](screenshots/01-home.png)

## T0-1. 조사 중

조사가 진행되는 동안 골격에 현재 단계("자료조사 3턴: agy가 다음 조사를 정하는 중")가 표시됩니다.

![progress](screenshots/02-effort-progress.png)

## T1. 공수 진행현황 + 월별 투입인원 (1열 2행)

![effort](screenshots/02-effort-viewport.png)

전체 페이지: KPI → 누적 공수 라인차트 → 월별 인원 막대차트 → 상세 내역 표(월별, WBS별) → Confluence 근거 카드

![effort-full](screenshots/02-effort-full.png)

## T2. WBS 계획 대비 구현 인포그래픽 (자동 레이아웃)

AI가 2열 레이아웃을 골랐고, WBS별 계획/실적 막대와 모듈별 구현 건수를 나란히 배치했습니다.

![infographic](screenshots/03-infographic-viewport.png)

![infographic-full](screenshots/03-infographic-full.png)

## T3. 모듈별 비교 (2열 2행)

![grid](screenshots/04-grid2x2-viewport.png)

![grid-full](screenshots/04-grid2x2-full.png)

## T4. 지연 원인·이슈/리스크 (카드형)

![cards](screenshots/05-cards-viewport.png)

![cards-full](screenshots/05-cards-full.png)

## T5. 조사 과정 기록

agy의 판단 요약, 실행한 CQL과 결과 건수, 읽은 페이지가 순서대로 남습니다. "투입인원"으로 0건이 나오자 다른 키워드로 찾은 과정도 보입니다.

![trace](screenshots/07-research-trace.png)

## T6. 근거 링크 → 가상 Confluence 페이지

근거 카드의 링크를 누르면 해당 Confluence 페이지(월간 진척보고 2026년 11월)가 열립니다.

![confluence](screenshots/06-confluence-mock-page.png)
