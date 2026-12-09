window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
// 만약에... 은퇴 후 생활비 계획 (새 화면). 모든 계산은 Go WASM 엔진(ifoPlanCalculate)이 하고, 이 파일은 입력·표시·저장만 맡는다.
'use strict';
const $ = id => document.getElementById(id);
const val = id => Number($(id).value) || 0;
const man = v => Math.round(Number(v) || 0) * 10000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function won(v) {
  v = Math.round(Number(v) || 0);
  const neg = v < 0; v = Math.abs(v);
  const eok = Math.floor(v / 1e8), m = Math.round((v % 1e8) / 1e4);
  let s;
  if (window.I18N && I18N.lang !== 'ko') {
    if (I18N.lang === 'ja') s = (eok ? eok.toLocaleString('ja-JP') + '億' : '') + ((m || !eok) ? m.toLocaleString('ja-JP') + '万' : '') + 'ウォン';
    else s = I18N.fmt.won(v);
    return (neg ? '-' : '') + s;
  }
  if (eok && m) s = `${__T('plan.k001', '{p0}억 {p1}만 원', {p0: (eok.toLocaleString('ko-KR')), p1: (m.toLocaleString('ko-KR'))})}`;
  else if (eok) s = `${__T('plan.k002', '{p0}억 원', {p0: (eok.toLocaleString('ko-KR'))})}`;
  else s = `${__T('plan.k003', '{p0}만 원', {p0: (m.toLocaleString('ko-KR'))})}`;
  return (neg ? '-' : '') + s;
}
const SAVE_KEY = 'ifonlyi.plan.scenarios.v1';
const FIELDS = ['age', 'retireAge', 'asset', 'expense', 'property', 'pubPension', 'privPension', 'otherInc', 'houseValue', 'youngAge', 'rate', 'infl', 'drawMode', 'health', 'indexed', 'horizon', 'taxYear'];
let wasmReady = false, rules = null, slotA = null, slotB = null;

const store = {
  read() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '[]'); } catch (e) { return []; } },
  write(list) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(list.slice(0, 50))); return true; } catch (e) { return false; } },
};
const status = (t, bad) => { ['status', 'mStatus'].forEach(id => { if (!$(id)) return; $(id).textContent = t || ''; $(id).className = 'status' + (bad ? ' plan-bad' : ''); }); };

