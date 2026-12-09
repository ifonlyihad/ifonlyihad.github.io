window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 08 은퇴 생활비 — 시안 원본 마크업. 계산은 화면에 적은 가정(수익률·물가·예비액)을 그대로 쓰는 단순 시뮬레이션이며, 자산 초기값은 내 계좌 합계. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('retirement'), n = V.n, KEY = 'ifonlyi.retire.v2', cap = 40;
  var rg = sec.querySelectorAll('input[type=range]'), nm = sec.querySelectorAll('input[type=number]');
  var I = { age: rg[0], ret: rg[1], exp: rg[2], hor: rg[3], asset: rg[4], pub: nm[0], priv: nm[1], oth: nm[2], tax: nm[3], hi: nm[4], r: rg[5], inf: rg[6] }, DEF = { age: 55, ret: 60, exp: 3000000, hor: 30, asset: 0, pub: 0, priv: 0, oth: 0, tax: 0, hi: 0, r: 4, inf: 2 };
  sec.querySelectorAll('input[type=number] + span').forEach(function (e) { e.style.whiteSpace = 'nowrap'; });
  var model = nm[2].closest('label'), box = document.createElement('div');
  function field(title, unit, attrs) { var l = model.cloneNode(true); l.querySelectorAll('[data-i18n],[data-i18n-attr]').forEach(function (e) { e.removeAttribute('data-i18n'); e.removeAttribute('data-i18n-attr'); }); var s = l.querySelectorAll('span'); s[1].textContent = title; s[2].textContent = unit; var i = l.querySelector('input'); ['min', 'max', 'step'].forEach(function (k) { i.removeAttribute(k); }); Object.keys(attrs).forEach(function (k) { i.setAttribute(k, attrs[k]); }); i.value = ''; i.setAttribute('aria-label', title); l.querySelector('input + span').textContent = unit; box.appendChild(l); return i; }
  var HOUSE = field('주택연금: 집 시세', '억원', { min: 0, step: 0.1 }), YOUNG = field('부부 중 어린 나이(지금)', '세', { min: 20, max: 100, step: 1, placeholder: '내 나이' });
  var hpNote = document.createElement('p'); hpNote.className = 'text-[10px] text-quiet'; hpNote.style.cssText = 'grid-column:1/-1;margin:0';
  box.style.cssText = 'grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px'; box.appendChild(hpNote); model.parentNode.appendChild(box);
  var card = X.card(sec, (__T('s08.k001', '먼저 기본 계획'))), res = sec.querySelector('.rounded-2xl.border'), cmp = X.card(sec, (__T('s08.k002', '은퇴 나이에 따라'))), prj = X.card(sec, (__T('s08.k003', '월 지출·소득과')));
  function vspan(el) { var l = el.closest('label'); return l && l.querySelector('span > span:last-child'); }
  function eok(v) { if (window.I18N) return I18N.fmt.eok(v); var a = v / 1e8; return (Math.abs(a) >= 10 ? a.toFixed(1) : a.toFixed(2)) + (__T('s08.k004', '억원')); }
  function man(v) { return window.I18N ? I18N.fmt.man(v) : Math.round(v / 10000).toLocaleString('ko-KR') + (__T('s08.k005', '만원')); }
  function val() { var o = {}; for (var k in I) o[k] = n(I[k].value); ['exp', 'asset'].forEach(function (k) { o[k] = n(I[k].value); }); ['pub', 'priv', 'oth', 'tax', 'hi'].forEach(function (k) { o[k] = n(I[k].value) * 10000; }); o.house = n(HOUSE.value); o.young = YOUNG.value === '' ? o.age : n(YOUNG.value); return o; }
  var pension = window.HousePension.monthly;
  function joinAge(p, ret) { return p.young + (ret - p.age); }
  function sim(p, ret) {
    var bal = p.asset * Math.pow(1 + p.r / 100, Math.max(0, ret - p.age)), start = bal, rows = [], dep = null, hp = pension(p.house, joinAge(p, ret)), inc = p.pub + p.priv + p.oth + hp;
    for (var k = 0; k < cap; k++) {
      var e = p.exp * Math.pow(1 + p.inf / 100, k), t = p.tax * Math.pow(1 + p.inf / 100, k), h = p.hi * Math.pow(1 + p.inf / 100, k), draw = Math.max(0, e + t + h - inc) * 12;
      if (dep == null && bal < draw) dep = k + (draw > 0 ? bal / draw : 0);
      var end = Math.max(0, bal - draw) * (1 + p.r / 100); rows.push({ age: ret + k, e: e, t: t, h: h, inc: inc, draw: draw, end: end }); bal = end;
    }
    return { hp: hp, inc: inc, start: start, rows: rows, dep: dep, sustain: dep == null ? cap : dep };
  }
  function sync() { for (var k in I) { var s = vspan(I[k]); if (!s) continue; var v = n(I[k].value); s.textContent = { age: v + (__T('s08.k006', '세')), ret: v + (__T('s08.k006', '세')), exp: man(v), hor: v + (__T('s08.k007', '년')), asset: eok(v), r: v.toFixed(2) + '%', inf: v.toFixed(1) + '%' }[k] || (I[k].type==='number'&&k!=='tax'&&k!=='hi'?(__T('s08.k008', '만원 / 월')):s.textContent); I[k].style.setProperty('--range-progress', ((v - I[k].min) / (I[k].max - I[k].min) * 100) + '%'); if (I[k].type === 'range') I[k].setAttribute('aria-valuetext', s.textContent); }
    var p = val(); X.set(sec.querySelector('.rounded-full.border.border-line.bg-surface, .inline-flex.rounded-full'), (__T('s08.k009', '입력하면 바로 다시 계산'))); var tot = sec.querySelector('.rounded-full.bg-sageSoft, span.rounded-full'); }
  function draw() {
    sync(); var p = val(), S = sim(p, p.ret), goal = p.hor, ok = S.dep == null || S.dep >= goal, last = S.rows[Math.min(goal, cap) - 1], inc = S.inc, tgtAge = p.ret + goal;
    var tops = sec.querySelectorAll('.rounded-full.border'); tops.forEach(function (e) { if (/월 소득|합계/.test(e.textContent)) {} });
    var sumEl = null; sec.querySelectorAll('span').forEach(function (e) { if (/^합계 /.test(e.textContent.trim())) sumEl = e; }); if (sumEl) sumEl.textContent = (__T('s08.k010', '합계') + ' ') + man(inc) + (' ' + __T('s08.k011', '/ 월'));
    var pill = res.querySelector('span.rounded-full'), h3 = res.querySelector('h3'), pp = h3.nextElementSibling, kp = res.querySelectorAll('.num');
    
    pill.className = pill.className.replace(/text-good|text-bad/, ok ? 'text-good' : 'text-bad'); pill.lastChild.nodeValue = ok ? (__T('s08.k012', '목표 기간 안에 유지될 수 있어요')) : (__T('s08.k013', '목표 기간 전에 소진될 수 있어요'));
    X.set(h3, ok ? tgtAge + (__T('s08.k014', '세 목표 시점에도 자산이 남을 것으로 보여요.')) : (p.ret + Math.floor(S.dep)) + (__T('s08.k015', '세쯤 자산이 소진될 것으로 보여요.')));
    X.set(pp, p.ret + (__T('s08.k016', '세 은퇴 · 은퇴 시점 예상 자산') + ' ') + eok(S.start) + (' ' + __T('s08.k017', '· 월 소득') + ' ') + man(inc));
    X.set(kp[0], S.dep == null ? cap + (__T('s08.k018', '년+')) : Math.floor(S.dep) + (__T('s08.k007', '년') + ' ') + Math.round((S.dep % 1) * 12) + (__T('s08.k019', '개월'))); X.set(kp[1], goal + (__T('s08.k020', '년 ·') + ' ') + tgtAge + (__T('s08.k006', '세'))); X.set(kp[2], eok(last ? last.end : 0)); X.set(kp[3], man(Math.max(0, p.exp + p.tax + p.hi - inc)));
    var bar = res.querySelector('.h-1\\.5 > div'); bar.style.width = (S.dep == null ? 100 : Math.min(100, S.dep / goal * 100)) + '%'; bar.className = bar.className.replace(/bg-forest|bg-bad/, ok ? 'bg-forest' : 'bg-bad');
    var lab = res.querySelectorAll('.justify-between.text-\\[8\\.5px\\] span'); X.set(lab[0], (__T('s08.k021', '은퇴') + ' ') + p.ret + (__T('s08.k006', '세'))); X.set(lab[1], (__T('s08.k022', '목표') + ' ') + tgtAge + (__T('s08.k006', '세')));
    /* 비교: 은퇴 나이별 유지 기간 */
    var f1 = function (v) { return v.toFixed(1); }, nice = [1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 300, 500, 1000, 2000, 5000], pick = function (m, u) { return (nice.filter(function (q) { return q * u * 4 >= m; })[0] || Math.ceil(m / u / 4)) * u * 4; };
    var curve = function (pt) { var d = 'M' + f1(pt[0][0]) + ',' + f1(pt[0][1]); for (var i = 0; i < pt.length - 1; i++) { var p0 = pt[i - 1] || pt[i], p1 = pt[i], p2 = pt[i + 1], p3 = pt[i + 2] || p2; d += 'C' + f1(p1[0] + (p2[0] - p0[0]) / 6) + ',' + f1(p1[1] + (p2[1] - p0[1]) / 6) + ',' + f1(p2[0] - (p3[0] - p1[0]) / 6) + ',' + f1(p2[1] - (p3[1] - p1[1]) / 6) + ',' + f1(p2[0]) + ',' + f1(p2[1]); } return d; };
    /* 비교: 은퇴 나이별 유지 기간 (시안 348x230) */
    var bars = []; for (var a0 = p.age; a0 <= p.age + 20; a0++) bars.push([a0, sim(p, a0).sustain]);
    X.set(cmp.querySelector('.rounded-full'), (__T('s08.k022', '목표') + ' ') + goal + (__T('s08.k007', '년')));
    var W = 348, H = 230, L = 24, R = 6, T = 8, B = 30, mxv = Math.ceil(Math.max(cap, goal) / 10) * 10, PW = W - L - R, PH = H - T - B, bw = PW / bars.length, yv = function (v) { return T + PH - v / mxv * PH; }, g = '';
    for (var i = 0; i <= 4; i++) { var yy = T + PH * i / 4; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-dasharray="2 6"></line><text x="' + (L - 8) + '" y="' + yy + '" dy="0.355em" text-anchor="end" font-size="9" fill="var(--quiet)">' + Math.round(mxv * (4 - i) / 4) + (__T('s08.k007', '년') + '</text>'); }
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (T + PH) + '" y2="' + (T + PH) + '" stroke="var(--line)"></line>';
    bars.forEach(function (b, k) { var x = L + bw * k + bw * .12, w = bw * .76, y = yv(Math.min(b[1], mxv)), h = T + PH - y, r = Math.min(4, w / 2, h); g += '<path d="M' + f1(x) + ',' + f1(y + r) + 'A' + r + ',' + r + ',0,0,1,' + f1(x + r) + ',' + f1(y) + 'L' + f1(x + w - r) + ',' + f1(y) + 'A' + r + ',' + r + ',0,0,1,' + f1(x + w) + ',' + f1(y + r) + 'L' + f1(x + w) + ',' + (T + PH) + 'L' + f1(x) + ',' + (T + PH) + 'Z" fill="var(--sage)" fill-opacity="' + (b[0] === p.ret ? 1 : .75) + '"></path>'; if (k % 2 === 0) g += '<text x="' + f1(x + w / 2) + '" y="' + (T + PH + 8) + '" dy="0.71em" text-anchor="middle" font-size="9" fill="var(--quiet)">' + b[0] + '</text>'; });
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yv(goal) + '" y2="' + yv(goal) + '" stroke="var(--amber)" stroke-dasharray="5 4"></line><text x="' + (W - R - 5) + '" y="' + (yv(goal) + 5) + ('" dy="0.71em" text-anchor="end" font-size="9" fill="var(--amber-ink)">' + __T('s08.k022', '목표') + '</text>');
    var s1 = cmp.querySelector('svg.recharts-surface'); s1.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s1.removeAttribute('width'); s1.removeAttribute('height'); s1.style.cssText = 'width:100%;height:100%'; s1.innerHTML = g;
    /* 흐름 (시안 510x230) */
    X.set(prj.querySelector('.rounded-full.border'), (__T('s08.k021', '은퇴') + ' ') + p.ret + (__T('s08.k023', '세 시작')));
    var rows = S.rows.slice(0, goal), W2 = 510, L2 = 36, R2 = 38, PW2 = W2 - L2 - R2, n2 = rows.length, xs = function (k) { return L2 + PW2 * k / Math.max(1, n2); };
    var m1 = pick(Math.max.apply(null, rows.map(function (r) { return r.e; }).concat([S.inc, 1])), 10000), m2 = pick(Math.max.apply(null, rows.map(function (r) { return r.end; }).concat([S.start, 1])), 1e8);
    var y1 = function (v) { return T + PH - v / m1 * PH; }, y2 = function (v) { return T + PH - v / m2 * PH; }, g2 = '';
    for (i = 0; i <= 4; i++) { var y3 = T + PH * i / 4; g2 += '<line x1="' + L2 + '" x2="' + (W2 - R2) + '" y1="' + y3 + '" y2="' + y3 + '" stroke="var(--line)" stroke-dasharray="2 6"></line><text x="' + (L2 - 8) + '" y="' + y3 + '" dy="0.355em" text-anchor="end" font-size="8.5" fill="var(--quiet)">' + (window.I18N ? I18N.fmt.axisMan(m1 * (4 - i) / 4) : Math.round(m1 * (4 - i) / 4 / 10000).toLocaleString('ko-KR') + __T('s08.k005', '만원')) + ('</text><text x="') + (W2 - R2 + 8) + '" y="' + y3 + '" dy="0.355em" font-size="8.5" fill="var(--quiet)">' + Math.round(m2 * (4 - i) / 4 / 1e8) + (__T('s08.k024', '억') + '</text>'); }
    g2 += '<line x1="' + L2 + '" x2="' + (W2 - R2) + '" y1="' + (T + PH) + '" y2="' + (T + PH) + '" stroke="var(--line)"></line>';
    for (var k = 0; k <= n2; k += 2) g2 += '<text x="' + f1(xs(k)) + '" y="' + (T + PH + 8) + '" dy="0.71em" text-anchor="middle" font-size="9" fill="var(--quiet)">' + (p.ret + k) + '</text>';
    var bal = [[xs(0), y2(S.start)]].concat(rows.map(function (r, k) { return [xs(k + 1), y2(r.end)]; })), ln = function (fn, y) { return rows.map(function (r, k) { return [xs(k), y(fn(r))]; }).concat([[xs(n2), y(fn(rows[n2 - 1] || { e: 0, t: 0, h: 0, inc: 0 }))]]); };
    g2 += '<path d="' + curve(bal) + 'L' + f1(xs(n2)) + ',' + (T + PH) + 'L' + f1(xs(0)) + ',' + (T + PH) + 'Z" fill="var(--sage)" fill-opacity=".14"></path><path d="' + curve(bal) + '" fill="none" stroke="var(--forest)" stroke-width="2"></path>';
    [[function (r) { return r.e; }, 'var(--clay)', 2], [function (r) { return r.inc; }, 'var(--forest-2)', 2], [function (r) { return r.t; }, 'var(--amber)', 1.5], [function (r) { return r.h; }, 'var(--ink-2)', 1.5]].forEach(function (q) { g2 += '<path d="' + curve(ln(q[0], y1)) + '" fill="none" stroke="' + q[1] + '" stroke-width="' + q[2] + '"></path>'; });
    var s2 = prj.querySelector('svg.recharts-surface'); s2.setAttribute('viewBox', '0 0 ' + W2 + ' ' + H); s2.removeAttribute('width'); s2.removeAttribute('height'); s2.style.cssText = 'width:100%;height:100%'; s2.innerHTML = g2;
    var note = sec.querySelector('.bg-surface2\\/40 p, p.text-\\[9px\\]:last-of-type'); sec.querySelectorAll('p').forEach(function (e) { if (/^은퇴 전에는 추가 저축/.test(e.textContent.trim())) X.set(e, (__T('s08.k025', '은퇴 전에는 추가 저축·인출 없이 자산이 연') + ' ') + p.r.toFixed(2) + (__T('s08.k026', '%로 증가하고, 은퇴 후에는 생활비와 입력한 세금·건보료 예비액이 연') + ' ') + p.inf.toFixed(1) + (__T('s08.k027', '%씩 오르며 연금·기타소득은 고정된다고 가정합니다. 시장 변동, 연금 물가연동, 실제 세금·건강보험료와 개인별 상황은 반영하지 않은 이해용 계산이며 재무·세무 자문이 아닙니다.'))); });
    var ja = joinAge(p, p.ret);
    hpNote.textContent = window.HousePension.note(p.house, ja);
    window.__retire = { p: p, S: S };
  }
  function store() { try { localStorage.setItem(KEY + '.house', JSON.stringify({ house: HOUSE.value, young: YOUNG.value })); } catch (e) { /* 아래에서 알린다 */ } var o = {}; for (var k in I) o[k] = I[k].value; try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function load() { try { var hv = JSON.parse(localStorage.getItem(KEY + '.house') || 'null'); if (hv) { HOUSE.value = hv.house; YOUNG.value = hv.young; } var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!o) return false; for (var k in I) if (o[k] != null) I[k].value = o[k]; return true; } catch (e) { return false; } }
  function reset(asset) { HOUSE.value = ''; YOUNG.value = ''; for (var k in I) I[k].value = ['pub', 'priv', 'oth', 'tax', 'hi'].indexOf(k) >= 0 ? 0 : DEF[k]; I.asset.value = asset != null ? asset : 0; }
  var homeAsset = 0;
  function csv() { var w = window.__retire; if (!w) return; var L = ['나이,월 생활비,세금 예비액,건보료 예비액,연금·기타소득,연 인출,연말 자산'].concat(w.S.rows.slice(0, w.p.hor).map(function (r) { return [r.age, Math.round(r.e), Math.round(r.t), Math.round(r.h), Math.round(r.inc), Math.round(r.draw), Math.round(r.end)].join(','); })); var b = new Blob(['﻿' + L.join('\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'retirement.csv'; document.body.appendChild(a); a.click(); a.remove(); }
  sec.querySelectorAll('button').forEach(function (b) { var t = b.textContent.trim();
    if (t === '조건 저장') b.addEventListener('click', function () { var ok = store(); b.lastChild.nodeValue = ok ? (' ' + __T('s08.k028', '저장했어요')) : (' ' + __T('s08.k029', '저장 실패')); setTimeout(function () { b.lastChild.nodeValue = (' ' + __T('s08.k030', '조건 저장')); }, 1800); });
    else if (t === '불러오기') b.addEventListener('click', function () { if (load()) draw(); });
    else if (/초기화/.test(t)) { b.addEventListener('click', function () { reset(homeAsset); draw(); }); }
    else if (t === 'CSV') b.addEventListener('click', csv); else if (t === '인쇄') b.addEventListener('click', function () { window.print(); });
    else if (/내 자산 구성/.test(t)) X.go(b, 'assets.html'); else if (/연금 수령 방식/.test(t)) X.go(b, 'simulate.html'); });
  X.set(card.querySelector('.rounded-full'), (__T('s08.k031', '직접 입력'))); X.set(sec.querySelector('.eyebrow + h3 + span, h3 + span.rounded-full'), (__T('s08.k031', '직접 입력')));
  Object.keys(I).forEach(function (k) { I[k].addEventListener('input', draw); });
  X.set(sec.querySelector('h2 + p'), (__T('s08.k032', '자산·연금·생활비를 바꾸며 목표 기간과 예상 자산 소진 시점을 함께 살펴보세요. 모든 수치는 입력한 가정에 따른 예시입니다.')));
  [HOUSE, YOUNG].forEach(function (i) { i.addEventListener('input', draw); });
  window.HousePension.ready.then(draw);
  V.load().then(function (d) { homeAsset = Math.round(d.accounts.reduce(function (s, a) { return s + a.total; }, 0) / 1e7) * 1e7; reset(homeAsset); load(); draw(); }).catch(function () { reset(0); draw(); });
})();
