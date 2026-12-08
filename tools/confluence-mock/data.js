'use strict';

/**
 * 가상 Confluence 데이터.
 *
 * 숫자는 아래 원천 표에서 계산해 페이지 본문(storage format)에 넣는다.
 * 그래서 WBS 계획서, 월간 보고, 투입인력 현황이 서로 맞는다.
 * 기준일은 2026-11-30(11월 월간보고)이다.
 */

const BASE_DATE = '2026-11-30';
const MONTHS = ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'];
const REPORTED = 9; // 2026-03 ~ 2026-11 까지 실적이 있다
const MD_PER_MM = 20;

// 월별 투입인원(명). 실적은 11월까지.
const PLAN_HEADCOUNT = [4, 6, 8, 10, 12, 12, 12, 11, 10, 8, 5];
const ACTUAL_HEADCOUNT = [4, 5, 7, 9, 12, 14, 14, 12, 11];
// 실적 MD는 휴가·교육으로 인원 x 20 보다 조금 적다.
const ACTUAL_MD_ADJUST = [0, -4, -6, -3, -8, -5, -2, -6, -18];

// WBS: [id, 단계, 작업, 담당, 시작월 index, 종료월 index, 계획MD, 실적MD(11월말 누적), 실적진척률%]
const WBS = [
  ['1.1', '착수', '착수 및 사업수행계획 수립', '김도윤 PM', 0, 0, 40, 38, 100],
  ['2.1', '분석', '현행 업무/시스템 분석', '이서연', 0, 1, 120, 112, 100],
  ['2.2', '분석', '요구사항 정의 및 확정', '이서연', 1, 2, 140, 151, 100],
  ['3.1', '설계', '아키텍처 설계', '박준혁', 2, 3, 100, 96, 100],
  ['3.2', '설계', '화면/DB 상세 설계', '최하은', 2, 4, 180, 172, 100],
  ['3.3', '설계', '설비연동 I/F 설계', '정민수', 3, 4, 90, 118, 100],
  ['4.1', '구현', '생산관리 모듈 개발', '박준혁', 4, 6, 260, 268, 96],
  ['4.2', '구현', '품질관리 모듈 개발', '최하은', 4, 7, 220, 214, 86],
  ['4.3', '구현', '설비연동(PLC/OPC-UA) 개발', '정민수', 5, 7, 200, 236, 68],
  ['4.4', '구현', '자재/재고 모듈 개발', '한지우', 5, 7, 180, 171, 93],
  ['4.5', '구현', 'KPI 대시보드 개발', '오세린', 6, 8, 120, 74, 65],
  ['5.1', '테스트', '통합 테스트', '김도윤 PM', 7, 9, 130, 52, 35],
  ['5.2', '테스트', '사용자 인수 테스트(UAT)', '이서연', 8, 9, 80, 6, 5],
  ['6.1', '이행', '데이터 이행 및 시스템 오픈', '박준혁', 9, 10, 80, 0, 0],
  ['6.2', '이행', '안정화 지원', '김도윤 PM', 10, 10, 20, 0, 0],
].map(([id, phase, name, owner, start, end, planMd, actualMd, actualPct]) => ({
  id, phase, name, owner, start, end, planMd, actualMd, actualPct,
}));

// 기능 구현 현황(요구사항 추적표): [모듈, 계획 기능 수, 구현 완료, 테스트 완료]
const FEATURES = [
  ['생산관리', 48, 46, 38],
  ['품질관리', 36, 31, 22],
  ['설비연동', 28, 19, 9],
  ['자재/재고', 30, 28, 21],
  ['KPI 대시보드', 18, 12, 4],
].map(([module, planned, implemented, tested]) => ({ module, planned, implemented, tested }));

// ── 계산 ────────────────────────────────────────────────────────────────────

/** 작업의 월별 계획 MD: 기간에 균등 배분. */
function monthlyPlanMd(task) {
  const span = task.end - task.start + 1;
  return MONTHS.map((_, i) => (i >= task.start && i <= task.end ? task.planMd / span : 0));
}

/** 월말 기준 작업의 계획 진척률(%). */
function planPctAt(task, monthIndex) {
  if (monthIndex < task.start) return 0;
  if (monthIndex >= task.end) return 100;
  return Math.round(((monthIndex - task.start + 1) / (task.end - task.start + 1)) * 100);
}

