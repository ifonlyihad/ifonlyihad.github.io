window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 02 자산 — 시안 원본 마크업에 실데이터를 채운다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX, H = window.H5; if (!V || !X || !H) return;
  var sec = document.getElementById('assets'), n = V.n, C = 2 * Math.PI * 76;
  X.goBtns(sec, { '포트폴리오 관리': 'portfolio.html', '성과와 비교하기': 'performance.html', '이 구성으로 성과 보기': 'performance.html' });
  /* 시안의 예시 금액이 남지 않게: 값을 못 채우는 카드는 제목과 안내만 남긴다. */
  function blank(c, msg) { if (!c) return; var h = c.querySelector('h3'); c.innerHTML = '<h3 class="text-[15px] font-semibold text-ink">' + X.esc(h ? h.textContent.trim() : '') + '</h3><p class="mt-2 text-[11px] text-quiet">' + msg + '</p>'; }
  /* 번역 키가 붙은 칸은 키를 떼고 쓴다(번역이 예시 금액을 다시 덮지 않게). 언어와 상관없이 키로 찾는다. */
  function put(root, key, text) { var e = root.querySelector('[data-i18n="assets3.' + key + '"]') || root.querySelector('[data-v="' + key + '"]'); if (e) { e.removeAttribute('data-i18n'); e.setAttribute('data-v', key); e.textContent = text; } }
  function failed(c, e) { blank(c, X.esc(__T('hx.k001', '자료를 불러오지 못했어요(') + (e && e.message || e) + ')')); }
  function noData(msg) {
    [(__T('s02.k021', '월별 분배금')), (__T('s02.k022', '금융소득 경계선')), (__T('s02.k023', '월 보수'))].forEach(function (t) { blank(X.card(sec, t), msg); });
 [(__T('s02.k001', '자산 구성')), (__T('s02.k002', '자산 구성표'))].forEach(function (t) { var c = X.card(sec, t); if (c) { c.innerHTML = '<h3 class="text-[15px] font-semibold text-ink">' + t + '</h3><p class="mt-2 text-[11px] text-quiet">' + msg + '</p>'; } }); }
  V.load().then(function (d) {
    if (!d.real || !d.accounts.length) { noData((__T('s02.k003', '계좌를 등록하면 자산 구성이 나타나요.'))); return; }
    var A = d.accounts, tot = A.reduce(function (s, a) { return s + a.total; }, 0);
    /* 자산 종류별(종목 대신 종류 이름이 code 다). 예수금은 따로 한 칸. */
    var COLORS = ['var(--forest)', 'var(--sage)', '#526d91', '#b0413e', '#8a6fb0', '#3f9aa6', '#c7773b'], by = {};
    d.holdings.forEach(function (h) { by[h.code] = (by[h.code] || 0) + h.value; });
    var cats = Object.keys(by).sort(function (x, y) { return by[y] - by[x]; }).map(function (k, i) { var one = d.holdings.filter(function (h) { return h.code === k; }); return [one[0].name, one[0].usd ? __T('s02.k005', '달러 자산 · 환율 반영') : __T('s02.k007', '원화 자산'), COLORS[i % COLORS.length], by[k]]; });
    cats.push([__T('s02.k008', '원화·달러 현금'), __T('s02.k009', '예수금'), 'var(--amber)', A.reduce(function (s, a) { return s + a.cash; }, 0)]);
    cats = cats.filter(function (c) { return c[3] > 0; });
    var pc = function (v) { return tot > 0 ? v / tot * 100 : 0; };
    var c1 = X.card(sec, (__T('s02.k001', '자산 구성'))), c2 = X.card(sec, (__T('s02.k002', '자산 구성표')));
    X.set(c1.querySelector('p.text-quiet'), (__T('s02.k010', '예수금 포함 ·') + ' ') + cats.length + (__T('s02.k011', '개 자산군'))); X.set(c1.querySelector('span.font-mono'), X.krw(tot));
    var svg = c1.querySelector('svg'), circles = svg.querySelectorAll('circle'), base = circles[0].outerHTML, seg = circles[1], cum = 0, html = base;
    cats.forEach(function (c) { var len = pc(c[3]) / 100 * C, e = seg.cloneNode(false); e.setAttribute('stroke', c[2]); e.setAttribute('stroke-dasharray', Math.max(0, len - 4) + ' ' + (C - Math.max(0, len - 4))); e.setAttribute('stroke-dashoffset', -cum); cum += len; html += e.outerHTML; });
    svg.innerHTML = html; svg.setAttribute('aria-label', (__T('s02.k012', '자산 구성 도넛 차트.') + ' ') + cats.map(function (c) { return c[0] + ' ' + Math.round(pc(c[3])) + '%'; }).join(', '));
    var ctr = c1.querySelector('.pointer-events-none'), sp = ctr.querySelectorAll('span'), sel = null;
    X.set(sp[1], X.manw(tot));
    var lg = c1.querySelector('.space-y-1'), tpl = lg.children[0];
    function show(i) { sel = sel === i ? null : i; X.set(sp[0], sel == null ? (__T('s02.k013', '총자산')) : cats[sel][0]); X.set(sp[1], X.manw(sel == null ? tot : cats[sel][3])); X.set(sp[2], sel == null ? (__T('s02.k014', '예수금 포함')) : X.pctTxt(pc(cats[sel][3])) + (' ' + __T('s02.k015', '· 총자산 대비'))); lg.querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-pressed', sel === j); }); svg.querySelectorAll('circle').forEach(function (e, j) { if (j > 0) e.setAttribute('opacity', sel == null || sel === j - 1 ? 1 : 0.3); }); }
    X.fill(lg, tpl, cats, function (b, c, i) { b.querySelector('span').style.background = c[2]; var s = b.querySelectorAll('span.block'); X.set(s[0], c[0]); X.set(s[1], X.krw(c[3])); X.set(b.querySelector('span.num.text-\\[13px\\]'), X.pctTxt(pc(c[3]))); b.addEventListener('click', function () { show(i); }); });
    svg.querySelectorAll('circle').forEach(function (e, j) { if (j > 0) e.addEventListener('click', function () { show(j - 1); }); });
    /* 구성표 */
    X.set(c2.querySelector('strong'), X.krw(tot));
    var dv = c2.querySelector('.divide-y'), rt = dv.children[0];
    X.fill(dv, rt, cats, function (r, c) { r.querySelector('.rounded-full').style.background = c[2]; var ps = r.querySelectorAll('p'); X.set(ps[0], c[0]); X.set(ps[1], c[1]); X.set(ps[2], X.krw(c[3])); X.set(ps[3], X.pctTxt(pc(c[3]))); var bar = r.querySelector('.h-full'); bar.style.width = pc(c[3]) + '%'; bar.style.background = c[2]; });
    var top = cats.slice().sort(function (a, b) { return b[3] - a[3]; })[0], cash = cats.filter(function (c) { return c[2] === 'var(--amber)'; })[0], hl = c2.querySelector('p.text-ink2, .bg-sageSoft\\/40 p:last-child, p:has(strong)');
    var ip = c2.querySelectorAll('p'); ip.forEach(function (p) { if (p.querySelector('strong') && /가장 커요/.test(p.textContent)) hl = p; });
    if (hl) hl.innerHTML = X.esc(top[0]) + (__T('s02.k016', '이') + ' ' + '<strong class="font-semibold text-ink">') + X.pctTxt(pc(top[3])) + ('</strong>' + __T('s02.k017', '로 가장 커요. 현금 비중은') + ' ') + X.pctTxt(cash ? pc(cash[3]) : 0) + (__T('s02.k018', '예요.'));
    put(c2, 'k033', (__T('s02.k019', '자산') + ' ') + cats.length + (__T('s02.k020', '종 · 예수금 포함')));
    /* 분배금·경계선·월 보수 */
    var cd = X.card(sec, (__T('s02.k021', '월별 분배금'))), cb = X.card(sec, (__T('s02.k022', '금융소득 경계선'))), cf = X.card(sec, (__T('s02.k023', '월 보수')));
    H.divByMonth(d).then(function (m) {
      var ks = []; var now = new Date(), y = now.getFullYear(), mo = now.getMonth() + 1;
      for (var i = 11; i >= 0; i--) { var yy = y, mm = mo - i; while (mm < 1) { mm += 12; yy--; } ks.push(yy + '-' + (mm < 10 ? '0' + mm : mm)); }
      var v = ks.map(function (k) { return m[k] || 0; }), cur = v[11], prev = v[10], mx = Math.max.apply(null, v), sum = v.reduce(function (s, x) { return s + x; }, 0), nz = v.filter(function (x) { return x > 0; }).length, avg = nz ? sum / nz : 0;
      var chg = cur - prev, bd = cd.querySelector('.bg-sageSoft.rounded-full'), nums = cd.querySelectorAll('.num');
      if (!mx) { cd.querySelector('.mt-4.flex.items-end').innerHTML = ('<span class="text-[11px] text-quiet">' + __T('s02.k024', '최근 12개월 분배금 기록이 없어요.') + '</span>'); cd.querySelector('.mt-4:not(.flex)').innerHTML = ''; if (bd) bd.remove(); cd.querySelectorAll('p.num, .mt-2.flex, .border-t').forEach(function (e) { e.remove(); }); return; }
      X.set(nums[0], X.krw(cur));
      var sub = cd.querySelector('p.num.mt-1\\.5'); X.set(sub, (__T('s02.k025', '지난달')) + (prev ? (__T('s02.k026', '보다') + ' ') + (chg >= 0 ? '+' : '-') + X.krw(Math.abs(chg)) + ' (' + X.pc(chg / prev * 100) + ')' : (' ' + __T('s02.k027', '분배금 없음'))));
      if (bd) { if (prev) X.set(bd, X.pc(chg / prev * 100)); else bd.remove(); }
      var wrap = cd.querySelector('.h-\\[150px\\]'), bt = wrap.querySelector('button'), line = wrap.querySelector('.border-dashed');
      line.style.bottom = (avg / mx * 100) + '%';
      wrap.querySelectorAll('button').forEach(function (b) { b.remove(); });
      ks.forEach(function (k, i) { var b = bt.cloneNode(true), s = b.querySelector('span'); b.setAttribute('aria-label', k + (' ' + __T('s02.k028', '분배금') + ' ') + X.krw(v[i])); s.style.height = v[i] > 0 ? (v[i] / mx * 100) + '%' : '4px'; if (!v[i]) s.style.opacity = .5; s.style.animationDelay = i * 28 + 'ms'; s.className = s.className.replace(/bg-sage\/55|bg-amber/, i === 11 ? 'bg-amber' : 'bg-sage/55'); wrap.appendChild(b); });
      var lb = cd.querySelectorAll('.mt-1\\.5 span, span.font-mono'); var labs = []; cd.querySelectorAll('span').forEach(function (s) { if (/^\d{1,2}월$/.test(s.textContent.trim())) labs.push(s); });
      labs.forEach(function (s, i) { s.textContent = Number(ks[i].slice(5)) + (__T('s02.k029', '월')); });
      put(cd, 'k065', (__T('s02.k025', '지난달') + ' ') + X.krw(prev)); put(cd, 'k066', (__T('s02.k030', '월평균') + ' ') + X.krw(avg) + (' ' + __T('s02.k031', '· 누적') + ' ') + X.krw(sum));
    }).catch(function (e) { failed(cd, e); });
    V.taxSummary().then(function (s) {
      var th = n(s && s.comp_threshold) || 20000000;
      if (!s || s.ok === false || !isFinite(Number(s.fin_b))) { cb.querySelector('.num').textContent = '–'; return; }
      var fin = n(s.fin_b), r = fin / th * 100, ps = cb.querySelectorAll('p');
      X.set(cb.querySelector('p.num.text-\\[26px\\]'), X.krw(fin)); 
      var p3 = cb.querySelector('p.mt-1\\.5'); p3.innerHTML = (__T('s02.k032', '종합과세 기준') + ' ') + V.man(th) + (__T('s02.k033', '의') + ' ' + '<strong class="font-semibold text-forest">') + X.pctTxt(r) + '</strong>';
      cb.querySelector('.h-full').style.width = Math.min(100, Math.max(1, r)) + '%'; cb.querySelector('.font-mono span:last-child').textContent = V.man(th);
      X.set(cb.querySelector('.bg-surface2\\/60 .num'), X.krw(Math.max(0, th - fin)));
      var st = r >= 100 ? (__T('s02.k034', '초과')) : r >= 70 ? (__T('s02.k035', '주의')) : (__T('s02.k036', '안전')); put(cb, 'k069', st); put(cb, 'k077', st + (' ' + __T('s02.k037', '구간'))); put(cb, 'k078', (__T('s02.k038', '기준의') + ' ') + X.pctTxt(r));
      if (r >= 70) { cb.querySelectorAll('.text-good').forEach(function (e) { e.classList.replace('text-good', 'text-bad'); }); cb.querySelectorAll('.bg-good').forEach(function (e) { e.classList.replace('bg-good', 'bg-bad'); }); cb.querySelectorAll('.bg-sageSoft').forEach(function (e) { e.classList.replace('bg-sageSoft', 'bg-claySoft'); }); }
    }).catch(function (e) { failed(cb, e); });
    H.feeInfo(d).then(function (f) {
      if (!f || !f.rows.length || !f.known) { blank(cf, (__T('s02.k039', '보수 정보가 있는 종목이 없어요.'))); return; }
      var mon = f.ann / 12;
      X.set(cf.querySelector('p.num'), X.krw(mon)); cf.querySelector('p.mt-1\\.5').innerHTML = (__T('s02.k040', '총자산의') + ' ' + '<strong class="font-semibold text-forest">') + X.pctTxt(f.all > 0 ? f.ann / f.all * 100 : 0, 3) + '</strong>';
      var rows = f.rows.filter(function (o) { return o.ann != null && o.ann > 0; }).slice(0, 3), cols = ['var(--forest)', 'var(--sage)', 'var(--amber)'], bar = cf.querySelector('.h-2\\.5.flex'), lg = cf.querySelector('.space-y-1\\.5');
      var tpl = bar.children[0], lt = lg.children[0], bs = '', ls = '';
      bar.innerHTML = ''; lg.innerHTML = '';
      rows.forEach(function (o, i) { var b = tpl.cloneNode(true); b.title = o.name + ' ' + X.krw(o.ann / 12); b.style.width = (o.ann / f.ann * 100) + '%'; b.style.background = cols[i]; bar.appendChild(b); var l = lt.cloneNode(true); l.querySelector('.rounded-full').style.background = cols[i]; var sp = l.querySelectorAll('span'); sp[1].textContent = o.name; sp[2].textContent = X.krw(o.ann / 12); lg.appendChild(l); });
      put(cf, 'k095', (__T('s02.k041', '연') + ' ') + X.krw(f.ann));
    }).catch(function (e) { failed(cf, e); });
  }).catch(function (e) { X.fail(sec, e); });
})();
