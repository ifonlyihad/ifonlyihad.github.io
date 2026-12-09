window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 04 세금·건보 — 시안 원본 마크업, 계산은 기준표 + P27.calc(추정치). 금액·방식은 직접 바꿔볼 수 있다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('tax'), won = X.krw, st = { m: 3000000, way: 'comp', f: 'all' }, R = null, NS = 'http://www.w3.org/2000/svg';
  X.goBtns(sec, { '연간 절세계획': 'plan27.html', '금액 바꿔보기': 'simulate.html', '내 금액으로 직접 계산하기': 'easy-tax.html', '바꿔보기': 'simulate.html' });
  var top = sec.querySelectorAll('.lg\\:grid-cols-12 > div'), A = top[0], B = top[1], tip = sec.querySelector('.mt-4.overflow-hidden');
  function man(v) { return window.I18N ? I18N.fmt.man(v) : Math.round(v / 10000).toLocaleString('ko-KR') + (__T('s04.k001', '만원')); }
  function bars(r) {
    var v = R.v, a = r.annual, m = st.m, k = 1 + v.local_income_surtax_rate, ded = v.basic_personal_deduction, hr = v.health_insurance_rate + v.long_term_care_rate;
    function biz(rate) { var inc = a * (1 - rate), tax = window.P27.prog(v, Math.max(0, inc - ded)) * k, hi = inc * hr; return { m: { tax: tax / 12, hi: hi / 12, net: (a - tax - hi) / 12 } }; }
    var emp = window.P27.calc(v, { type: 'EMPLOYEE', fin: 0, pub: 0, priv: 0, property: 0, monthlySalary: m }), pub = window.P27.calc(v, { type: 'LOCAL', fin: 0, pub: a, priv: 0, property: 0, monthlySalary: 0 });
    var mk = function (x) { return { m: { tax: x.tax / 12, hi: x.hi / 12, net: (a - x.tax - x.hi) / 12 } }; };
    return [[(__T('s04.k002', '종합과세')), r.comp, 'comp', 'comp'], [(__T('s04.k003', '사적연금')), r.pen, 'pen', 'pen'], [(__T('s04.k004', '근로소득')), mk(emp), 'work', 'work'], [(__T('s04.k005', '사업 60%')), biz(.6), 'b60', 'work'], [(__T('s04.k006', '사업 0%')), biz(0), 'b0', 'work'], [(__T('s04.k007', '공적연금')), mk(pub), 'pub', 'pen']];
  }
  function chart(r) {
    var svg = B.querySelector('svg.recharts-surface'), FL = { all: 1, pen: 1, comp: 1, work: 1 }, all = bars(r).filter(function (x) { return st.f === 'all' || x[3] === st.f; });
    var W = 534, Hh = 310, x0 = 44, y0 = 10, pw = 478, ph = 242, mx = st.m, y = function (v) { return y0 + ph - v / mx * ph; }, step = pw / all.length, h = '<defs></defs>';
    h += '<g class="recharts-cartesian-grid">'; for (var i = 0; i <= 3; i++) { var yy = y0 + ph - ph * i / 3; h += '<line stroke="var(--line)" stroke-dasharray="2 6" fill="none" x1="' + x0 + '" y1="' + yy + '" x2="' + (x0 + pw) + '" y2="' + yy + '"></line>'; } h += '</g>';
    h += '<g class="recharts-xAxis">'; all.forEach(function (a, i) { var cx = x0 + step * (i + .5); h += '<text text-anchor="middle" x="' + cx + '" y="274" font-size="10.5" fill="var(--ink-2)">' + a[0] + '</text>' + (a[2] === st.way ? '<text text-anchor="middle" x="' + cx + ('" y="287" font-size="8.5" font-weight="600" fill="var(--amber)">' + __T('s04.k008', '현재') + '</text>') : ''); }); h += '</g>';
    h += '<g class="recharts-yAxis">'; for (i = 0; i <= 3; i++) h += '<text text-anchor="end" x="36" y="' + (y0 + ph - ph * i / 3 + 4) + '" font-size="10" fill="var(--quiet)">' + (i ? Math.round(mx * i / 3 / 10000) + (__T('s04.k009', '만')) : '0') + '</text>'; h += '</g>';
    all.forEach(function (a, i) { var cx = x0 + step * (i + .5) - 15, o = a[2] === st.way ? 1 : .68, m = a[1].m, base = 0; [['net', 'var(--sage)', m.net], ['tax', 'var(--amber)', m.tax], ['hi', 'var(--clay)', m.hi]].forEach(function (s) { var hh = Math.max(0, s[2] / mx * ph); h += '<path d="M ' + cx + ',' + (y0 + ph - base - hh) + ' h 30 v ' + hh + ' h -30 Z" fill="' + s[1] + '" fill-opacity="' + (s[0] === 'net' ? o : 1) + '"></path>'; base += hh; }); });
    svg.innerHTML = h; svg.setAttribute('aria-label', (__T('s04.k010', '받는 방식별 월 실수령액 비교 막대 차트')));
  }
  function draw() {
    if (!R) return; var r = X.taxCalc(R, st.m), m = r[st.way].m, g = st.m, pr = function (v) { return g > 0 ? v / g * 100 : 0; }, mn = man(g);
    X.set(sec.querySelector('h2'), mn + (__T('s04.k011', '이 들어오면, 실제로 얼마가 남을까요?')));
    X.set(A.querySelector('.flex.items-center.gap-1 + p'), (__T('s04.k012', '총수익') + ' ') + won(g) + (' ' + __T('s04.k013', '· 간이 추정')));
    var ps = A.querySelectorAll('p'); ps.forEach(function (p) { if (/^총수익 /.test(p.textContent.trim()) && /간이 추정이에요/.test(p.textContent)) X.set(p, (__T('s04.k012', '총수익') + ' ') + won(g) + (' ' + __T('s04.k014', '기준의 간이 추정이에요. 다른 소득과 공제에 따라 실제 금액은 달라집니다.'))); });
    X.set(A.querySelector('.num.text-\\[34px\\]'), won(m.net)); A.querySelector('strong').textContent = pr(m.net).toFixed(1) + '%';
    var bar = A.querySelectorAll('.h-3 > div'); [m.net, m.tax, m.hi].forEach(function (v, i) { bar[i].style.width = pr(v) + '%'; bar[i].title = [(__T('s04.k015', '실수령') + ' '), (__T('s04.k016', '소득세') + ' '), (__T('s04.k017', '건강보험료') + ' ')][i] + won(v); });
    var rows = A.querySelectorAll('.divide-y > div .text-right'); [m.net, m.tax, m.hi].forEach(function (v, i) { var q = rows[i].querySelectorAll('p'); X.set(q[0], won(v)); X.set(q[1], pr(v).toFixed(1) + '%'); });
    X.set(A.querySelector('.border-t.pt-3 .num'), won(m.tax + m.hi) + ' · ' + pr(m.tax + m.hi).toFixed(1) + '%');
    var tag = A.querySelector('.rounded-full.px-2\\.5'); X.set(tag, st.way === 'comp' ? (__T('s04.k018', '종합과세 선택')) : (__T('s04.k019', '사적연금 선택')));
    X.set(B.querySelector('h3 + p'), (__T('s04.k020', '똑같이 월') + ' ') + mn + (__T('s04.k021', '이어도, 어떤 방식으로 받느냐에 따라 남는 돈이 달라져요.'))); X.set(B.querySelector('.font-mono.text-\\[9\\.5px\\].rounded-full, span.rounded-full.font-mono'), (__T('s04.k022', '막대 전체 =') + ' ') + mn); X.set(B.querySelector('.ml-auto.font-mono'), (__T('s04.k023', '간이 추정 · 월') + ' ') + mn + (' ' + __T('s04.k024', '기준')));
    chart(r);
    var d = r.pen.m.net - r.comp.m.net, rowsT = tip.querySelectorAll('.space-y-2\\.5 .num'); X.set(rowsT[0], won(r.comp.m.net)); X.set(rowsT[1], won(r.pen.m.net));
    X.set(tip.querySelector('.p-5.sm\\:p-6.lg\\:col-span-5 > div > p'), mn + (' ' + __T('s04.k025', '기준, 한 달 차이')));
    var df = tip.querySelectorAll('.rounded-xl.border p'); X.set(df[0], (d >= 0 ? (__T('s04.k003', '사적연금')) : (__T('s04.k002', '종합과세'))) + (__T('s04.k026', '이 더 남는 금액'))); X.set(df[1], (__T('s04.k027', '월') + ' ') + won(Math.abs(d))); X.set(df[2], (__T('s04.k028', '연') + ' ') + won(Math.abs(d) * 12));
  }
  B.querySelectorAll('.chip').forEach(function (c) { var t = c.textContent.trim(); c.addEventListener('click', function () { st.f = t === '전체' ? 'all' : t === '연금' ? 'pen' : t === '근로·사업' ? 'work' : 'comp'; B.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('chip-active', x === c); x.setAttribute('aria-pressed', x === c); }); draw(); }); });
  tip.querySelectorAll('button').forEach(function (b) { if (/바꿔보기/.test(b.textContent)) b.onclick = function () { st.way = 'pen'; draw(); }; });
  X.rules().then(function (r) { R = r; if (!r) { A.querySelector('.num.text-\\[34px\\]').textContent = (__T('s04.k029', '기준표 없음')); return; } draw(); }).catch(function (e) { X.fail(sec, e); });
})();
