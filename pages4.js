/* 성과·수수료·포트폴리오 관리·템플릿 화면. 값은 모두 기존 API 에서 읽고, 없으면 안내 문구를 보인다(예시 숫자 없음). */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, esc = V.esc, n = V.n, page = document.body.getAttribute('data-page');
  function status(t) { var e = $('pgStatus'); if (e) e.textContent = t; }
  function fail(e) { status('불러오지 못했습니다'); var m = document.querySelector('main .v3-card'); if (m) m.insertAdjacentHTML('beforeend', '<p class="v3-foot v3-bad">자료를 불러오지 못했습니다(' + esc(e && e.message || e) + ').</p>'); }
  function req(method, url, body) { // 로그인이면 XHR(local_api 가 fetch 를 가로채므로), 아니면 fetch
    return V.authed().then(function (a) {
      if (!a) return fetch(url, { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || j.message || 'HTTP ' + r.status); return j; }); });
      return new Promise(function (res, rej) { var x = new XMLHttpRequest(); x.open(method, url, true); x.withCredentials = true; if (body) x.setRequestHeader('Content-Type', 'application/json'); x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) { } if (x.status < 200 || x.status >= 300) return rej(new Error(j.error || j.message || 'HTTP ' + x.status)); res(j); }; x.onerror = function () { rej(new Error('network')); }; x.send(body ? JSON.stringify(body) : null); });
    });
  }

  /* ---------- 성과 ---------- */
  function perf() {
    var days = 90;
    function draw(d) {
      var S = (d && d.series || []).map(function (s) {
        var p = (s.points || []).filter(function (x) { return x.total_return != null; });
        if (p.length < 2) return { name: s.name, id: s.id, ret: null };
        var a = n(p[0].total_return), b = n(p[p.length - 1].total_return);
        return { name: s.name, id: s.id, ret: ((1 + b / 100) / (1 + a / 100) - 1) * 100, from: p[0].date, to: p[p.length - 1].date };
      });
      var sh = S.slice(0, 3), mx = Math.max.apply(null, sh.map(function (s) { return s.ret == null ? 0 : Math.abs(s.ret); }).concat([1]));
      $('pfMetrics').innerHTML = sh.length ? sh.map(function (s) { return '<article class="v3-card"><div class="v3-foot">' + esc(s.name) + '</div><div class="v3-metric-value ' + (s.ret == null ? '' : s.ret >= 0 ? 'v3-good' : 'v3-bad') + '">' + (s.ret == null ? '–' : V.pct(s.ret)) + '</div><p class="v3-foot">' + (s.ret == null ? '기간 내 시세 자료 부족' : esc(s.from + ' → ' + s.to)) + '</p></article>'; }).join('') : '<article class="v3-card"><p class="v3-foot">비교할 포트폴리오가 없습니다.</p></article>';
      $('pfBars').innerHTML = sh.map(function (s) { var w = s.ret == null ? 0 : Math.max(3, Math.abs(s.ret) / mx * 100); return '<div><p class="v3-foot">' + esc(s.name) + '</p><div class="v3-bar"><span style="width:' + w + '%;background:' + (s.ret != null && s.ret < 0 ? 'var(--v3-clay,#b0473b)' : 'var(--v3-forest)') + '"></span></div></div>'; }).join('');
      var ok = sh.filter(function (s) { return s.ret != null; });
      $('pfNote').textContent = ok.length > 1 ? (function () { var a = ok.slice().sort(function (x, y) { return y.ret - x.ret; }); return a[0].name + '이(가) ' + a[a.length - 1].name + '보다 ' + (a[0].ret - a[a.length - 1].ret).toFixed(2) + '%p 높았습니다. 시장지수 비교는 지수 시세 자료가 연결되면 추가됩니다.'; })() : '시장지수 비교는 지수 시세 자료가 연결되면 추가됩니다.';
      status('비교 포트폴리오 ' + S.length + '개');
    }
    function go() { return V.J('/api/portfolios/chart_data?days=' + days).then(draw).catch(fail); }
    document.querySelectorAll('#pfPeriods [data-d]').forEach(function (b) { b.addEventListener('click', function () { days = n(b.dataset.d); document.querySelectorAll('#pfPeriods [data-d]').forEach(function (x) { x.classList.toggle('on', x === b); }); go(); }); });
    V.load().then(function (d) {
      var val = d.accounts.reduce(function (s, a) { return s + a.val; }, 0), cost = d.accounts.reduce(function (s, a) { return s + a.cost; }, 0), need = d.accounts.some(function (a) { return a.needFx; });
      if (cost > 0 && !need) { var r = (val - cost) / cost * 100; $('cbRet').textContent = V.pct(r); $('cbRet').className = 'v3-metric-value ' + (r >= 0 ? 'v3-good' : 'v3-bad'); $('cbNote').textContent = '평가 ' + won(val) + ' / 매입 ' + won(cost) + ' · 예수금 제외'; }
      else $('cbNote').textContent = need ? '환율을 불러오지 못해 계산하지 않았습니다.' : '보유 종목이 없습니다.';
    }).catch(function () { });
    go();
  }

  /* ---------- 수수료·연보수 ---------- */
  function fees() {
    var cls = 'KR_STOCK_ETF', rates = [];
    function calcBroker() {
      var b = $('brSel').value, r = rates.filter(function (x) { return x.broker === b && x.product_class === cls && x.channel === 'ONLINE'; })[0];
      var amt = n($('brAmt').value) * 10000;
      if (!r) { $('brRate').textContent = '–'; $('brFee').textContent = '–'; return; }
      var f = amt * n(r.rate_pct) / 100; if (r.min_fee && f < r.min_fee && r.min_fee_ccy !== 'USD') f = r.min_fee;
      $('brRate').textContent = n(r.rate_pct) + '%'; $('brFee').textContent = won(f) + ' / ' + won(f * 2);
    }
    V.J('/api/v1/public/broker_fees').then(function (l) {
      rates = Array.isArray(l) ? l : [];
      var names = []; rates.forEach(function (x) { if (x.channel === 'ONLINE' && names.indexOf(x.broker) < 0) names.push(x.broker); });
      $('brSel').innerHTML = names.map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('') || '<option value="">요율 자료 없음</option>';
      calcBroker();
    }).catch(function () { $('brNote').textContent = '증권사 요율표를 불러오지 못했습니다.'; });
    $('brSel').addEventListener('change', calcBroker); $('brAmt').addEventListener('input', calcBroker);
    document.querySelectorAll('[data-cls]').forEach(function (b) { b.addEventListener('click', function () { cls = b.dataset.cls; document.querySelectorAll('[data-cls]').forEach(function (x) { x.classList.toggle('on', x === b); }); calcBroker(); }); });
    V.load().then(function (d) {
      if (!d.real) { status('포트폴리오 없음'); $('feeRows').innerHTML = '<tr><td colspan="4" class="v3-foot">등록한 포트폴리오가 없습니다.</td></tr>'; return; }
      return V.J('/api/portfolios/' + d.real.id + '/holdings').then(function (hs) {
        var by = {}; (hs || []).forEach(function (h) { var k = h.asset_id, v = n(h.current_price) * n(h.quantity) * (String(h.currency).toUpperCase() === 'USD' ? d.fx : 1); var o = by[k] || (by[k] = { id: k, name: h.name, v: 0 }); o.v += v; });
        var ids = Object.keys(by); if (!ids.length) { status('보유 종목 없음'); $('feeRows').innerHTML = '<tr><td colspan="4" class="v3-foot">보유 종목이 없습니다.</td></tr>'; return; }
        return V.J('/api/v1/public/etf_fees?asset_ids=' + ids.join(',')).catch(function () { return []; }).then(function (f) {
          var fm = {}; (f || []).forEach(function (x) { fm[x.asset_id] = x; });
          var rows = ids.map(function (k) { return by[k]; }).sort(function (a, b) { return b.v - a.v; }), tot = 0, known = 0, all = 0;
          $('feeRows').innerHTML = rows.map(function (o) { var x = fm[o.id], ann = x ? o.v * n(x.fee_pct) / 100 : null; all += o.v; if (ann != null) { tot += ann; known += o.v; } return '<tr><td>' + esc(o.name) + '</td><td class="r num">' + won(o.v) + '</td><td class="r num">' + (x ? n(x.fee_pct) + '%' : '–') + '</td><td class="r num">' + (ann != null ? won(ann) : '–') + '</td></tr>'; }).join('');
          $('feeTotal').textContent = won(tot) + '/년'; $('feeMonth').textContent = '월 환산 ' + won(tot / 12);
          $('feeBadge').textContent = '평가액 ' + (all > 0 ? Math.round(known / all * 100) : 0) + '% 반영';
          status('내 데이터 · ' + d.real.name);
        });
      });
    }).catch(fail);
  }

  /* ---------- 포트폴리오 관리 ---------- */
  function pf() {
    V.load().then(function (d) {
      var fx = d.fx;
      $('pfCount').textContent = d.list.length + '개';
      $('pfList').innerHTML = d.list.length ? d.list.map(function (p) {
        var t = n(p.total_krw) + n(p.total_usd) * (fx > 0 ? fx : 0), lack = n(p.total_usd) > 0 && !(fx > 0);
        return '<div class="v3-row v3-card soft"><span><strong>' + esc(p.name) + '</strong>' + (n(p.is_real) === 1 ? ' <span class="v3-pill on">실제투자</span>' : '') + '<span class="v3-foot" style="display:block">계좌 ' + n(p.account_count) + '개 · 종목 ' + n(p.holding_count) + '개 · ' + (p.kind === 'simple' ? '간단' : '전문') + '</span></span><strong class="num">' + (lack ? '환율 없음' : won(t)) + '</strong></div>';
      }).join('') : '<p class="v3-foot">등록한 포트폴리오가 없습니다. 위의 포트폴리오 편집에서 추가해 주세요.</p>';
      if (!d.real) { status('포트폴리오 없음'); return; }
      status('내 데이터 · ' + d.real.name); $('pfDetailTitle').textContent = d.real.name + ' · 계좌·보유자산';
      $('pfAcc').innerHTML = d.accounts.map(function (a) { return '<tr><td>' + esc(a.name) + '</td><td>' + esc(a.type) + '</td><td class="r num">' + won(a.total) + '</td></tr>'; }).join('') || '<tr><td colspan="3" class="v3-foot">활성 계좌가 없습니다.</td></tr>';
      $('pfHold').innerHTML = d.holdings.sort(function (a, b) { return b.value - a.value; }).map(function (h) { return '<tr><td>' + esc(h.name) + '</td><td class="r num">' + h.qty.toLocaleString('ko-KR') + '</td><td class="r num">' + won(h.value) + '</td></tr>'; }).join('') || '<tr><td colspan="3" class="v3-foot">보유 종목이 없습니다.</td></tr>';
    }).catch(fail);
  }

  /* ---------- 템플릿 ---------- */
  function tpl() {
    var st = { scope: 'public', q: '', list: [] }, $m = $('tpModal');
    function hold(t) { var o = []; (t.accounts || []).forEach(function (a) { (a.holdings || []).forEach(function (h) { o.push(h); }); }); return o; }
    function hay(t) { return [t.title, t.description, t.author, hold(t).map(function (h) { return h.name; }).join(' ')].join(' ').toLowerCase(); }
    function toast(m) { var t = $('tpToast'); t.textContent = m; t.hidden = false; setTimeout(function () { t.hidden = true; }, 5000); }
    function modal(h) { $('tpModalBody').innerHTML = h; $m.hidden = false; }
    function close() { $m.hidden = true; }
    function draw() {
      var l = st.list.filter(function (t) { return !st.q || hay(t).indexOf(st.q) >= 0; });
      status((st.scope === 'mine' ? '내 템플릿 ' : '공개 템플릿 ') + st.list.length + '개');
      $('tpGrid').innerHTML = l.length ? l.map(function (t) {
        var hs = hold(t), tot = (t.accounts || []).reduce(function (s, a) { return s + n(a.amount_krw); }, 0);
        return '<article class="flex flex-col rounded-xl border border-line bg-surface p-4"><div class="flex items-center justify-between gap-2"><span class="rounded-full bg-sageSoft px-2.5 py-1 text-[12px] font-medium text-forest">계좌 ' + (t.accounts || []).length + '개</span><span class="truncate text-[12px] text-quiet">' + esc(t.author || '-') + '</span></div><h3 class="mt-3 text-[15px] font-semibold text-ink">' + esc(t.title) + '</h3><p class="mt-1 text-[12px] leading-relaxed text-quiet">' + esc(t.description || '') + '</p>' +
          '<p class="mt-2 text-[12px] text-ink2">' + (tot > 0 ? '작성 시점 금액 ' + V.man(tot) : '종목 ' + hs.length + '개') + '</p>' +
          '<details class="mt-2 text-[12px]"><summary class="cursor-pointer text-forest">구성 미리보기</summary><ul class="mt-2 space-y-1 text-ink2">' + hs.slice(0, 8).map(function (h) { return '<li class="flex justify-between gap-2"><span class="truncate">' + esc(h.name || ('종목 ' + h.asset_id)) + '</span><span class="num text-quiet">' + n(h.weight_pct).toFixed(1) + '%</span></li>'; }).join('') + (hs.length > 8 ? '<li class="text-quiet">외 ' + (hs.length - 8) + '개</li>' : '') + (hs.length ? '' : '<li class="text-quiet">종목 정보 없음</li>') + '</ul></details>' +
          '<div class="mt-auto flex flex-wrap gap-2 pt-4"><button class="btn-primary" data-imp="' + esc(t.id) + '">내 포트폴리오로 가져오기</button>' + (st.scope === 'mine' ? '<button class="btn-quiet" data-del="' + esc(t.id) + '">삭제</button>' : '') + '</div></article>';
      }).join('') : '<p class="text-[12px] text-quiet">조건에 맞는 템플릿이 없습니다.</p>';
      $('tpGrid').querySelectorAll('[data-imp]').forEach(function (b) { b.onclick = function () { imp(find(b.dataset.imp)); }; });
      $('tpGrid').querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { del(find(b.dataset.del)); }; });
    }
    function find(id) { return st.list.filter(function (t) { return String(t.id) === String(id); })[0]; }
    function imp(t) {
      req('GET', '/api/portfolios').then(function (d) { return d.portfolios || []; }).catch(function () { return []; }).then(function (pfs) {
        var opts = pfs.map(function (p, i) { return '<option value="' + p.id + '"' + (i === 0 ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '<option value="new"' + (pfs.length ? '' : ' selected') + '>+ 새 포트폴리오 만들기</option>';
        modal('<h3>어느 포트폴리오에 저장할까요?</h3><p class="v3-foot">「' + esc(t.title) + '」의 계좌와 종목을 선택한 포트폴리오에 추가합니다. 기존 계좌는 바뀌지 않습니다.</p><label class="v3-field">저장할 포트폴리오<select id="tpTarget">' + opts + '</select></label><label class="v3-field" style="margin-top:8px">새 이름<input id="tpName" maxlength="30" value="' + esc(String(t.title).slice(0, 30)) + '"></label><p class="v3-bad v3-foot" id="tpErr"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="v3-btn" id="tpNo">취소</button><button class="v3-btn primary" id="tpGo">저장</button></div>');
        var sel = $('tpTarget'), nm = $('tpName'), sync = function () { nm.parentNode.style.display = sel.value === 'new' ? '' : 'none'; };
        sel.onchange = sync; sync(); $('tpNo').onclick = close;
        $('tpGo').onclick = function () {
          var isNew = sel.value === 'new', name = nm.value.trim(); if (isNew && !name) { $('tpErr').textContent = '새 포트폴리오 이름을 입력해 주세요.'; return; }
          $('tpGo').disabled = true; var pname = isNew ? name : sel.options[sel.selectedIndex].text;
          req('POST', '/api/pf_templates/' + encodeURIComponent(t.id) + 'import.html', { portfolio_id: isNew ? 0 : Number(sel.value), name: isNew ? name : '', accounts: (t.accounts || []).map(function (a, i) { return { index: i, amount_krw: a.amount_krw }; }) })
            .then(function () { close(); toast('「' + pname + '」에 저장했습니다.'); }).catch(function (e) { $('tpGo').disabled = false; $('tpErr').textContent = e.message; });
        };
      });
    }
    function del(t) {
      modal('<h3>템플릿 삭제</h3><p class="v3-foot">「' + esc(t.title) + '」을(를) 삭제할까요? 이미 가져간 포트폴리오에는 영향이 없고, 되돌릴 수 없습니다.</p><p class="v3-bad v3-foot" id="tpErr"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="v3-btn" id="tpNo">취소</button><button class="v3-btn primary" id="tpGo">삭제</button></div>');
      $('tpNo').onclick = close; $('tpGo').onclick = function () { req('DELETE', '/api/pf_templates/' + encodeURIComponent(t.id)).then(function () { close(); toast('삭제했습니다.'); load(); }).catch(function (e) { $('tpErr').textContent = e.message; }); };
    }
    function load() { return req('GET', '/api/pf_templates?scope=' + st.scope).then(function (l) { st.list = Array.isArray(l) ? l : []; draw(); }).catch(function (e) { st.list = []; draw(); fail(e); }); }
    $('tpQ').addEventListener('input', function () { st.q = this.value.trim().toLowerCase(); draw(); });
    document.querySelectorAll('[data-scope]').forEach(function (b) { b.addEventListener('click', function () { st.scope = b.dataset.scope; document.querySelectorAll('[data-scope]').forEach(function (x) { x.classList.toggle('chip-active', x === b); }); load(); }); });
    $m.addEventListener('click', function (e) { if (e.target === $m) close(); });
    load();
  }

  ({ perf: perf, fees: fees, pf: pf, tpl: tpl })[page] && ({ perf: perf, fees: fees, pf: pf, tpl: tpl })[page]();
})();