async function initWasm() {
  if (!window.Go) throw Error((__T('plan.k004', 'Go WASM 런타임을 불러오지 못했습니다.')));
  const go = new Go();
  const res = await fetch('taxengine_plan.wasm', { cache: 'no-store' });
  if (!res.ok) throw Error((__T('plan.k005', 'WASM 계산엔진 파일을 불러오지 못했습니다.')));
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject);
  go.run(instance);
  for (let i = 0; i < 100 && !window.ifoPlanCalculate; i++) await new Promise(r => setTimeout(r, 25));
  if (!window.ifoPlanCalculate) throw Error((__T('plan.k006', 'WASM 계산엔진 초기화 시간 초과')));
  wasmReady = true;
  $('engineBadge').textContent = (__T('plan.k007', 'Go WASM 계산엔진 준비됨'));
}
const validRules = b => b && b.values && Object.keys(b.values).length && b.tax_rule_version && b.health_rule_version && Object.values(b.values).every(v => Number.isFinite(Number(v)));
async function fetchRules(y) {
  const res = await fetch(`/api/v1/public/taxcalc/rules?year=${y}`, { credentials: 'same-origin', cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error((typeof data.error === 'string' && data.error) || `${__T('plan.k008', '기준표 조회 실패 ({p0})', {p0: (res.status)})}`);
  if (!validRules(data)) throw Error((__T('plan.k009', '계산 기준표가 없거나 유효하지 않습니다.')));
  return data;
}
// 요청한 연도의 기준표가 없으면 이전 연도(최대 3년 전)로 대체하고, 어떤 연도를 썼는지 화면에 알린다.
async function loadRules(year) {
  if (rules && rules.loadedYear === year) return rules;
  const tried = [];
  for (let y = year; y >= Math.max(2024, year - 3); y--) {
    try {
      const d = await fetchRules(y);
      rules = d; rules.loadedYear = year; rules.usedYear = y;
      $('ruleBadge').textContent = `${d.tax_rule_version} · ${d.health_rule_version}` + (y !== year ? ` ${__T('plan.k010', '({p0}년 기준표 사용)', {p0: (y)})}` : '');
      return rules;
    } catch (e) { tried.push(`${__T('plan.k011', '{p0}년: {p1}', {p0: (y), p1: (e.message)})}`); }
  }
  throw Error((__T('plan.k012', '세금 기준표 조회 실패 —') + ' ') + tried.join(' / '));
}
const ruleNote = () => (rules && rules.usedYear && rules.usedYear !== rules.loadedYear ? `${__T('plan.k013', '※ {p0}년 기준표가 없어 {p1}년 기준표로 계산했습니다.', {p0: (rules.loadedYear), p1: (rules.usedYear)})}` : '');


const readInputs = () => Object.fromEntries(FIELDS.map(k => [k, $(k).value]));
const writeInputs = o => FIELDS.forEach(k => { if (!o || o[k] === undefined) return; if (k === 'property') setProperty(o[k]); else $(k).value = o[k]; });

// 재산 과세표준(만원). 목록에 없는 값(내 설정·아파트 검색·저장한 템플릿)도 그대로 고를 수 있게 항목을 만든다.
function setProperty(v) {
  const el = $('property'), n = Math.max(0, Math.round(Number(v) || 0));
  if (!Array.from(el.options).some(o => Number(o.value) === n)) {
    const o = new Option(won(n * 10000), String(n));
    el.add(o, Array.from(el.options).find(x => Number(x.value) > n) || null);
  }
  el.value = String(n);
}
// 내 설정(/settings)에 저장한 값이 있으면 불러온 값을 쓰고(고치는 곳은 내 설정), 없을 때만 여기서 고르거나 아파트 이름으로 찾는다.
function mountPropertySource(saved) {
  const el = $('property'), box = document.createElement('span');
  box.className = 'muted-small'; box.setAttribute('data-i18n-done', '1'); box.style.display = 'block';
  if (saved !== null) {
    el.disabled = true;
    box.innerHTML = `${__T('apt.fromSettings', '내 설정에서 불러온 값입니다.')} <a href="settings.html">${__T('apt.change', '내 설정에서 바꾸기')}</a>`;
  } else if (window.AptPicker) {
    box.innerHTML = `<button type="button" class="secondary">${__T('apt.find', '아파트 이름으로 찾기')}</button> <span aria-live="polite"></span>`;
    box.querySelector('button').addEventListener('click', e => {
      e.preventDefault();
      window.AptPicker.open(r => {
        setProperty(r.base / 10000); el.dispatchEvent(new Event('change', { bubbles: true }));
        box.querySelector('span').textContent = __T('apt.used', '{p0} 전용 {p1}㎡ 기준', { p0: r.name, p1: r.size });
      });
    });
  }
  el.closest('label').appendChild(box);
}

// 입력(만원) → 엔진 요청. over 로 생활비·수익률만 바꿔 같은 조건으로 여러 번 계산한다.
function buildRequest(inp, over) {
  const n = k => Number(inp[k]) || 0;
  const o = over || {};
  const asset = man(o.asset !== undefined ? o.asset : n('asset'));
  let accounts, mode = 'order';
  if (inp.drawMode === 'single') accounts = [{ type: 'general', name: (__T('plan.k014', '일반계좌')), balance: asset }];
  else {
    mode = inp.drawMode === 'prop' ? 'proportional' : 'order';
    const part = Math.floor(asset / 3);
    accounts = [{ type: 'general', name: (__T('plan.k014', '일반계좌')), balance: part }, { type: 'isa', name: 'ISA', balance: part }, { type: 'pension', name: (__T('plan.k015', '연금계좌')), balance: asset - 2 * part }];
  }
  return {
    scenario: { mode: 'personal', items: [], profile: { taxYear: n('taxYear'), mode: 'personal', age: n('age'), healthType: inp.health, basicDeductionCount: 1, pensionTaxChoice: 'low', propertyTaxBase: inp.health === 'regional' ? man(n('property')) : 0 } },
    plan: {
      startAge: o.retireAge !== undefined ? o.retireAge : n('retireAge'), monthlyExpense: man(o.expense !== undefined ? o.expense : n('expense')),
      monthlyPublicPension: man(n('pubPension')), monthlyPrivatePension: man(n('privPension')), monthlyOtherIncome: man(n('otherInc')),
      monthlyUntaxedIncome: window.HousePension.monthly(n('houseValue'), (n('youngAge') || n('age')) + (o.retireAge !== undefined ? o.retireAge : n('retireAge')) - n('age')),
      incomeIndexed: inp.indexed === '1', inflationRate: n('infl'), annualReturnRate: o.rate !== undefined ? o.rate : n('rate'),
      horizon: o.horizon !== undefined ? o.horizon : (Math.round(n('horizon')) || 40), taxableGainRatio: 0, healthTypeAfter: inp.health, drawMode: mode, accounts,
    },
  };
}
async function runEngine(inp, over) {
  if (!wasmReady) throw Error((__T('plan.k016', 'WASM 계산엔진이 준비되지 않았습니다.')));
  const r = await loadRules(Number(inp.taxYear) || 2026);
  await window.HousePension.ready;
  const req = buildRequest(inp, over);
  req.rules = { values: r.values, tax_rule_version: r.tax_rule_version, health_rule_version: r.health_rule_version };
  const out = JSON.parse(window.ifoPlanCalculate(JSON.stringify(req)));
  if (out.error) throw Error(out.error + (out.missingRules ? ` ${__T('plan.k017', '· 누락 기준: {p0}', {p0: (out.missingRules.join(', '))})}` : ''));
  return { living: out.living, req };
}

const lastYear = L => L.years[L.years.length - 1];
function depText(L) {
  if (!L.depleted) return `${__T('plan.k018', '소진 없음({p0}년 계산 기간 내)', {p0: (L.years.length)})}`;
  const mo = L.depletionAfterMonths, y = Math.floor(mo / 12), m = mo % 12;
  return `${__T('plan.k019', '{p0}세경 (은퇴 후 {p1}{p2}', {p0: (L.depletionAge), p1: (y ? y + (__T('plan.k020', '년') + ' ') : ''), p2: (m ? m + (__T('plan.k021', '개월')) : '')})}`.trim() + ')';
}
function periodText(L) {
  if (!L.depleted) return `${__T('plan.k022', '소진 없음({p0}년+)', {p0: (L.years.length)})}`;
  const mo = L.depletionAfterMonths, y = Math.floor(mo / 12), m = mo % 12;
  return `${y ? y + '년 ' : ''}${m ? m + '개월' : ''}`.trim();
}
const endBal = L => (L.depleted ? 0 : lastYear(L).endBalance);
const table = (head, rows, cls) => `<table class="${cls || ''}"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;


// 결과: 화면 아래에 바로 보여 준다. 페이지(은퇴 후 월급 / 생활비 변화 / 투자수익 변화 / A·B 비교)는 ◀ ▶ 로 넘겨 본다.
// 결과: 은퇴 후 월급 · 투자수익 변화 · 생활비 변화를 한 화면에 모아 보여 준다. 그래프는 TradingView Lightweight Charts.
let charts = [], lastCsv = [];
const pct = (v, base) => (base > 0 ? ` (${(v / base * 100).toFixed(1)}%)` : '');
const toMan = v => Math.round((Number(v) || 0) / 10000);
function fmtMan(v) { v = Number(v) || 0; const a = Math.abs(v); return a >= 10000 ? (v / 10000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, '') + (__T('plan.k023', '억')) : Math.round(v).toLocaleString('ko-KR') + (__T('plan.k024', '만')); }
const BAR_COL = ['#8fa8c8', '#8fbca3', '#dfbd72', '#d99989'], BAR_NAME = [(__T('plan.k025', '생활비')), (__T('plan.k026', '소득')), (__T('plan.k027', '세금')), (__T('plan.k028', '건보료'))], LINE_COL = '#6b5528';
// 같은 시점의 막대 4개(생활비·소득·세금·건보료)를 나란히 그리는 사용자 정의 시리즈
class GroupRenderer {
  constructor() { this._d = null; }
  update(d) { this._d = d; }
  draw(target, conv) {
    target.useBitmapCoordinateSpace(scope => {
      const d = this._d; if (!d || !d.bars || !d.visibleRange) return;
      const ctx = scope.context, hr = scope.horizontalPixelRatio, vr = scope.verticalPixelRatio;
      const gw = Math.max(8, d.barSpacing * 0.8) * hr, bw = gw / 4, y0 = conv(0); if (y0 === null) return;
      for (let k = d.visibleRange.from; k < d.visibleRange.to; k++) {
        const b = d.bars[k], v = b.originalData && b.originalData.v; if (!v) continue;
        const x0 = b.x * hr - gw / 2;
        v.forEach((val, i) => {
          const y = conv(val); if (y === null || !(val > 0)) return;
          const yt = y * vr, h = y0 * vr - yt; if (h < 1) return;
          ctx.fillStyle = BAR_COL[i]; ctx.beginPath(); ctx.roundRect(x0 + i * bw + 0.5 * hr, yt, Math.max(1, bw - hr), h, Math.min(3 * hr, bw / 2)); ctx.fill();
        });
      }
    });
  }
}
class GroupView {
  constructor() { this._r = new GroupRenderer(); }
  renderer() { return this._r; }
  update(d) { this._r.update(d); }
  priceValueBuilder(row) { const m = Math.max(0, ...(row.v || [0])); return [0, m, m]; }
  isWhitespace(row) { return !row.v; }
  defaultOptions() { return {}; }
}
function destroyCharts() { charts.forEach(c => { try { c.remove(); } catch (e) { } }); charts = []; }
const chartBox = (id, h) => `<div class="plan-chartwrap"><div class="plan-tv" id="${id}" style="height:${h || 340}px"></div><div class="plan-tip" id="${id}Tip" hidden></div></div>`;
const legendHtml = (barNames, lineName) => `<div class="plan-legend">${barNames.map((n, i) => `<span><i style="background:${BAR_COL[i]}"></i>${n}</span>`).join('')}<span><i class="ln" style="background:${LINE_COL}"></i>${lineName}</span></div>`;
// cats: 가로축 글자, line: 선(만원), bars: [[..],[..],[..],[..]] 막대(만원) — bars 가 없으면 선만 그린다.
function tvChart(id, cats, line, lineName, bars, barLabels, lo) {
  lo = lo || {};
  const box = $(id); if (!box) return;
  const LW = window.LightweightCharts;
  if (!LW) { box.innerHTML = ('<p class="muted-small">' + __T('plan.k029', '차트 라이브러리(TradingView Lightweight Charts)를 불러오지 못했습니다.') + '</p>'); return; }
  const T0 = 1700000000, times = cats.map((_, i) => T0 + i * 86400), lab = t => cats[Math.round((t - T0) / 86400)] || '';
  const cs = getComputedStyle(document.body);
  const chart = LW.createChart(box, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: cs.color || '#444', fontSize: 11, attributionLogo: false, panes: { separatorColor: 'rgba(120,105,80,.22)', separatorHoverColor: 'rgba(120,105,80,.22)', enableResize: false } },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(120,105,80,.14)' } },
    rightPriceScale: { borderVisible: false, minimumWidth: 58, scaleMargins: { top: 0.1, bottom: 0.08 } },
    timeScale: { borderVisible: false, tickMarkFormatter: t => lab(t) },
    localization: { timeFormatter: lab }, handleScroll: false, handleScale: false,
    crosshair: { vertLine: { labelVisible: false }, horzLine: { visible: false, labelVisible: false } },
  });
  charts.push(chart);
  const pf = { type: 'custom', formatter: fmtMan, minMove: 1 }, lpf = lo.fmt ? { type: 'custom', formatter: lo.fmt, minMove: 0.1 } : pf;
  const ls = bars
    ? chart.addSeries(LW.LineSeries, { color: LINE_COL, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: lpf }, 0)
    : chart.addSeries(LW.AreaSeries, { lineColor: LINE_COL, topColor: 'rgba(143,168,200,.45)', bottomColor: 'rgba(143,168,200,.04)', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, 0);
  const nSplit = lo.split || cats.length;
  ls.setData(times.slice(0, nSplit).map((t, i) => ({ time: t, value: line[i] })));
  if (lo.split) { // 앞쪽(생활비 변화)과 뒤쪽(투자수익 변화)을 서로 이어지지 않는 두 선으로 그린다
    const l2 = chart.addSeries(LW.LineSeries, { color: lo.col2, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: lpf }, 0);
    l2.setData(times.slice(nSplit).map((t, i) => ({ time: t, value: line[nSplit + i] })));
  }
  if (bars) {
    const bs = chart.addCustomSeries(new GroupView(), { priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, 1);
    bs.setData(times.map((t, i) => ({ time: t, v: bars.map(a => a[i]) })));
    const ps = chart.panes();
    if (ps.length > 1 && ps[0].setStretchFactor) { ps[0].setStretchFactor(1.15); ps[1].setStretchFactor(1); }
  }
  chart.timeScale().setVisibleLogicalRange({ from: -0.6, to: cats.length - 0.4 });
  const tip = $(id + 'Tip');
  chart.subscribeCrosshairMove(p => {
    if (!p.time || !p.point || p.point.x < 0) { tip.hidden = true; return; }
    const i = Math.round((p.time - T0) / 86400); if (i < 0 || i >= cats.length) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(cats[i])}</b><br>` + (bars ? bars.map((a, k) => `<span><i style="background:${BAR_COL[k]}"></i>${barLabels ? barLabels[k] : BAR_NAME[k]} ${fmtMan(a[i])}</span>`).join('<br>') + '<br>' : '') + `<span><i class="ln" style="background:${lo.split && i >= lo.split ? lo.col2 : LINE_COL}"></i>${esc(lineName)} ${lo.fmt ? lo.fmt(line[i]) : fmtMan(line[i])}</span>` + (lo.extra ? '<br>' + esc(lo.extra(i)) : '');
    tip.hidden = false; tip.style.left = Math.min(Math.max(4, p.point.x + 14), Math.max(4, box.clientWidth - 170)) + 'px'; tip.style.top = '8px';
  });
}

