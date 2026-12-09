/* 계좌 카드 안에서 펼쳐지는 "자산 입력" 칸(자산 종류·평가금액·매입금액·1년 받는 돈). 종목은 입력하지 않는다. 포트폴리오 화면(s01.js)이 쓴다.
   자산 종류는 서버 assets 테이블의 종류별 한 행(ticker = 종류 코드)을 가리키고, 시세는 1로 둔다.
   보유분 한 줄 = 수량은 평가금액, 평균 매입가는 매입금액÷평가금액, 이름과 1년 받는 돈은 memo 의 JSON. */
(function () {
  'use strict';
  var num = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  var P = window.PfAdd = { msg: '', kind: '' };
  var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'pfadd.css?v=6'; document.head.appendChild(link);
  var types = {}, ids = {};
  function api(url, method, body) {
    return fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status)); return j; }); });
  }
  P.usd = function (code) { return /^US_/.test(code); };
  P.incomeName = function (code) { return /DEPOSIT/.test(code) ? '이자' : /STOCK/.test(code) ? '배당금' : '분배금'; };
  P.enc = function (value, buy, income, name) { return { buy_price: value > 0 ? buy / value : 0, quantity: value, memo: JSON.stringify({ name: name || '', income: income || 0 }) }; };
  P.dec = function (memo) { try { var m = JSON.parse(memo || ''); return { name: m.name || '', income: num(m.income) }; } catch (e) { return { name: '', income: 0 }; } };
  P.assetId = function (code) {
    if (ids[code]) return Promise.resolve(ids[code]);
    return api('/api/pf_assets/search?q=' + encodeURIComponent(code)).then(function (rows) {
      var hit = (Array.isArray(rows) ? rows : []).filter(function (r) { return String(r.code) === code; })[0];
      if (!hit) throw new Error('자산 종류를 찾지 못했습니다: ' + code);
      return (ids[code] = Number(hit.id));
    });
  };
  function options(type) {
    return window.AccountTypes.assets(type).map(function (k) { return '<option value="' + k.code + '">' + k.name + '</option>'; }).join('');
  }
  function labels(form) {
    var c = form.elements.kind.value, usd = P.usd(c);
    form.querySelector('[data-cur]').textContent = usd ? '해외 · 달러 기준' : '국내 · 원화 기준';
    form.querySelector('[data-value-label]').textContent = '평가금액 (' + (usd ? 'USD' : '원') + ')';
    form.querySelector('[data-income-label]').textContent = '1년 ' + P.incomeName(c);
  }
  P.html = function (accId) {
    var m = P.msg, k = P.kind; P.msg = ''; P.kind = '';
    return '<div class="pfc"><form class="pfc-form" data-pfadd="' + accId + '" autocomplete="off"><h3>자산 입력<small data-cur></small></h3>' +
      '<label class="pfc-f">자산 종류<select name="kind"></select></label>' +
      '<label class="pfc-f">이름 (비우면 자산 종류)<input name="name"></label>' +
      '<div class="pfc-grid"><label class="pfc-f"><span data-value-label>평가금액</span><input name="price" type="number" inputmode="decimal" min="0" step="any" required></label>' +
      '<label class="pfc-f">매입금액 (비우면 평가금액)<input name="buy" type="number" inputmode="decimal" min="0" step="any"></label></div>' +
      '<label class="pfc-f"><span data-income-label>1년 받는 돈</span><input name="income" type="number" inputmode="decimal" min="0" step="any" value="0"></label>' +
      '<button class="pfc-btn primary" type="submit">이 계좌에 자산 저장</button><div class="pfc-st' + (k ? ' ' + k : '') + '" role="status">' + m + '</div></form></div>';
  };
  function fill(container) {
    var form = container.querySelector('form[data-pfadd]'); if (!form || form.__filled) return; form.__filled = 1;
    var id = num(form.getAttribute('data-pfadd'));
    Promise.all([api('/api/accounts_overview'), window.AccountTypes.ready]).then(function (r) {
      (r[0] || []).forEach(function (a) { types[a.id] = a.account_type; });
      form.elements.kind.innerHTML = options(types[id]); labels(form);
    });
  }
  P.bind = function (container, onSaved) {
    if (container.__pfadd) return; container.__pfadd = 1;
    new MutationObserver(function () { fill(container); }).observe(container, { childList: true, subtree: true });
    container.addEventListener('change', function (e) { if (e.target.name === 'kind') labels(e.target.form); });
    container.addEventListener('submit', function (e) {
      var form = e.target.closest && e.target.closest('form[data-pfadd]'); if (!form) return;
      e.preventDefault();
      var accId = num(form.getAttribute('data-pfadd')), st = form.querySelector('.pfc-st'), btn = form.querySelector('button[type=submit]');
      var fail = function (m) { st.textContent = m; st.className = 'pfc-st err'; };
      var v = num(form.elements.price.value), buy = form.elements.buy.value === '' ? v : num(form.elements.buy.value), income = num(form.elements.income.value);
      if (!(v > 0)) return fail('평가금액은 0보다 커야 합니다.');
      if (!(buy >= 0) || !(income >= 0)) return fail('금액을 확인하세요.');
      var kind = form.elements.kind.value, name = form.elements.name.value;
      btn.disabled = true; st.textContent = '저장 중…'; st.className = 'pfc-st';
      P.assetId(kind)
        .then(function (aid) { var e2 = P.enc(v, buy, income, name); return api('/api/holdings', 'POST', { account_id: accId, ticker_id: aid, buy_price: e2.buy_price, quantity: e2.quantity, memo: e2.memo }); })
        .then(function () { P.msg = '저장했습니다.'; P.kind = 'ok'; return onSaved(accId, name); })
        .catch(function (err) { btn.disabled = false; fail('저장하지 못했습니다: ' + err.message); });
    });
  };
})();