const TOTAL_PLAN_MD = WBS.reduce((s, t) => s + t.planMd, 0);

const PLAN_MD_BY_MONTH = PLAN_HEADCOUNT.map(h => h * MD_PER_MM);
const ACTUAL_MD_BY_MONTH = ACTUAL_HEADCOUNT.map((h, i) => h * MD_PER_MM + ACTUAL_MD_ADJUST[i]);

function cumulative(values) {
  let sum = 0;
  return values.map(v => (sum += v));
}

/** 월말 누적 계획 진척률 = 작업별 계획 진척률의 계획MD 가중 평균. */
const PLAN_PROGRESS_BY_MONTH = MONTHS.map((_, m) => {
  const weighted = WBS.reduce((s, t) => s + (planPctAt(t, m) / 100) * t.planMd, 0);
  return round1((weighted / TOTAL_PLAN_MD) * 100);
});

// 월말 누적 실적 진척률(월간보고에 기록된 값). 마지막 값은 WBS 실적과 일치해야 한다.
const ACTUAL_PROGRESS_WEIGHTED = round1(
  (WBS.reduce((s, t) => s + (t.actualPct / 100) * t.planMd, 0) / TOTAL_PLAN_MD) * 100,
);
const ACTUAL_PROGRESS_BY_MONTH = [1.6, 7.8, 17.2, 26.9, 37.1, 47.0, 56.4, 70.2, ACTUAL_PROGRESS_WEIGHTED];

function round1(n) {
  return Math.round(n * 10) / 10;
}

// ── storage format 도우미 ──────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function table(headers, rows) {
  const head = `<tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>`;
  const body = rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<table><tbody>${head}${body}</tbody></table>`;
}

function monthLabel(m) {
  const [y, mm] = m.split('-');
  return `${y}년 ${Number(mm)}월`;
}

// ── 페이지 ──────────────────────────────────────────────────────────────────

const SPACES = [
  { key: 'TEST', name: '테스트주식회사 MES 고도화', description: '테스트주식회사 스마트팩토리 MES 고도화 구축 프로젝트 공간' },
  { key: 'SMPL', name: '샘플물류 WMS 구축', description: '샘플물류 창고관리시스템 구축 프로젝트 공간' },
  { key: 'PMO', name: 'PMO 공통', description: '전사 PMO 표준 및 가이드' },
];

const pages = [];
let nextId = 100100;

function addPage({ space, title, labels = [], author, created, updated, body, parent = null }) {
  const id = String(nextId++);
  pages.push({ id, space, title, labels, author, created, updated: updated || created, body, parentId: parent });
  return id;
}

// TEST 홈
const testHome = addPage({
  space: 'TEST',
  title: '테스트주식회사 MES 고도화 프로젝트 개요',
  labels: ['테스트주식회사', '프로젝트개요', 'MES'],
  author: '김도윤',
  created: '2026-02-20',
  updated: '2026-08-05',
  body: `
<h2>프로젝트 개요</h2>
<p>고객사: 테스트주식회사 (가상 고객사) — 카메라 모듈 및 광학 부품 제조사. 1공장, 2공장 대상.</p>
<p>목표: 노후 MES를 교체하고 설비 실시간 연동, 품질 추적성(LOT 단위), 생산 KPI 대시보드를 구축한다.</p>
${table(['항목', '내용'], [
    ['사업 기간', '2026-03-02 ~ 2027-01-29 (11개월)'],
    ['총 계획 공수', `${TOTAL_PLAN_MD} MD (${TOTAL_PLAN_MD / MD_PER_MM} MM)`],
    ['PM', '김도윤'],
    ['주요 모듈', '생산관리, 품질관리, 설비연동(PLC/OPC-UA), 자재/재고, KPI 대시보드'],
    ['오픈 목표', '2027-01-04 (1·2공장 동시 오픈)'],
  ])}
