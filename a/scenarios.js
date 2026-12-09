// 템플릿 센터(새 화면). 세금·건강보험료는 모두 Go WASM 엔진(ifoThSummary)이 계산한다. 이 파일은 목록·복사·저장·비교 화면만 맡는다.
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function won(v) {
  v = Math.round(Number(v) || 0);
  const neg = v < 0; v = Math.abs(v);
  const eok = Math.floor(v / 1e8), m = Math.round((v % 1e8) / 1e4);
  let s;
  if (eok && m) s = `${eok.toLocaleString('ko-KR')}억 ${m.toLocaleString('ko-KR')}만 원`;
  else if (eok) s = `${eok.toLocaleString('ko-KR')}억 원`;
  else if (m) s = `${m.toLocaleString('ko-KR')}만 원`;
  else s = v ? `${v.toLocaleString('ko-KR')}원` : '0원';
  return (neg ? '-' : '') + s;
}
const fx = p => p.toFixed(Math.abs(p) < 1 && p !== 0 ? 2 : 1);
const pt = (v, base) => (base > 0 ? ` (${fx(v / base * 100)}%)` : '');
const KEYS = { my: 'ifonlyi.scn.my.v1', fav: 'ifonlyi.scn.fav.v1', cmp: 'ifonlyi.scn.cmp.v1', tpl: 'ifonlyi.scn.tpl.v1' };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(KEYS[k]) || '[]'); } catch (e) { return []; } },
  set(k, v) { try { localStorage.setItem(KEYS[k], JSON.stringify(v)); return true; } catch (e) { status('이 브라우저에 저장하지 못했습니다(저장 공간 차단/부족).', true); return false; } },
};
const HT = { employee: '직장가입자', regional: '지역가입자', dependent: '피부양자', none: '건보 제외' };
const status = (t, bad) => { const e = $('status'); e.textContent = t || ''; e.className = 'status' + (bad ? ' sc-bad' : ''); };
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c && c.raw ? c.raw : esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
// 로그인 없이 "내가 공개한 것"을 구분하는 이 브라우저 전용 식별값(사용자가 입력하지 않는다).
function ownerId() { try { let v = localStorage.getItem('ifonlyi.owner.v1'); if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('ifonlyi.owner.v1', v); } return v; } catch (e) { return 'x'.repeat(8) + Date.now().toString(16).padStart(16, '0'); } }
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toISOString().slice(0, 10);

