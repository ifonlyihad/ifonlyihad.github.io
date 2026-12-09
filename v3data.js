/* 시안 화면 공통 데이터 로더. 기존 API 만 쓴다. 로그인했으면 서버 DB 를 XHR 로, 아니면 fetch(local_api.js 가 브라우저 DB 로 처리).
   금액은 모두 원화로 환산한다(달러 × /api/v1/public/fx_usd_krw). 값이 없으면 0/null 로 두고 가짜 값을 만들지 않는다. */
(function () {
  'use strict';
  var V = window.V3 = {};
  V.n = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  V.esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  V.won = function (v) { return window.I18N ? I18N.fmt.won(V.n(v)) : Math.round(V.n(v)).toLocaleString('ko-KR') + '원'; };
  V.man = function (v) { return window.I18N ? I18N.fmt.man(V.n(v)) : Math.round(V.n(v) / 10000).toLocaleString('ko-KR') + '만원'; };
  V.pct = function (v) { return (v >= 0 ? '+' : '') + v.toFixed(2) + '%'; };
  V.$ = function (id) { return document.getElementById(id); };
  V.X = function (u) { return new Promise(function (res, rej) { var x = new XMLHttpRequest(); x.open('GET', u, true); x.withCredentials = true; x.setRequestHeader('Accept', 'application/json'); x.onload = function () { if (x.status < 200 || x.status >= 300) return rej(new Error('HTTP ' + x.status)); try { res(JSON.parse(x.responseText)); } catch (e) { rej(e); } }; x.onerror = function () { rej(new Error('network')); }; x.send(); }); };
  var authed = null;
  V.authed = function () { if (!authed) authed = V.X('/api/v1/auth/me').then(function (m) { V.me = m; return !!(m && Number(m.id) > 0 && m.mode !== 'local'); }).catch(function () { return false; }); return authed; };
  V.J = function (u) { return V.authed().then(function (a) { if (a) return V.X(u); return fetch(u, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }); };
  V.fx = function () { return fetch('/api/v1/public/fx_usd_krw', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (f) { return V.n(f && f.usd_krw); }).catch(function () { return 0; }); }; // pubdata.js 가 받아 둔 환율로 PC 에서 답한다
  /* 실제투자 포트폴리오의 활성 계좌·보유종목을 원화로 정리해 돌려준다. */
  var rawLoad = function () {
    return V.J('/api/portfolios').then(function (d) {
      var list = (d && d.portfolios) || (Array.isArray(d) ? d : []);
      var real = list.filter(function (p) { return V.n(p.is_real) === 1; }).sort(function (a, b) { return V.n(b.account_count) - V.n(a.account_count); })[0] || list.slice().sort(function (a, b) { return V.n(b.account_count) - V.n(a.account_count); })[0];
      if (!real) return { list: list, real: null, accounts: [], holdings: [], fx: 0 };
      return Promise.all([V.J('/api/portfolios/' + real.id + '/accounts'), V.J('/api/accounts_overview').catch(function () { return []; }), V.fx()]).then(function (r) {
        var fx = r[2], om = {}; (r[1] || []).forEach(function (o) { om[o.id] = o; });
        var accounts = (r[0] || []).filter(function (a) { return V.n(a.active); }).map(function (a) {
          var o = om[a.id] || {}, f = fx > 0 ? fx : 0;
          var dom = V.n(o.domestic_value), ovs = V.n(o.overseas_value) * f, cash = V.n(a.cash_krw) + V.n(a.cash_usd) * f;
          return { id: a.id, name: a.name, type: a.account_type || '일반', dom: dom, ovs: ovs, cash: cash, total: dom + ovs + cash, val: dom + ovs, cost: V.n(o.domestic_cost) + V.n(o.overseas_cost) * f, principal: V.n(a.principal_krw) + V.n(a.principal_usd) * f, cnt: V.n(o.holding_count), needFx: (V.n(o.overseas_value) > 0 || V.n(a.cash_usd) > 0) && !(f > 0) };
        });
        return Promise.all(accounts.map(function (a) { return V.J('/api/holdings?account_id=' + a.id).then(function (h) { return (h || []).map(function (x) { var q = V.n(x.quantity), usd = x.domestic === false; var m = usd ? fx : 1; return { acc: a.name, acc_id: a.id, code: x.code, name: x.name, qty: q, buy: V.n(x.buy_price) * m, price: V.n(x.price) * m, value: q * V.n(x.price) * m, cost: q * V.n(x.buy_price) * m, usd: usd }; }); }).catch(function () { return []; }); })).then(function (hs) {
          return { list: list, real: real, accounts: accounts, holdings: [].concat.apply([], hs), fx: fx };
        });
      });
    });
  };
  // 데이터가 하나도 없으면 이유와 할 수 있는 일을 화면 맨 위에 알린다(조용히 –만 보이지 않게).
  V.notice = function (d) {
    if (document.getElementById('v3Notice')) return;
    var main = document.querySelector('main'); if (!main) return;
    var mode = !V.me || V.me.mode === 'local' || !(Number(V.me.id) > 0) ? 'Local 모드(이 브라우저에만 저장)' : '로그인(서버 DB)';
    var el = document.createElement('div'); el.id = 'v3Notice'; el.className = 'v3-callout'; el.style.marginBottom = '14px';
    var hasPf = d.list.length > 0 && !d.accounts.length;
    el.innerHTML = '<strong>' + (hasPf ? '포트폴리오는 ' + d.list.length + '개 있지만 계좌와 금액이 아직 없어요.' : '표시할 계좌·자산 데이터가 없어요.') + '</strong> 현재 ' + mode + ' · 포트폴리오 ' + d.list.length + '개 · 활성 계좌 ' + d.accounts.length + '개 · 자산 ' + d.holdings.length + '개를 찾았어요. 계좌의 평가금액이나 자산을 입력하면 숫자가 채워져요.' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"><a class="v3-btn primary" href="pf-accounts.html">계좌·금액 입력하기</a>' + (hasPf ? '' : '<a class="v3-btn" href="pf-list.html">포트폴리오 만들기</a>') + '</div><p class="v3-foot" id="v3NMsg" style="margin:8px 0 0"></p>';
    main.insertBefore(el, main.firstChild);
    if (0) document.getElementById('v3NSample').addEventListener('click', function () {
      var bs = document.querySelectorAll('.ifo-smp-btn'), b = null; for (var i = 0; i < bs.length; i++) if (/샘플|[Ss]ample|サンプル/.test(bs[i].textContent)) b = bs[i];
      if (b && !b.disabled) { b.click(); return; }
      document.getElementById('v3NMsg').textContent = '샘플은 저장된 데이터가 하나도 없을 때만 켤 수 있어요. 이미 만든 포트폴리오가 있으면 위의 "계좌·금액 입력하기"로 직접 입력해 주세요.';
    });
  };
  V.load = function () {
    return rawLoad().then(function (d) {
      var total = d.accounts.reduce(function (s, a) { return s + a.total; }, 0);
      if (!d.real || !d.accounts.length || !(total > 0)) V.authed().then(function () { V.notice(d); });
      return d;
    });
  };
  V.taxSummary = function () { return V.J('/api/pf_tax/summary').catch(function () { return null; }); };
  V.empty = function (id, msg) { var e = V.$(id); if (e) e.innerHTML = '<p class="v3-foot">' + V.esc(msg) + '</p>'; };
})();
