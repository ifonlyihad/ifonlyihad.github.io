window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 시안(h4) 마크업으로 그리는 화면들: 자산(assets)·성과(perf)·수수료(fees)·데이터 5단계(data)·계정(account).
   값은 v3data.js(V3)로 읽은 실제 데이터. 없으면 – 와 안내 문구를 보인다(예시 숫자 없음). 세금·건보료·보수는 추정치. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, esc = V.esc, n = V.n, page = document.body.getAttribute('data-page');
  var root = document.getElementById('h5');
  var ARW = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';
  var CHK = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>';
  var COL = ['var(--forest)', 'var(--sage)', 'var(--amber)', 'var(--forest-2)', 'var(--bad)'];
  var CARD = 'card-ledger p-5 sm:p-6';

  function head(no, eyebrow, title, desc, btns) {
    return '<div class="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between"><div class="flex gap-4 md:gap-5"><div class="hidden shrink-0 flex-col items-center pt-1 sm:flex"><span class="font-mono text-[22px] font-medium leading-none text-sage">' + no + '</span><span class="mt-2 h-12 w-px bg-line"></span></div><div><p class="eyebrow">' + eyebrow + '</p><h2 class="mt-2 text-balance text-[22px] font-semibold leading-snug tracking-[-0.02em] text-ink md:text-[27px]">' + title + '</h2><p class="mt-2 max-w-[700px] text-pretty text-[13.5px] leading-relaxed text-quiet">' + desc + '</p></div></div><div class="shrink-0 md:pb-1"><div class="flex flex-wrap gap-2">' + (btns || []).map(function (b) { return '<a href="' + b[1] + '" class="btn-quiet">' + b[0] + ' ' + ARW + '</a>'; }).join('') + '</div></div></div>';
  }
  function put(h) { root.innerHTML = h; }
  function msg(t) { return '<p class="text-[12px] text-quiet">' + t + '</p>'; }
  function fail(e) { var b = document.getElementById('h5body'); (b || root).insertAdjacentHTML('beforeend', ('<p class="mt-3 text-[12px] text-bad">' + __T('h5.k001', '자료를 불러오지 못했어요(')) + esc(e && e.message || e) + ')</p>'); }
  function ym(d) { return String(d || '').slice(0, 7); }
  function pct(v, d) { return (v >= 0 ? '+' : '') + v.toFixed(d == null ? 2 : d) + '%'; }
  function note(t) { return '<p class="mt-3 text-right text-[11px] text-quiet">' + t + '</p>'; }

  /* ---------- 02 자산 ---------- */
  function divByMonth(d) {
    return Promise.all(d.accounts.map(function (a) { return V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }); })).then(function (rs) {
      var m = {}; rs.forEach(function (l) { (l || []).forEach(function (x) { var k = ym(x.date), v = n(x.amount) * (String(x.currency || 'KRW').toUpperCase() === 'USD' ? d.fx : 1); if (k) m[k] = (m[k] || 0) + v; }); });
      return m;
    });
  }
  function feeInfo(d) {
    if (!d.real) return Promise.resolve(null);
    return V.J('/api/portfolios/' + d.real.id + '/holdings').then(function (hs) {
      var by = {}; (hs || []).forEach(function (h) { var v = n(h.current_price) * n(h.quantity) * (String(h.currency).toUpperCase() === 'USD' ? d.fx : 1), o = by[h.asset_id] || (by[h.asset_id] = { id: h.asset_id, name: h.name || h.code || '', v: 0 }); o.v += v; });
      var ids = Object.keys(by); if (!ids.length) return { rows: [], ann: 0, known: 0, all: 0 };
      return V.J('/api/v1/public/etf_fees?asset_ids=' + ids.join(',')).catch(function () { return []; }).then(function (f) {
        var fm = {}; (f || []).forEach(function (x) { fm[x.asset_id] = x; });
        var rows = ids.map(function (k) { var o = by[k], x = fm[k]; o.pct = x ? n(x.fee_pct) : null; o.ann = x ? o.v * o.pct / 100 : null; return o; }).sort(function (a, b) { return b.v - a.v; });
        var ann = 0, known = 0, all = 0; rows.forEach(function (o) { all += o.v; if (o.ann != null) { ann += o.ann; known += o.v; } });
        return { rows: rows, ann: ann, known: known, all: all };
      });
    });
  }

  function assets() {
    put(head('02', (__T('h5.k002', 'Assets · 자산')), (__T('h5.k003', '내 돈은 어디에 얼마나 들어 있을까요?')), (__T('h5.k004', '총자산을 자산군별로 나눠 봤어요. 항목을 누르면 가운데 금액이 바뀌고, 표에서 한 번에 비교할 수 있습니다. 활성 계좌만 합산하고 달러는 환율로 원화 환산합니다.')), [[(__T('h5.k005', '포트폴리오 관리')), 'portfolio.html'], [(__T('h5.k006', '성과와 비교하기')), 'performance.html']]) + '<div id="h5body"></div>');
    return V.load().then(function (d) {
      var A = d.accounts, total = A.reduce(function (s, a) { return s + a.total; }, 0), body = $('h5body');
      if (!(total > 0)) { body.innerHTML = '<div class="' + CARD + '">' + msg((__T('h5.k007', '활성 계좌에 입력된 금액이 없어요. 포트폴리오 관리에서 계좌 금액을 입력하면 채워져요.'))) + '</div>'; return; }
      var dom = A.reduce(function (s, a) { return s + a.dom; }, 0), ovs = A.reduce(function (s, a) { return s + a.ovs; }, 0), cash = A.reduce(function (s, a) { return s + a.cash; }, 0);
      var P = [[(__T('h5.k008', '국내 주식·ETF')), dom, COL[1], (__T('h5.k009', '원화 상장 종목'))], [(__T('h5.k010', '해외 주식·ETF')), ovs, COL[0], (__T('h5.k011', '달러 자산 · 환율 반영'))], [(__T('h5.k012', '예수금(현금)')), cash, COL[2], (__T('h5.k013', '계좌 예수금'))]].filter(function (p) { return p[1] > 0; });
      var C = 2 * Math.PI * 76, acc = 0, arcs = P.map(function (p, i) { var len = p[1] / total * C, o = '<circle data-i="' + i + '" cx="100" cy="100" r="76" fill="none" stroke="' + p[2] + '" stroke-width="26" stroke-dasharray="' + Math.max(0, len - 2).toFixed(2) + ' ' + (C - len + 2).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '" style="cursor:pointer"></circle>'; acc += len; return o; }).join('');
      var needFx = A.some(function (a) { return a.needFx; });
      body.innerHTML =
        '<div class="grid gap-4 lg:grid-cols-12">' +
        '<div class="' + CARD + (' lg:col-span-5"><div class="flex items-start justify-between gap-3"><div><h3 class="text-[16px] font-semibold tracking-[-0.01em] text-ink">' + __T('h5.k014', '자산 구성') + '</h3><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k015', '예수금 포함 ·') + ' ') + P.length + (__T('h5.k016', '개 자산군') + '</p></div><span class="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] text-quiet">') + won(total) + '</span></div>' +
        ('<div class="mt-4"><div class="relative mx-auto h-[236px] w-[236px] sm:h-[252px] sm:w-[252px]"><svg viewBox="0 0 200 200" class="h-full w-full -rotate-90" role="img" aria-label="' + __T('h5.k017', '자산 구성 도넛 차트') + '"><circle cx="100" cy="100" r="76" fill="none" stroke="var(--surface-2)" stroke-width="26"></circle>') + arcs + ('</svg><div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"><span class="text-[12px] font-medium tracking-wide text-quiet" id="dLab">' + __T('h5.k018', '총자산') + '</span><span class="num mt-1 text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink" id="dVal">') + V.man(total) + ('</span><span class="num mt-2 text-[12px] text-quiet" id="dSub">' + __T('h5.k019', '예수금 포함') + '</span></div></div>') +
        '<div class="mt-5 space-y-1" id="lg">' + P.map(function (p, i) { return '<button type="button" data-i="' + i + '" class="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition hover:bg-surface2/70"><span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background:' + p[2] + '"></span><span class="min-w-0 flex-1"><span class="block truncate text-[13px] font-medium text-ink">' + p[0] + '</span><span class="num block text-[12px] text-quiet">' + won(p[1]) + '</span></span><span class="num text-[13px] font-semibold text-ink">' + (p[1] / total * 100).toFixed(1) + '%</span></button>'; }).join('') + '</div></div>' +
        '<p class="mt-3 text-center text-[11px] text-quiet">' + (needFx ? (__T('h5.k020', '환율을 불러오지 못해 해외 자산은 빠졌어요.')) : (__T('h5.k021', '항목을 누르면 해당 자산의 금액을 크게 볼 수 있어요. 달러는 USD/KRW') + ' ') + d.fx.toLocaleString('ko-KR') + (__T('h5.k022', '원 기준이에요.'))) + '</p></div>' +
        '<div class="' + CARD + (' flex flex-col lg:col-span-7"><div class="flex flex-wrap items-end justify-between gap-2"><div><h3 class="text-[16px] font-semibold tracking-[-0.01em] text-ink">' + __T('h5.k023', '자산 구성표') + '</h3><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k024', '평가금액과 비중을 같은 줄에서 비교해 보세요.') + '</p></div><span class="text-[12px] text-quiet">' + __T('h5.k025', '총') + ' ' + '<strong class="num font-semibold text-ink">') + won(total) + '</strong></span></div>' +
        ('<div class="mt-4 hidden grid-cols-[1.5fr_1fr_0.7fr] gap-3 border-b border-line pb-2 text-[11px] uppercase tracking-wider text-quiet sm:grid"><span>' + __T('h5.k026', '자산군') + '</span><span class="text-right">' + __T('h5.k027', '평가금액') + '</span><span class="text-right">' + __T('h5.k028', '비중') + '</span></div><div class="divide-y divide-line">') +
        P.map(function (p) { var r = p[1] / total * 100; return '<div class="py-4"><div class="grid grid-cols-[1fr_auto] items-start gap-3 sm:grid-cols-[1.5fr_1fr_0.7fr]"><div class="flex min-w-0 items-start gap-2.5"><span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style="background:' + p[2] + '"></span><div class="min-w-0"><p class="text-[13px] font-medium text-ink">' + p[0] + '</p><p class="mt-0.5 text-[12px] text-quiet">' + p[3] + '</p></div></div><div class="flex flex-col items-end gap-0.5 sm:contents"><p class="num text-right text-[13px] font-medium text-ink sm:text-[13.5px]">' + won(p[1]) + '</p><p class="num text-right text-[12px] font-semibold text-quiet sm:text-[13px] sm:text-ink">' + r.toFixed(1) + '%</p></div></div><div class="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface2"><div class="h-full rounded-full" style="width:' + r + '%;background:' + p[2] + '"></div></div></div>'; }).join('') + '</div>' +
        ('<div class="mt-2 rounded-xl border border-line bg-surface2/50 p-4"><p class="text-[12px] font-semibold text-forest">' + __T('h5.k029', '한 줄 해석') + '</p><p class="mt-1 text-[13px] leading-relaxed text-ink2" id="h5line"></p></div></div></div>') +
        '<div class="' + CARD + (' mt-4"><h3 class="text-[16px] font-semibold text-ink">' + __T('h5.k030', '계좌별') + '</h3><div class="mt-3 overflow-x-auto"><table class="w-full text-[13px]"><thead><tr class="border-b border-line text-left text-[12px] text-quiet"><th class="py-2 pr-3 font-medium">' + __T('h5.k031', '계좌') + '</th><th class="pr-3 font-medium">' + __T('h5.k032', '종류') + '</th><th class="pr-3 text-right font-medium">' + __T('h5.k027', '평가금액') + '</th><th class="text-right font-medium">' + __T('h5.k028', '비중') + '</th></tr></thead><tbody>') +
        A.map(function (a) { return '<tr class="border-b border-line"><td class="py-2.5 pr-3 text-ink">' + esc(a.name) + '</td><td class="pr-3 text-quiet">' + esc(a.type) + '</td><td class="num pr-3 text-right text-ink">' + won(a.total) + '</td><td class="num text-right text-ink">' + (a.total / total * 100).toFixed(1) + '%</td></tr>'; }).join('') + '</tbody></table></div></div>' +
        '<div class="' + CARD + (' mt-4"><h3 class="text-[16px] font-semibold text-ink">' + __T('h5.k033', '보유 종목') + '</h3><div class="mt-3 overflow-x-auto"><table class="w-full text-[13px]"><thead><tr class="border-b border-line text-left text-[12px] text-quiet"><th class="py-2 pr-3 font-medium">' + __T('h5.k034', '종목') + '</th><th class="pr-3 font-medium">' + __T('h5.k031', '계좌') + '</th><th class="pr-3 text-right font-medium">' + __T('h5.k035', '수량') + '</th><th class="pr-3 text-right font-medium">' + __T('h5.k036', '평가액') + '</th><th class="text-right font-medium">' + __T('h5.k037', '수익률') + '</th></tr></thead><tbody>') +
        (d.holdings.slice().sort(function (a, b) { return b.value - a.value; }).map(function (h) { var r = h.cost > 0 ? (h.value - h.cost) / h.cost * 100 : null; return '<tr class="border-b border-line"><td class="py-2.5 pr-3 text-ink">' + esc(h.name) + '<span class="block text-[12px] text-quiet">' + esc(h.code) + '</span></td><td class="pr-3 text-quiet">' + esc(h.acc) + '</td><td class="num pr-3 text-right text-ink">' + h.qty.toLocaleString('ko-KR') + '</td><td class="num pr-3 text-right text-ink">' + won(h.value) + '</td><td class="num text-right ' + (r == null ? 'text-quiet' : r >= 0 ? 'text-good' : 'text-bad') + '">' + (r == null ? '–' : pct(r)) + '</td></tr>'; }).join('') || ('<tr><td colspan="5" class="py-3 text-quiet">' + __T('h5.k038', '보유 종목이 없어요.') + '</td></tr>')) + '</tbody></table></div></div>' +
        '<div class="mt-4 grid gap-4 lg:grid-cols-12" id="h5low"></div>' + note((__T('h5.k039', '분배금은 세전 금액이며 세금·건보료·보수는 추정치예요. 투자 권유나 세무 자문이 아닙니다.')));
      var big = P.slice().sort(function (a, b) { return b[1] - a[1]; })[0];
      $('h5line').textContent = big[0] + (' ' + __T('h5.k040', '비중이') + ' ') + (big[1] / total * 100).toFixed(1) + (__T('h5.k041', '%로 가장 커요.')) + (ovs / total >= 0.5 ? (' ' + __T('h5.k042', '자산의 절반 이상이 해외 자산이라 환율의 영향도 함께 받아요.')) : '') + (' ' + __T('h5.k043', '현금 비중은') + ' ') + (cash / total * 100).toFixed(1) + (__T('h5.k044', '%예요.'));
      function pick(i) { var p = i == null ? null : P[i]; $('dLab').textContent = p ? p[0] : (__T('h5.k018', '총자산')); $('dVal').textContent = p ? V.man(p[1]) : V.man(total); $('dSub').textContent = p ? (p[1] / total * 100).toFixed(1) + '% · ' + won(p[1]) : (__T('h5.k019', '예수금 포함')); }
      var cur = null; body.querySelectorAll('[data-i]').forEach(function (e) { e.addEventListener('click', function () { var i = Number(e.dataset.i); cur = cur === i ? null : i; pick(cur); }); });
      lower(d, total);
    });
  }
  function lower(d, total) {
    var host = $('h5low'), now = new Date(), months = [];
    for (var i = 11; i >= 0; i--) { var t = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(t.getFullYear() + '-' + (t.getMonth() + 1 < 10 ? '0' : '') + (t.getMonth() + 1)); }
    Promise.all([divByMonth(d), V.taxSummary().catch(function () { return null; }), feeInfo(d).catch(function () { return null; })]).then(function (r) {
      var m = r[0], s = r[1], f = r[2], vals = months.map(function (k) { return m[k] || 0; }), mx = Math.max.apply(null, vals.concat([1])), cur = vals[11], prv = vals[10], sum = vals.reduce(function (a, b) { return a + b; }, 0);
      var h = '<div class="' + CARD + (' lg:col-span-5"><div class="flex items-start justify-between gap-2"><div><h3 class="text-[15px] font-semibold text-ink">' + __T('h5.k045', '월별 분배금') + '</h3><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k046', '최근 12개월 · 세전 기준') + '</p></div></div>');
      if (sum > 0) {
        h += '<div class="mt-4 flex items-end gap-2"><span class="num text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink">' + won(cur) + ('</span><span class="mb-0.5 text-[12px] text-quiet">' + __T('h5.k047', '이번 달') + '</span></div><p class="num mt-1.5 text-[12px] ') + (cur >= prv ? 'text-good' : 'text-bad') + ('">' + __T('h5.k048', '지난달보다') + ' ') + (cur >= prv ? '+' : '-') + won(Math.abs(cur - prv)) + '</p>' +
          '<div class="mt-4"><div class="relative flex h-[150px] items-end gap-1.5 border-b border-line pb-px sm:gap-2">' + vals.map(function (v, i) { return '<div class="flex h-full flex-1 flex-col justify-end" title="' + months[i] + ' ' + won(v) + '"><span class="w-full rounded-t-[4px] ' + (i === 11 ? 'bg-forest' : 'bg-sage/55') + '" style="height:' + (v / mx * 100) + '%"></span></div>'; }).join('') + '</div><div class="mt-1 flex gap-1.5 sm:gap-2">' + months.map(function (k) { return '<span class="num flex-1 text-center text-[11px] text-quiet">' + Number(k.slice(5)) + (__T('h5.k049', '월') + '</span>'); }).join('') + '</div></div>' +
          ('<div class="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-3 text-[11px] text-quiet"><span>' + __T('h5.k050', '지난달') + ' ') + won(prv) + ('</span><span class="num">' + __T('h5.k051', '월평균') + ' ') + won(sum / 12) + (' ' + __T('h5.k052', '· 12개월 합계') + ' ') + won(sum) + '</span></div>';
      } else h += '<div class="mt-4">' + msg((__T('h5.k053', '최근 12개월 분배금 기록이 없어요. 계좌의 배당 내역을 입력하면 보여드려요.'))) + '</div>';
      h += '</div>';
      h += '<div class="' + CARD + (' flex flex-col lg:col-span-4"><h3 class="text-[15px] font-semibold text-ink">' + __T('h5.k054', '금융소득 경계선') + '</h3><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k055', '올해 누적 · 추정치') + '</p>');
      if (s && s.ok !== false && isFinite(Number(s.fin_b))) {
        var fin = n(s.fin_c != null ? s.fin_c : s.fin_b), thr = n(s.comp_threshold) || 20000000, r = fin / thr * 100;
        h += '<p class="num mt-4 text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink">' + won(fin) + ('</p><p class="mt-1.5 text-[12px] text-quiet">' + __T('h5.k056', '종합과세 기준') + ' ') + V.man(thr) + (__T('h5.k057', '의') + ' ' + '<strong class="font-semibold text-forest">') + r.toFixed(1) + '%</strong></p><div class="mt-4"><div class="relative h-2.5 overflow-hidden rounded-full bg-surface2"><div class="h-full rounded-full ' + (r >= 100 ? 'bg-bad' : 'bg-sage') + '" style="width:' + Math.min(100, Math.max(2, r)) + ('%"></div></div><div class="mt-1.5 flex justify-between font-mono text-[11px] text-quiet"><span>' + __T('h5.k058', '0원') + '</span><span>') + V.man(thr) + '</span></div></div><div class="mt-4 rounded-xl border border-line bg-surface2/60 p-3"><p class="text-[12px] text-quiet">' + (fin >= thr ? (__T('h5.k059', '기준을 넘은 금액')) : (__T('h5.k060', '기준까지 남은 금액'))) + '</p><p class="num mt-1 text-[15px] font-semibold text-ink">' + won(Math.abs(thr - fin)) + ('</p></div><p class="mt-3 text-[12px] leading-relaxed text-quiet">' + __T('h5.k061', '기준을 넘으면 다른 소득과 합산되고, 초과분에 건강보험료가 붙어요.') + '</p>');
      } else h += '<div class="mt-4">' + msg((__T('h5.k062', '세금 계산 자료가 아직 없어요.'))) + '</div>';
      h += '</div>';
      h += '<div class="' + CARD + (' flex flex-col lg:col-span-3"><h3 class="text-[15px] font-semibold text-ink">' + __T('h5.k063', '월 보수') + '</h3><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k064', '보유 비용 · 추정') + '</p>');
      if (f && f.known > 0) {
        h += '<p class="num mt-4 text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink">' + won(f.ann / 12) + ('</p><p class="mt-1.5 text-[12px] text-quiet">' + __T('h5.k065', '총자산의') + ' ' + '<strong class="font-semibold text-forest">') + (f.ann / total * 100).toFixed(3) + ('%</strong>' + __T('h5.k066', '(연)') + '</p><div class="mt-3 space-y-1.5">') +
          f.rows.filter(function (o) { return o.ann != null; }).slice(0, 4).map(function (o, i) { return '<div class="flex items-center gap-1.5 text-[12px]"><span class="h-1.5 w-1.5 rounded-full" style="background:' + COL[i % 5] + '"></span><span class="min-w-0 flex-1 truncate text-quiet">' + esc(o.name) + '</span><span class="num text-ink2">' + won(o.ann / 12) + '</span></div>'; }).join('') + ('</div><div class="mt-auto border-t border-line pt-3 text-[12px] text-quiet">' + __T('h5.k067', '연') + ' ') + won(f.ann) + (' ' + __T('h5.k068', '· 평가액의') + ' ') + Math.round(f.known / f.all * 100) + (__T('h5.k069', '% 반영') + '</div>');
      } else h += '<div class="mt-4">' + msg((__T('h5.k070', '보수 정보가 있는 보유 종목이 없어요.'))) + '</div>';
      host.innerHTML = h + '</div>';
    });
  }

  /* ---------- 03 성과 ---------- */
  function perf() {
    put(head('03', (__T('h5.k071', 'Performance · 성과')), (__T('h5.k072', '내 포트폴리오는 시장과 비교해 어땠을까요?')), (__T('h5.k073', '모든 선을 같은 출발점(100)에 맞추면 금액이 달라도 수익률을 공정하게 비교할 수 있어요. 비교 선은 등록한 포트폴리오예요.')), [[(__T('h5.k005', '포트폴리오 관리')), 'portfolio.html']]) + '<div id="h5body"></div>');
    var days = 365, off = {}, D = null, PER = [[(__T('h5.k074', '1개월')), 30], [(__T('h5.k075', '3개월')), 90], [(__T('h5.k076', '6개월')), 180], [(__T('h5.k077', '1년')), 365], [(__T('h5.k078', '전체')), 1825]];
    function series(d) {
      return (d && d.series || []).map(function (s, i) {
        var p = (s.points || []).filter(function (x) { return x.total_return != null; });
        if (p.length < 2) return { name: s.name, col: COL[i % 5], pts: [] };
        var a = 1 + n(p[0].total_return) / 100;
        return { name: s.name, col: COL[i % 5], pts: p.map(function (x) { return { d: x.date, v: (1 + n(x.total_return) / 100) / a * 100 }; }) };
      });
    }
    function chart(S) {
      var on = S.filter(function (s) { return s.pts.length > 1 && !off[s.name]; });
      if (!on.length) return ('<div class="flex h-[300px] items-center justify-center text-[12px] text-quiet">' + __T('h5.k079', '표시할 선이 없어요.') + '</div>');
      var all = [].concat.apply([], on.map(function (s) { return s.pts; })), mn = Math.min.apply(null, all.map(function (p) { return p.v; })), mx = Math.max.apply(null, all.map(function (p) { return p.v; }));
      mn = Math.min(mn, 100); mx = Math.max(mx, 100); var pad = (mx - mn) * .08 || 1; mn -= pad; mx += pad;
      var W = 900, H = 300, L = 44, R = 12, T = 10, B = 24, dates = all.map(function (p) { return p.d; }).sort(), d0 = dates[0], d1 = dates[dates.length - 1], t0 = Date.parse(d0), t1 = Date.parse(d1) || t0 + 1;
      var X = function (d) { return L + (Date.parse(d) - t0) / (t1 - t0 || 1) * (W - L - R); }, Y = function (v) { return T + (mx - v) / (mx - mn) * (H - T - B); };
      var g = ''; for (var i = 0; i <= 4; i++) { var v = mn + (mx - mn) * i / 4; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--line)" stroke-dasharray="2 4"></line><text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--quiet)">' + v.toFixed(0) + '</text>'; }
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(100).toFixed(1) + '" y2="' + Y(100).toFixed(1) + '" stroke="var(--quiet)" stroke-dasharray="4 4"></line>';
      var paths = on.map(function (s) { return '<path d="' + s.pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p.d).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(' ') + '" fill="none" stroke="' + s.col + '" stroke-width="2.2" stroke-linejoin="round"></path>'; }).join('');
      return '<svg viewBox="0 0 ' + W + ' ' + H + ('" class="h-[300px] w-full sm:h-[340px]" preserveAspectRatio="none" role="img" aria-label="' + __T('h5.k080', '포트폴리오 비교 차트') + '">') + g + paths + '<text x="' + L + '" y="' + (H - 6) + '" font-size="11" fill="var(--quiet)">' + d0 + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="11" fill="var(--quiet)">' + d1 + '</text></svg>';
    }
    function draw() {
      var S = series(D), shown = S.filter(function (s) { return s.pts.length > 1; }), ret = function (s) { return s.pts[s.pts.length - 1].v - 100; };
      var mine = shown[0], rng = shown.length ? shown.map(function (s) { return s.pts[0].d; }).sort()[0].replace(/-/g, '.') + ' — ' + shown.map(function (s) { return s.pts[s.pts.length - 1].d; }).sort().pop().replace(/-/g, '.') : '';
      var sum = '';
      if (mine && shown.length > 1) { var o = shown.slice(1).map(function (s) { return [s.name, ret(mine) - ret(s)]; }), b = o.sort(function (x, y) { return y[1] - x[1]; })[0], w = o[o.length - 1]; sum = '<strong class="font-semibold text-ink">' + esc(mine.name) + ('</strong>' + __T('h5.k081', '이(가)') + ' ') + esc(w[0]) + (__T('h5.k082', '보다') + ' ' + '<strong class="font-semibold text-ink">') + Math.abs(w[1]).toFixed(1) + '%p ' + (w[1] >= 0 ? (__T('h5.k083', '높은')) : (__T('h5.k084', '낮은'))) + ('</strong>' + ' ' + __T('h5.k085', '성과예요.')) + (o.length > 1 ? ' ' + esc(b[0]) + (' ' + __T('h5.k086', '대비로는') + ' ') + Math.abs(b[1]).toFixed(1) + '%p ' + (b[1] >= 0 ? (__T('h5.k087', '높아요')) : (__T('h5.k088', '낮아요'))) + '.' : ''); }
      else sum = shown.length ? (__T('h5.k089', '비교할 다른 포트폴리오가 없어요. 포트폴리오 관리에서 비교용 포트폴리오를 추가해 보세요.')) : (__T('h5.k090', '이 기간에 계산할 수 있는 기록이 없어요.'));
      $('h5body').innerHTML = ('<div class="card-ledger overflow-hidden"><div class="flex flex-col gap-4 border-b border-line px-5 py-5 sm:px-6 lg:flex-row lg:items-start lg:justify-between"><div><div class="flex items-center gap-2"><h3 class="text-[16px] font-semibold tracking-[-0.01em] text-ink">' + __T('h5.k091', '기간별 수익률 비교') + '</h3><span class="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-quiet">' + __T('h5.k092', '시작 = 100') + '</span></div><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k093', '선택한 기간의 첫날을 100으로 맞추면 포트폴리오끼리 같은 눈금에서 볼 수 있어요.') + '</p></div><div class="flex flex-wrap gap-1 rounded-full border border-line bg-surface2/60 p-1" id="per">') + PER.map(function (p) { return '<button type="button" data-d="' + p[1] + '" class="rounded-full px-3 py-1.5 text-[12px] font-medium transition ' + (p[1] === days ? 'bg-forest text-paper2 shadow-sm' : 'text-quiet hover:text-ink') + '">' + p[0] + '</button>'; }).join('') + '</div></div>' +
        '<div class="flex flex-wrap items-center gap-2 px-5 pt-4 sm:px-6" id="chips">' + S.map(function (s) { return '<button type="button" data-n="' + esc(s.name) + '" class="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink transition" style="opacity:' + (off[s.name] ? .45 : 1) + '"><span class="h-2 w-2 rounded-full" style="background:' + s.col + '"></span>' + esc(s.name) + '</button>'; }).join('') + '<span class="ml-auto font-mono text-[11px] text-quiet">' + rng + '</span></div>' +
        '<div class="px-2 pb-2 pt-4">' + chart(S) + '</div><div class="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-3">' + S.slice(0, 3).map(function (s) { var ok = s.pts.length > 1, r = ok ? ret(s) : 0; return '<div class="bg-surface px-5 py-4"><div class="flex items-center gap-1.5"><span class="h-1.5 w-1.5 rounded-full" style="background:' + s.col + '"></span><span class="text-[12px] text-quiet">' + esc(s.name) + '</span></div><p class="num mt-1.5 text-[19px] font-semibold ' + (!ok ? 'text-quiet' : r >= 0 ? 'text-good' : 'text-bad') + '">' + (ok ? pct(r) : '–') + '</p></div>'; }).join('') + '</div>' +
        '<div class="flex flex-col gap-2 border-t border-line bg-surface2/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><p class="text-[13px] leading-relaxed text-ink2">' + sum + ('</p><a href="assets.html" class="shrink-0 text-[12px] font-medium text-forest underline decoration-lineStrong underline-offset-4">' + __T('h5.k094', '자산 구성에서 원인 보기') + '</a></div></div>') +
        '<div class="mt-4 grid gap-4 sm:grid-cols-2" id="cb"></div>' + note((__T('h5.k095', '수익률은 기간 첫날을 100으로 둔 상대 지수예요. 배당·분배금 재투자와 세금은 반영하지 않았어요.')));
      document.querySelectorAll('#per [data-d]').forEach(function (b) { b.addEventListener('click', function () { days = n(b.dataset.d); go(); }); });
      document.querySelectorAll('#chips [data-n]').forEach(function (b) { b.addEventListener('click', function () { off[b.dataset.n] = !off[b.dataset.n]; draw(); cost(); }); });
      cost();
    }
    var cd = null;
    function cost() {
      var e = $('cb'); if (!e || !cd) return;
      var A = cd.accounts, val = A.reduce(function (s, a) { return s + a.val; }, 0), c = A.reduce(function (s, a) { return s + a.cost; }, 0), need = A.some(function (a) { return a.needFx; });
      e.innerHTML = '<div class="' + CARD + ('"><p class="eyebrow">Cost basis</p><h3 class="mt-1 text-[15px] font-semibold text-ink">' + __T('h5.k096', '매입가 대비 수익률') + '</h3>') + (c > 0 && !need ? '<p class="num mt-3 text-[26px] font-semibold ' + (val >= c ? 'text-good' : 'text-bad') + '">' + pct((val - c) / c * 100) + ('</p><p class="mt-1 text-[12px] text-quiet">' + __T('h5.k097', '보유종목') + ' ') + won(val) + (' ' + __T('h5.k098', '· 매입') + ' ') + won(c) + (' ' + __T('h5.k099', '(예수금 제외)') + '</p>') : '<p class="mt-3 text-[12px] text-quiet">' + (need ? (__T('h5.k100', '환율을 불러오지 못해 계산하지 않았어요.')) : (__T('h5.k101', '매입가가 입력된 보유 종목이 없어요.'))) + '</p>') + '</div>' +
        '<div class="' + CARD + ('"><p class="eyebrow">Reading</p><h3 class="mt-1 text-[15px] font-semibold text-ink">' + __T('h5.k102', '읽는 법') + '</h3><p class="mt-2 text-[12px] leading-relaxed text-quiet">' + __T('h5.k103', '① 기간을 고르고 ② 칩을 눌러 선을 켜고 끄고 ③ 아래 요약에서 격차를 확인하세요. 지수와의 비교는 등록한 포트폴리오로만 보여드려요.') + '</p></div>');
    }
    function go() { return V.J('/api/portfolios/chart_data?days=' + days).then(function (d) { D = d; draw(); }).catch(fail); }
    V.load().then(function (d) { cd = d; cost(); }).catch(function () { });
    return go();
  }

  /* ---------- 11 수수료 ---------- */
  function fees() {
    put(head('11', (__T('h5.k104', 'Costs · 수수료와 연보수')), (__T('h5.k105', '작은 비용도 모이면 수익률이 돼요.')), (__T('h5.k106', '보유 상품의 연 보수와 매매 수수료를 따로 살펴보세요. 요율은 공개 요율표 기준 추정이며 실제 수수료는 증권사에서 확인해야 합니다.')), [[(__T('h5.k107', '보유 종목 관리')), 'portfolio.html']]) + '<div id="h5body"></div>');
    var rates = [], cls = 'KR_STOCK_ETF', ch = 'ONLINE';
    $('h5body').innerHTML = '<div class="grid gap-4 xl:grid-cols-5"><div class="' + CARD + (' xl:col-span-3" id="fa"><p class="eyebrow">Annual fund costs</p><h3 class="mt-1 text-[15px] font-semibold text-ink">' + __T('h5.k108', '보유 종목 연 보수') + '</h3><p class="mt-3 text-[12px] text-quiet">' + __T('h5.k109', '불러오는 중…') + '</p></div>') +
      '<div class="' + CARD + (' xl:col-span-2"><p class="eyebrow">Trading fees</p><h3 class="mt-0.5 text-[15px] font-semibold text-ink">' + __T('h5.k110', '거래 비용 계산기') + '</h3>') +
      ('<label class="mt-4 block text-[12px] text-quiet">' + __T('h5.k111', '증권사') + '<select id="brSel" class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-ink"><option>' + __T('h5.k112', '불러오는 중') + '</option></select></label>') +
      ('<div class="mt-3 flex flex-wrap gap-1.5" id="clsChips"><button type="button" data-c="KR_STOCK_ETF" class="chip px-2.5 py-1.5 text-[12px] chip-active">' + __T('h5.k113', '국내') + '</button><button type="button" data-c="US_STOCK_ETF" class="chip px-2.5 py-1.5 text-[12px]">' + __T('h5.k114', '미국') + '</button><button type="button" data-ch="EVENT" class="chip px-2.5 py-1.5 text-[12px]">' + __T('h5.k115', '이벤트 요율') + '</button></div>') +
      ('<label class="mt-3 block text-[12px] text-quiet">' + __T('h5.k116', '거래 금액 (만원)') + '<input id="brAmt" type="number" min="0" step="10" value="1000" class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-ink"></label>') +
      ('<div class="mt-3 grid grid-cols-2 gap-2"><div class="rounded-lg border border-line bg-surface2/35 p-3"><p class="text-[12px] text-quiet" id="brRate">' + __T('h5.k117', '요율 –') + '</p><p class="num mt-1 text-[15px] font-semibold text-ink" id="brOne">–</p></div><div class="rounded-lg border border-line bg-surface2/35 p-3"><p class="text-[12px] text-quiet">' + __T('h5.k118', '매수+매도 왕복') + '</p><p class="num mt-1 text-[15px] font-semibold text-ink" id="brTwo">–</p></div></div>') +
      ('<p class="mt-3 text-[11px] leading-relaxed text-quiet" id="brNote">' + __T('h5.k119', '거래세·환전 스프레드는 포함하지 않은 단순 추정입니다. 실제 요율과 이벤트 기간을 확인하세요.') + '</p></div></div>');
    function calc() {
      var b = $('brSel').value, r = rates.filter(function (x) { return x.broker === b && x.product_class === cls && x.channel === ch; })[0] || (ch !== 'ONLINE' ? null : null);
      var amt = n($('brAmt').value) * 10000;
      if (!r) { $('brRate').textContent = (__T('h5.k117', '요율 –')); $('brOne').textContent = '–'; $('brTwo').textContent = '–'; $('brNote').textContent = (__T('h5.k120', '이 조건의 요율 자료가 없어요.')); return; }
      var f = amt * n(r.rate_pct) / 100; if (r.min_fee && f < r.min_fee && r.min_fee_ccy !== 'USD') f = r.min_fee;
      $('brRate').textContent = (__T('h5.k121', '1회 예상 수수료 ·') + ' ') + n(r.rate_pct) + '%'; $('brOne').textContent = won(f); $('brTwo').textContent = won(f * 2);
      $('brNote').textContent = (r.note ? String(r.note).slice(0, 120) + ' ' : '') + (__T('h5.k122', '거래세·환전 스프레드는 포함하지 않은 추정입니다.')) + (r.as_of ? (' ' + __T('h5.k123', '(기준일') + ' ') + r.as_of + ')' : '');
    }
    V.J('/api/v1/public/broker_fees').then(function (l) {
      rates = Array.isArray(l) ? l : []; var names = []; rates.forEach(function (x) { if (names.indexOf(x.broker) < 0) names.push(x.broker); });
      $('brSel').innerHTML = names.map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('') || ('<option value="">' + __T('h5.k124', '요율 자료 없음') + '</option>'); calc();
    }).catch(function () { $('brNote').textContent = (__T('h5.k125', '증권사 요율표를 불러오지 못했어요.')); });
    $('brSel').addEventListener('change', calc); $('brAmt').addEventListener('input', calc);
    document.querySelectorAll('#clsChips button').forEach(function (b) { b.addEventListener('click', function () {
      if (b.dataset.c) { cls = b.dataset.c; document.querySelectorAll('#clsChips [data-c]').forEach(function (x) { x.classList.toggle('chip-active', x === b); }); }
      else { ch = ch === 'EVENT' ? 'ONLINE' : 'EVENT'; b.classList.toggle('chip-active', ch === 'EVENT'); }
      calc(); }); });
    return V.load().then(function (d) {
      var box = $('fa'); if (!d.real) { box.insertAdjacentHTML('beforeend', ''); box.lastChild.textContent = (__T('h5.k126', '등록한 포트폴리오가 없어요.')); return; }
      return feeInfo(d).then(function (f) {
        var h = ('<p class="eyebrow">Annual fund costs</p><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="mt-1 text-[15px] font-semibold text-ink">' + __T('h5.k108', '보유 종목 연 보수') + '</h3><span class="rounded-full bg-sageSoft/70 px-2.5 py-1 text-[11px] text-forest">' + __T('h5.k127', '포트폴리오 평가액') + ' ') + won(f.all) + '</span></div>';
        if (!f.rows.length) h += ('<div class="mt-4 rounded-xl border border-dashed border-lineStrong bg-surface2/30 p-4"><p class="text-[12px] font-medium text-ink">' + __T('h5.k038', '보유 종목이 없어요.') + '</p><p class="mt-1 text-[11px] text-quiet">' + __T('h5.k128', '종목을 등록하면 총보수 기준 연간 비용을 추정합니다.') + '</p></div>');
        else h += ('<div class="mt-3 overflow-x-auto"><table class="w-full text-[13px]"><thead><tr class="border-b border-line text-left text-[12px] text-quiet"><th class="py-2 pr-3 font-medium">' + __T('h5.k034', '종목') + '</th><th class="pr-3 text-right font-medium">' + __T('h5.k036', '평가액') + '</th><th class="pr-3 text-right font-medium">' + __T('h5.k129', '연 보수') + '</th><th class="text-right font-medium">' + __T('h5.k130', '연 비용') + '</th></tr></thead><tbody>') + f.rows.map(function (o) { return '<tr class="border-b border-line"><td class="py-2.5 pr-3 text-ink">' + esc(o.name) + '</td><td class="num pr-3 text-right text-ink">' + won(o.v) + '</td><td class="num pr-3 text-right text-quiet">' + (o.pct == null ? '–' : o.pct + '%') + '</td><td class="num text-right text-ink">' + (o.ann == null ? '–' : won(o.ann)) + '</td></tr>'; }).join('') + '</tbody></table></div>';
        h += ('<div class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--panel)] p-4 text-[var(--panel-fg)]"><div><p class="text-[12px] opacity-70">' + __T('h5.k131', '보수 정보 있는 종목의 연 보수 추정') + '</p><p class="num mt-1 text-[23px] font-semibold">') + won(f.ann) + ('<span class="ml-1 text-[12px] font-normal opacity-65">' + __T('h5.k132', '/년') + '</span></p></div><div class="text-right"><p class="text-[12px] opacity-70">' + __T('h5.k133', '월 환산') + '</p><p class="num mt-1 text-[13px] font-semibold">') + won(f.ann / 12) + ('</p></div></div><p class="mt-2 text-[11px] text-quiet">' + __T('h5.k134', '평가액의') + ' ') + (f.all > 0 ? Math.round(f.known / f.all * 100) : 0) + (__T('h5.k135', '%만 보수 정보가 있어 그 부분만 계산했어요.') + '</p>');
        box.innerHTML = h;
      });
    }).catch(fail);
  }

  /* ---------- 09 데이터 5단계 ---------- */
  function data() {
    var S0 = [['L1', (__T('h5.k027', '평가금액')), (__T('h5.k136', '지금 얼마인지')), [(__T('h5.k137', '종목별 현재 평가금액')), (__T('h5.k138', '예수금 잔액'))], (__T('h5.k139', '총자산과 자산 구성'))], ['L2', (__T('h5.k140', '원금·입출금')), (__T('h5.k141', '얼마를 넣었는지')), [(__T('h5.k142', '매입금액')), (__T('h5.k143', '입금·출금 내역'))], (__T('h5.k144', '수익률과 자산 추이'))], ['L3', (__T('h5.k145', '분배금')), (__T('h5.k146', '얼마를 받았는지')), [(__T('h5.k147', '월별 배당·분배금')), (__T('h5.k148', '세전·세후 금액'))], (__T('h5.k149', '이번 달 분배금'))], ['L4', (__T('h5.k150', '종목·수량')), (__T('h5.k151', '무엇을 갖고 있는지')), [(__T('h5.k152', '종목명과 수량')), (__T('h5.k153', '자산군 분류'))], (__T('h5.k154', '비중과 집중도'))], ['L5', (__T('h5.k155', '평단가·매도')), (__T('h5.k156', '얼마에 사고팔았는지')), [(__T('h5.k157', '평균 매입단가')), (__T('h5.k158', '매도·실현손익'))], (__T('h5.k159', '실현손익과 절세 계산'))]];
    put(head('09', (__T('h5.k160', 'Data · 준비')), (__T('h5.k161', '내 데이터, 5단계면 충분해요')), (__T('h5.k162', '모든 정보를 한 번에 넣을 필요는 없어요. 단계별로 채우면 화면이 조금씩 정확해집니다. 아래 표시는 지금 내 데이터에서 읽은 상태예요.')), [[(__T('h5.k163', '내 데이터 연결')), 'pf-accounts.html']]) + '<div id="h5body"></div>');
    return V.load().then(function (d) {
      var A = d.accounts, H = d.holdings;
      return Promise.all(A.map(function (a) { return Promise.all([V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }), V.J('/api/accounts/' + a.id + '/sold').catch(function () { return []; })]); })).then(function (rs) {
        var divs = rs.reduce(function (s, r) { return s + (r[0] || []).length; }, 0), sold = rs.reduce(function (s, r) { return s + (r[1] || []).length; }, 0);
        var ok = [A.some(function (a) { return a.total > 0; }), A.some(function (a) { return a.principal > 0; }), divs > 0, H.length > 0, H.some(function (h) { return h.buy > 0; }) || sold > 0];
        var det = [A.length + (__T('h5.k164', '개 계좌 ·') + ' ') + won(A.reduce(function (s, a) { return s + a.total; }, 0)), A.filter(function (a) { return a.principal > 0; }).length + (__T('h5.k165', '개 계좌에 원금 입력')), (__T('h5.k166', '배당 기록') + ' ') + divs + (__T('h5.k167', '건')), (__T('h5.k033', '보유 종목') + ' ') + H.length + (__T('h5.k168', '개')), (__T('h5.k169', '평단가 입력') + ' ') + H.filter(function (h) { return h.buy > 0; }).length + (__T('h5.k170', '개 · 매도') + ' ') + sold + (__T('h5.k167', '건'))];
        var done = ok.filter(Boolean).length;
        $('h5body').innerHTML = '<div class="card-ledger overflow-hidden"><div class="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div class="flex items-center gap-2.5"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-sageSoft text-forest">' + CHK + ('</span><p class="text-[13px] font-semibold text-ink">' + __T('h5.k171', '진행률') + ' ') + done + '/5 <span class="ml-1 font-normal text-quiet">· ' + (done === 5 ? (__T('h5.k172', '모든 단계가 준비됐어요')) : (__T('h5.k173', '비어 있는 단계를 채우면 더 정확해져요'))) + '</span></p></div><div class="flex flex-1 items-center gap-2 sm:max-w-[280px]"><div class="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2"><div class="h-full rounded-full bg-forest" style="width:' + done * 20 + '%"></div></div><span class="font-mono text-[11px] text-forest">' + done * 20 + '%</span></div></div>' +
          '<div class="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-5">' + S0.map(function (s, i) { return '<div class="flex flex-col bg-surface p-4 sm:p-5"' + (ok[i] ? '' : ' style="opacity:.8"') + '><div class="flex items-center justify-between"><span class="font-mono text-[12px] font-semibold tracking-wide text-forest">' + s[0] + '</span><span class="flex h-5 w-5 items-center justify-center rounded-full ' + (ok[i] ? 'bg-sageSoft text-good' : 'border border-line text-quiet') + '">' + (ok[i] ? CHK : '') + '</span></div><h3 class="mt-3 text-[14px] font-semibold text-ink">' + s[1] + '</h3><p class="mt-0.5 text-[12px] text-quiet">' + s[2] + '</p><ul class="mt-3 space-y-1.5">' + s[3].map(function (t) { return '<li class="flex items-start gap-1.5 text-[12px] leading-relaxed text-ink2"><span class="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-lineStrong"></span>' + t + '</li>'; }).join('') + '</ul><p class="mt-3 text-[12px] font-medium ' + (ok[i] ? 'text-good' : 'text-quiet') + '">' + (ok[i] ? (__T('h5.k174', '입력됨 ·') + ' ') : (__T('h5.k175', '비어 있음 ·') + ' ')) + esc(det[i]) + ('</p><div class="mt-auto border-t border-line pt-3"><p class="text-[11px] text-quiet">' + __T('h5.k176', '이렇게 쓰여요') + '</p><p class="mt-0.5 text-[12px] font-medium text-forest">') + s[4] + '</p></div></div>'; }).join('') + '</div>' +
          ('<div class="flex flex-col gap-2 border-t border-line bg-surface2/50 px-5 py-3 text-[12px] text-quiet sm:flex-row sm:items-center sm:justify-between"><span>' + __T('h5.k177', '입력은 계좌·종목 화면과 거래내역 가져오기에서 할 수 있어요. 샘플 데이터는 실제 자산이 아닙니다.') + '</span><a href="portfolio.html" class="font-medium text-forest">' + __T('h5.k178', '입력하러 가기 →') + '</a></div></div>');
      });
    }).catch(fail);
  }

  /* ---------- 13 계정 ---------- */
  function account() {
    put(head('13', (__T('h5.k179', 'Account · 로그인과 계정')), (__T('h5.k180', '내 데이터는 기기 안에서 먼저 안전하게 보관돼요.')), (__T('h5.k181', '로그인 없이도 이용할 수 있어요. 로그인하면 서버에 저장돼 다른 기기에서도 이어서 볼 수 있어요. 금융기관 계좌는 연결하지 않으며 비밀번호도 요구하지 않습니다.')), [[(__T('h5.k182', '프로필 관리')), 'settings.html']]) + '<div id="h5body"></div>');
    return Promise.all([V.authed(), V.J('/api/portfolios').catch(function () { return { portfolios: [] }; })]).then(function (r) {
      var a = r[0], list = (r[1] && r[1].portfolios) || [];
      $('h5body').innerHTML = '<div class="grid gap-4 lg:grid-cols-5"><div class="' + CARD + ' lg:col-span-3"><p class="eyebrow">Current session</p><h3 class="mt-1 text-[16px] font-semibold text-ink">' + (a ? (__T('h5.k183', '로그인됨 · 서버 저장')) : (__T('h5.k184', '브라우저 로컬 모드'))) + '</h3><p class="mt-1 text-[12px] leading-relaxed text-quiet">' + (a ? (__T('h5.k185', '포트폴리오·계좌는 서버 DB에 저장돼요.')) : (__T('h5.k186', '포트폴리오·프로필·수수료 가정은 이 기기의 브라우저 저장소에 보관됩니다. 기기를 바꾸면 따라가지 않아요. 로그인하면 서버에 저장됩니다.'))) + '</p>' +
        ('<div class="mt-4 grid gap-2 sm:grid-cols-2"><div class="rounded-xl border border-line bg-surface2/30 p-3"><p class="text-[12px] text-quiet">' + __T('h5.k187', '등록한 포트폴리오') + '</p><p class="num mt-1 text-[15px] font-semibold text-ink">') + list.length + (__T('h5.k168', '개') + '</p></div><div class="rounded-xl border border-line bg-surface2/30 p-3"><p class="text-[12px] text-quiet">' + __T('h5.k188', '저장 위치') + '</p><p class="mt-1 text-[13px] font-medium text-ink">') + (a ? (__T('h5.k189', '서버 DB')) : (__T('h5.k190', '이 브라우저(IndexedDB)'))) + '</p></div></div>' +
        ('<div class="mt-4 rounded-xl border border-amber/25 bg-amberSoft/35 p-3.5"><p class="text-[12px] font-semibold text-amber-ink">' + __T('h5.k191', '비밀번호·금융기관 로그인 정보는 입력하지 마세요') + '</p><p class="mt-1 text-[12px] leading-relaxed text-ink2">' + __T('h5.k192', '이 서비스는 계좌 연동을 하지 않아요. 화면의 모든 세금·건보료 숫자는 추정치예요.') + '</p></div>') +
        '<div class="mt-4 flex flex-wrap gap-2"><button type="button" class="btn-primary" id="acLogin">' + (a ? (__T('h5.k193', '계정 메뉴 열기')) : (__T('h5.k194', '로그인 · 가입'))) + ' ' + ARW + '</button></div></div>' +
        '<div class="' + CARD + (' flex flex-col lg:col-span-2"><p class="eyebrow">Privacy note</p><h3 class="mt-1 text-[15px] font-semibold text-ink">' + __T('h5.k196', '내 데이터는 어디에 저장되나요?') + '</h3><div class="mt-4 space-y-3">') +
        [[(__T('h5.k197', '입력한 포트폴리오')), a ? (__T('h5.k198', '서버 DB(내 계정)')) : (__T('h5.k199', '현재 브라우저의 로컬 저장소'))], [(__T('h5.k200', '프로필·수수료 설정')), (__T('h5.k201', '이 기기의 브라우저 안에 저장'))], [(__T('h5.k202', '외부 금융기관 연결')), (__T('h5.k203', '제공하지 않음 · 계좌 비밀번호를 요구하지 않음'))]].map(function (x) { return '<div class="border-b border-line pb-3 last:border-b-0 last:pb-0"><p class="text-[13px] font-medium text-ink">' + x[0] + '</p><p class="mt-0.5 text-[12px] leading-relaxed text-quiet">' + x[1] + '</p></div>'; }).join('') + ('</div><a href="settings.html" class="btn-quiet mt-4 w-full justify-between text-[12px]">' + __T('h5.k204', '프로필 설정 보기') + ' ') + ARW + '</a></div></div>';
      $('acLogin').onclick = function () { var l = document.querySelector('.ifo-login,.ifo-avatar'); if (l) l.click(); };
    }).catch(fail);
  }

  window.H5 = { head: head, put: put, msg: msg, fail: fail, CARD: CARD, ARW: ARW, COL: COL, note: note, pct: pct, divByMonth: divByMonth, feeInfo: feeInfo };
  var run = { assets: assets, perf: perf, fees: fees, data: data, account: account }[page];
  if (run) { try { Promise.resolve(run()).catch(fail); } catch (e) { fail(e); } }
})();
