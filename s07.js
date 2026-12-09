window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 07 간편 은퇴 계산 — 시안 원본 마크업, 계산은 /api/v1/public/retirement/calculate + 세금 기준표. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('simple-tax-calculator'), n = V.n, won = X.krw, timer = null, sel = 2, R = null, last = null, rowsOpen = false;
  var c1 = X.card(sec, (__T('s07.k001', '계좌별 잔액 입력'))), c3 = X.card(sec, (__T('s07.k002', '월 수령액을 세후'))), cp = X.card(sec, (__T('s07.k003', '수익률 가정별'))), cr = X.card(sec, (__T('s07.k004', '시나리오 핵심'))), scBtns = sec.querySelectorAll('.md\\:grid-cols-3 > button');
  var blocks = c1.querySelectorAll('.space-y-2 > div'), ranges = [], nums = [], vals = [];
  blocks.forEach(function (b) { ranges.push(b.querySelector('input[type=range]')); nums.push(b.querySelector('input[type=number]')); vals.push(b.querySelector('span.num')); });
  var exp = c1.querySelector('label.block input[type=range]'), expV = c1.querySelector('label.block .num'), ins = c1.querySelectorAll('.grid-cols-2.gap-2\\.5 input'), tsel = c3.querySelector('select'), trng = c3.querySelector('input[type=range]'), tV = c3.querySelector('label .num'), tiles = c3.querySelectorAll('.sm\\:grid-cols-4 .num');
  var total = c1.querySelector('strong'), note = sec.querySelector('.border-amber\\/20');
  X.goBtns(sec, { '홈 자산 보기': '/', '연간 절세계획 비교': 'plan27.html', '이 조건 적용': 'retire.html' });
  var KEYS = ['pension', 'isa', 'general', 'us_direct'], TYPE = ['pension', 'isa', 'general', 'us_direct'], NAME = [(__T('s07.k005', '연금저축·IRP·DC형')), 'ISA', (__T('s07.k006', '일반(미국 ETF)')), (__T('s07.k007', '미국 직투'))];
  function bal() { return nums.map(function (e) { return Math.max(0, n(e.value)) * 10000; }); }
  function sync() {
    var b = bal(); b.forEach(function (v, i) { ranges[i].value = Math.min(v, Number(ranges[i].max)); ranges[i].setAttribute('aria-valuetext', won(v)); X.set(vals[i], v >= 1e8 ? (window.I18N ? I18N.fmt.eok(v) : (v / 1e8).toFixed(v % 1e8 ? 1 : 0) + __T('s07.k008', '억원')) : X.man0(v)); if (v === 0) X.set(vals[i], (__T('s07.k009', '0원'))); });
    X.set(total, won(b.reduce(function (s, v) { return s + v; }, 0))); X.set(expV, X.man0(n(exp.value))); X.set(tV, X.man0(n(trng.value)));
    [ranges.concat([exp, trng])].forEach(function (L) { L.forEach(function (r) { r.style.setProperty('--range-progress', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); }); });
  }
  /* 주택연금 입력 두 칸: 나이·기간 칸과 같은 모양 */
  var hpGrid = ins[0].closest('.grid'), HOUSE, YOUNG, hpNote = document.createElement('p');
  function field(title, attrs) { var l = ins[0].closest('label').cloneNode(true), s = l.querySelector('span'), i = l.querySelector('input'); s.removeAttribute('data-i18n'); s.textContent = title; ['min', 'max', 'step'].forEach(function (k) { i.removeAttribute(k); }); Object.keys(attrs).forEach(function (k) { i.setAttribute(k, attrs[k]); }); i.value = ''; i.removeAttribute('value'); i.setAttribute('aria-label', title); hpGrid.appendChild(l); return i; }
  HOUSE = field('주택연금: 집 시세 (억원)', { min: 0, step: 0.1 }); YOUNG = field('부부 중 어린 나이(지금)', { min: 20, max: 100, step: 1, placeholder: '내 나이' });
  hpNote.className = 'text-[9px] text-quiet'; hpNote.style.cssText = 'grid-column:1/-1;margin:0'; hpGrid.appendChild(hpNote);
  [HOUSE, YOUNG].forEach(function (i) { i.addEventListener('input', function () { sched(); }); });
  function houseMonthly() { var age = n(ins[0].value), ja = (YOUNG.value === '' ? age : n(YOUNG.value)) + (n(ins[1].value) - age), house = n(HOUSE.value); hpNote.textContent = window.HousePension.note(house, ja); return window.HousePension.monthly(house, ja); }
  function payload() {
    var b = bal(), ac = KEYS.map(function (k, i) { return { type: TYPE[i], name: NAME[i], balance: b[i] }; });
    return { taxYear: (R && R.year) || new Date().getFullYear(), age: n(ins[0].value), startAge: n(ins[1].value), horizon: n(ins[2].value), monthlyExpense: n(exp.value), inflationRate: n(ins[3].value), monthlyPublicPension: 0, monthlyPrivatePension: 0, monthlyOtherIncome: 0, monthlyUntaxedIncome: houseMonthly(), healthType: 'regional', annualWage: 0, propertyTaxBase: 0, taxableGainRatio: 0.3, accounts: ac, annualInterestIncome: 0, annualDividendIncome: 0, generalETFType: 'us_listed', generalReturn: 10, generalDividend: 3, isaReturn: 10, isaDividend: 3, usBuyPrice: 100, usSellPrice: 110, usDividend: 3, pensionReturn: 4, pensionDividend: 3 };
  }
  function taxPart() {
    var m = n(trng.value); X.set(c3.querySelector('h3 + p'), (__T('s07.k010', '월 소득') + ' ') + X.man0(m) + (' ' + __T('s07.k011', '· 간이 추정')));
    if (!R) { tiles.forEach(function (e) { X.set(e, '–'); }); return; }
    var r = X.taxCalc(R, m), t = r[tsel.value === 'pension' ? 'pen' : 'comp'].m; X.set(tiles[0], won(m)); X.set(tiles[1], won(t.net)); X.set(tiles[2], won(t.tax)); X.set(tiles[3], won(t.hi));
    var nb = c3.querySelector('.px-4.py-3.text-\\[9px\\]'); if (nb) X.set(nb, (__T('s07.k012', '월 세금 추정은 월 수령액') + ' ') + X.man0(m) + (__T('s07.k013', '에') + ' ') + R.year + (__T('s07.k014', '년 기준표를 적용했어요. 아래 자산 흐름은 별도 계산 API가 계좌 유형별 세금·건보료를 반영해 계산합니다.')));
  }
  var SN = [(__T('s07.k015', '보수적')), (__T('s07.k016', '중립적')), (__T('s07.k017', '적극적'))], COL = ['var(--sage)', 'var(--amber)', 'var(--forest)'];
  function render(d) {
    last = d; var S = d.scenarios, y0 = function (s) { return (s.living.years && s.living.years[0]) || {}; }, p = payload(), tot = bal().reduce(function (a, v) { return a + v; }, 0), yrs = S[0].living.years || [];
    scBtns.forEach(function (b, i) {
      var s = S[i], l = s.living, on = i === sel, ps = b.querySelectorAll('p'); b.setAttribute('aria-pressed', on);
      b.className = b.className.replace(/border-forest bg-sageSoft\/35 shadow-\[inset_0_0_0_1px_var\(--forest\)\]|border-line bg-surface hover:border-lineStrong/, on ? 'border-forest bg-sageSoft/35 shadow-[inset_0_0_0_1px_var(--forest)]' : 'border-line bg-surface hover:border-lineStrong');
      ps[2].firstChild.nodeValue = n(s.portfolioReturnRate).toFixed(2); X.set(b.querySelector('strong'), l.depleted ? l.years[l.years.length - 1].age + (__T('s07.k018', '세 전 소진')) : (__T('s07.k019', '목표 기간 내 유지'))); ps[4].textContent = (__T('s07.k020', '목표 시점 자산') + ' ') + X.eok(l.balanceAtEnd); ps[5].textContent = (__T('s07.k021', '은퇴 시점 월 인출액') + ' ') + X.man0(n(y0(s).monthlyDraw));
    });
    X.set(cp.querySelector('.rounded-full.border'), X.eok(tot) + (' ' + __T('s07.k022', '시작'))); X.set(cp.querySelector('h3 + p'), (__T('s07.k023', '은퇴') + ' ') + p.startAge + (__T('s07.k024', '세부터') + ' ') + p.horizon + (__T('s07.k025', '년 · 현재') + ' ') + p.age + (__T('s07.k026', '세 · 은퇴 전 자산은 추가 납입 없이 수익률만큼 늘어난다고 가정'))); X.set(cp.querySelector('.ml-auto'), (__T('s07.k027', '물가') + ' ') + p.inflationRate + (__T('s07.k028', '% 반영')));
    X.lines(cp.querySelector('svg.recharts-surface'), S.map(function (s, i) { var ys = s.living.years || []; return { col: COL[i], pts: [[p.startAge, s.living.balanceAtStart]].concat(ys.map(function (y) { return [y.age + 1, y.endBalance]; })) }; }), 660, 230, function (v) { return window.I18N ? I18N.fmt.axis(v) : (v >= 1e8 ? (v / 1e8).toFixed(1) + (__T('s07.k029', '억')) : Math.round(v / 1e4) + (__T('s07.k030', '만'))); });
    cp.querySelectorAll('.h-0\\.5').forEach(function (e, i) { e.style.background = COL[i]; });
    X.set(cr.querySelector('.eyebrow'), 'Result table · ' + SN[sel]);
    var tr = cr.querySelectorAll('tbody tr'), rr = [function (s) { return n(s.portfolioReturnRate).toFixed(2) + '%'; }, function (s) { return X.eok(s.living.balanceAtStart); }, function (s) { return s.living.depleted ? s.living.years[s.living.years.length - 1].age + (__T('s07.k018', '세 전 소진')) : (__T('s07.k019', '목표 기간 내 유지')); }, function (s) { return X.eok(s.living.balanceAtEnd); }];
    tr.forEach(function (row, ri) { var tds = row.querySelectorAll('td'); S.forEach(function (s, ci) { X.set(tds[ci], rr[ri](s)); tds[ci].style.fontWeight = ci === sel ? 700 : ''; tds[ci].style.background = ci === sel ? 'color-mix(in srgb, var(--sage) 14%, transparent)' : ''; }); });
    var sv = cp.querySelector('svg.recharts-surface'); sv.querySelectorAll('path[stroke]').forEach(function (e, i) { e.setAttribute('stroke-width', i === sel ? 3.2 : 1.4); e.setAttribute('opacity', i === sel ? 1 : .45); }); X.set(tr[3].querySelector('th'), p.horizon + (__T('s07.k031', '년 후 잔여자산')));
    var host = cr.querySelector('#yrTbl'); if (host) host.remove();
    if (rowsOpen) { host = document.createElement('div'); host.id = 'yrTbl'; host.className = 'overflow-x-auto border-t border-line'; host.innerHTML = ('<table class="w-full min-w-[500px] border-collapse text-left text-[9px]"><thead><tr class="bg-surface2/30 text-quiet"><th class="px-3 py-2.5 font-medium">' + __T('s07.k032', '연차') + '</th><th class="px-3 py-2.5 font-medium">' + __T('s07.k033', '나이') + '</th><th class="px-3 py-2.5 text-right font-medium">' + __T('s07.k034', '연 지출') + '</th><th class="px-3 py-2.5 text-right font-medium">' + __T('s07.k035', '연 소득') + '</th><th class="px-3 py-2.5 text-right font-medium">' + __T('s07.k036', '연말 자산') + '</th></tr></thead><tbody class="divide-y divide-line"></tbody></table>'); var tb = host.querySelector('tbody'); (S[sel].living.years || []).forEach(function (y) { var r = document.createElement('tr'); r.innerHTML = '<td class="px-3 py-2"></td><td class="px-3 py-2"></td><td class="num px-3 py-2 text-right"></td><td class="num px-3 py-2 text-right"></td><td class="num px-3 py-2 text-right"></td>'; var c = r.children; c[0].textContent = y.yearIndex + (__T('s07.k037', '년 차')); c[1].textContent = y.age + (__T('s07.k038', '세')); c[2].textContent = X.man0(n(y.annualExpense)); c[3].textContent = X.man0(n(y.annualIncome)); c[4].textContent = X.man0(n(y.endBalance)); tb.appendChild(r); }); cr.appendChild(host); }
    if (note) { note.innerHTML = ('<span class="font-semibold">' + __T('s07.k039', '간이 추정 안내.') + '</span>' + ' ' + __T('s07.k040', '세금·건보료는') + ' ') + (d.taxRuleVersion || (__T('s07.k041', '기준표'))) + (d.healthRuleVersion ? ' · ' + d.healthRuleVersion : '') + (' ' + __T('s07.k042', '기준의 간이 계산이며, 세 가지 수익률은 계좌 구성별 가정값이에요. 실제 세후 수익·세금·보험료·자산수익을 보장하거나 금융 자문을 제공하지 않습니다.')); }
  }
  function fail(m) { if (note) note.textContent = m + (' ' + __T('s07.k043', '기준표가 없거나 필수 항목이 누락되면 임의로 계산하지 않습니다.')); }
  function calc() {
    sync(); taxPart(); var p = payload();
    if (p.startAge < p.age) return fail((__T('s07.k044', '은퇴 나이는 현재 나이 이상이어야 합니다.')));
    if (p.accounts.every(function (a) { return a.balance === 0; })) return fail((__T('s07.k045', '계좌 잔액을 1개 이상 입력하세요.')));
    fetch('/api/v1/public/retirement/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), cache: 'no-store' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw Error(j.error || j.message || (__T('s07.k046', '계산에 실패했습니다.'))); return j; }); }).then(render).catch(function (e) { fail(e.message); });
  }
  function sched() { clearTimeout(timer); timer = setTimeout(calc, 250); }
  ranges.forEach(function (r, i) { r.addEventListener('input', function () { nums[i].value = Math.round(Number(r.value) / 10000); sched(); sync(); }); nums[i].addEventListener('input', sched); });
  [exp, trng].forEach(function (r) { r.addEventListener('input', sched); }); ins.forEach(function (e) { e.addEventListener('input', sched); }); tsel.addEventListener('change', sched);
  scBtns.forEach(function (b, i) { b.addEventListener('click', function () { sel = i; if (last) render(last); }); });
  var eb = cr.querySelector('button[aria-expanded]'); eb.addEventListener('click', function () { rowsOpen = !rowsOpen; eb.setAttribute('aria-expanded', rowsOpen); eb.textContent = rowsOpen ? (__T('s07.k047', '연도별 상세 결과 닫기')) : (__T('s07.k048', '연도별 상세 결과 보기')); if (last) render(last); });
  var ap = c1.querySelector('button.rounded-full'); ap.addEventListener('click', applyHome);
  X.set(c1.querySelector('.eyebrow').parentNode.parentNode.nextElementSibling, (__T('s07.k049', '홈 자산 적용을 누르면 내 계좌 잔액이 채워져요. 직접 바꿔서 계산해 볼 수도 있어요.')));
  X.set(sec.querySelector('.rounded-full.border.bg-surface'), (__T('s07.k050', '간편 계산 · 기준표 추정')));
  function applyHome() {
    return V.load().then(function (d) {
      if (!d.real) return; var s = { pension: 0, isa: 0, general: 0, us: 0 };
      d.accounts.forEach(function (a) { var k = /연금|IRP|DC/i.test(a.type + a.name) ? 'pension' : /ISA/i.test(a.type + a.name) ? 'isa' : 'general'; s[k] += a.total; });
      nums[0].value = Math.round(s.pension / 10000); nums[1].value = Math.round(s.isa / 10000); nums[2].value = Math.round(s.general / 10000); nums[3].value = 0; calc();
    });
  }
  window.HousePension.ready.then(sched);
  X.rules().then(function (r) { R = r; }).catch(function () { }).then(function () { return applyHome(); }).then(function () { if (!last) calc(); }).catch(function (e) { X.fail(sec, e); });
})();
