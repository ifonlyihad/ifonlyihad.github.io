/* 자산 현황·세금·데이터 5단계·로그인 계정 화면. 값은 모두 기존 API 에서 읽고, 없으면 –/안내로 둔다. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, esc = V.esc, n = V.n;
  var page = document.body.getAttribute('data-page');
  function status(t) { var e = $('pgStatus'); if (e) e.textContent = t; }
  function fail(e) { status('불러오지 못했습니다'); document.querySelectorAll('main .v3-card').forEach(function (c, i) { if (!i) c.insertAdjacentHTML('beforeend', '<p class="v3-foot v3-bad">자료를 불러오지 못했습니다(' + esc(e && e.message) + ')</p>'); }); }

  function assets() {
    return V.load().then(function (d) {
      if (!d.real) { status('포트폴리오 없음'); V.empty('legend', '등록한 포트폴리오가 없습니다. 포트폴리오 관리에서 추가해 주세요.'); return; }
      status('내 데이터 · ' + d.real.name);
      var A = d.accounts, total = A.reduce(function (s, a) { return s + a.total; }, 0);
      var dom = A.reduce(function (s, a) { return s + a.dom; }, 0), ovs = A.reduce(function (s, a) { return s + a.ovs; }, 0), cash = A.reduce(function (s, a) { return s + a.cash; }, 0);
      var parts = [['국내 주식·ETF', dom, 'var(--v3-forest)'], ['해외 주식·ETF', ovs, 'var(--v3-sage)'], ['예수금(현금)', cash, 'var(--v3-amber)']].filter(function (p) { return p[1] > 0; });
      $('dTotal').textContent = total > 0 ? won(total) : '–'; $('aTotal').textContent = '총 ' + (total > 0 ? won(total) : '–');
      var acc = 0; $('donut').style.background = total > 0 ? 'conic-gradient(' + parts.map(function (p) { var a = acc, b = acc + p[1] / total * 100; acc = b; return p[2] + ' ' + a + '% ' + b + '%'; }).join(',') + ')' : 'var(--v3-surface2)';
      $('legend').innerHTML = parts.map(function (p) { var r = p[1] / total * 100; return '<div class="v3-legrow"><i style="background:' + p[2] + '"></i><span>' + p[0] + '</span><strong>' + won(p[1]) + ' · ' + r.toFixed(1) + '%</strong></div><div class="v3-bar"><span style="width:' + r + '%;background:' + p[2] + '"></span></div>'; }).join('');
      $('aNote').textContent = A.some(function (a) { return a.needFx; }) ? '환율을 불러오지 못해 해외 자산은 빠졌습니다.' : '활성 계좌만 합산합니다. 달러 자산은 USD/KRW ' + d.fx.toLocaleString('ko-KR') + '원으로 환산했습니다.';
      $('accRows').innerHTML = A.map(function (a) { return '<tr><td>' + esc(a.name) + '</td><td>' + esc(a.type) + '</td><td class="r num">' + won(a.total) + '</td><td class="r num">' + (total > 0 ? (a.total / total * 100).toFixed(1) + '%' : '–') + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="v3-foot">활성 계좌가 없습니다.</td></tr>';
      $('holdRows').innerHTML = d.holdings.sort(function (a, b) { return b.value - a.value; }).map(function (h) { var r = h.cost > 0 ? (h.value - h.cost) / h.cost * 100 : null; return '<tr><td>' + esc(h.name) + '<span class="v3-foot" style="display:block">' + esc(h.code) + '</span></td><td>' + esc(h.acc) + '</td><td class="r num">' + h.qty.toLocaleString('ko-KR') + '</td><td class="r num">' + won(h.value) + '</td><td class="r num ' + (r == null ? '' : r >= 0 ? 'v3-good' : 'v3-bad') + '">' + (r == null ? '–' : V.pct(r)) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="v3-foot">보유 종목이 없습니다.</td></tr>';
    });
  }

  function tax() {
    return V.taxSummary().then(function (s) {
      if (!s || s.ok === false || !isFinite(Number(s.fin_b))) { status('계산 자료 없음'); ['tFin', 'tTax', 'tHealth'].forEach(function (i) { $(i).textContent = '–'; }); $('compNote').textContent = '계좌·배당 자료를 등록하면 계산합니다.'; return; }
      var all = s.all || {}, hasC = s.fin_c != null;
      var fin = n(hasC ? s.fin_c : s.fin_b), taxv = n(hasC ? all.tax_c : all.tax_b), hv = n(hasC ? all.health_c : all.health_b);
      var th = n(s.comp_threshold) || 20000000, hth = n(s.health_threshold) || 10000000;
      status(s.year + '년 · ' + (s.portfolio_name || '') + ' · 기준일 ' + (s.as_of || ''));
      $('tFin').textContent = won(fin); $('tFinF').textContent = hasC ? '연말 예상 · 추정치' : '올해 확정 · 연말 예상은 자료 부족';
      $('tTax').textContent = won(taxv); $('tTaxF').textContent = fin > 0 && taxv >= 0 ? '금융소득의 ' + (taxv / fin * 100).toFixed(1) + '%' : '';
      $('tHealth').textContent = won(hv); $('tHealthF').textContent = (s.rule_version && s.rule_version.health) || '';
      $('barComp').style.width = Math.min(100, fin / th * 100) + '%'; $('compNote').textContent = (fin / th * 100).toFixed(1) + '% · ' + (th - fin >= 0 ? '남은 금액 ' + won(th - fin) : '초과 ' + won(fin - th));
      $('barHealth').style.width = Math.min(100, fin / hth * 100) + '%'; $('healthNote').textContent = (fin / hth * 100).toFixed(1) + '% · ' + (hth - fin >= 0 ? '남은 금액 ' + won(hth - fin) : '초과 ' + won(fin - hth));
      $('cmpRows').innerHTML = [['금융소득', s.fin_b, s.fin_c], ['소득세', all.tax_b, all.tax_c], ['건강보험료', all.health_b, all.health_c]].map(function (r) { return '<tr><td>' + r[0] + '</td><td class="r num">' + won(r[1]) + '</td><td class="r num">' + (r[2] == null ? '–' : won(r[2])) + '</td></tr>'; }).join('');
    });
  }

  function steps() {
    return V.load().then(function (d) {
      var A = d.accounts, H = d.holdings;
      return Promise.all(A.map(function (a) { return Promise.all([V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }), V.J('/api/accounts/' + a.id + '/sold').catch(function () { return []; })]); })).then(function (rs) {
        var divs = rs.reduce(function (s, r) { return s + (r[0] || []).length; }, 0), sold = rs.reduce(function (s, r) { return s + (r[1] || []).length; }, 0);
        var S = [['L1', '평가금액', A.some(function (a) { return a.total > 0; }), A.length + '개 계좌 · ' + won(A.reduce(function (s, a) { return s + a.total; }, 0))],
          ['L2', '원금·입출금', A.some(function (a) { return a.principal > 0; }), A.filter(function (a) { return a.principal > 0; }).length + '개 계좌에 원금 입력'],
          ['L3', '분배금', divs > 0, divs + '건 입력'],
          ['L4', '종목·수량', H.length > 0, H.length + '개 종목'],
          ['L5', '평단가·매도', H.some(function (h) { return h.buy > 0; }) || sold > 0, '평단가 입력 ' + H.filter(function (h) { return h.buy > 0; }).length + '개 · 매도 ' + sold + '건']];
        status(d.real ? '내 데이터 · ' + d.real.name : '포트폴리오 없음');
        $('steps').innerHTML = S.map(function (x) { return '<article class="v3-step"><span class="n">' + x[0] + '</span><h3>' + x[1] + '</h3><p class="v3-foot">' + esc(x[3]) + '</p><span class="v3-pill ' + (x[2] ? 'on' : '') + '">' + (x[2] ? '입력됨' : '비어 있음') + '</span></article>'; }).join('');
        var done = S.filter(function (x) { return x[2]; }).length;
        $('stepNote').innerHTML = '5단계 중 <strong>' + done + '단계</strong> 입력됨. 비어 있는 단계는 <a href="portfolio.html">포트폴리오 관리</a>나 <a href="import.html">거래내역 가져오기</a>에서 채울 수 있습니다.';
      });
    });
  }

  function account() {
    return Promise.all([V.authed(), V.J('/api/portfolios').catch(function () { return { portfolios: [] }; })]).then(function (r) {
      var a = r[0], m = V.me || {}, pf = (r[1] && r[1].portfolios) || [];
      status(a ? '로그인됨' : 'Local 모드');
      $('acTitle').textContent = a ? (m.display_name || m.email || '로그인됨') : '로그인하지 않았어요 (Local 모드)';
      $('acDesc').textContent = a ? '입력한 데이터는 내 계정(서버)에 저장됩니다.' : '입력한 데이터는 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 사라질 수 있어요.';
      $('acLogin').textContent = a ? '계정 메뉴 열기' : '로그인 · 가입'; $('acLogin').onclick = function () { var l = document.querySelector('.ifo-login,.ifo-avatar'); if (l) l.click(); };
      $('acData').innerHTML = '<div class="v3-row v3-card soft"><span>저장 위치</span><strong>' + (a ? '내 계정(서버)' : '이 브라우저(Local)') + '</strong></div><div class="v3-row v3-card soft"><span>포트폴리오</span><strong>' + pf.length + '개</strong></div><div class="v3-row v3-card soft"><span>외부 계좌 연결</span><strong>제공하지 않음</strong></div>';
    });
  }
  var run = { assets: assets, tax: tax, data: steps, account: account }[page];
  if (run) run().catch(fail);
})();