<h3>관련 문서</h3>
<p>WBS 계획서 v1.3, 월별 투입인력 계획 및 실적, 월간 진척보고, 기능 구현 현황(요구사항 추적표), 이슈/리스크 관리대장, 변경요청 CR-003 회의록</p>`,
});

// WBS 계획서
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] WBS 계획서 v1.3',
  labels: ['테스트주식회사', 'WBS', '일정계획', '계획'],
  author: '김도윤',
  created: '2026-03-06',
  updated: '2026-08-12',
  body: `
<h2>WBS 계획서 v1.3</h2>
<p>v1.3 (2026-08-12): CR-003(설비연동 대상 확대) 반영. 설비연동 개발 공수는 계획 200MD를 유지하고 일정 지연은 인력 추가 투입으로 흡수하기로 함.</p>
<p>총 계획 공수: ${TOTAL_PLAN_MD} MD. 계획 진척률은 작업 기간에 공수를 균등 배분해 산정한다.</p>
${table(['WBS ID', '단계', '작업명', '담당', '계획 시작', '계획 종료', '계획 공수(MD)', '가중치(%)'],
    WBS.map(t => [t.id, t.phase, t.name, t.owner, MONTHS[t.start], MONTHS[t.end], t.planMd, round1((t.planMd / TOTAL_PLAN_MD) * 100)]))}
<h3>단계별 계획 공수</h3>
${table(['단계', '계획 공수(MD)'],
    [...new Set(WBS.map(t => t.phase))].map(p => [p, WBS.filter(t => t.phase === p).reduce((s, t) => s + t.planMd, 0)]))}`,
});

// 월별 투입인력
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] 월별 투입인력 계획 및 실적',
  labels: ['테스트주식회사', '투입인력', '공수', '인력계획'],
  author: '김도윤',
  created: '2026-03-06',
  updated: '2026-12-01',
  body: `
<h2>월별 투입인력 계획 및 실적</h2>
<p>기준일 ${BASE_DATE}. 1MM = 20MD. 실적 MD는 휴가·교육 일수를 뺀 실투입 기준.</p>
${table(['월', '계획 인원(명)', '실적 인원(명)', '계획 공수(MD)', '실적 공수(MD)', '누적 계획(MD)', '누적 실적(MD)'],
    MONTHS.map((m, i) => [
      m,
      PLAN_HEADCOUNT[i],
      i < REPORTED ? ACTUAL_HEADCOUNT[i] : '-',
      PLAN_MD_BY_MONTH[i],
      i < REPORTED ? ACTUAL_MD_BY_MONTH[i] : '-',
      cumulative(PLAN_MD_BY_MONTH)[i],
      i < REPORTED ? cumulative(ACTUAL_MD_BY_MONTH)[i] : '-',
    ]))}
<h3>특이사항</h3>
<p>2026-08 ~ 2026-09: CR-003 대응으로 설비연동 개발자 2명 추가 투입(계획 12명 → 실적 14명).</p>
<p>2026-04 ~ 2026-06: 요구사항 확정 지연으로 설계 인력 투입을 1개월씩 순연.</p>`,
});

// 월간 진척보고 (9, 10, 11월)
function monthlyReport(monthIndex, updated, notes) {
  const m = MONTHS[monthIndex];
  const isLatest = monthIndex === REPORTED - 1;
  const rows = WBS.map(t => {
    const plan = planPctAt(t, monthIndex);
    // 이전 월 보고서는 최신 실적에서 비례로 줄여 기록한다.
    const ratio = ACTUAL_PROGRESS_BY_MONTH[monthIndex] / ACTUAL_PROGRESS_WEIGHTED;
    const actual = isLatest ? t.actualPct : Math.min(100, Math.round(t.actualPct * (t.actualPct === 100 && t.end < monthIndex ? 1 : ratio)));
    const actualMd = isLatest ? t.actualMd : Math.round(t.actualMd * Math.min(1, ratio));
    return [t.id, t.name, `${plan}%`, `${actual}%`, `${actual - plan}%p`, actualMd];
  });
  return addPage({
    space: 'TEST',
    parent: testHome,
    title: `[테스트주식회사] 월간 진척보고 ${monthLabel(m)}`,
    labels: ['테스트주식회사', '월간보고', '진척현황', 'WBS'],
    author: '김도윤',
    created: updated,
    body: `
