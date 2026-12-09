window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 03 성과 — 시안 원본 마크업, 선은 /api/portfolios/chart_data(등록 포트폴리오)에서 읽는다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('performance'), n = V.n, COL = ['var(--forest)', 'var(--amber)', 'var(--sage)', 'var(--forest-2)', 'var(--bad)'];
  var days = 1825, off = {}, D = null, PER = [30, 90, 180, 365, 1825];
  X.goBtns(sec, { '포트폴리오 관리': '/portfolio' }); X.go(sec.querySelector('a[href="#assets"]'), '/assets');
  var card = sec.querySelector('.card-ledger.overflow-hidden'), per = card.querySelectorAll('.rounded-full.border.bg-surface2\\/60 > button'), chipRow = card.querySelector('.pt-4.flex, .flex.flex-wrap.items-center.gap-2.px-5'), chipT = chipRow.querySelector('button').cloneNode(true), range = chipRow.querySelector('span.ml-auto'), plot = card.querySelector('.h-\\[300px\\]'), tiles = card.querySelector('.sm\\:grid-cols-3'), tileT = tiles.children[0].cloneNode(true), sumBox = card.querySelector('.border-t.bg-surface2\\/50'), sumP = sumBox.querySelector('p');
  function series(d) { return (d && d.series || []).map(function (s, i) { var p = (s.points || []).filter(function (x) { return x.total_return != null; }); if (p.length < 2) return { name: s.name, col: COL[i % 5], pts: [] }; var a = 1 + n(p[0].total_return) / 100; return { name: s.name, col: COL[i % 5], pts: p.map(function (x) { return { d: x.date, v: (1 + n(x.total_return) / 100) / a * 100 }; }) }; }); }
  function svg(S) {
    var on = S.filter(function (s) { return s.pts.length > 1 && !off[s.name]; });
    if (!on.length) return ('<div class="flex h-full items-center justify-center text-[11px] text-quiet">' + __T('s03.k001', '표시할 선이 없어요.') + '</div>');
    var all = [].concat.apply([], on.map(function (s) { return s.pts; })), mn = Math.min.apply(null, all.map(function (p) { return p.v; })), mx = Math.max.apply(null, all.map(function (p) { return p.v; }));
    mn = Math.min(mn, 100); mx = Math.max(mx, 100);
    var raw = (mx - mn) / 4 || 1, nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500], st = nice.filter(function (q) { return q >= raw; })[0] || raw; mn = Math.floor(mn / st) * st; mx = mn + st * 4; if (mx < Math.max.apply(null, all.map(function (p) { return p.v; }))) { mx += st; }
    var W = 940, H = 340, L = 42, R = 64, T = 18, B = 38, PX = W - R, PY = H - B, dates = all.map(function (p) { return p.d; }).sort(), t0 = Date.parse(dates[0]), t1 = Date.parse(dates[dates.length - 1]) || t0 + 1;
    var Xf = function (t) { return L + (t - t0) / (t1 - t0 || 1) * (PX - L); }, Yf = function (v) { return T + (mx - v) / (mx - mn) * (PY - T); }, g = '', f1 = function (x) { return x.toFixed(1); };
    var rows = Math.round((mx - mn) / st);
    for (var i = 0; i <= rows; i++) { var v = mn + st * i, y = f1(Yf(v)), pc = v - 100; g += '<line x1="' + L + '" x2="' + PX + '" y1="' + y + '" y2="' + y + '" stroke="var(--line)" stroke-dasharray="2 6"></line><text x="' + (L - 8) + '" y="' + y + '" dy="0.355em" text-anchor="end" font-size="10.5" fill="var(--quiet)">' + v.toFixed(0) + '</text><text x="' + (PX + 8) + '" y="' + y + '" dy="0.355em" font-size="10.5" fill="var(--quiet)">' + (pc > 0 ? '+' : '') + pc.toFixed(0) + '%</text>'; }
    var span = (t1 - t0) / 864e5, nt = 12;
    for (i = 0; i <= nt; i++) { var tt = t0 + (t1 - t0) * i / nt, dd = new Date(tt), yy = String(dd.getFullYear()).slice(2), mm = ('0' + (dd.getMonth() + 1)).slice(-2), dy = ('0' + dd.getDate()).slice(-2); g += '<text x="' + f1(Xf(tt)) + '" y="' + (PY + 14) + '" text-anchor="middle" font-size="10.5" fill="var(--quiet)">' + (span > 400 ? yy + '.' + mm : mm + '.' + dy) + '</text>'; }
    g += '<line x1="' + L + '" x2="' + PX + '" y1="' + f1(Yf(100)) + '" y2="' + f1(Yf(100)) + '" stroke="var(--line-strong)" stroke-dasharray="4 5"></line>';
    g += '<line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + PY + '" stroke="var(--line-strong)" stroke-dasharray="3 4"></line><text x="' + (L + 5) + '" y="' + (T + 11) + ('" font-size="10" fill="var(--quiet)">' + __T('s03.k002', '시작') + '</text>');
    g += '<line x1="' + PX + '" x2="' + PX + '" y1="' + T + '" y2="' + PY + '" stroke="var(--line-strong)" stroke-dasharray="3 4"></line><text x="' + (PX - 5) + '" y="' + (T + 11) + ('" text-anchor="end" font-size="10" fill="var(--forest)">' + __T('s03.k003', '오늘') + '</text>');
    var thin = function (pts) { var N = 60; if (pts.length <= N) return pts; var o = [], step = (pts.length - 1) / (N - 1); for (var j = 0; j < N; j++) { var a = Math.round(j * step), b = Math.round((j + 1) * step), sl = pts.slice(Math.max(0, a - Math.floor(step / 2)), Math.min(pts.length, a + Math.ceil(step / 2) + 1)), v = sl.reduce(function (t, q) { return t + q.v; }, 0) / sl.length; o.push(j === 0 || j === N - 1 ? pts[a] : { d: pts[a].d, v: v }); } return o; };
    var smooth = function (pt) { var d = 'M' + f1(pt[0][0]) + ',' + f1(pt[0][1]); for (var j = 0; j < pt.length - 1; j++) { var p0 = pt[j - 1] || pt[j], p1 = pt[j], p2 = pt[j + 1], p3 = pt[j + 2] || p2; d += 'C' + f1(p1[0] + (p2[0] - p0[0]) / 6) + ',' + f1(p1[1] + (p2[1] - p0[1]) / 6) + ',' + f1(p2[0] - (p3[0] - p1[0]) / 6) + ',' + f1(p2[1] - (p3[1] - p1[1]) / 6) + ',' + f1(p2[0]) + ',' + f1(p2[1]); } return d; };
    var DASH = ['', '', '5 4', '2 3', '8 4'], first = on[0], paths = on.map(function (s, k) { var tp = thin(s.pts), d = smooth(tp.map(function (p) { return [Xf(Date.parse(p.d)), Yf(p.v)]; })), area = ''; if (k === 0) { area = '<path d="' + d + ' L' + f1(Xf(Date.parse(tp[tp.length - 1].d))) + ',' + PY + ' L' + f1(Xf(Date.parse(tp[0].d))) + ',' + PY + ' Z" fill="url(#perfFill)" stroke="none"></path>'; } return area + '<path d="' + d + '" fill="none" stroke="' + s.col + '" stroke-width="' + (k === 0 ? 2.4 : 1.9) + '" stroke-linejoin="round"' + (DASH[k] ? ' stroke-dasharray="' + DASH[k] + '"' : '') + '></path>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + ('" class="h-full w-full" style="width:100%;height:100%" role="img" aria-label="' + __T('s03.k004', '포트폴리오 비교 차트') + '"><defs><linearGradient id="perfFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--forest)" stop-opacity="0.16"></stop><stop offset="100%" stop-color="var(--forest)" stop-opacity="0"></stop></linearGradient></defs>') + g + paths + '</svg>';
  }
  function draw() {
    var S = series(D), shown = S.filter(function (s) { return s.pts.length > 1; }), ret = function (s) { return s.pts[s.pts.length - 1].v - 100; }, mine = shown[0];
    per.forEach(function (b, i) { var on = PER[i] === days; b.setAttribute('aria-pressed', on); b.className = b.className.replace(/bg-forest text-paper2 shadow-sm|text-quiet hover:text-ink/, on ? 'bg-forest text-paper2 shadow-sm' : 'text-quiet hover:text-ink'); });
    chipRow.querySelectorAll('button').forEach(function (b) { b.remove(); });
    S.forEach(function (s) { var b = chipT.cloneNode(true); b.querySelector('span').style.background = s.col; b.lastChild.removeAttribute('data-i18n'); b.lastChild.textContent = s.name; b.setAttribute('aria-pressed', !off[s.name]); b.style.opacity = off[s.name] ? .45 : 1; b.addEventListener('click', function () { off[s.name] = !off[s.name]; draw(); }); chipRow.insertBefore(b, range); });
    range.textContent = shown.length ? shown.map(function (s) { return s.pts[0].d; }).sort()[0].replace(/-/g, '.') + ' — ' + shown.map(function (s) { return s.pts[s.pts.length - 1].d; }).sort().pop().replace(/-/g, '.') : '';
    plot.innerHTML = svg(S); plot.setAttribute('aria-label', (__T('s03.k005', '포트폴리오 비교 차트.') + ' ') + shown.map(function (s) { return s.name + ' ' + X.pc(ret(s), 2); }).join(', '));
    tiles.innerHTML = ''; tiles.className = tiles.className.replace(/sm:grid-cols-\d/, 'sm:grid-cols-' + Math.max(1, Math.min(4, S.length)));
    S.forEach(function (s) { var t = tileT.cloneNode(true), p = t.querySelector('p'), r = s.pts.length > 1 ? ret(s) : null; t.querySelector('.rounded-full').style.background = s.col; X.set(t.querySelector('span.text-quiet'), s.name); X.set(p, r == null ? '–' : X.pc(r, 2)); p.className = p.className.replace(/text-(good|bad)/, r == null ? 'text-quiet' : r >= 0 ? 'text-good' : 'text-bad'); tiles.appendChild(t); });
    if (mine && shown.length > 1) { var o = shown.slice(1).map(function (s) { return [s.name, ret(mine) - ret(s)]; }).sort(function (x, y) { return y[1] - x[1]; }), w = o[o.length - 1]; sumP.innerHTML = ('<strong class="font-semibold text-ink"></strong>' + __T('s03.k006', '이(가)') + ' ' + '<span></span>' + __T('s03.k007', '보다') + ' ' + '<strong class="font-semibold text-ink"></strong>' + __T('s03.k008', '이에요.')); var ss = sumP.querySelectorAll('strong'); ss[0].textContent = mine.name; sumP.querySelector('span').textContent = w[0]; ss[1].textContent = Math.abs(w[1]).toFixed(1) + '%p ' + (w[1] >= 0 ? (__T('s03.k009', '높은 성과')) : (__T('s03.k010', '낮은 성과'))); }
    else sumP.textContent = shown.length ? (__T('s03.k011', '비교할 다른 포트폴리오가 없어요. 포트폴리오 관리에서 비교용 포트폴리오를 추가해 보세요.')) : (__T('s03.k012', '이 기간에 계산할 수 있는 기록이 없어요.'));
  }
  /* 지수 선 3개(ETF 일봉, data/index.json). 포트폴리오와 같은 기간만, 기간 첫날 대비 수익률로 넣는다. */
  var IDX = fetch('/data/index.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  function withIndex(d) {
    return IDX.then(function (list) {
      var f = new Date(); f.setDate(f.getDate() - days);
      var from = f.getFullYear() + '-' + ('0' + (f.getMonth() + 1)).slice(-2) + '-' + ('0' + f.getDate()).slice(-2);
      var extra = list.map(function (x) {
        var b = x.bars.filter(function (p) { return p[0] >= from; });
        return { name: x.name, points: b.map(function (p) { return { date: p[0], total_return: (p[1] / b[0][1] - 1) * 100 }; }) };
      });
      return { days: d.days, series: (d.series || []).concat(extra) };
    });
  }
  function go() { return V.J('/api/portfolios/chart_data?days=' + days).then(withIndex).then(function (d) { D = d; draw(); }).catch(function (e) { X.fail(sec, e); }); }
  per.forEach(function (b, i) { b.addEventListener('click', function () { days = PER[i]; go(); }); });
  X.set(sec.querySelector('.border-t.pt-0, p.mt-3.text-right'), (__T('s03.k013', '수익률은 기간 첫날을 100으로 둔 상대 지수예요. 비교 선은 등록한 포트폴리오와 지수 대신 넣은 ETF(KODEX 200·SPY·QQQ) 가격이며, 배당·분배금 재투자와 세금은 반영하지 않았습니다.')));
  go();
})();