// 결과 요약 한 줄 (표는 그래프와 겹쳐 뺐고, 핵심 값만 남긴다)
const sumLine = rows => `<p class="plan-sum">${[0, 2, 4, 6, 7].map(i => `<span>${esc(rows[i][0])} <b>${esc(rows[i][1])}</b></span>`).join('')}</p>`;

// 은퇴 나이·월 생활비별 자산 유지 기간 그래프용: 선 여러 개(점선 가능)를 그리는 단순 선그래프
let gcharts = [];
function lineChart(id, cats, series, fmt, extra, bars) {
  const box = $(id); if (!box) return;
  const LW = window.LightweightCharts;
  if (!LW) { box.innerHTML = ('<p class="muted-small">' + __T('plan.k029', '차트 라이브러리(TradingView Lightweight Charts)를 불러오지 못했습니다.') + '</p>'); return; }
  const T0 = 1700000000, times = cats.map((_, i) => T0 + i * 86400), lab = t => cats[Math.round((t - T0) / 86400)] || '';
  const cs = getComputedStyle(document.body);
  const chart = LW.createChart(box, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: cs.color || '#444', fontSize: 11, attributionLogo: false, panes: { separatorColor: 'rgba(120,105,80,.22)', separatorHoverColor: 'rgba(120,105,80,.22)', enableResize: false } },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(120,105,80,.14)' } },
    rightPriceScale: { borderVisible: false, minimumWidth: 58, scaleMargins: { top: 0.1, bottom: 0.08 } },
    timeScale: { borderVisible: false, tickMarkFormatter: t => lab(t) },
    localization: { timeFormatter: lab }, handleScroll: false, handleScale: false,
    crosshair: { vertLine: { labelVisible: false }, horzLine: { visible: false, labelVisible: false } },
  });
  gcharts.push(chart);
  series.forEach(s => {
    const ls = chart.addSeries(LW.LineSeries, { color: s.color, lineWidth: s.dashed ? 1 : 2, lineStyle: s.dashed ? 2 : 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: !s.dashed, priceFormat: { type: 'custom', formatter: fmt, minMove: 0.1 } }, 0);
    ls.setData(times.map((t, i) => ({ time: t, value: s.data[i] })));
  });
  if (bars) {
    const bs = chart.addCustomSeries(new GroupView(), { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: fmtMan, minMove: 1 } }, 1);
    bs.setData(times.map((t, i) => ({ time: t, v: bars.map(a => a[i]) })));
    const ps = chart.panes(); if (ps.length > 1 && ps[0].setStretchFactor) { ps[0].setStretchFactor(1.15); ps[1].setStretchFactor(1); }
  }
  chart.timeScale().setVisibleLogicalRange({ from: -0.6, to: cats.length - 0.4 });
  const tip = $(id + 'Tip');
  chart.subscribeCrosshairMove(p => {
    if (!p.time || !p.point || p.point.x < 0) { tip.hidden = true; return; }
    const i = Math.round((p.time - T0) / 86400); if (i < 0 || i >= cats.length) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(cats[i])}</b><br>` + series.map(s => `<span><i class="ln" style="background:${s.color}"></i>${esc(s.name)} ${fmt(s.data[i])}${s.ex ? ' · ' + esc(s.ex(i)) : ''}</span>`).join('<br>') + (bars ? '<br>' + bars.map((a, k) => `<span><i style="background:${BAR_COL[k]}"></i>${BAR_NAME[k]} ${fmtMan(a[i])}</span>`).join('<br>') : '');
    tip.hidden = false; tip.style.left = Math.min(Math.max(4, p.point.x + 14), Math.max(4, box.clientWidth - 220)) + 'px'; tip.style.top = '8px';
  });
}
function payParts(L) {
  const y1 = L.years[0];
  const rows = [
    [(__T('plan.k030', '월 생활비(은퇴 시점)')), won(y1.monthlyExpense)],
    [(__T('plan.k031', '연간 필요자금')), won(y1.annualExpense)],
    [(__T('plan.k032', '연금 및 기타소득(월)')), won(y1.monthlyIncome) + pct(y1.monthlyIncome, y1.monthlyExpense)],
    [(__T('plan.k033', '연금 및 기타소득(연)')), won(y1.annualIncome) + pct(y1.annualIncome, y1.annualExpense)],
    [(__T('plan.k034', '자산 추가 필요금액(월)')), won(y1.monthlyDraw) + pct(y1.monthlyDraw, y1.monthlyExpense)],
    [(__T('plan.k035', '자산 추가 필요금액(연)')), won(y1.monthlyDraw * 12) + pct(y1.monthlyDraw * 12, y1.annualExpense)],
    [(__T('plan.k036', '은퇴 시점 예상 자산')), won(L.balanceAtStart)],
    [(__T('plan.k037', '예상 자산 소진 시점')), depText(L)],
  ];
  const head = [(__T('plan.k038', '나이')), (__T('plan.k039', '월 생활비')), (__T('plan.k040', '월 연금·기타소득')), (__T('plan.k041', '월 자산 인출')), (__T('plan.k042', '연 세금(추정)')), (__T('plan.k043', '연 건보료(추정)')), (__T('plan.k044', '연말 잔여자산'))];
  const body = L.years.map(y => [`${__T('plan.k045', '{p0}세', {p0: (y.age)})}`, won(y.monthlyExpense), won(y.monthlyIncome) + pct(y.monthlyIncome, y.monthlyExpense), won(y.monthlyDraw) + pct(y.monthlyDraw, y.monthlyExpense), won(y.tax) + pct(y.tax, y.annualExpense), won(y.healthPremium) + pct(y.healthPremium, y.annualExpense), won(y.endBalance)]);
  return { rows, head, body };
}
function multiParts(kind, items) {
  const head = kind === 'cost'
    ? [(__T('plan.k039', '월 생활비')), (__T('plan.k046', '연간 생활비')), (__T('plan.k047', '연간 자산 인출액')), (__T('plan.k048', '예상 잔여자산')), (__T('plan.k049', '자산 소진기간'))]
    : [(__T('plan.k050', '가정 수익률')), (__T('plan.k047', '연간 자산 인출액')), (__T('plan.k048', '예상 잔여자산')), (__T('plan.k049', '자산 소진기간')), (__T('plan.k051', '자산 소진 시점'))];
  const rows = items.map(({ label, L }) => {
    const y1 = L.years[0];
    return kind === 'cost'
      ? [label, won(y1.annualExpense), won(y1.monthlyDraw * 12) + pct(y1.monthlyDraw * 12, y1.annualExpense), won(endBal(L)) + pct(endBal(L), L.balanceAtStart), periodText(L)]
      : [label, won(y1.monthlyDraw * 12) + pct(y1.monthlyDraw * 12, y1.annualExpense), won(endBal(L)) + pct(endBal(L), L.balanceAtStart), periodText(L), L.depleted ? `${__T('plan.k052', '{p0}세경', {p0: (L.depletionAge)})}` : '-'];
  });
  return { head, rows };
}
const metaHtml = L => `<ul class="warnings">${(L.warnings || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul><p class="muted-small">${__T('plan.k053', '괄호 안 %: 연금·인출액은 생활비 대비, 세금·건보료는 연 생활비 대비, 잔여자산은 은퇴 시점 자산 대비입니다. 예상 잔여자산은 계산 기간 마지막 해 말 기준, 수익률은 직접 정한 가정이며 예측이 아닙니다.')}<br>${esc((L.assumptions || []).join(' · '))}${ruleNote() ? '<br>' + esc(ruleNote()) : ''}</p>`;

function renderAll(d) {
  destroyCharts();
  const L = d.pay, pay = payParts(L);
  const html = `${sumLine(pay.rows)}
${d.ab ? `<div class="plan-sec" id="abSec"><h3>${esc(d.ab.title)}</h3>${d.ab.html}</div>` : ''}
${metaHtml(L)}`;
  $('mBody').innerHTML = html;
  $('monthBox').innerHTML = legendHtml(BAR_NAME, (__T('plan.k054', '연말 잔여자산(총액)'))) + chartBox('chMonth', 400);
  const ly = L.years;
  tvChart('chMonth', ly.map(y => `${__T('plan.k045', '{p0}세', {p0: (y.age)})}`), ly.map(y => toMan(y.endBalance)), (__T('plan.k054', '연말 잔여자산(총액)')), [0, 1, 2, 3].map(k => ly.map(y => [toMan(y.monthlyExpense), toMan(y.monthlyIncome), toMan(y.tax / 12), toMan(y.healthPremium / 12)][k])));
  lastCsv = [['은퇴 후 월급'], [(__T('plan.k055', '항목')), (__T('plan.k056', '결과'))]].concat(pay.rows, [[]], [pay.head], pay.body);
  if (d.ab) lastCsv = lastCsv.concat([[]], [[d.ab.title]], d.ab.csv.rows);
}
const tableHtml = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

async function buildData(withAB) {
  const inp = readInputs();
  const pay = (await runEngine(inp)).living;
  return { pay, ab: withAB ? await abPage() : null };
}
// 슬라이더·드롭다운을 바꾸면 바로 다시 계산해 아래 결과를 갱신한다. (이전 계산이 끝나기 전에 또 바뀌면 이전 결과는 버린다)
let abShown = false, liveSeq = 0, liveTimer = null;
async function live() {
  const my = ++liveSeq;
  status((__T('plan.k057', '계산 중…')));
  try {
    const d = await buildData(abShown);
    if (my !== liveSeq) return;
    renderAll(d);
    status((__T('plan.k058', '계산 완료')));
    gridSoon();
  } catch (e) {
    if (my !== liveSeq) return;
    status(e.message || String(e), true);
    $('mBody').innerHTML = `<p class="plan-bad">${esc(e.message || String(e))}</p>`;
  }
}
const liveSoon = () => { clearTimeout(liveTimer); liveTimer = setTimeout(() => live(), 50); };

// ---- 드롭다운 채우기 (직접 입력 없이 선택만 한다)
const rng = (a, b, st) => { const o = []; for (let v = a; v <= b + 1e-9; v += st) o.push(Math.round(v * 100) / 100); return o; };
const assetOpts = rng(1000, 10000, 1000).concat(rng(15000, 100000, 5000), rng(110000, 300000, 10000));
function fill(id, vals, fmt, def) {
  document.querySelectorAll(id.startsWith('.') ? id : '#' + id).forEach((el, i) => {
    el.innerHTML = vals.map(v => `<option value="${v}">${fmt(v)}</option>`).join('');
    const d = Array.isArray(def) ? def[i] : def;
    if (d !== undefined) el.value = String(d);
  });
}
const mw = v => (window.I18N && I18N.lang !== 'ko' && v !== 0) ? (I18N.lang === 'en' ? I18N.fmt.won(v * 1e4) : I18N.fmt.man(v * 1e4)) : v === 0 ? (__T('plan.k059', '없음')) : `${__T('plan.k003', '{p0}만 원', {p0: (Number(v).toLocaleString('ko-KR'))})}`;
function fillAll() {
  fill('age', rng(30, 90, 1), v => `${__T('plan.k045', '{p0}세', {p0: (v)})}`, 55);
  fill('retireAge', rng(40, 90, 1), v => `${__T('plan.k045', '{p0}세', {p0: (v)})}`, 60);
  fill('asset', assetOpts, v => won(v * 10000), 50000);
  fill('expense', rng(100, 1000, 50), mw, 300);
  fill('property', rng(0, 300000, 1000), v => (v === 0 ? (__T('plan.k059', '없음')) : won(v * 10000)), 30000);
  fill('pubPension', rng(0, 300, 10), mw, 100);
  fill('privPension', rng(0, 300, 10), mw, 0);
  fill('otherInc', rng(0, 500, 10), mw, 0);
  fill('houseValue', rng(0, 12, 0.5), v => v ? v + '억원' : '없음', 0);
  fill('youngAge', [0].concat(rng(40, 90, 1)), v => v ? v + '세' : '내 나이', 0);
  fill('rate', rng(0, 12, 0.5), v => `${v}%`, 4);
  fill('infl', rng(0, 6, 0.5), v => `${v}%`, 2.5);
  fill('horizon', rng(10, 50, 5), v => `${__T('plan.k060', '{p0}년', {p0: (v)})}`, 40);
  fill('taxYear', rng(2024, 2035, 1), v => `${__T('plan.k060', '{p0}년', {p0: (v)})}`, 2026);
  fill('targetYears', rng(10, 50, 5), v => `${__T('plan.k060', '{p0}년', {p0: (v)})}`, 30);
  const sets = (id, list, fmt) => { $(id).innerHTML = list.map(v => `<option value="${v}">${fmt(v)}</option>`).join(''); };
  sets('retSet', ['2,4,6', '1,3,5', '0,2,4', '3,5,7', '4,6,8'], v => v.split(',').map(x => x + '%').join(' / '));
}

// ---- 템플릿 저장 · 불러오기 (만약에 템플릿 + 홈에서 저장한 템플릿을 한 목록으로)
const HOME_KEY = 'ifonlyi.home.templates.v1';
const homeList = () => { try { const l = JSON.parse(localStorage.getItem(HOME_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
function drawSaved() {
  const mine = store.read().map(s => `<option value="p:${esc(s.id)}">${esc(s.name)}</option>`);
  const home = homeList().map(s => `<option value="h:${esc(s.id)}">${__T('plan.k061', '[홈] {p0}', {p0: (esc(s.name))})}</option>`);
  $('scPick').innerHTML = ('<option value="">' + __T('plan.k062', '저장한 템플릿 선택') + '</option>') + mine.join('') + home.join('');
}
$('scSave').onclick = () => {
  const list = store.read();
  const t = new Date(), p = n => String(n).padStart(2, '0');
  const savedAt = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
  const name = `${__T('plan.k063', '은퇴 생활비 계획 {p0}', {p0: (savedAt)})}`;
  list.unshift({ id: 'p' + Date.now(), name, savedAt, inputs: readInputs(), ext: { retSet: $('retSet').value } });
  const ok = store.write(list);
  status(ok ? `${__T('plan.k064', '템플릿을 저장했습니다: {p0}', {p0: (name)})}` : (__T('plan.k065', '브라우저 저장소에 저장하지 못했습니다.')), !ok);
  drawSaved();
};
$('scLoad').onclick = () => {
  const v = $('scPick').value;
  if (!v) { status((__T('plan.k066', '불러올 템플릿을 선택하세요.')), true); return; }
  const [kind, ...r] = v.split(':'), id = r.join(':');
  if (kind === 'p') {
    const s = store.read().find(x => x.id === id); if (!s) return;
    writeInputs(s.inputs);
    if (s.ext && s.ext.retSet) $('retSet').value = s.ext.retSet;
    status(`${__T('plan.k067', '템플릿을 불러왔습니다: {p0}', {p0: (s.name)})}`); syncSliders(); liveSoon();
  } else {
    const s = homeList().find(x => String(x.id) === id); if (!s) return;
    const p = s.profile || {}, done = [];
    const ex = { '100만': 100, '200만': 200, '300만': 300, '500만': 500 }[p.expense];
    if (ex) { $('expense').value = String(ex); done.push((__T('plan.k039', '월 생활비'))); }
    const hl = { '직장가입자': 'employee', '지역가입자': 'regional', '피부양자': 'dependent' }[p.health];
    if (hl) { $('health').value = hl; done.push((__T('plan.k068', '건강보험'))); }
    status(`${__T('plan.k069', '홈 템플릿을 불러왔습니다: {p0} (적용 항목: {p1})', {p0: (s.name), p1: (done.join(', ') || (__T('plan.k059', '없음')))})}`); syncSliders(); liveSoon();
  }
};
$('scDel').onclick = () => {
  const v = $('scPick').value; if (!v) return;
  if (!v.startsWith('p:')) { status((__T('plan.k070', '홈에서 저장한 템플릿은 홈에서 삭제하세요.')), true); return; }
  store.write(store.read().filter(x => 'p:' + x.id !== v)); drawSaved(); status((__T('plan.k071', '삭제했습니다.')));
};

// ---- A/B 비교 (저장한 조건으로 엔진을 다시 계산한다)
const abLabel = i => `${__T('plan.k072', '은퇴 {p0}세 · 공적 {p1}만 · 사적 {p2}만 · 기타 {p3}만 · 월 {p4}만 · 수익률 {p5}% · 물가 {p6}% · 자산 {p7}만', {p0: (i.retireAge), p1: (i.pubPension), p2: (i.privPension), p3: (i.otherInc), p4: (i.expense), p5: (i.rate), p6: (i.infl), p7: (Number(i.asset).toLocaleString('ko-KR'))})}`;
function refreshAB() { $('abInfo').textContent = `A: ${slotA ? abLabel(slotA) : '미지정'} / B: ${slotB ? abLabel(slotB) : '미지정'}`; }
$('setA').onclick = () => { slotA = readInputs(); refreshAB(); if (abShown) liveSoon(); };
$('setB').onclick = () => { slotB = readInputs(); refreshAB(); if (abShown) liveSoon(); };
async function abPage() {
  const a = (await runEngine(slotA)).living, b = (await runEngine(slotB)).living;
  const m = L => ({ exp: L.years[0].annualExpense, draw: L.years[0].monthlyDraw * 12, start: L.balanceAtStart, end: endBal(L), dep: L.depleted ? L.depletionAfterMonths : null, depTxt: periodText(L) });
  const A = m(a), B = m(b);
  const pp = (x, bx, y, by) => (bx > 0 && by > 0 ? ` (${((y / by - x / bx) * 100 >= 0 ? '+' : '')}${((y / by - x / bx) * 100).toFixed(1)}%p)` : '');
  const diff = (x, y) => (y - x === 0 ? (__T('plan.k073', '0원')) : (y - x > 0 ? '+' : '') + won(y - x));
  const rows = [
    [(__T('plan.k074', '연간 필요자금(첫해 생활비)')), won(A.exp), won(B.exp), diff(A.exp, B.exp)],
    [(__T('plan.k075', '연간 자산 인출액(첫해)')), won(A.draw) + pct(A.draw, A.exp), won(B.draw) + pct(B.draw, B.exp), diff(A.draw, B.draw) + pp(A.draw, A.exp, B.draw, B.exp)],
    [(__T('plan.k036', '은퇴 시점 예상 자산')), won(A.start), won(B.start), diff(A.start, B.start)],
    [(__T('plan.k076', '계산 기간 말 잔여자산')), won(A.end) + pct(A.end, A.start), won(B.end) + pct(B.end, B.start), diff(A.end, B.end) + pp(A.end, A.start, B.end, B.start)],
    [(__T('plan.k049', '자산 소진기간')), A.depTxt, B.depTxt, A.dep !== null && B.dep !== null ? `${__T('plan.k077', '{p0}{p1}개월', {p0: (B.dep - A.dep >= 0 ? '+' : ''), p1: (B.dep - A.dep)})}` : (A.dep === null && B.dep === null ? '-' : (__T('plan.k078', '소진 여부 다름')))],
  ];
  const head = [(__T('plan.k055', '항목')), 'A', 'B', 'B − A'];
  return { title: (__T('plan.k079', 'A/B 조건 비교')), html: table(head, rows) + `<p class="muted-small">A: ${esc(abLabel(slotA))}<br>B: ${esc(abLabel(slotB))}</p>`, csv: { name: 'plan_ab', rows: [head].concat(rows) } };
}
$('cmp').onclick = () => {
  if (!slotA || !slotB) { status((__T('plan.k080', 'A와 B 조건을 먼저 지정하세요.')), true); return; }
  abShown = true; live().then(() => { const e = $('abSec'); if (e) e.scrollIntoView({ block: 'start' }); });
};

// ---- 은퇴 나이·월 생활비별 자산 유지 기간 그래프 2개 (같은 계산 엔진을 조건만 바꿔 반복 실행)
// 왼쪽: 은퇴 나이를 바꿔 가며(월 생활비 고정) / 오른쪽: 월 생활비를 바꿔 가며(은퇴 나이 고정). 점선은 목표 기간.
const heldMonths = L => (L.depleted ? L.depletionAfterMonths : L.years.length * 12);
const tick = () => new Promise(r => setTimeout(r, 0));
let gridSeq = 0, gridTimer = null, gTab = 'age', gData = {}, gRot = null;
const gridSoon = () => { clearTimeout(gridTimer); gridTimer = setTimeout(runGrid, 400); };
// 탭: 은퇴 나이별 / 월 생활비별 (기본은 은퇴 나이별, 30초마다 자동으로 바뀜. 직접 누르면 거기서부터 다시 30초)
function showTab(t) {
  gTab = t;
  document.querySelectorAll('.plan-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  gcharts.forEach(c => { try { c.remove(); } catch (e) { } }); gcharts = [];
  const f = gData[t]; if (f) f();
}
function startRot() { clearInterval(gRot); gRot = setInterval(() => { if (gData.age && gData.exp) showTab(gTab === 'age' ? 'exp' : 'age'); }, 30000); }
document.querySelectorAll('.plan-tabs button').forEach(b => b.addEventListener('click', () => { showTab(b.dataset.t); startRot(); }));
async function runGrid() {
  const my = ++gridSeq, st = $('gridStatus'); if (!st) return;
  const inp = readInputs(), age = Number(inp.age), N = Number($('targetYears').value) || 30;
  const gE = Number(inp.expense), rA = Math.max(Number(inp.retireAge), age);
  const ages = []; for (let a = Math.max(age, 40); a <= Math.max(70, rA); a++) ages.push(a);
  const exps = rng(100, Math.max(800, gE), 50);
  const sim = o => runEngine(inp, Object.assign({ horizon: 50 }, o)).then(r => r.living);
  const baseR = Number(inp.rate), rates = [...new Set($('retSet').value.split(',').map(Number))].filter(r => r !== baseR);
  const total = ages.length + exps.length * (1 + rates.length); let n = 0;
  const prog = () => { st.textContent = `${__T('plan.k081', '계산 중… ({p0}/{p1})', {p0: (n), p1: (total)})}`; };
  const step = async () => { n++; if (n % 4 === 0) { prog(); await tick(); } return my === gridSeq; };
  try {
    const byAge = [], byExp = [], byRate = [];
    for (const a of ages) { byAge.push(await sim({ retireAge: a, expense: gE })); if (!await step()) return; }
    for (const e of exps) { byExp.push(await sim({ retireAge: rA, expense: e })); if (!await step()) return; }
    for (const r of rates) { const arr = []; for (const e of exps) { arr.push(await sim({ retireAge: rA, expense: e, rate: r })); if (!await step()) return; } byRate.push(arr); }
    // 목표 기간을 버티는 최대 월 생활비(만원) 이분 탐색
    const maxExp = async a => {
      let lo = 0, hi = 3000;
      for (let k = 0; k < 12 && hi - lo > 1; k++) { if (my !== gridSeq) return null; const mid = Math.round((lo + hi) / 2), L = await sim({ retireAge: a, expense: mid }); if (heldMonths(L) >= N * 12) lo = mid; else hi = mid; }
      return hi >= 3000 && lo >= 2990 ? (__T('plan.k082', '3,000만 원 이상')) : lo <= 0 ? (__T('plan.k083', '불가')) : mw(Math.floor(lo / 5) * 5);
    };
    st.textContent = (__T('plan.k084', '목표 기간 기준 금액 계산 중…')); await tick();
    const marks = ages.filter(a => a % 5 === 0 && a <= 70), mx = [];
    for (const a of marks) { const t = await maxExp(a); if (t === null) return; mx.push(`${__T('plan.k085', '{p0}세 {p1}', {p0: (a), p1: (t)})}`); }
    const maxAtR = await maxExp(rA); if (maxAtR === null) return;
    // 현재 생활비로 목표 기간을 버티는 최소 금융자산(만원)
    let aLo = 0, aHi = 1000000, needTxt;
    const top = await sim({ retireAge: rA, expense: gE, asset: aHi }); if (my !== gridSeq) return;
    if (heldMonths(top) < N * 12) needTxt = (__T('plan.k086', '100억 원 초과'));
    else { for (let k = 0; k < 19 && aHi - aLo > 100; k++) { if (my !== gridSeq) return; const mid = Math.round((aLo + aHi) / 2), L = await sim({ retireAge: rA, expense: gE, asset: mid }); if (heldMonths(L) >= N * 12) aHi = mid; else aLo = mid; } needTxt = won(Math.ceil(aHi / 100) * 100 * 10000); }
    const curL = await sim({ retireAge: rA, expense: gE }); if (my !== gridSeq) return;
    const fm = m => `${__T('plan.k087', '{p0}년{p1}', {p0: (Math.floor(m / 12)), p1: (m % 12 ? ' ' + (m % 12) + (__T('plan.k021', '개월')) : '')})}`;
    const goal = $('goalMsg'), held = heldMonths(curL);
    if (held >= N * 12) {
      goal.className = 'plan-goal ok';
      goal.innerHTML = `<b>${__T('plan.k088', '목표 {p0}년 충족', {p0: (N)})}</b> ${__T('plan.k089', '· 현재 조건은 {p0}', {p0: (curL.depleted ? `${__T('plan.k090', '{p0} 후({p1}세경) 소진되어 목표보다 {p2} 여유가 있습니다.', {p0: (fm(held)), p1: (curL.depletionAge), p2: (fm(held - N * 12))})}` : (__T('plan.k091', '50년 계산 기간 안에는 소진되지 않습니다.')))})}`;
    } else {
      const lateAge = ages.find((a, i) => a > rA && heldMonths(byAge[i]) >= N * 12);
      const opts = [];
      if (maxAtR !== (__T('plan.k083', '불가'))) opts.push(`${__T('plan.k092', '월 생활비를')} <b>${__T('plan.k093', '{p0} 이하', {p0: (esc(maxAtR))})}</b>${__T('plan.k094', '로 줄이기')}`);
      opts.push(`${__T('plan.k095', '금융자산을')} <b>${__T('plan.k096', '{p0} 이상', {p0: (esc(needTxt))})}</b>${__T('plan.k097', '으로 늘리기')}`);
      if (lateAge) opts.push(`${__T('plan.k098', '은퇴를')} <b>${__T('plan.k099', '{p0}세 이후', {p0: (lateAge)})}</b>${__T('plan.k100', '로 늦추기')}`);
      goal.className = 'plan-goal bad';
      goal.innerHTML = `<b>${__T('plan.k101', '목표 {p0}년에 {p1} 모자랍니다.', {p0: (N), p1: (fm(N * 12 - held))})}</b> ${__T('plan.k102', '현재 조건은 {p0} 후({p1}세경) 소진됩니다. 목표 {p2}년을 맞추려면 다음 중 하나로 조정하세요: {p3}', {p0: (fm(held)), p1: (curL.depletionAge), p2: (N), p3: (opts.map((o, i) => `${'①②③'[i]} ${o}`).join(' · '))})}`;
    }
    goal.hidden = false;
    const hy = L => heldMonths(L) / 12, yfmt = v => (Math.round(v * 10) / 10).toLocaleString('ko-KR') + (__T('plan.k020', '년'));
    const ex = arr => i => { const x = arr[i]; return x.depleted ? `${__T('plan.k103', '소진 {p0}세경', {p0: (x.depletionAge)})}` : (__T('plan.k104', '소진 없음 (50년 이상)')); };
    const tgt = { name: `${__T('plan.k105', '목표 {p0}년', {p0: (N)})}`, color: '#b5714f', dashed: true };
    const bars = arr => [0, 1, 2, 3].map(k => arr.map(L => { const y = L.years[0]; return [toMan(y.monthlyExpense), toMan(y.monthlyIncome), toMan(y.tax / 12), toMan(y.healthPremium / 12)][k]; }));
    const RC = ['#4f86c6', '#4f9a78', '#9b6bb0'];
    const sr = [{ name: `${__T('plan.k106', '수익률 {p0}%', {p0: (baseR)})}`, color: LINE_COL, data: byExp.map(hy), ex: ex(byExp) }].concat(rates.map((r, j) => ({ name: `${__T('plan.k106', '수익률 {p0}%', {p0: (r)})}`, color: RC[j % 3], data: byRate[j].map(hy), ex: ex(byRate[j]) })));
    const leg = lines => `<div class="plan-legend">${BAR_NAME.map((nm, i) => `<span><i style="background:${BAR_COL[i]}"></i>${nm}</span>`).join('')}${lines.map(l => `<span><i class="ln" style="background:${l[0]}"></i>${l[1]}</span>`).join('')}</div>`;
    gData = {
      age: () => {
        $('gT').textContent = `${__T('plan.k107', '은퇴 나이별 (월 생활비 {p0}만 기준)', {p0: (gE.toLocaleString('ko-KR'))})}`;
        $('gLeg').innerHTML = leg([[LINE_COL, (__T('plan.k108', '자산 유지 기간(년)'))], [tgt.color, (__T('plan.k109', '목표 기간(점선)'))]]);
        lineChart('chGrid', ages.map(a => `${__T('plan.k045', '{p0}세', {p0: (a)})}`), [{ name: (__T('plan.k110', '자산 유지 기간')), color: LINE_COL, data: byAge.map(hy), ex: ex(byAge) }, Object.assign({ data: ages.map(() => N) }, tgt)], yfmt, null, bars(byAge));
        $('gN').textContent = `${__T('plan.k111', '목표 {p0}년을 버티는 최대 월 생활비: {p1}', {p0: (N), p1: (mx.join(' · '))})}`;
      },
      exp: () => {
        $('gT').textContent = `${__T('plan.k112', '월 생활비별 (은퇴 {p0}세 기준, 투자수익률별 비교)', {p0: (rA)})}`;
        $('gLeg').innerHTML = leg(sr.map(x => [x.color, x.name + (' ' + __T('plan.k110', '자산 유지 기간'))]).concat([[tgt.color, (__T('plan.k109', '목표 기간(점선)'))]]));
        lineChart('chGrid', exps.map(e => `${__T('plan.k113', '{p0}만', {p0: (e.toLocaleString('ko-KR'))})}`), sr.concat([Object.assign({ data: exps.map(() => N) }, tgt)]), yfmt, null, bars(byExp));
        $('gN').textContent = `${__T('plan.k114', '은퇴 {p0}세에 목표 {p1}년을 버티는 최대 월 생활비는 {p2}, 월 {p3}만으로 {p4}년 버티려면 지금 필요한 금융자산은 {p5}입니다.', {p0: (rA), p1: (N), p2: (maxAtR), p3: (gE.toLocaleString('ko-KR')), p4: (N), p5: (needTxt)})}`;
      },
    };
    showTab(gTab); if (!gRot) startRot();
    st.textContent = `${__T('plan.k115', '금융자산 {p0}, 수익률 {p1}%, 물가 {p2}%, 연금·기타소득·건강보험·재산은 위 설정 그대로 · 은퇴가 늦을수록 현재 나이({p3}세)부터 은퇴 때까지 자산이 수익률만큼 불어나는 것으로 계산 · 최대 50년까지 계산', {p0: (won(Number(inp.asset) * 10000)), p1: (inp.rate), p2: (inp.infl), p3: (age)})}`;
  } catch (e) { if (my === gridSeq) st.textContent = e.message || String(e); }
}

// ---- 다운로드 · 인쇄
$('dlCsv').onclick = () => {
  if (!lastCsv.length) return;
  const csv = '﻿' + lastCsv.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'plan_result.csv'; document.body.appendChild(a); a.click(); a.remove();
};
$('print').onclick = () => window.print();
$('run').onclick = () => { abShown = false; live(); $('results').scrollIntoView({ block: 'start' }); };

// ---- 슬라이더: 움직이는 즉시 값이 바뀌고 아래 결과가 갱신된다. 같은 항목의 드롭다운(접힌 '그 밖의 조건')과 항상 같은 값을 가진다.
const SLD = [
  ['retireAge', (__T('plan.k116', '은퇴 예정 나이')), 40, 90, 1, v => `${__T('plan.k045', '{p0}세', {p0: (v)})}`],
  ['expense', (__T('plan.k039', '월 생활비')), 100, 1000, 50, v => mw(v)],
  ['targetYears', (__T('plan.k117', '목표 기간')), 10, 50, 5, v => `${__T('plan.k060', '{p0}년', {p0: (v)})}`],
  ['pubPension', (__T('plan.k118', '공적연금(월)')), 0, 300, 10, v => mw(v)],
  ['privPension', (__T('plan.k119', '사적연금(월)')), 0, 300, 10, v => mw(v)],
  ['otherInc', (__T('plan.k120', '다른 소득(월)')), 0, 500, 10, v => mw(v)],
];
function syncSliders() {
  SLD.forEach(([id, , , , , f]) => { const r = $('r_' + id); if (!r) return; r.value = $(id).value; $('o_' + id).textContent = f(Number(r.value)); });
}
function buildSliders() {
  $('sliders').innerHTML = SLD.map(([id, label, mn, mx, st]) => `<div class="plan-sl"><label for="r_${id}"><span>${label}</span><output id="o_${id}"></output></label><input type="range" id="r_${id}" min="${mn}" max="${mx}" step="${st}" value="${$(id).value}"></div>`).join('');
  SLD.forEach(([id, , , , , f]) => $('r_' + id).addEventListener('input', e => {
    $(id).value = e.target.value; $('o_' + id).textContent = f(Number(e.target.value)); liveSoon();
  }));
  syncSliders();
}
FIELDS.concat(['retSet', 'targetYears']).forEach(k => $(k).addEventListener('change', () => { syncSliders(); liveSoon(); }));

// ---- 기본값: 내 설정(내 프로필)에 저장된 값이 있으면 그 값으로, 없으면 아래 기본값 그대로 시작한다. (홈과 같은 키 ifonlyi.profile.v1)
function profileDefaults() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('ifonlyi.profile.v1') || 'null'); } catch (e) { p = null; }
  if (!p || typeof p !== 'object') return [];
  const AGE = { '40대 후반': 48, '50대 초반': 52, '50대 후반': 58, '60대 초반': 62, '60대 중반 이상': 66 };
  const WEALTH = { '1억': 10000, '2억': 20000, '3억': 30000, '5억': 50000, '5억 이상': 50000 };
  const EXP = { '100만': 100, '200만': 200, '300만': 300, '500만': 500, '500만 이상': 500 };
  const HL = { '직장가입자': 'employee', '지역가입자': 'regional', '피부양자': 'dependent' };
  const used = [], put = (id, v, name) => { if (v === undefined) return; $(id).value = String(v); if ($(id).value === String(v)) used.push(name); };
  const age = AGE[p.age];
  if (age) { put('age', age, (__T('plan.k038', '나이'))); put('retireAge', p.status === '은퇴' ? age : Math.max(60, age), (__T('plan.k116', '은퇴 예정 나이'))); }
  put('asset', WEALTH[p.wealth], (__T('plan.k121', '금융자산'))); put('expense', EXP[p.expense], (__T('plan.k039', '월 생활비')));
  const property = window.AptPicker ? window.AptPicker.saved() : null;
  if (property !== null) { setProperty(property / 10000); used.push(__T('plan.k122', '재산세 과세표준')); }
  put('health', HL[p.health], (__T('plan.k068', '건강보험')));
  return used;
}

(async function init() {
  fillAll();
  const used = profileDefaults();
  mountPropertySource(window.AptPicker ? window.AptPicker.saved() : null);
  $('srcTag').textContent = used.length ? `${__T('plan.k123', '내 설정 값 적용: {p0}', {p0: (used.join('·'))})}` : (__T('plan.k124', '기본값으로 시작 (내 설정에 저장된 값 없음)'));
  buildSliders(); drawSaved(); refreshAB();
  { const q = new URLSearchParams(location.search).get('load'); if (q && $('scPick').querySelector(`option[value="${CSS.escape(q)}"]`)) { $('scPick').value = q; $('scLoad').click(); } }
  try { await initWasm(); await loadRules(val('taxYear')); live(); }
  catch (e) { status(e.message || String(e), true); $('engineBadge').textContent = (__T('plan.k125', '계산엔진 오류')); $('mBody').innerHTML = `<p class="plan-bad">${esc(e.message || String(e))}</p>`; }
})();