<h2>월간 진척보고 — ${monthLabel(m)}</h2>
${table(['구분', '값'], [
      ['기준일', `${m} 말`],
      ['누적 계획 진척률', `${PLAN_PROGRESS_BY_MONTH[monthIndex]}%`],
      ['누적 실적 진척률', `${ACTUAL_PROGRESS_BY_MONTH[monthIndex]}%`],
      ['차이', `${round1(ACTUAL_PROGRESS_BY_MONTH[monthIndex] - PLAN_PROGRESS_BY_MONTH[monthIndex])}%p`],
      ['당월 투입 인원', `${ACTUAL_HEADCOUNT[monthIndex]}명 (계획 ${PLAN_HEADCOUNT[monthIndex]}명)`],
      ['당월 투입 공수', `${ACTUAL_MD_BY_MONTH[monthIndex]} MD (계획 ${PLAN_MD_BY_MONTH[monthIndex]} MD)`],
    ])}
<h3>WBS별 진척 현황</h3>
${table(['WBS ID', '작업명', '계획 진척률', '실적 진척률', '차이', '실적 공수 누적(MD)'], rows)}
<h3>월별 누적 진척 추이</h3>
${table(['월', '누적 계획 진척률(%)', '누적 실적 진척률(%)'],
      MONTHS.slice(0, monthIndex + 1).map((mm, i) => [mm, PLAN_PROGRESS_BY_MONTH[i], ACTUAL_PROGRESS_BY_MONTH[i]]))}
<h3>주요 내용 및 조치</h3>
${notes.map(n => `<p>${esc(n)}</p>`).join('')}`,
  });
}

monthlyReport(6, '2026-10-02', [
  '생산관리 모듈 개발 계획 대비 정상 진행.',
  '설비연동: CR-003으로 대상 설비 12대 → 20대 확대. I/F 설계 추가 공수 28MD 발생.',
  '인력 2명 추가 투입(8~9월) 완료.',
]);
monthlyReport(7, '2026-11-03', [
  '품질관리 모듈 SPC 화면 성능 이슈(ISS-014) 조치 중.',
  '설비연동 OPC-UA 게이트웨이 2공장 시험 연결 완료, 1공장 구형 PLC 12대 프로토콜 변환 지연.',
  '통합 테스트 1차 착수.',
]);
monthlyReport(8, '2026-12-01', [
  '누적 실적 진척률이 계획 대비 뒤처짐. 주원인은 설비연동(4.3)과 KPI 대시보드(4.5) 지연.',
  '설비연동은 계획 공수 200MD 대비 실적 236MD로 초과(118%). 구형 PLC 프로토콜 변환 모듈 추가 개발 영향.',
  'KPI 대시보드는 설비 데이터 의존으로 후행 지연. 12월 2주차까지 집중 투입 예정.',
  'UAT 착수(11/24). 오픈 일정(2027-01-04)은 유지하되 안정화 기간 리스크로 관리.',
]);

// 기능 구현 현황
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] 기능 구현 현황 (요구사항 추적표 요약)',
  labels: ['테스트주식회사', '구현현황', '요구사항', 'RTM'],
  author: '이서연',
  created: '2026-07-10',
  updated: '2026-11-28',
  body: `
<h2>기능 구현 현황 — 요구사항 추적표 요약</h2>
<p>기준일 2026-11-28. 확정 요구사항 160건 중 구현 완료 및 단위 테스트 완료 건수.</p>
${table(['모듈', '계획 기능(건)', '구현 완료(건)', '구현율(%)', '테스트 완료(건)', '테스트율(%)'],
    FEATURES.map(f => [f.module, f.planned, f.implemented, round1((f.implemented / f.planned) * 100), f.tested, round1((f.tested / f.planned) * 100)]))}
${table(['합계', '계획 기능(건)', '구현 완료(건)', '구현율(%)'], [[
    '전체',
    FEATURES.reduce((s, f) => s + f.planned, 0),
    FEATURES.reduce((s, f) => s + f.implemented, 0),
    round1((FEATURES.reduce((s, f) => s + f.implemented, 0) / FEATURES.reduce((s, f) => s + f.planned, 0)) * 100),
  ]])}
