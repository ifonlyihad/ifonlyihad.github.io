window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 01 포트폴리오 관리 — 시안 원본 마크업에 V3.load 실데이터를 채운다.
   위쪽 "내 포트폴리오" 카드를 누르면 그 포트폴리오가 선택되어, 아래 초록 카드(요약)와 오른쪽 "계좌·보유자산"이 선택한 포트폴리오 기준으로 바뀐다.
   계좌 행의 "종목 추가"는 행 아래에 입력 칸이 펼쳐진다(pfadd.js). */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('portfolio-manager'), n = V.n;
  function go(el, href) { if (el) el.addEventListener('click', function (e) { e.preventDefault(); location.href = X.url(href); }); }

  /* 카드가 세 줄 이상이면 두 줄 높이에서 스크롤한다(열 수는 화면 너비에 따라 바뀐다). */
  function twoRows(grid) {
    var fit = function () {
      grid.style.maxHeight = ''; grid.style.overflowY = ''; grid.style.position = 'relative';
      var tops = []; Array.prototype.forEach.call(grid.children, function (c) { if (tops.indexOf(c.offsetTop) < 0) tops.push(c.offsetTop); });
      if (tops.length > 2) { grid.style.maxHeight = (tops[2] - tops[0] - (parseFloat(getComputedStyle(grid).rowGap) || 0) + 2) + 'px'; grid.style.overflowY = 'auto'; }
    };
    new ResizeObserver(function () { if (grid.clientWidth !== grid._w) { grid._w = grid.clientWidth; fit(); } }).observe(grid);
    new MutationObserver(fit).observe(grid, { childList: true });
  }
  twoRows(sec.querySelector('.grid.gap-2\\.5'));

  V.load().then(function (d) {
    var grid = sec.querySelector('.grid.gap-2\\.5'), cardSel = grid.children[0].cloneNode(true), cardOff = grid.children[1].cloneNode(true);
    var fx = d.fx > 0 ? d.fx : 0;
    var eyes = sec.querySelectorAll('.eyebrow'); eyes.forEach(function (e) { if (/My portfolios/.test(e.textContent)) e.textContent = 'My portfolios'; });
    var more = sec.querySelector('.btn-primary'); if (more) go(more, '/pf-list');
    sec.querySelectorAll('button.btn-quiet').forEach(function (b) { if (/자산 현황/.test(b.textContent)) go(b, '/assets'); });
    var foot = sec.querySelector(':scope > .mt-3'); if (foot) { X.set(foot.querySelector('span'), (__T('s01.k001', '이 화면은 직접 입력한 계좌 분류예요. 금융기관 로그인 정보는 입력하지 마세요.'))); foot.querySelectorAll('button').forEach(function (b) { go(b, '/assets'); }); }
    var left = sec.querySelector('.lg\\:col-span-4'), right = sec.querySelector('.lg\\:col-span-8');
    if (!d.list.length) { grid.innerHTML = ''; grid.appendChild(X.empty(sec, (__T('s01.k002', '등록한 포트폴리오가 없어요. 포트폴리오 추가에서 만들어 주세요.')))); left.innerHTML = ('<p class="text-[11px] text-quiet">' + __T('s01.k003', '포트폴리오가 없어요.') + '</p>'); right.innerHTML = ''; return; }

    var pen = function (a) { return /연금|IRP|퇴직/.test(a.type); };
    var kind = function (a) { if (pen(a)) return [(__T('s01.k004', '연금')), 'var(--amber)']; var m = Math.max(a.dom, a.ovs, a.cash); return m === a.ovs && a.ovs > 0 ? [(__T('s01.k005', '해외')), 'var(--forest)'] : m === a.cash ? [(__T('s01.k006', '현금')), 'var(--clay)'] : [(__T('s01.k007', '국내')), 'var(--sage)']; };
    var sm = function (L, k) { return L.reduce(function (s, a) { return s + a[k]; }, 0); };

    var rows = right.querySelector('.divide-y'), tpl = rows.children[0].cloneNode(true);
    var tabs = right.querySelectorAll('button[aria-pressed]'), head = right.querySelector('.border-b + .p-4 > .hidden, .p-4 > .hidden');
    var headTpl = head.cloneNode(true);
    var cur = { pid: d.real ? d.real.id : d.list[0].id, A: d.accounts, H: d.holdings, tab: 0, open: 0, edit: 0, exp: {}, busy: 0 };
    if (!d.real) cur.A = [], cur.H = [];


    var esc = V.esc, fmtP = function (v, usd) { return usd ? '$' + n(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : X.krw(v); };
    function call(url, method, body) {
      return fetch(url, { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status)); return j; }); });
    }
    function holdHtml(a) {
      var hs = cur.H.filter(function (h) { return h.acc_id === a.id; });
      if (!hs.length) return '';
      var openList = !!cur.exp[a.id];
      var fold = '<button type="button" class="pfc-fold" data-hfold="' + a.id + '" aria-expanded="' + openList + ('"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>' + ('보유자산') + ' ') + hs.length + (__T('s01.k009', '개') + ' ') + (openList ? (__T('s01.k010', '접기')) : (__T('s01.k011', '펼치기'))) + '</button>';
      if (!openList) return '<div class="pfc">' + fold + '</div>';
      return '<div class="pfc">' + fold + '<ul class="pfc-hl">' + hs.map(function (h) {
        if (cur.edit === h.id) {
          return '<li class="edit"><form data-hedit="' + h.id + '"><div class="pfc-grid"><label class="pfc-f">평가금액 (' + (h.usd ? 'USD' : '원') + ')<input name="price" type="number" inputmode="decimal" min="0" step="any" value="' + (h.usd && fx ? h.price / fx : h.price) + '" required></label>' +
            '<label class="pfc-f">매입금액<input name="buy" type="number" inputmode="decimal" min="0" step="any" value="' + h.buyRaw + '" required></label></div>' +
            '<label class="pfc-f">1년 받는 돈(배당·분배·이자)<input name="income" type="number" inputmode="decimal" min="0" step="any" value="' + (h.income || 0) + '" required></label>' +
            '<div class="pfc-ha"><button type="submit" class="pfc-btn">저장</button><button type="button" class="pfc-btn" data-hcancel="1">취소</button></div><div class="pfc-st" role="status"></div></form></li>';
        }
        var g = h.value - h.cost, r = h.cost > 0 ? g / h.cost * 100 : null;
        return '<li><div class="n"><b>' + esc(h.name) + '</b><small>' + esc(h.code) + ' · ' + '매입 ' + fmtP(h.buyRaw, h.usd) + ' · 1년 ' + fmtP(h.income, h.usd) + '</small></div>' +
          '<div class="v"><span>' + X.krw(h.value) + '</span><small class="' + (r == null ? '' : r >= 0 ? 'up' : 'dn') + '">' + (r == null ? '–' : X.pc(r, 2)) + '</small></div>' +
          '<div class="a"><button type="button" class="pfc-mini" data-hopen="' + h.id + ('"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path><path d="m15 5 4 4"></path></svg>' + ' ' + __T('s01.k018', '수정') + '</button><button type="button" class="pfc-mini del" data-hdel="') + h.id + '" aria-label="' + esc(h.name) + (' 삭제"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" x2="10" y1="11" y2="17"></line><line x1="14" x2="14" y1="11" y2="17"></line></svg>' + ' ' + __T('s01.k019', '삭제') + '</button></div></li>');
      }).join('') + '</ul></div>';
    }
    function pfById(id) { return d.list.filter(function (p) { return p.id === id; })[0]; }

    // ---- 선택한 포트폴리오의 계좌·종목을 불러온다(실제투자는 이미 받은 값을 쓰되, force 면 다시 받는다)
    function loadFor(pid, force) {
      if (!force && d.real && pid === d.real.id) return Promise.resolve({ A: d.accounts, H: d.holdings });
      return Promise.all([V.J('/api/portfolios/' + pid + '/accounts'), V.J('/api/accounts_overview').catch(function () { return []; })]).then(function (r) {
        var om = {}; (r[1] || []).forEach(function (o) { om[o.id] = o; });
        var A = (r[0] || []).filter(function (a) { return n(a.active); }).map(function (a) {
          var o = om[a.id] || {}, dom = n(o.domestic_value), ovs = n(o.overseas_value) * fx, cash = n(a.cash_krw) + n(a.cash_usd) * fx;
          return { id: a.id, name: a.name, type: a.account_type || (__T('s01.k020', '일반')), dom: dom, ovs: ovs, cash: cash, total: dom + ovs + cash, cnt: n(o.holding_count) };
        });
        return Promise.all(A.map(function (a) {
          return V.J('/api/holdings?account_id=' + a.id).then(function (h) {
            return (h || []).map(function (x) { var q = n(x.quantity), usd = x.domestic === false, m = usd ? fx : 1; return { id: x.id, asset_id: x.symbol_id, income: x.income, memo: x.memo || '', buyRaw: n(x.buy_price), acc: a.name, acc_id: a.id, code: x.code, name: x.name, qty: q, buy: n(x.buy_price) * m, price: n(x.price) * m, value: q * n(x.price) * m, cost: q * n(x.buy_price) * m, usd: usd }; });
          }).catch(function () { return []; });
        })).then(function (hs) { return { A: A, H: [].concat.apply([], hs) }; });
      });
    }

    // ---- 위쪽 카드
    function renderCards() {
      var sum = d.list.reduce(function (s, p) { return s + n(p.total_krw) + n(p.total_usd) * fx; }, 0);
      X.set(sec.querySelector('.card-ledger .num.mt-0\\.5'), X.krw(sum));
      X.fill(grid, cardOff, d.list, function (c, p) {
        var sel = p.id === cur.pid, t = n(p.total_krw) + n(p.total_usd) * fx;
        if (sel) { var s = cardSel.cloneNode(true); c.className = s.className; c.innerHTML = s.innerHTML; }
        var main = c.querySelector('button[aria-pressed]'), spans = main.querySelectorAll(':scope > span');
        X.set(spans[0], p.name); X.set(spans[1], n(p.total_usd) > 0 && !fx ? (__T('s01.k021', '환율 없음')) : X.manw(t)); X.set(spans[2], (__T('s01.k022', '계좌') + ' ') + n(p.account_count) + (__T('s01.k023', '개 항목 · 직접 입력')));
        if (!sel) X.set(main.querySelector(':scope > div > span:last-child'), n(p.holding_count) + (__T('s01.k024', '개 항목')));
        main.setAttribute('aria-label', p.name + (' ' + __T('s01.k025', '선택')));
        main.addEventListener('click', function () { if (p.id !== cur.pid) select(p.id); });
        var sub = c.querySelectorAll(':scope > .border-t button'); go(sub[0], '/pf-list'); go(sub[1], '/pf-list');
        var del = c.querySelector(':scope > .border-t button[disabled]'); if (del && !sel) del.disabled = false;
      });
    }

    // ---- 아래 초록 카드(선택한 포트폴리오 요약)
    function renderLeft() {
      var p = pfById(cur.pid) || { name: '' }, A = cur.A, P = A.filter(pen), N = A.filter(function (a) { return !pen(a); }), tot = sm(A, 'total');
      var tiles = [sm(N, 'dom'), sm(N, 'ovs'), sm(P, 'total'), sm(N, 'cash')];
      X.set(left.querySelector('h3'), p.name);
      X.set(left.querySelector('.rounded-full'), A.length + (__T('s01.k026', '개 계좌')));
      X.rep(left, (__T('s01.k027', '현재 평가금액 · 직접 입력 예시')), (__T('s01.k028', '현재 평가금액 · 직접 입력')));
      X.set(left.querySelector('.num.text-\\[26px\\]'), X.krw(tot));
      X.set(left.querySelector('.border-t span:last-child'), A.length + (__T('s01.k009', '개')));
      left.querySelectorAll('.grid-cols-2 > div .num').forEach(function (e, i) { X.set(e, X.manw(tiles[i])); });
      var addBtn = left.querySelector('button.btn-quiet.w-full'); if (addBtn && !addBtn.__go) { addBtn.__go = 1; go(addBtn, '/pf-accounts'); }
    }

    // ---- 오른쪽 패널
    function mark(i) { tabs.forEach(function (b, j) { b.setAttribute('aria-pressed', j === i); b.className = b.className.replace(/bg-forest text-paper2|text-quiet hover:text-ink/, j === i ? 'bg-forest text-paper2' : 'text-quiet hover:text-ink'); }); }
    function totals() {
      var tot = sm(cur.A, 'total');
      var tv = right.querySelector('.border-t.pt-3'); if (tv) X.set(tv.querySelector('span:last-child'), X.krw(tot));
      var tail = right.querySelector('.border-t.bg-surface2\\/25 span:last-child'); if (tail) X.set(tail, (__T('s01.k029', '자산 합계') + ' ') + (tot > 0 ? '100.0%' : '–'));
    }
    function accRows() {
      head.className = headTpl.className; head.innerHTML = headTpl.innerHTML;
      var A = cur.A;
      if (!A.length) { rows.innerHTML = ''; rows.appendChild(X.empty(sec, (__T('s01.k030', '이 포트폴리오에는 활성 계좌가 없어요. 아래 "계좌 항목 직접 추가"로 계좌를 만들어 주세요.')))); return; }
      X.fill(rows, tpl, A, function (c, a) {
        var k = kind(a), ps = c.querySelectorAll('p'), open = cur.open === a.id; c.classList.add('pf-acc');
        X.set(ps[0], a.name); X.set(ps[1], a.cnt > 0 ? ('자산' + ' ') + a.cnt + (__T('s01.k032', '개 · 계좌 평가액 포함')) : (('등록된 자산 없음'))); X.set(ps[2], X.krw(a.total));
        var chip = c.querySelector('span.inline-flex'); X.set(chip, k[0]); chip.querySelector('span').style.background = k[1];
        var add = c.querySelector('button.border'); X.set(add, open ? (__T('s01.k034', '닫기')) : (('자산 추가'))); add.setAttribute('aria-expanded', open);
        add.addEventListener('click', function () { cur.open = open ? 0 : a.id; PfAdd.msg = ''; PfAdd.kind = ''; accRows(); var f = rows.querySelector('input[name="name"]'); if (cur.open && f) f.focus(); });
        var dl = c.querySelector('button[aria-label]'); dl.setAttribute('aria-label', a.name + (' ' + __T('s01.k036', '계좌 항목 삭제'))); go(dl, '/pf-accounts');
        var hh = holdHtml(a); if (hh) { var w1 = document.createElement('div'); w1.innerHTML = hh; c.appendChild(w1.firstChild); }
        if (open) { var w = document.createElement('div'); w.innerHTML = PfAdd.html(a.id); c.appendChild(w.firstChild); }
      });
    }
    function retRows() {
      var hs = cur.H.slice().sort(function (a, b) { return b.value - a.value; });
      head.className = head.className.replace('grid-cols-[1.35fr_0.7fr_1fr_auto]', 'grid-cols-[1.35fr_1fr_1fr_1fr]');
      var sp = head.querySelectorAll('span'); X.set(sp[0], ('자산')); X.set(sp[1], (__T('s01.k037', '매입'))); X.set(sp[2], (__T('s01.k038', '평가'))); X.set(sp[3], (__T('s01.k039', '손익'))); sp[1].classList.add('text-right'); sp[2].classList.add('text-right'); sp[3].classList.add('text-right');
      rows.innerHTML = '';
      if (!hs.length) { rows.appendChild(X.empty(sec, (('보유 자산이 없어요.')))); return; }
      hs.forEach(function (h) {
        var g = h.value - h.cost, r = h.cost > 0 ? g / h.cost * 100 : null, c = document.createElement('div'); c.className = 'py-3';
        c.innerHTML = '<div class="grid grid-cols-[1.35fr_1fr_1fr_1fr] items-center gap-2 sm:gap-3"><p class="truncate text-[11px] font-medium text-ink"></p><p class="num text-right text-[11.5px] text-ink"></p><p class="num text-right text-[11.5px] font-semibold text-ink"></p><p class="num text-right text-[11.5px] font-semibold"></p></div>';
        var ps = c.querySelectorAll('p'); ps[0].textContent = h.name; ps[1].textContent = h.cost > 0 ? X.krw(h.cost) : '–'; ps[2].textContent = X.krw(h.value);
        ps[3].textContent = r == null ? '–' : X.pc(r, 2); ps[3].classList.add(r == null ? 'text-quiet' : r >= 0 ? 'text-good' : 'text-bad'); rows.appendChild(c);
      });
    }
    function renderRight() { mark(cur.tab); if (cur.tab === 1) retRows(); else accRows(); totals(); }
    function renderAll() { renderCards(); renderLeft(); renderRight(); }

    function select(pid) {
      cur.pid = pid; cur.open = 0; cur.edit = 0; cur.exp = {}; cur.busy = 1; right.style.opacity = '.6'; left.style.opacity = '.6'; renderCards();
      loadFor(pid, true).then(function (r) { if (cur.pid !== pid) return; cur.A = r.A; cur.H = r.H; }).catch(function () { cur.A = []; cur.H = []; })
        .then(function () { cur.busy = 0; right.style.opacity = ''; left.style.opacity = ''; renderAll(); });
    }

    // 종목 저장 뒤: 선택한 포트폴리오와 카드 금액을 다시 받아 그린다(입력 칸은 열어 둔다)
    function refresh() {
      return Promise.all([loadFor(cur.pid, true), V.J('/api/portfolios').catch(function () { return null; })]).then(function (r) {
        cur.A = r[0].A; cur.H = r[0].H;
        var l = r[1] && (r[1].portfolios || (Array.isArray(r[1]) ? r[1] : null)); if (l) d.list = l;
        if (d.real && cur.pid === d.real.id) { d.accounts = cur.A; d.holdings = cur.H; }
        renderAll();
      });
    }
    PfAdd.bind(rows, function (accId) { cur.exp[accId] = true; return refresh(); });
    rows.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target : null; if (!t) return;
      var b = t.closest('[data-hfold]'); if (b) { var fid = n(b.getAttribute('data-hfold')); cur.exp[fid] = !cur.exp[fid]; if (!cur.exp[fid]) cur.edit = 0; accRows(); return; }
      b = t.closest('[data-hopen]'); if (b) { cur.edit = n(b.getAttribute('data-hopen')); accRows(); return; }
      if (t.closest('[data-hcancel]')) { cur.edit = 0; accRows(); return; }
      b = t.closest('[data-hdel]');
      if (b) {
        var id = n(b.getAttribute('data-hdel')), h = cur.H.filter(function (x) { return x.id === id; })[0];
        if (h && window.confirm('「' + h.name + (('」 자산을 삭제할까요? (거래 기록을 시작한 계좌는 평가금액으로 매도 처리됩니다)')))) {
          call('/api/holdings/' + id, 'DELETE').then(refresh).catch(function (err) { window.alert((__T('s01.k042', '삭제하지 못했습니다:') + ' ') + err.message); });
        }
      }
    });
    rows.addEventListener('submit', function (e) {
      var f = e.target.closest && e.target.closest('form[data-hedit]'); if (!f) return;
      e.preventDefault();
      var id = n(f.getAttribute('data-hedit')), h = cur.H.filter(function (x) { return x.id === id; })[0], st = f.querySelector('.pfc-st');
      var v = n(f.elements.price.value), p = n(f.elements.buy.value), inc = n(f.elements.income.value);
      var bad = function (m) { st.textContent = m; st.className = 'pfc-st err'; };
      if (!(v > 0)) return bad('평가금액은 0보다 커야 합니다.');
      if (!(p >= 0) || !(inc >= 0)) return bad('금액을 확인하세요.');
      LiteAssets.get(h.asset_id).then(function (a) { a.price = v; a.income = inc; return LiteAssets.save(a); })
        .then(function () { return call('/api/holdings/' + id, 'PUT', { buy_price: p, quantity: 1, memo: h.memo }); })
        .then(function () { cur.edit = 0; return refresh(); })
        .catch(function (err) { bad('저장하지 못했습니다: ' + err.message); });
    });
    tabs[0].addEventListener('click', function () { cur.tab = 0; renderRight(); });
    tabs[1].addEventListener('click', function () { cur.tab = 1; cur.open = 0; renderRight(); });
    go(tabs[2], '/tax');
    loadFor(cur.pid, true).then(function (r) { cur.A = r.A; cur.H = r.H; }).catch(function () { }).then(renderAll);
  }).catch(function (e) { X.fail(sec, e); });
})();
