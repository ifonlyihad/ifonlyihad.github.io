window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 06 절세 시뮬레이션 — 시안 원본 마크업, 계산은 기준표 + P27.calc(추정치). */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('simulate'), won = X.krw, st = { m: 3000000, way: 'comp' }, R = null;
  X.goBtns(sec, { '간편 은퇴 계산': 'easy-tax.html' });
  var cards = sec.querySelectorAll('.lg\\:grid-cols-12 > .card-ledger'), L = cards[0], Rt = cards[1];
  var big = L.querySelector('.num.text-\\[32px\\]'), range = L.querySelector('input[type=range]'), chips = L.querySelectorAll('.chip'), ways = L.querySelectorAll('.grid.gap-2 > button');
  var AMT = [2000000, 3000000, 5000000, 10000000];
  function sync() { range.value = st.m; range.style.setProperty('--range-progress', ((st.m - range.min) / (range.max - range.min) * 100) + '%'); range.setAttribute('aria-valuetext', won(st.m)); big.textContent = Math.round(st.m / 10000).toLocaleString('ko-KR'); chips.forEach(function (c, i) { var on = AMT[i] === st.m; c.classList.toggle('chip-active', on); c.classList.toggle('bg-surface2/40', !on); c.setAttribute('aria-pressed', on); }); }
  function draw() {
    sync(); if (!R) { return; }
    var r = X.taxCalc(R, st.m), W = ['comp', 'pen'], m = r[st.way], g = st.m, pr = function (v) { return g > 0 ? v / g * 100 : 0; };
    ways.forEach(function (b, i) {
      var on = W[i] === st.way, dot = b.querySelector('span.rounded-full'); b.setAttribute('aria-pressed', on);
      b.className = b.className.replace(/border-forest bg-sageSoft\/45 shadow-\[inset_0_0_0_1px_var\(--forest\)\]|border-line bg-surface2\/30 hover:border-lineStrong hover:bg-surface2\/60/, on ? 'border-forest bg-sageSoft/45 shadow-[inset_0_0_0_1px_var(--forest)]' : 'border-line bg-surface2/30 hover:border-lineStrong hover:bg-surface2/60');
      dot.className = dot.className.replace(/border-forest bg-forest text-paper2|border-lineStrong text-transparent/, on ? 'border-forest bg-forest text-paper2' : 'border-lineStrong text-transparent');
      X.set(b.querySelector('.num'), (__T('s06.k001', '실수령') + ' ') + X.manw(r[W[i]].m.net));
    });
    X.set(Rt.querySelector('.rounded-full.border'), st.way === 'comp' ? (__T('s06.k002', '금융소득 종합과세')) : (__T('s06.k003', '사적연금 16.5% 분리과세')));
    var big2 = Rt.querySelector('.num.text-\\[34px\\]'); big2.textContent = won(m.m.net);
    X.set(Rt.querySelector('.rounded-2xl p.mt-2'), (__T('s06.k004', '총수익') + ' ') + won(g) + (__T('s06.k005', '의') + ' ') + pr(m.m.net).toFixed(1) + (__T('s06.k006', '% · 공제') + ' ') + pr(m.m.tax + m.m.hi).toFixed(1) + '%');
    var bars = Rt.querySelectorAll('.rounded-2xl .flex.h-2 > div'); [m.m.net, m.m.tax, m.m.hi].forEach(function (v, i) { bars[i].style.width = pr(v) + '%'; });
    var tiles = Rt.querySelectorAll('.grid-cols-3.gap-2')[0].children; [m.m.net, m.m.tax, m.m.hi].forEach(function (v, i) { var ps = tiles[i].querySelectorAll('p'); X.set(ps[0], won(v)); X.set(ps[1], pr(v).toFixed(1) + '%'); });
    var yr = Rt.querySelectorAll('.border-line.bg-surface2\\/30 .grid-cols-3 p.num'); [m.net, m.tax, m.hi].forEach(function (v, i) { X.set(yr[i], won(v)); });
    var dm = r.pen.m.net - r.comp.m.net, better = dm >= 0 ? 'pen' : 'comp', nm = better === 'pen' ? (__T('s06.k003', '사적연금 16.5% 분리과세')) : (__T('s06.k002', '금융소득 종합과세')), box = Rt.querySelector('.border-amber\\/35'), ps = box.querySelectorAll('p');
    if (Math.abs(dm) < 1) { X.set(ps[0], (__T('s06.k007', '두 방식의 실수령액이 같아요'))); X.set(ps[1], (__T('s06.k008', '이 금액에서는 방식에 따른 차이가 없어요.'))); }
    else { X.set(ps[0], nm + (__T('s06.k009', '가 월') + ' ') + won(Math.abs(dm)) + (' ' + __T('s06.k010', '더 유리해요'))); X.set(ps[1], (__T('s06.k011', '같은') + ' ') + X.manw(g) + (__T('s06.k012', '을 받아도 세금과 건보료 차이로 연') + ' ') + won(Math.abs(dm) * 12) + (__T('s06.k013', '이 달라져요.'))); }
    var ap = box.querySelector('button'); ap.hidden = better === st.way; ap.firstChild.nodeValue = (__T('s06.k014', '적용') + ' '); ap.onclick = function () { st.way = better; draw(); };
    var pb = Rt.querySelector('.badge-base, span.bg-amberSoft'); if (pb) X.set(pb, better === st.way ? (__T('s06.k015', '더 유리한 방식')) : (__T('s06.k016', '비교 기준')));
    var dl = Rt.querySelectorAll('details p'); if (dl.length > 4) { X.set(dl[0], (__T('s06.k017', '· 사적연금: 기준표의 연금소득 공제·분리과세율을 적용하고 건보료는 기준표 규칙을 따라요'))); X.set(dl[1], (__T('s06.k018', '· 종합과세: 기준표의 누진세율 + 지방소득세, 건보료는 기준표 규칙을 따라요'))); [(__T('s06.k019', '근로소득')), (__T('s06.k020', '사업소득')), (__T('s06.k021', '공적연금'))].forEach(function (k, i) { dl[2 + i].style.display = 'none'; }); X.set(dl[5], '※ ' + R.year + (__T('s06.k022', '년 기준표로 계산한 추정치이며 실제 세액·보험료와 다를 수 있고 투자·세무 자문이 아닙니다.'))); }
  }
  range.addEventListener('input', function () { st.m = Number(range.value); draw(); });
  chips.forEach(function (c, i) { c.addEventListener('click', function () { st.m = AMT[i]; draw(); }); });
  ways.forEach(function (b, i) { b.addEventListener('click', function () { st.way = ['comp', 'pen'][i]; draw(); }); });
  sync(); X.rules().then(function (r) { R = r; if (!r) { Rt.querySelector('.num.text-\\[34px\\]').textContent = (__T('s06.k023', '기준표 없음')); return; } draw(); }).catch(function (e) { X.fail(sec, e); });
})();