<p>미구현 주요 기능: 설비 알람 이력 분석(설비연동), 구형 PLC 12대 실시간 수집(설비연동), OEE 드릴다운(KPI), 공정별 불량 파레토(KPI), 수입검사 바코드 연동(품질).</p>`,
});

// 이슈/리스크
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] 이슈 및 리스크 관리대장',
  labels: ['테스트주식회사', '이슈', '리스크'],
  author: '김도윤',
  created: '2026-04-01',
  updated: '2026-11-27',
  body: `
<h2>이슈 및 리스크 관리대장</h2>
${table(['ID', '구분', '내용', '영향 WBS', '등급', '상태', '조치'], [
    ['ISS-007', '이슈', '요구사항 확정 2주 지연 (품질 부서 검토 지연)', '2.2', '중', '종료', '설계 착수 순연, 4~6월 인력 투입 조정'],
    ['ISS-011', '이슈', 'CR-003 설비연동 대상 12대 → 20대 확대', '3.3, 4.3', '상', '종료', '인력 2명 추가 투입, WBS v1.3 반영'],
    ['ISS-014', '이슈', '품질 SPC 화면 조회 성능 저하 (10만 건 이상 5초 초과)', '4.2', '중', '진행', '집계 테이블 도입, 12/6 완료 예정'],
    ['ISS-016', '이슈', '1공장 구형 PLC(12대) 프로토콜 변환 지연', '4.3', '상', '진행', '프로토콜 변환 게이트웨이 추가 개발, 12/12 완료 목표'],
    ['RSK-003', '리스크', 'KPI 대시보드 설비 데이터 의존으로 후행 지연', '4.5', '상', '모니터링', '모의 데이터로 화면 선개발'],
    ['RSK-005', '리스크', 'UAT 기간 단축(4주 → 3주) 시 오픈 품질 저하', '5.2, 6.1', '중', '모니터링', '핵심 시나리오 우선 검증'],
  ])}`,
});

// CR-003 회의록
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] 회의록 2026-07-28 변경요청 CR-003 검토',
  labels: ['테스트주식회사', '회의록', '변경요청', 'CR-003'],
  author: '정민수',
  created: '2026-07-28',
  body: `
<h2>회의록 — CR-003 설비연동 범위 확대 검토</h2>
<p>참석: 테스트주식회사 생산기술팀 3명, 수행사 김도윤 PM, 정민수, 박준혁</p>
<h3>논의 내용</h3>
<p>1. 고객 요청: 2공장 신규 라인 설비 8대를 연동 대상에 추가 (12대 → 20대).</p>
<p>2. 영향: 설비연동 I/F 설계 약 28MD, 개발 약 36MD 추가 예상. 일정 영향 약 3주.</p>
<p>3. 결정: 계약 변경 없이 수행사 인력 2명 추가 투입(8~9월)으로 일정 흡수. 계획 공수는 유지하고 실적 초과분은 수행사 부담.</p>
<p>4. 후속: WBS v1.3 개정(8/12), 월별 투입인력 계획 갱신.</p>`,
});

// 주간보고 하나 (검색 잡음 겸 근거)
addPage({
  space: 'TEST',
  parent: testHome,
  title: '[테스트주식회사] 주간보고 2026년 11월 4주차',
  labels: ['테스트주식회사', '주간보고'],
  author: '김도윤',
  created: '2026-11-27',
  body: `