let wasmReady = false, rules = null, tab = 'lib', lib = [], pages = [], cur = 0;
async function initWasm() {
  if (!window.Go) throw Error('Go WASM 런타임을 불러오지 못했습니다.');
  const go = new Go();
  const res = await fetch('/a/taxengine_th.wasm', { cache: 'no-store' });
  if (!res.ok) throw Error('WASM 계산엔진 파일을 불러오지 못했습니다.');
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject);
  go.run(instance);
  for (let i = 0; i < 100 && !window.ifoThSummary; i++) await new Promise(r => setTimeout(r, 25));
  if (!window.ifoThSummary) throw Error('WASM 계산엔진 초기화 시간 초과');
  wasmReady = true; $('engineBadge').textContent = 'Go WASM 계산엔진 준비됨';
}
const validRules = b => b && b.values && Object.keys(b.values).length && b.tax_rule_version && b.health_rule_version && Object.values(b.values).every(v => Number.isFinite(Number(v)));
async function fetchRules(y) {
  const res = await fetch(`/api/v1/public/taxcalc/rules?year=${y}`, { credentials: 'same-origin', cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error((typeof data.error === 'string' && data.error) || `기준표 조회 실패 (${res.status})`);
  if (!validRules(data)) throw Error('계산 기준표가 없거나 유효하지 않습니다.');
  return data;
}
async function loadRules() {
  if (rules) return rules;
  const year = new Date().getFullYear(), tried = [];
  for (let y = year; y >= Math.max(2024, year - 3); y--) {
    try { rules = await fetchRules(y); rules.usedYear = y; $('ruleBadge').textContent = `${rules.tax_rule_version} · ${rules.health_rule_version} (${y}년)`; return rules; }
    catch (e) { tried.push(`${y}년: ${e.message}`); }
  }
  throw Error('세금 기준표 조회 실패 — ' + tried.join(' / '));
}
const rulesIn = () => ({ values: rules.values, tax_rule_version: rules.tax_rule_version, health_rule_version: rules.health_rule_version });
const withYear = sc => { const c = JSON.parse(JSON.stringify(sc)); c.profile = c.profile || {}; c.profile.taxYear = rules.usedYear; return c; };
function summarize(list) {
  if (!wasmReady || !rules) throw Error('계산엔진 또는 기준표가 준비되지 않았습니다.');
  const out = JSON.parse(window.ifoThSummary(JSON.stringify({ scenarios: list.map(withYear), rules: rulesIn() })));
  if (out.error) throw Error(out.error + (out.missingRules ? ` · 누락 기준: ${out.missingRules.join(', ')}` : ''));
  return out.summaries;
}

// ---------- 템플릿 분석(입력 구조에서 결정적으로 도출)
const items = sc => (sc && sc.items) || [];
const prin = it => Number(it.principal || it.amount || 0);
const assets = sc => items(sc).reduce((s, it) => s + prin(it), 0);
function types(sc) {
  const t = [], its = items(sc), pr = sc.profile || {};
  if (Number(pr.age) >= 55) t.push('은퇴');
  if (its.some(i => /etf/i.test(i.category || ''))) t.push('ETF 세후 수익');
  if (its.some(i => /interest|dividend|distribution/i.test(i.category || ''))) t.push('금융소득');
  if (pr.healthType === 'regional' || pr.healthType === 'dependent') t.push('건강보험료');
  if (its.some(i => i.account === 'isa' || i.account === 'pension')) t.push('세금 최적화');
  return t.length ? t : ['금융소득'];
}
const sizeBand = a => (a < 1e8 ? '1억 미만' : a < 5e8 ? '1억~5억' : a < 10e8 ? '5억~10억' : '10억 이상');
const ageBand = a => (a < 40 ? '30대 이하' : a < 50 ? '40대' : a < 60 ? '50대' : a < 70 ? '60대' : '70대 이상');
const catName = c => ({ kr_equity_etf_gain: '국내 주식형 ETF', kr_other_etf_gain: '국내 기타 ETF', us_etf_gain: '미국 ETF', bank_interest: '예금 이자', kr_dividend: '국내 배당', kr_distribution: 'ETF 분배금' }[c] || c || '기타');
const acctName = a => ({ general: '일반계좌', isa: 'ISA', pension: '연금계좌' }[a] || '일반계좌');
function conditions(sc) {
  const pr = sc.profile || {};
  const its = items(sc).slice(0, 4).map(i => `${i.label || catName(i.category)} ${won(prin(i))}${i.annualReturnRate ? ` · 연 ${(i.annualReturnRate * 100).toFixed(1)}%` : ''}${i.investmentYears ? ` · ${i.investmentYears}년` : ''}`);
  return [`${pr.age || '-'}세`, HT[pr.healthType] || '-', acctName((items(sc)[0] || {}).account)].concat(its).join(' / ');
}

// ---------- 목록 데이터
async function loadLibrary() {
  $('libList').innerHTML = '<p class="muted-small">불러오는 중…</p>';
  const res = await fetch('/api/v1/public/taxcalc/templates', { credentials: 'same-origin', cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error((typeof data.error === 'string' && data.error) || `공개 템플릿 목록 조회 실패 (${res.status})`);
  const rows = Array.isArray(data) ? data : data.templates || data.items || [];
  const full = await Promise.all(rows.slice(0, 40).map(async r => {
    try {
      const d = await (await fetch(`/api/v1/public/taxcalc/templates/${r.id}`, { credentials: 'same-origin', cache: 'no-store' })).json();
      return d && d.scenario ? { id: 'lib:' + r.id, title: r.name, desc: r.description || '', date: String(r.created_at || '').slice(0, 10), scenario: d.scenario, src: 'lib' } : null;
    } catch (e) { return null; }
  }));
  lib = full.filter(Boolean);
  try { const sm = lib.length ? summarize(lib.map(x => x.scenario)) : []; lib.forEach((x, i) => { x.sum = sm[i]; }); } catch (e) { status(e.message, true); }
}
const myList = () => store.get('my').map(x => Object.assign({ src: 'my', title: x.name, date: x.createdAt, desc: x.note || '' }, x, { id: 'my:' + x.id, rid: x.id }));
const findAny = id => lib.find(x => x.id === id) || myList().find(x => x.id === id);

// ---------- 화면
const VIEW = (() => { const v = new URLSearchParams(location.search).get('v'); return v === 'my' || v === 'cmp' || v === 'new' ? v : 'lib'; })();
const TITLES = { new: ['템플릿 입력', '원본과 값을 드롭다운으로 고르고 계산한 뒤 저장하면 “내 템플릿” 목록에 들어갑니다.'], lib: ['템플릿 도서관', '공개된 템플릿을 내 조건으로 복사해 다시 계산하고 저장합니다.'], my: ['내 템플릿', '저장한 템플릿을 수정·복사·삭제·공개 설정하고 비교 목록에 담습니다.'], cmp: ['템플릿 비교', '담은 템플릿 2개 이상을 표와 그래프로 비교합니다.'] };
function setView() {
  $('pageTitle').textContent = TITLES[VIEW][0]; $('pageDesc').textContent = TITLES[VIEW][1];
  $('s-lib').hidden = VIEW !== 'lib'; $('s-my').hidden = VIEW !== 'my'; $('s-cmp').hidden = VIEW !== 'cmp'; $('editor').hidden = VIEW !== 'new';
}
function summaryLine(s) { return s ? `최종 가용 ${won(s.final)} · 세금 ${won(s.tax)}${pt(s.tax, s.invest)}` : '계산 실패'; }
function btn(a, id, label, cls) { return `<button class="${cls || 'secondary'}" data-a="${a}" data-id="${esc(id)}">${label}</button>`; }
const gridApis = {};
// 리스트는 AG Grid로만 표시한다(정렬·필터·열 크기 조절).
function showGrid(id, cols, rows, emptyMsg) {
  const el = $(id);
  if (!rows.length) { el.innerHTML = `<p class="muted-small">${emptyMsg}</p>`; gridApis[id] = null; return; }
  if (!(window.agGrid && agGrid.createGrid)) { el.innerHTML = '<p class="muted-small sc-bad">AG Grid를 불러오지 못했습니다. 페이지를 새로 고친 뒤 다시 시도하고 Ctrl+F5로 새로고침하세요.</p>'; return; }
  el.innerHTML = ''; const box = document.createElement('div'); box.className = 'ag-theme-quartz'; box.style.width = '100%'; el.appendChild(box);
  const columnDefs = cols.map(c => c.act ? { headerName: c.headerName, field: c.field, sortable: false, filter: false, minWidth: c.minWidth || 260, flex: 2, cellRenderer: p => { const d = document.createElement('div'); d.className = 'sc-acts'; d.innerHTML = p.value; return d; } }
    : { headerName: c.headerName, field: c.field, minWidth: c.minWidth || 90, flex: c.flex || 1 });
  gridApis[id] = agGrid.createGrid(box, { columnDefs, rowData: rows, domLayout: 'autoHeight', defaultColDef: { sortable: true, filter: true, resizable: true, wrapText: true, autoHeight: true } });
}
function renderLib() {
  const fav = store.get('fav');
  const cols = [{ headerName: '제목', field: 't', flex: 2 }, { headerName: '작성자', field: 'a', minWidth: 70 }, { headerName: '작성일', field: 'd', minWidth: 100 }, { headerName: '유형', field: 'y', flex: 2 }, { headerName: '투자금액', field: 'i' }, { headerName: '주요 조건', field: 'c', flex: 3 }, { headerName: '결과 요약', field: 'r', flex: 3 }, { headerName: '조회수', field: 'v', minWidth: 70 }, { headerName: '', field: 'b', act: true }];
  showGrid('libList', cols, lib.map(x => ({ t: x.title, a: '-', d: x.date || '-', y: types(x.scenario).join(', '), i: won(assets(x.scenario)), c: conditions(x.scenario), r: summaryLine(x.sum), v: '-', b: `${btn('detail', x.id, '상세', 'secondary')}${btn('copy', x.id, '복사하기', '')}${btn('cmpadd', x.id, '비교 목록에 추가')}${btn('fav', x.id, fav.includes(x.id) ? '관심 해제' : '관심 등록')}` })), '공개된 템플릿이 아직 없습니다. “템플릿 입력” 메뉴에서 기본 입력 구조로 시작해 저장하세요.');
}
function renderMy() {
  const cols = [{ headerName: '제목', field: 't', flex: 2 }, { headerName: '작성일', field: 'd', minWidth: 100 }, { headerName: '원본', field: 'o', flex: 2 }, { headerName: '투자금액', field: 'i' }, { headerName: '결과 요약', field: 'r', flex: 3 }, { headerName: '공개', field: 'p' }, { headerName: '', field: 'b', act: true, minWidth: 420 }];
  showGrid('myList', cols, myList().map(x => ({ t: x.title, d: x.date || '-', o: x.originName ? `${x.originName} (ID ${x.originId})` : '-', i: won(assets(x.scenario)), r: summaryLine(x.sum), p: x.published ? `공개됨(서버 ID ${x.published})` : '비공개', b: `${btn('detail', x.id, '상세')}${btn('edit', x.id, '수정')}${btn('dup', x.id, '복사')}${btn('cmpadd', x.id, '비교')}${btn('del', x.id, '삭제')}${btn('pub', x.id, '공개 설정')}${btn('unpub', x.id, '비공개 설정')}` })), '저장한 템플릿이 없습니다. “템플릿 입력” 메뉴에서 만들어 저장하세요.');
}
function renderCmp() {
  const ids = store.get('cmp').filter(findAny);
  showGrid('cmpList', [{ headerName: '담은 템플릿', field: 't', flex: 3 }, { headerName: '', field: 'b', act: true, minWidth: 120 }], ids.map(id => ({ t: findAny(id).title, b: btn('cmpdel', id, '빼기') })), '비교 목록이 비어 있습니다. 도서관·내 템플릿에서 “비교 목록에 추가”를 누르세요.');
}
function render() { if (VIEW === 'new') renderSrc(); if (VIEW === 'lib') renderLib(); else if (VIEW === 'my') renderMy(); else if (VIEW === 'cmp') renderCmp(); }

// ---------- 팝업(◀ ▶ ✕ CSV 인쇄만)
function openModal(p, i) { pages = p; cur = i || 0; $('modal').hidden = false; showPage(); }
function showPage() {
  const p = pages[cur]; $('mTitle').textContent = p.title; $('mBody').innerHTML = p.html; $('mPos').textContent = `${cur + 1} / ${pages.length}`;
  $('prev').disabled = cur === 0; $('next').disabled = cur === pages.length - 1; $('mBody').scrollTop = 0;
  if (p.after) p.after();
}
$('prev').onclick = () => { if (cur > 0) { cur--; showPage(); } };
$('next').onclick = () => { if (cur < pages.length - 1) { cur++; showPage(); } };
$('mClose').onclick = () => { $('modal').hidden = true; };
document.addEventListener('keydown', e => { if ($('modal').hidden) return; if (e.key === 'Escape') $('mClose').click(); if (e.key === 'ArrowLeft') $('prev').click(); if (e.key === 'ArrowRight') $('next').click(); });
$('dlCsv').onclick = () => {
  const p = pages[cur]; if (!p || !p.csv) return;
  const csv = '﻿' + p.csv.rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = p.csv.name + '.csv'; document.body.appendChild(a); a.click(); a.remove();
};
$('print').onclick = () => window.print();

function detailPages(x) {
  const sc = x.scenario, s = x.sum || summarize([sc])[0], pr = sc.profile || {};
  const inRows = [['템플릿', x.title], ['유형', types(sc).join(', ')], ['나이 / 건강보험', `${pr.age || '-'}세 / ${HT[pr.healthType] || '-'}`], ['근로소득(연)', won(pr.annualWage)], ['공적연금(연)', won(pr.publicPensionGross)], ['임대소득(연)', won(pr.rentalIncome)], ['재산 과세표준', won(pr.propertyTaxBase)]]
    .concat(items(sc).map(i => [`투자 항목 · ${i.label || catName(i.category)}`, `${acctName(i.account)} · ${catName(i.category)} · 원금 ${won(prin(i))}${i.investmentYears ? ` · ${i.investmentYears}년` : ''}${i.annualReturnRate ? ` · 연 ${(i.annualReturnRate * 100).toFixed(1)}%` : ''}${i.annualDistribution ? ` · 연 분배 ${won(i.annualDistribution)}` : ''}`]));
  const res = [['투자금액', won(s.invest)], ['투자기간', s.years ? s.years + '년' : '-'], ['총수익', won(s.grossProfit)], ['세금', won(s.tax) + pt(s.tax, Math.max(s.grossProfit, 0) || s.invest)], ['건강보험료', won(s.health) + pt(s.health, s.invest)], ['수수료', s.feeKnown ? won(s.fee) : '확인 필요(엔진에 수수료 항목 없음)'], ['최종 가용금액', won(s.final)]];
  const tax = (s.rows || []).filter(r => r.tax).map(r => [r.label, won(r.tax)]);
  const health = [['건강보험료 합계(연)', won(s.healthTotal)], ['투자로 늘어난 건강보험료', won(s.health)], ['건강보험 유형', HT[s.healthType] || '-']];
  const prem = ['계산 기준: ' + (s.basis === 'projection' ? '투자 기간 전체 예상 합산' : '1년 기준'), `기준표: ${rules.tax_rule_version} · ${rules.health_rule_version} (${rules.usedYear}년)`].concat(s.explanations || [], s.warnings || []);
  const note = x.desc || '작성자 설명이 없습니다.';
  const sec = (t, html) => `<h3>${t}</h3>${html}`;
  const html = sec('입력 조건', table(['항목', '내용'], inRows)) + sec('계산 결과', table(['항목', '결과'], res) + '<p class="muted-small">세금·건강보험료는 추정치입니다.</p>')
    + sec('세금 내역', tax.length ? table(['항목', '세금'], tax) : '<p>세금 항목이 없습니다.</p>') + sec('건강보험료 내역', table(['항목', '결과'], health))
    + sec('계산 전제', `<ul class="warnings">${prem.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`) + sec('작성자의 설명', `<p>${esc(note)}</p><p class="muted-small">작성자·조회수는 서버가 아직 제공하지 않아 표시하지 않습니다.</p>`);
  const csv = [['구분', '항목', '내용']].concat(inRows.map(r => ['입력 조건', r[0], r[1]]), res.map(r => ['계산 결과', r[0], r[1]]), tax.map(r => ['세금 내역', r[0], r[1]]), health.map(r => ['건강보험료 내역', r[0], r[1]]), prem.map(t => ['계산 전제', '', t]), [['작성자의 설명', '', note]]);
  return [{ title: x.title, html, csv: { name: 'template_detail', rows: csv } }];
}
// ---------- 편집기(원본 선택 → 값 선택 → 다시 계산 → 저장하기)
const BLANK = () => ({ title: '기본 입력 구조', scenario: { mode: 'personal', items: [{ mode: 'personal', category: 'kr_equity_etf_gain', account: 'general', label: 'ETF', principal: 100000000, investmentYears: 10, annualReturnRate: 0.05, taxable: -1 }], profile: { mode: 'personal', age: 55, healthType: 'regional', basicDeductionCount: 1, pensionTaxChoice: 'low' } } });
const sel = (id, opts, val) => { $(id).innerHTML = opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); $(id).value = String(val); if ($(id).value !== String(val)) { $(id).insertAdjacentHTML('afterbegin', `<option value="${val}">${val} (현재)</option>`); $(id).value = String(val); } };
let ed = { mode: 'new', base: null, targetId: null };
function srcOf(v) { return v === 'blank' ? BLANK() : findAny(v); }
function renderSrc(keep) {
  const cur0 = keep || $('ed_src').value || 'blank';
  $('ed_src').innerHTML = ['<option value="blank">기본 입력 구조</option>'].concat(myList().map(x => `<option value="${esc(x.id)}">내 템플릿 · ${esc(x.title)}</option>`), lib.map(x => `<option value="${esc(x.id)}">공개 · ${esc(x.title)}</option>`)).join('');
  $('ed_src').value = cur0; if ($('ed_src').value !== cur0) $('ed_src').value = 'blank';
}
function fillFrom(v) {
  const b = srcOf(v), pr = (b.scenario.profile = b.scenario.profile || {});
  ed.base = b;
  const inv = Math.round(assets(b.scenario) / 10000);
  sel('ed_invest', [[inv, `${won(inv * 10000)} (현재)`]].concat([1000, 3000, 5000, 7000, 10000, 20000, 30000, 50000, 70000, 100000, 150000, 200000].filter(x => x !== inv).map(x => [x, won(x * 10000)])), inv);
  sel('ed_age', Array.from({ length: 56 }, (_, i) => [30 + i, `${30 + i}세`]), Number(pr.age) || 55);
  sel('ed_type', Object.entries(HT), pr.healthType || 'none');
  sel('ed_wage', [0, 1000, 2000, 3000, 4000, 5000, 7000, 10000].map(x => [x, x ? won(x * 10000) : '0원']), Math.round((pr.annualWage || 0) / 10000));
}
function startFrom(v, mode, targetId) {
  ed = { mode: mode || 'new', base: null, targetId: targetId || null };
  renderSrc(v); fillFrom(v);
  $('edTitle').textContent = ed.mode === 'edit' ? `수정 · ${ed.base.title}` : '내 조건으로 템플릿 만들기';
  $('edTag').textContent = ed.mode === 'edit' ? '저장하기를 누르면 이 템플릿을 덮어씁니다' : '원본은 바뀌지 않고 새 템플릿으로 저장됩니다';
  
}
$('ed_src').onchange = () => { ed.mode = 'new'; ed.targetId = null; fillFrom($('ed_src').value); $('edTitle').textContent = '내 조건으로 템플릿 만들기'; $('edTag').textContent = '원본은 바뀌지 않고 새 템플릿으로 저장됩니다'; };
function applyEditor() {
  const sc = JSON.parse(JSON.stringify(ed.base.scenario)), cur0 = assets(sc), target = Number($('ed_invest').value) * 10000;
  if (cur0 > 0 && target > 0 && Math.abs(target - cur0) > 1) {
    const k = target / cur0;
    items(sc).forEach(i => { ['principal', 'amount', 'annualDistribution'].forEach(f => { if (i[f]) i[f] = Math.round(i[f] * k); }); });
  }
  const pr = sc.profile = sc.profile || {}; pr.age = Number($('ed_age').value); pr.healthType = $('ed_type').value; pr.annualWage = Number($('ed_wage').value) * 10000;
  return sc;
}
$('edCalc').onclick = () => {
  try {
    const sc = applyEditor(), s = summarize([sc])[0];
    openModal(detailPages({ title: ed.base.title, scenario: sc, sum: s, desc: ed.base.desc || '' }), 0); status('다시 계산했습니다(추정치).');
  } catch (e) { status(e.message, true); }
};
$('edSave').onclick = () => {
  try {
    const sc = applyEditor(), s = summarize([sc])[0], l = store.get('my');
    if (ed.mode === 'edit') { const t = l.find(z => z.id === ed.targetId); if (!t) throw Error('수정할 템플릿을 찾지 못했습니다.'); t.scenario = sc; t.sum = s; t.updatedAt = today(); if (!store.set('my', l)) return; status('수정한 내용을 저장했습니다.'); }
    else {
      const b = ed.base, isLib = String($('ed_src').value).startsWith('lib:');
      const rec = { id: uid('s'), name: $('ed_src').value === 'blank' ? `내 템플릿 ${l.length + 1}` : `${b.title} (내 조건)`, createdAt: today(), scenario: sc, sum: s, note: '', published: 0 };
      if (isLib) { rec.originId = $('ed_src').value; rec.originName = b.title; }
      l.push(rec); if (!store.set('my', l)) return; status('내 템플릿에 저장했습니다. “내 템플릿” 메뉴에서 관리할 수 있습니다.');
    }
    render();
  } catch (e) { status(e.message, true); }
};
$('edNew').onclick = () => startFrom('blank', 'new');

// ---------- 비교
function compare() {
  const ids = store.get('cmp').filter(findAny);
  if (ids.length < 2) { status('비교하려면 템플릿을 2개 이상 담아 주세요.', true); return; }
  const xs = ids.map(findAny), sums = summarize(xs.map(x => x.scenario));
  const head = ['항목'].concat(xs.map(x => x.title), ['차이(마지막−처음)']);
  const fields = [['투자금액', s => s.invest, 1], ['투자기간(년)', s => s.years, 0], ['총수익', s => s.grossProfit, 1], ['세금', s => s.tax, 1], ['건강보험료(연 합계)', s => s.healthTotal, 1], ['수수료', s => (s.feeKnown ? s.fee : null), 1], ['최종 가용금액', s => s.final, 1]];
  const rows = fields.map(([n, f, m]) => {
    const vals = sums.map(f), nums = vals.filter(v => v != null), differ = nums.length > 1 && Math.max(...nums) !== Math.min(...nums);
    const d = vals[0] != null && vals[vals.length - 1] != null ? vals[vals.length - 1] - vals[0] : null;
    const dtxt = d == null ? '확인 필요' : d === 0 ? '같음' : (d > 0 ? '+' : '') + (m ? won(d) : d + '년');
    return [{ raw: `<span class="${differ ? 'sc-diff' : ''}">${esc(n)}${differ ? ' ▲' : ''}</span>` }].concat(vals.map(v => (v == null ? '확인 필요' : m ? won(v) : v + '년')), [dtxt]);
  });
  const csvRows = [head].concat(rows.map(r => r.map(c => (c && c.raw ? String(c.raw).replace(/<[^>]+>/g, '') : c))));
  const nm = xs.map(x => x.title);
  const dataCost = nm.map((n, i) => ({ name: n, tax: Math.round(sums[i].tax / 1e4), health: Math.round(sums[i].healthTotal / 1e4) }));
  const dataAmt = nm.map((n, i) => ({ name: n, invest: Math.round(sums[i].invest / 1e4), profit: Math.round(sums[i].grossProfit / 1e4), final: Math.round(sums[i].final / 1e4) }));
  const html = table(head, rows) + '<h3>세금·건강보험료 (만 원)</h3><div class="sc-chart" id="popChart1"></div><h3>투자금액·총수익·최종 가용금액 (만 원)</h3><div class="sc-chart" id="popChart2"></div><p class="muted-small">▲ 표시 항목은 템플릿 사이에 값이 다른 항목입니다. 수수료는 엔진에 없어 확인 필요로 표시합니다. 세금·건강보험료는 추정치입니다.</p>';
  openModal([{ title: '템플릿 비교', html, csv: { name: 'template_compare', rows: csvRows }, after() {
    const mkc = (id, data, series) => { const el = $(id); if (!el) return; if (!(window.agCharts && agCharts.AgCharts)) { el.textContent = '그래프 라이브러리(AG Charts)를 불러오지 못했습니다.'; return; }
      agCharts.AgCharts.create({ container: el, data, series: series.map(([k, n]) => ({ type: 'bar', xKey: 'name', yKey: k, yName: n })), axes: [{ type: 'category', position: 'bottom' }, { type: 'number', position: 'left', title: { text: '만 원' } }] }); };
    mkc('popChart1', dataCost, [['tax', '세금'], ['health', '건강보험료']]);
    mkc('popChart2', dataAmt, [['invest', '투자금액'], ['profit', '총수익'], ['final', '최종 가용금액']]);
  } }]);
}

// ---------- 동작 위임
document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id, x = findAny(id);
  try {
    if (a === 'detail') { if (!x.sum) x.sum = summarize([x.scenario])[0]; openModal(detailPages(x), 0); }
    else if (a === 'copy') { location.href = '/local/scenarios?v=new&src=' + encodeURIComponent(id); }
    else if (a === 'dup') { const l = store.get('my'), o = l.find(z => z.id === x.rid); l.push(Object.assign({}, JSON.parse(JSON.stringify(o)), { id: uid('s'), name: o.name + ' (복사)', createdAt: today(), published: 0 })); store.set('my', l); status('내 템플릿을 복사했습니다.'); render(); }
    else if (a === 'edit') { location.href = '/local/scenarios?v=new&edit=' + encodeURIComponent(id); }
    else if (a === 'del') { if (!confirm('이 템플릿을 삭제할까요? (이 브라우저에서만 삭제됩니다)')) return; store.set('my', store.get('my').filter(z => z.id !== x.rid)); store.set('cmp', store.get('cmp').filter(z => z !== id)); render(); }
    else if (a === 'cmpadd') { const c = store.get('cmp'); if (!c.includes(id)) c.push(id); store.set('cmp', c); status(`비교 목록에 담았습니다(${c.length}개). “템플릿 비교” 메뉴에서 비교하세요.`); }
    else if (a === 'cmpdel') { store.set('cmp', store.get('cmp').filter(z => z !== id)); renderCmp(); }
    else if (a === 'fav') { let f = store.get('fav'); f = f.includes(id) ? f.filter(z => z !== id) : f.concat(id); store.set('fav', f); renderLib(); }
    else if (a === 'pub') {
      const pw = ownerId();
      const res = await fetch('/api/v1/public/taxcalc/templates', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: x.title.slice(0, 60), description: (x.desc || '').slice(0, 200), scenario: x.scenario, owner: pw }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw Error((typeof d.error === 'string' && d.error) || `공개 실패 (${res.status})`);
      const l = store.get('my'), o = l.find(z => z.id === x.rid); o.published = d.id; store.set('my', l); status('공개했습니다. “템플릿 도서관”에 표시됩니다.'); renderMy();
    }
    else if (a === 'unpub') {
      if (!x.published) { status('이 템플릿은 이미 비공개입니다.'); return; }
      const pw = ownerId();
      const res = await fetch('/api/v1/public/taxcalc/templates/' + x.published, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner: pw }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404) throw Error((typeof d.error === 'string' && d.error) || `비공개 설정 실패 (${res.status})`);
      const l = store.get('my'), o = l.find(z => z.id === x.rid); o.published = 0; store.set('my', l); status('비공개로 되돌렸습니다. 도서관에서 사라집니다.'); renderMy();
    }
  } catch (err) { status(err.message, true); }
});
$('cmpRun').onclick = () => { try { compare(); } catch (e) { status(e.message, true); } };
$('cmpClear').onclick = () => { store.set('cmp', []); renderCmp(); };

(async () => {
  setView();
  try {
    status('준비 중…');
    await initWasm(); await loadRules(); await loadLibrary();
    status(''); render();
    const q = new URLSearchParams(location.search), qe = q.get('edit'), qs = q.get('src');
    if (VIEW === 'new') { const t = qe ? findAny(qe) : null; if (t) startFrom(qe, 'edit', t.rid); else if (qs && findAny(qs)) startFrom(qs, 'new'); else fillFrom('blank'); }
  } catch (e) { status(e.message, true); $('libList').innerHTML = ''; render(); if (VIEW === 'new') { try { fillFrom('blank'); } catch (_) { } } }
})();
