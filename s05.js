window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 05 연간 절세 계획 — 시안 원본 마크업, 계산은 기준표 + P27.calc(추정치). */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('tax-plan'), won = X.krw, y0 = new Date().getFullYear(), st = { y: y0 + 1, emp: false, fin: 8000000, pub: 12000000, priv: 15000000, wage: 0, prop: 0, month: false }, R = null;
  var sel = sec.querySelector('select'); sel.innerHTML = [y0 + 1, y0].map(function (y) { return '<option value="' + y + '"' + (y === st.y ? ' selected' : '') + '>' + y + (__T('s05.k001', '년') + '</option>'); }).join('');
  var grid = sec.querySelector('.xl\\:grid-cols-12'), A = grid.children[0], B = grid.children[1], low = sec.querySelectorAll('.xl\\:grid-cols-2 > .card-ledger'), S = low[0], T = low[1];
  var seg = A.querySelectorAll('.grid-cols-2.gap-1 > button'), range = A.querySelector('input[type=range]'), nums = A.querySelectorAll('input[type=number]'), rl = range.closest('label').querySelector('.num'), totBox = A.querySelectorAll('.bg-surface2\\/30 .num')[0], more = A.querySelector('button[aria-expanded]'), guide = A.querySelector('.bg-surface2\\/45 p');
  var pl = document.createElement('label'); pl.className = 'mt-3 block'; pl.hidden = true; pl.innerHTML = ('<span class="mb-1 flex items-center justify-between gap-2 text-[10px] font-medium text-ink2">' + __T('s05.k002', '재산 과세표준') + '<span class="text-[9px] font-normal text-quiet">' + __T('s05.k003', '만원') + '</span></span><span class="flex items-center rounded-lg border border-line bg-surface px-2.5 focus-within:border-forest"><input min="0" max="1000000" step="100" class="num w-full min-w-0 border-0 bg-transparent py-2 text-[11.5px] font-semibold text-ink outline-none" aria-label="' + __T('s05.k004', '재산 과세표준, 만원') + '" type="number" value="0"><span class="text-[9px] text-quiet">' + __T('s05.k003', '만원') + '</span></span>'); more.parentNode.insertBefore(pl, more.nextSibling);
  var pin = pl.querySelector('input'); A.querySelectorAll('input[type=number] + span').forEach(function (e) { e.style.whiteSpace = 'nowrap'; }); pl.querySelectorAll('input + span').forEach(function (e) { e.style.whiteSpace = 'nowrap'; });
  // 재산 과세표준: 내 설정(/settings)에 저장한 값이 있으면 불러오고, 없을 때만 여기서 입력한다.
  var saved = window.AptPicker ? window.AptPicker.saved() : null, px = document.createElement('div');
  px.className = 'mt-2 flex flex-wrap items-center gap-2 text-[10px] text-quiet'; px.hidden = true; px.setAttribute('data-i18n-done', '1');
  if (saved !== null) {
    st.prop = saved; pin.value = Math.round(saved / 10000); pin.readOnly = true;
    px.innerHTML = '<span>' + __T('apt.fromSettings', '내 설정에서 불러온 값입니다.') + '</span><a href="settings.html" class="underline">' + __T('apt.change', '내 설정에서 바꾸기') + '</a>';
  } else if (window.AptPicker) {
    px.innerHTML = '<button type="button" class="btn-quiet text-[11px]">' + __T('apt.find', '아파트 이름으로 찾기') + '</button><span aria-live="polite"></span>';
    px.querySelector('button').addEventListener('click', function () {
      window.AptPicker.open(function (r) {
        pin.value = Math.round(r.base / 10000); pin.dispatchEvent(new Event('input', { bubbles: true }));
        px.querySelector('span').textContent = __T('apt.used', '{p0} 전용 {p1}㎡ 기준', { p0: r.name, p1: r.size });
      });
    });
  }
  more.parentNode.insertBefore(px, pl.nextSibling);
  if (saved !== null) { pl.hidden = px.hidden = false; more.setAttribute('aria-expanded', true); }
  function inp(type, o) { return Object.assign({ type: type ? 'EMPLOYEE' : 'LOCAL', fin: 0, pub: 0, priv: 0, property: st.prop, monthlySalary: 0 }, o); }
  function scen() {
    var tot = st.fin + st.pub + st.priv + (st.emp ? st.wage : 0), c = function (o) { return window.P27.calc(R.v, o); };
    return [[(__T('s05.k005', '지역가입자 기준')).replace('지역가입자', st.emp ? (__T('s05.k006', '직장가입자')) : (__T('s05.k007', '지역가입자'))), c(inp(st.emp, { fin: st.fin, pub: st.pub, priv: st.priv, monthlySalary: st.wage / 12 })), st.emp ? (__T('s05.k008', '직장 기준')) : (__T('s05.k009', '지역 기준'))], [(__T('s05.k010', '사적연금 중심')), c(inp(st.emp, { priv: tot, monthlySalary: 0 })), (__T('s05.k010', '사적연금 중심'))], [(__T('s05.k011', '급여 소득 가정')), c(inp(true, { monthlySalary: tot / 12 })), (__T('s05.k011', '급여 소득 가정'))]].map(function (x) { return { label: x[2], head: x[0], r: x[1], tot: tot }; });
  }
  function draw() {
    if (!R) return; var sc, e;
    try { sc = scen(); } catch (err) { X.fail(sec, err); return; }
    var base = sc[0].r, tot = sc[0].tot, mn = window.I18N ? I18N.fmt.man(tot) : Math.round(tot / 10000).toLocaleString('ko-KR') + (__T('s05.k003', '만원')), who = st.emp ? (__T('s05.k012', '직장')) : (__T('s05.k013', '지역'));
    seg.forEach(function (b, i) { var on = (i === 1) === st.emp; b.setAttribute('aria-pressed', on); b.className = b.className.replace(/bg-forest text-paper2 shadow-sm|text-quiet hover:text-ink/, on ? 'bg-forest text-paper2 shadow-sm' : 'text-quiet hover:text-ink'); });
    X.set(rl, Math.round(st.fin / 10000).toLocaleString('ko-KR') + (__T('s05.k014', '만원 / 년'))); range.style.setProperty('--range-progress', st.fin / 1e8 * 100 + '%'); range.value = st.fin; range.setAttribute('aria-valuetext', Math.round(st.fin / 10000) + (__T('s05.k015', '만원 연간')));
    X.set(totBox, mn); X.set(guide, (__T('s05.k016', '세율·공제는 선택 연도(')) + R.year + (__T('s05.k017', '년) 기준표를 적용한 간이 추정이에요. 개인별 공제와 실제 보험료는 반영하지 않습니다.')));
    X.set(B.querySelector('h3 + p'), (__T('s05.k018', '총 입력') + ' ') + mn + (' ' + __T('s05.k019', '· 기준') + ' ') + who + (__T('s05.k020', '가입자'))); X.set(B.querySelector('.bg-amberSoft\\/55'), R.year + (__T('s05.k021', '년 기준표')));
    var tl = B.querySelectorAll('.sm\\:grid-cols-3 .num'); X.set(tl[0], won(base.net)); X.set(tl[1], won(base.tax)); X.set(tl[2], won(base.hi));
    var items = sc.map(function (s, i) { return { label: s.label, mark: i === 0 ? (__T('s05.k022', '현재')) : '', net: s.r.net / 12, tax: s.r.tax / 12, hi: s.r.hi / 12 }; }), mx = Math.max.apply(null, items.map(function (a) { return a.net + a.tax + a.hi; })) || 1;
    mx = Math.ceil(mx / 4 / 50000) * 50000 * 4; X.stack(B.querySelector('svg.recharts-surface'), items, mx, { W: 599, H: 270, x0: 43, y0: 12, pw: 548, ph: 218, bw: 80, tk: 4, ly: 16 });
    /* 민감도: 금융소득 0~1억, 월 세금+건보료 */
    var pts = []; for (var k = 0; k <= 10; k++) { var f = k * 1e7, r = window.P27.calc(R.v, inp(st.emp, { fin: f, pub: st.pub, priv: st.priv, monthlySalary: st.wage / 12 })); pts.push([f, (r.tax + r.hi) / 12]); }
    var P = []; for (k = 0; k <= 20; k++) { f = k * 5e6; r = window.P27.calc(R.v, inp(st.emp, { fin: f, pub: st.pub, priv: st.priv, monthlySalary: st.wage / 12 })); P.push({ f: f, net: r.net, tax: r.tax, hi: r.hi }); }
    var W = 429, H = 225, L = 48, Rr = 6, Tt = 10, Bb = 30, pw = W - L - Rr, ph = H - Tt - Bb, ni = [1e6, 2e6, 5e6, 1e7, 2e7, 3e7, 5e7, 1e8], nice = function (m) { return ni.filter(function (q) { return q * 4 >= m; })[0] || Math.ceil(m / 4); };
    var lm = nice(Math.max.apply(null, P.map(function (p) { return p.net; })) || 1) * 4, rm = nice(Math.max.apply(null, P.map(function (p) { return p.tax + p.hi; })) || 1) * 4;
    var xf = function (f) { return L + f / 1e8 * pw; }, yl = function (v) { return Tt + ph - v / lm * ph; }, yr = function (v) { return Tt + ph - v / rm * ph; }, g = '', ff = function (v) { return v.toFixed(1); };
    var curve = function (pt) { var d = 'M' + ff(pt[0][0]) + ',' + ff(pt[0][1]); for (var i = 0; i < pt.length - 1; i++) { var p0 = pt[i - 1] || pt[i], p1 = pt[i], p2 = pt[i + 1], p3 = pt[i + 2] || p2; d += 'C' + ff(p1[0] + (p2[0] - p0[0]) / 6) + ',' + ff(p1[1] + (p2[1] - p0[1]) / 6) + ',' + ff(p2[0] - (p3[0] - p1[0]) / 6) + ',' + ff(p2[1] - (p3[1] - p1[1]) / 6) + ',' + ff(p2[0]) + ',' + ff(p2[1]); } return d; };
    for (var i = 0; i <= 4; i++) { var yy = Tt + ph - ph * i / 4; g += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-dasharray="2 6"></line><text x="' + (L - 6) + '" y="' + (yy + 3) + '" text-anchor="end" font-size="9" fill="var(--quiet)">' + (window.I18N ? I18N.fmt.axisMan(lm * i / 4) : Math.round(lm * i / 4 / 1e4).toLocaleString('ko-KR') + __T('s05.k023', '만')) + ('</text><text x="') + (W - Rr - 2) + '" y="' + (yy - 3) + '" text-anchor="end" font-size="8" fill="var(--quiet)" opacity=".8">' + (window.I18N ? I18N.fmt.axisMan(rm * i / 4) : Math.round(rm * i / 4 / 1e4).toLocaleString('ko-KR') + __T('s05.k023', '만')) + ('</text>'); }
    g += '<line x1="' + xf(2e7) + '" x2="' + xf(2e7) + '" y1="' + Tt + '" y2="' + (Tt + ph) + '" stroke="var(--clay)" stroke-dasharray="4 4"></line><text x="' + (xf(2e7) - 5) + '" y="' + (Tt + 5) + ('" dy="0.71em" font-size="8" text-anchor="end" fill="var(--clay)">' + __T('s05.k024', '2,000만원 참고선') + '</text>');
    var area = function (top, bot, col, op) { var t = P.map(function (p) { return [xf(p.f), top(p)]; }), bt = P.map(function (p) { return [xf(p.f), bot(p)]; }).reverse(); return '<path d="' + curve(t) + 'L' + bt.map(function (q) { return ff(q[0]) + ',' + ff(q[1]); }).join('L') + 'Z" fill="' + col + '" fill-opacity="' + op + '"></path><path d="' + curve(t) + '" stroke="' + col + '" fill="none" stroke-width="1.6"></path>'; };
    g += area(function (p) { return yl(p.net); }, function () { return Tt + ph; }, 'var(--sage)', .45) + area(function (p) { return yr(p.tax); }, function () { return Tt + ph; }, 'var(--amber)', .55) + area(function (p) { return yr(p.tax + p.hi); }, function (p) { return yr(p.tax); }, 'var(--clay)', .55);
    [0, 5e7, 1e8].forEach(function (f) { g += '<text x="' + xf(f) + '" y="' + (H - 10) + '" text-anchor="' + (f === 0 ? 'start' : f === 1e8 ? 'end' : 'middle') + '" font-size="9" fill="var(--quiet)">' + (f ? (window.I18N ? I18N.fmt.axisMan(f) : f / 1e4 + __T('s05.k023', '만')) : '0') + '</text>'; });
    var ss = S.querySelector('svg.recharts-surface'); ss.setAttribute('viewBox', '0 0 ' + W + ' ' + H); ss.removeAttribute('width'); ss.removeAttribute('height'); ss.style.cssText = 'width:100%;height:' + H + 'px'; ss.innerHTML = g; X.set(S.querySelector('.rounded-full.border'), who + (' ' + __T('s05.k025', '기준')));
    /* 표 */
    var rows = T.querySelectorAll('tbody tr'), div = st.month ? 12 : 1, vals = [function (s) { return s.tot; }, function (s) { return s.r.net; }, function (s) { return s.r.tax; }, function (s) { return s.r.hi; }, function (s) { return s.r.net / 12; }];
    T.querySelectorAll('thead th').forEach(function (th, i) { if (i) X.set(th, sc[i - 1].head); });
    rows.forEach(function (tr, ri) { var tds = tr.querySelectorAll('td'); sc.forEach(function (s, ci) { X.set(tds[ci], won(vals[ri](s) / (ri === 4 ? 1 : div))); }); });
    X.set(T.querySelector('.eyebrow'), 'Comparison table · ' + (st.month ? (__T('s05.k026', '월')) : (__T('s05.k027', '연간')))); var mb = T.querySelector('button'); mb.firstChild.nodeValue = st.month ? (__T('s05.k028', '연 단위로 비교') + ' ') : (__T('s05.k029', '월 단위로 비교') + ' ');
    if (st.month) { var ths = T.querySelectorAll('tbody th'); X.set(ths[4], (__T('s05.k030', '월 실수령'))); }
  }
  function load() { X.rulesFor(st.y).then(function (r) { R = r; draw(); }).catch(function (e) { X.fail(sec, e); }); }
  seg.forEach(function (b, i) { b.addEventListener('click', function () { st.emp = i === 1; draw(); }); });
  range.addEventListener('input', function () { st.fin = Number(range.value); draw(); });
  [['pub', 1], ['priv', 1], ['wage', 1]].forEach(function (k, i) { nums[i].value = k[0] === 'wage' ? 0 : st[k[0]] / 10000; nums[i].addEventListener('input', function () { st[k[0]] = Math.max(0, Number(nums[i].value) || 0) * 10000; draw(); }); });
  pin.addEventListener('input', function () { st.prop = Math.max(0, Number(pin.value) || 0) * 10000; draw(); });
  more.addEventListener('click', function () { pl.hidden = !pl.hidden; px.hidden = pl.hidden; more.setAttribute('aria-expanded', !pl.hidden); });
  sel.addEventListener('change', function () { st.y = Number(sel.value); load(); });
  T.querySelector('button').addEventListener('click', function () { st.month = !st.month; draw(); });
  X.goBtns(T, { '기본 세금·건보 설명 보기': 'tax.html' }); X.goBtns(sec, { '기본 세금·건보 설명 보기': 'tax.html' });
  Promise.resolve(V.taxSummary()).then(function (t) { if (t && t.ok !== false) { var f = Number(t.fin_c != null ? t.fin_c : t.fin_b); if (isFinite(f) && f > 0) st.fin = Math.min(1e8, Math.round(f / 500000) * 500000); } }).catch(function () { }).then(load);
})();