<h2>주간보고 — 2026년 11월 4주차 (11/23 ~ 11/27)</h2>
<p>금주 실적: UAT 착수(11/24), 통합테스트 2차 결함 41건 중 29건 조치, 설비연동 2공장 8대 실시간 수집 검증 완료.</p>
<p>차주 계획: 구형 PLC 변환 게이트웨이 1공장 적용, SPC 집계 테이블 배포, KPI 대시보드 OEE 화면 개발.</p>
<p>투입 인원: 11명.</p>`,
});

// ── 다른 프로젝트 (검색 잡음) ──────────────────────────────────────────────

const smplHome = addPage({
  space: 'SMPL',
  title: '샘플물류 WMS 구축 프로젝트 개요',
  labels: ['샘플물류', '프로젝트개요', 'WMS'],
  author: '윤가람',
  created: '2026-05-10',
  body: '<h2>프로젝트 개요</h2><p>샘플물류 이천센터 WMS 구축. 기간 2026-06 ~ 2026-12. 총 계획 공수 720MD.</p>',
});

addPage({
  space: 'SMPL',
  parent: smplHome,
  title: '[샘플물류] WBS 계획서 v1.0',
  labels: ['샘플물류', 'WBS', '일정계획'],
  author: '윤가람',
  created: '2026-06-03',
  body: `<h2>WBS 계획서 v1.0</h2>${table(['WBS ID', '작업명', '계획 공수(MD)', '실적 진척률'], [
    ['1.1', '착수', 20, '100%'], ['2.1', '입출고 프로세스 분석', 90, '100%'], ['3.1', '로케이션 설계', 80, '100%'],
    ['4.1', '입고/출고 개발', 260, '88%'], ['4.2', 'PDA 연동', 140, '72%'], ['5.1', '통합 테스트', 90, '20%'], ['6.1', '오픈', 40, '0%'],
  ])}`,
});

addPage({
  space: 'SMPL',
  parent: smplHome,
  title: '[샘플물류] 월별 투입인력 현황',
  labels: ['샘플물류', '투입인력', '공수'],
  author: '윤가람',
  created: '2026-06-03',
  updated: '2026-11-30',
  body: `<h2>월별 투입인력 현황</h2>${table(['월', '계획 인원', '실적 인원'], [
    ['2026-06', 3, 3], ['2026-07', 5, 5], ['2026-08', 6, 6], ['2026-09', 6, 7], ['2026-10', 6, 6], ['2026-11', 5, 5], ['2026-12', 4, '-'],
  ])}`,
});

addPage({
  space: 'PMO',
  title: 'PMO 가이드 — 진척률 및 공수 산정 기준',
  labels: ['PMO', '가이드', '진척률', '공수'],
  author: 'PMO',
  created: '2025-11-01',
  body: `
<h2>진척률 및 공수 산정 기준</h2>
<p>계획 진척률: 작업 기간에 계획 공수를 균등 배분해 산정하고, 전체 진척률은 계획 공수 가중 평균으로 계산한다.</p>
<p>실적 진척률: 작업 담당자가 산출물 기준으로 보고한 완료율을 계획 공수로 가중 평균한다.</p>
<p>공수 단위: 1MM = 20MD. 투입 인원은 해당 월 10일 이상 투입한 인원 수.</p>
<p>SPI(일정성과지수) = 실적 진척률 / 계획 진척률. 0.9 미만이면 주의, 0.8 미만이면 위험.</p>`,
});

// ── 첨부파일 (메타데이터만; 다운로드는 server.js가 자리표시 텍스트를 돌려준다) ──

// 페이지 제목 → [파일명, 바이트, 올린 날짜]
const ATTACHMENTS = {
  '[테스트주식회사] WBS 계획서 v1.3': [['WBS_계획서_v1.3.xlsx', 48213, '2026-08-05'], ['WBS_변경이력_CR-003.pdf', 212480, '2026-08-05']],
  '[테스트주식회사] 월별 투입인력 계획 및 실적': [['투입인력_계획실적_2026-11.xlsx', 31877, '2026-11-30']],
  '[테스트주식회사] 월간 진척보고 2026년 11월': [['월간보고_2026-11.pptx', 1843200, '2026-11-30'], ['진척현황_차트_2026-11.png', 96512, '2026-11-30']],
  '[테스트주식회사] 기능 구현 현황 (요구사항 추적표 요약)': [['요구사항_추적표_v2.4.xlsx', 154624, '2026-11-28']],
  '[테스트주식회사] 이슈 및 리스크 관리대장': [['이슈리스크_관리대장.xlsx', 40960, '2026-11-26']],
  '[테스트주식회사] 회의록 2026-07-28 변경요청 CR-003 검토': [['CR-003_변경요청서.docx', 58368, '2026-07-28']],
};

const MEDIA_TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  png: 'image/png',
};

pages.forEach(p => {
  p.attachments = (ATTACHMENTS[p.title] || []).map(([title, fileSize, created], i) => ({
    id: `att${p.id}${i + 1}`,
    title,
    fileSize,
    created,
    mediaType: MEDIA_TYPES[title.split('.').pop()] || 'application/octet-stream',
  }));
});

module.exports = { SPACES, pages, BASE_DATE };
