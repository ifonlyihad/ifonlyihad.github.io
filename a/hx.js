window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 시안(h4) 원본 마크업에 실데이터를 채우는 공통 도구(window.HX). 화면 마크업은 시안 그대로, 숫자·이름만 바꾼다. */
(function () {
  'use strict';
  var HX = window.HX = {};
  /* 시안의 예시 숫자가 잠깐 보이지 않도록, 값이 채워진 뒤(또는 3초 뒤) 화면을 보인다. */
  (function () {
    var st = document.createElement('style'); st.textContent = '.h4.hx-wait{opacity:0}.h4{transition:opacity .15s}'; document.head.appendChild(st);
    var box = document.querySelector('.h4'); if (!box) return; box.classList.add('hx-wait');
    var done = function () { box.classList.remove('hx-wait'); }; setTimeout(done, 3000);
    try { window.V3.load().then(done, done); } catch (e) { done(); }
  })();
  /* 텍스트 노드에서 from(앞뒤 공백 제외 전체 일치)을 to 로 바꾼다. all=false 면 첫 번째만. */
  HX.rep = function (root, from, to, all) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], t, hit = 0;
    while ((t = w.nextNode())) nodes.push(t);
    nodes.forEach(function (x) {
      if (all === false && hit) return;
      if (x.nodeValue.trim() === from) { x.nodeValue = x.nodeValue.replace(from, to); hit++; }
    });
    return hit;
  };
  /* 부분 문자열 치환(텍스트 노드 안) */
  HX.sub = function (root, from, to) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), t, hit = 0;
    while ((t = w.nextNode())) if (t.nodeValue.indexOf(from) >= 0) { t.nodeValue = t.nodeValue.split(from).join(to); hit++; }
    return hit;
  };
  /* 요소의 글자만 바꾼다(자식 svg 등은 유지). 마지막 텍스트 노드를 바꾸고 없으면 추가. */
  HX.set = function (el, text) {
    if (!el) return;
    var last = null;
    el.childNodes.forEach(function (c) { if (c.nodeType === 3 && c.nodeValue.trim()) last = c; });
    if (last) { last.nodeValue = last.nodeValue.replace(last.nodeValue.trim(), text); }
    else el.appendChild(document.createTextNode(text));
  };
  HX.$ = function (root, sel) { return root.querySelector(sel); };
  HX.$$ = function (root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };
  /* tpl 하나를 n개로 만들어 parent 안에 넣는다(기존 자식은 비운다). n=0 이면 빈 상태. */
  HX.fill = function (parent, tpl, items, fn) {
    var proto = tpl.cloneNode(true);
    parent.innerHTML = '';
    items.forEach(function (it, i) { var c = proto.cloneNode(true); fn(c, it, i); parent.appendChild(c); });
  };
  HX.text = function (root, sel, text) { var e = root.querySelector(sel); if (e) HX.set(e, text); return e; };
  HX.empty = function (root, msg) {
    var p = document.createElement('p'); p.className = 'text-[11px] text-quiet'; p.textContent = msg; return p;
  };
  HX.fail = function (root, e) { var p = document.createElement('p'); p.className = 'mt-3 text-[11px] text-bad'; p.textContent = (__T('hx.k001', '자료를 불러오지 못했어요(')) + (e && e.message || e) + ')'; root.appendChild(p); };
  /* 숫자 서식 */
  HX.krw = function (v) { return window.I18N ? I18N.fmt.won(v) : Math.round(v).toLocaleString('ko-KR') + (__T('hx.k002', '원')); };
  HX.manw = function (v) { var m = Math.round(v / 10000); return window.I18N ? I18N.fmt.man(v) : m.toLocaleString('ko-KR') + (__T('hx.k003', '만원')); };
  HX.pc = function (v, d) { return (v >= 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%'; };
})();
(function () {
  var X = window.HX;
  /* 제목(h3 글자)이 title 로 시작하는 카드 */
  X.card = function (root, title) {
    var hs = root.querySelectorAll('h3'), i;
    for (i = 0; i < hs.length; i++) if (hs[i].textContent.trim().indexOf(title) === 0) return hs[i].closest('.card-ledger') || hs[i].parentElement;
    return null;
  };
  X.pctTxt = function (v, d) { return v.toFixed(d == null ? 1 : d) + '%'; };
  X.url = function (h) { return (/^\/m(\/|$)/.test(location.pathname) && !/^\/(m|a|api)(\/|$)/.test(h)) ? '/m' + (h === '/' ? '/' : h) : h; };
  X.go = function (el, href) { if (el) el.addEventListener('click', function (e) { e.preventDefault(); location.href = X.url(href); }); };
  X.goBtns = function (root, map) { root.querySelectorAll('button').forEach(function (b) { for (var k in map) if (b.textContent.indexOf(k) >= 0) X.go(b, map[k]); }); };
  X.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
})();
/* 세금 간이 계산(04·06): 27년 절세계획과 같은 기준표·계산식(P27.calc). 모든 값은 추정치. */
(function () {
  var X = window.HX, cache = null;
  X.rules = function () {
    if (cache) return cache;
    var y = new Date().getFullYear();
    cache = (function next(list) {
      if (!list.length) return Promise.resolve(null);
      return fetch('/api/v1/public/taxcalc/rules?year=' + list[0], { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { return r.ok && d.values && !window.P27.missingKeys(d.values).length ? { v: d.values, year: list[0] } : next(list.slice(1)); }); }).catch(function () { return next(list.slice(1)); });
    })([y + 1, y, y - 1]);
    return cache;
  };
  /* 월 수령액(원) → 종합과세(금융소득)·사적연금 분리과세의 연 합계와 월 환산 */
  X.taxCalc = function (rules, monthly) {
    var a = Math.max(0, monthly) * 12, base = { type: 'LOCAL', fin: 0, pub: 0, priv: 0, property: 0, monthlySalary: 0 };
    var mk = function (o) { var r = window.P27.calc(rules.v, Object.assign({}, base, o)); return { tax: r.tax, hi: r.hi, net: a - r.tax - r.hi, m: { tax: r.tax / 12, hi: r.hi / 12, net: (a - r.tax - r.hi) / 12 } }; };
    return { annual: a, comp: mk({ fin: a }), pen: mk({ priv: a }) };
  };
})();
(function () {
  var X = window.HX, rc = {};
  X.rulesFor = function (y) {
    if (!rc[y]) rc[y] = fetch('/api/v1/public/taxcalc/rules?year=' + y, { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.values) throw new Error(y + (__T('hx.k004', '년 기준표를 불러오지 못했어요'))); var miss = window.P27.missingKeys(d.values); if (miss.length) throw new Error(y + (__T('hx.k005', '년 기준표 필수 항목 누락(')) + miss.length + (__T('hx.k006', '개)'))); return { v: d.values, year: y }; }); });
    return rc[y];
  };
  /* 월 기준 쌓은 막대(실수령·소득세·건보료). items: [{label, mark, net, tax, hi}] */
  X.stack = function (svg, items, mx, o) {
    o = Object.assign({ W: 534, H: 310, x0: 44, y0: 10, pw: 478, ph: 242, bw: 30, tk: 3, ly: 22 }, o || {});
    var x0 = o.x0, y0 = o.y0, pw = o.pw, ph = o.ph, bw = o.bw, tk = o.tk, step = pw / Math.max(1, items.length), h = '';
    h += '<g>'; for (var i = 0; i <= tk; i++) { var yy = y0 + ph - ph * i / tk; h += '<line stroke="var(--line)" stroke-dasharray="2 6" x1="' + x0 + '" y1="' + yy + '" x2="' + (x0 + pw) + '" y2="' + yy + '"></line><text text-anchor="end" x="' + (x0 - 8) + '" y="' + (yy + 4) + '" font-size="10" fill="var(--quiet)">' + (i ? Math.round(mx * i / tk / 10000) + (__T('hx.k007', '만')) : '0') + '</text>'; } h += '</g>';
    items.forEach(function (a, i) {
      var cx = x0 + step * (i + .5), base = 0; h += '<text text-anchor="middle" x="' + cx + '" y="' + (y0 + ph + o.ly) + '" font-size="10.5" fill="var(--ink-2)">' + a.label + '</text>' + (a.mark ? '<text text-anchor="middle" x="' + cx + '" y="' + (y0 + ph + o.ly + 13) + '" font-size="8.5" font-weight="600" fill="var(--amber)">' + a.mark + '</text>' : '');
      [['var(--sage)', a.net], ['var(--amber)', a.tax], ['var(--clay)', a.hi]].forEach(function (s, k) { var hh = Math.max(0, s[1] / mx * ph); h += '<path d="M ' + (cx - bw / 2) + ',' + (y0 + ph - base - hh) + ' h ' + bw + ' v ' + hh + ' h -' + bw + ' Z" fill="' + s[0] + '" fill-opacity="' + (k === 0 && !a.mark ? .68 : 1) + '"></path>'; base += hh; });
    });
    svg.setAttribute('viewBox', '0 0 ' + o.W + ' ' + o.H); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = 'width:100%;height:100%'; svg.innerHTML = h;
  };
})();
(function () {
  var X = window.HX;
  /* 선 그래프. series: [{name,col,pts:[[x,y]]}] x 는 나이, y 는 원. 반환: svg 안쪽 HTML */
  X.lines = function (svg, series, W, H, ylab) {
    var all = [].concat.apply([], series.map(function (s) { return s.pts; })); if (!all.length) { svg.innerHTML = ''; return; }
    var x0 = Math.min.apply(null, all.map(function (p) { return p[0]; })), x1 = Math.max.apply(null, all.map(function (p) { return p[0]; })), my = Math.max.apply(null, all.map(function (p) { return p[1]; })) || 1, L = 40, R = 10, T = 10, B = 26;
    var xf = function (a) { return L + (a - x0) / ((x1 - x0) || 1) * (W - L - R); }, yf = function (v) { return T + (1 - v / my) * (H - T - B); }, g = '';
    for (var i = 0; i <= 3; i++) { var yy = T + (H - T - B) * i / 3; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-dasharray="2 6"></line><text x="' + (L - 4) + '" y="' + (yy + 3) + '" text-anchor="end" font-size="9" fill="var(--quiet)">' + ylab(my * (3 - i) / 3) + '</text>'; }
    for (i = 0; i <= 4; i++) { var a = Math.round(x0 + (x1 - x0) * i / 4); g += '<text x="' + xf(a) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="var(--quiet)">' + a + (__T('hx.k008', '세') + '</text>'); }
    series.forEach(function (s) { g += '<path d="' + s.pts.map(function (p, k) { return (k ? 'L' : 'M') + xf(p[0]).toFixed(1) + ',' + yf(p[1]).toFixed(1); }).join(' ') + '" fill="none" stroke="' + s.col + '" stroke-width="2" stroke-linejoin="round"></path>'; });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = 'width:100%;height:' + H + 'px'; svg.innerHTML = g;
  };
  X.eok = function (v) { if (window.I18N) return I18N.fmt.eok(v); var a = v / 1e8; return (Math.abs(a) >= 10 ? a.toFixed(1) : a.toFixed(2)) + (__T('hx.k009', '억원')); };
  X.man0 = function (v) { return window.I18N ? I18N.fmt.man(v) : Math.round(v / 10000).toLocaleString('ko-KR') + (__T('hx.k003', '만원')); };
})();
