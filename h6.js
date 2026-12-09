/* 시안(h4) 마크업 2차: 04 세금·건보. h5.js 의 공용 함수(window.H5)를 쓴다. 값은 V3.taxSummary 실데이터, 없으면 안내 문구. 모든 숫자는 추정치. */
(function () {
  'use strict';
  var V = window.V3, H = window.H5, $ = V.$, won = V.won, n = V.n, esc = V.esc, page = document.body.getAttribute('data-page');
  if (!V || !H) return;

  function tax() {
    H.put(H.head('04', 'Tax & Health · 세금', '올해 금융소득에서 세금과 건보료는 얼마일까요?', '같은 금액이라도 받는 방식에 따라 세금과 건강보험료가 달라져요. 내 포트폴리오의 올해 금융소득을 기준으로 풀어봤습니다. 모든 숫자는 추정치예요.', [['연간 절세계획', 'plan27.html'], ['금액 바꿔보기', 'easy-tax.html']]) + '<div id="h5body"></div>');
    return V.taxSummary().then(function (s) {
      var b = $('h5body');
      if (!s || s.ok === false || !isFinite(Number(s.fin_b))) { b.innerHTML = '<div class="' + H.CARD + '">' + H.msg('계산할 자료가 아직 없어요. 계좌와 배당 내역을 등록하면 계산해 드려요.') + '</div>'; return; }
      var all = s.all || {}, hasC = s.fin_c != null, c = function (cv, bv) { return n(hasC ? cv : bv); };
      var fin = c(s.fin_c, s.fin_b), tx = c(all.tax_c, all.tax_b), hl = c(all.health_c, all.health_b), net = fin - tx - hl;
      var th = n(s.comp_threshold) || 20000000, hth = n(s.health_threshold) || 10000000, tot = tx + hl;
      var share = function (v) { return fin > 0 ? (v / fin * 100).toFixed(1) + '%' : '–'; };
      var seg = function (v, col) { return '<div style="width:' + (fin > 0 ? Math.max(0, v / fin * 100) : 0) + '%;background:' + col + '"></div>'; };
      var row = function (col, t, d, v) { return '<div class="flex items-start gap-3"><span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style="background:' + col + '"></span><div class="min-w-0 flex-1"><p class="text-[13px] font-medium text-ink">' + t + '</p><p class="mt-0.5 text-[12px] text-quiet">' + d + '</p></div><div class="text-right"><p class="num text-[13px] font-medium text-ink">' + won(v) + '</p><p class="num text-[12px] text-quiet">' + share(v) + '</p></div></div>'; };
      var bar = function (label, now, lim, hint) { var r = lim > 0 ? now / lim * 100 : 0; return '<div><div class="flex items-center justify-between text-[12px]"><span class="font-medium text-ink">' + label + '</span><span class="num text-quiet">' + r.toFixed(1) + '%</span></div><div class="mt-2 h-2.5 overflow-hidden rounded-full bg-surface2"><div class="h-full rounded-full ' + (r >= 100 ? 'bg-bad' : 'bg-sage') + '" style="width:' + Math.min(100, Math.max(1, r)) + '%"></div></div><p class="mt-1.5 text-[12px] text-quiet">' + (lim - now >= 0 ? '기준까지 ' + won(lim - now) + ' 남았어요. ' : '기준을 ' + won(now - lim) + ' 넘었어요. ') + hint + '</p></div>'; };
      var cmp = [['금융소득', s.fin_b, s.fin_c], ['소득세', all.tax_b, all.tax_c], ['건강보험료', all.health_b, all.health_c]];
      b.innerHTML =
        '<div class="grid gap-4 lg:grid-cols-12"><div class="' + H.CARD + ' lg:col-span-5"><div class="flex items-start justify-between gap-3"><div><h3 class="text-[16px] font-semibold text-ink">올해 금융소득 기준</h3><p class="mt-1 text-[12px] text-quiet">' + esc(s.year) + '년 · ' + esc(s.portfolio_name || '') + (s.as_of ? ' · 기준일 ' + esc(s.as_of) : '') + '</p></div><span class="rounded-full bg-sageSoft px-2.5 py-1 text-[11px] font-semibold text-forest">' + (hasC ? '연말 예상' : '올해 확정') + '</span></div>' +
        '<p class="mt-5 text-[12px] text-quiet">세금·건보료를 뺀 금융소득</p><p class="num mt-1 text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink">' + won(net) + '</p><p class="mt-1.5 text-[12px] text-quiet">금융소득 ' + won(fin) + '의 <strong class="font-semibold text-forest">' + share(net) + '</strong>가 내 손에 남아요.</p>' +
        '<div class="mt-4 flex h-2.5 overflow-hidden rounded-full bg-surface2">' + seg(net, 'var(--forest)') + seg(tx, 'var(--amber)') + seg(hl, 'var(--bad)') + '</div>' +
        '<div class="mt-5 space-y-4">' + row('var(--forest)', '남는 금액', '세금과 건보료를 빼고 실제로 남는 돈', net) + row('var(--amber)', '소득세', '소득세와 지방소득세를 합친 추정', tx) + row('var(--bad)', '건강보험료', '금융소득 기준으로 추가되는 건보료 추정', hl) + '</div>' +
        '<div class="mt-5 flex items-center justify-between rounded-xl bg-surface2/60 px-3.5 py-3 text-[13px]"><span class="font-medium text-ink">세금·건보 합계</span><span class="num font-semibold text-ink">' + won(tot) + ' · ' + share(tot) + '</span></div>' +
        '<p class="mt-3 text-[12px] leading-relaxed text-quiet">' + '다른 소득과 공제에 따라 실제 금액은 달라져요.</p></div>' +
        '<div class="' + H.CARD + ' lg:col-span-7"><h3 class="text-[16px] font-semibold text-ink">기준선까지 얼마나 남았을까요?</h3><p class="mt-1 text-[12px] text-quiet">금융소득이 기준을 넘으면 세금과 건보료 계산 방식이 달라져요.</p><div class="mt-5 space-y-6">' +
        bar('종합과세 기준 ' + V.man(th), fin, th, '넘으면 다른 소득과 합산돼요.') + bar('건강보험 기준 ' + V.man(hth), fin, hth, '넘으면 건강보험료가 더 붙어요.') + '</div>' +
        '<div class="mt-6 overflow-x-auto"><table class="w-full text-[13px]"><thead><tr class="border-b border-line text-left text-[12px] text-quiet"><th class="py-2 pr-3 font-medium">항목</th><th class="pr-3 text-right font-medium">지금까지 확정</th><th class="text-right font-medium">연말 예상</th></tr></thead><tbody>' +
        cmp.map(function (r) { return '<tr class="border-b border-line"><td class="py-2.5 pr-3 text-ink">' + r[0] + '</td><td class="num pr-3 text-right text-ink">' + won(r[1]) + '</td><td class="num text-right text-ink">' + (r[2] == null ? '–' : won(r[2])) + '</td></tr>'; }).join('') + '</tbody></table></div></div></div>' +
        '<div class="mt-4 rounded-2xl bg-[var(--panel)] p-5 text-[var(--panel-fg)] sm:p-6"><p class="text-[12px] font-semibold opacity-80">Tip · 절세 포인트</p><h3 class="mt-2 text-[18px] font-semibold">받는 방식에 따라 남는 돈이 달라져요</h3><p class="mt-2 max-w-[760px] text-[13px] leading-relaxed opacity-90">연금계좌·ISA 같은 절세 계좌에서 받는 금액은 종합과세와 다르게 계산되는 경우가 있어요. 내 금액으로 직접 비교해 보려면 절세 시뮬레이션을 열어 보세요. 지금 보이는 숫자는 입력한 보유·배당 기준의 추정치예요.</p><div class="mt-4 flex flex-wrap gap-2"><a href="simulate.html" class="btn-quiet">절세 시뮬레이션 ' + H.ARW + '</a><a href="easy-tax.html" class="btn-quiet">내 금액으로 직접 계산하기 ' + H.ARW + '</a></div></div>' +
        H.note('세율·건보료는 이해를 돕기 위한 추정이에요. 실제 세액과 보험료는 개인 상황에 따라 달라집니다.');
    }).catch(H.fail);
  }

  var run = { tax: tax }[page];
  if (run) { try { Promise.resolve(run()).catch(H.fail); } catch (e) { H.fail(e); } }
})();
