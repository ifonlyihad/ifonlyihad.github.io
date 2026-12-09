window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 11 수수료와 연보수 — 시안 원본 마크업. 보유 종목 보수는 내 보유 종목(공개 보수 자료)+직접 추가, 거래 비용은 입력한 요율로 계산한다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX, H = window.H5; if (!V || !X || !H) return;
  var sec = document.getElementById('fees'), n = V.n, KEY = 'ifonlyi.fees.v2';
  X.goBtns(sec, { '보유 종목 관리': 'portfolio.html' });
  function rd() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } }
  function wr(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  var st = rd(); st.funds = st.funds || []; st.rates = st.rates || {};
  var cards = sec.querySelectorAll('.xl\\:grid-cols-5 > .card-ledger'), c1 = cards[0], c2 = cards[1], auto = [], base = 0;
  var badge = c1.querySelector('.rounded-full'), box = c1.querySelector('.border-dashed'), form = c1.querySelector('form'), panel = c1.querySelector('.bg-\\[var\\(--panel\\)\\]');
  function drawFunds() {
    var all = auto.concat(st.funds.map(function (f, i) { return { name: f.name, v: f.man * 10000, pct: f.pct, ann: f.man * 10000 * f.pct / 100, idx: i }; }));
    var host = c1.querySelector('#fundRows');
    if (!host) { host = document.createElement('div'); host.id = 'fundRows'; box.parentNode.insertBefore(host, box); }
    host.innerHTML = '';
    all.forEach(function (o) {
      var r = document.createElement('div'); r.className = 'mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5 text-[10px]';
      r.innerHTML = '<span class="min-w-0 flex-1"><span class="block truncate text-[11px] font-medium text-ink"></span><span class="num block text-[9px] text-quiet"></span></span><span class="num text-[11px] font-semibold text-ink"></span>' + (o.idx != null ? ('<button type="button" class="ml-2 rounded-md p-1 text-[9px] text-quiet hover:bg-claySoft hover:text-bad" aria-label="' + __T('s11.k001', '삭제') + '">' + __T('s11.k001', '삭제') + '</button>') : '');
      var s = r.querySelectorAll('span'); s[1].textContent = o.name; s[2].textContent = (__T('s11.k002', '평가') + ' ') + X.krw(o.v) + (' ' + __T('s11.k003', '· 연 보수') + ' ') + o.pct + '%'; s[3].textContent = (__T('s11.k004', '연') + ' ') + X.krw(o.ann);
      var b = r.querySelector('button'); if (b) b.addEventListener('click', function () { st.funds.splice(o.idx, 1); wr(st); drawFunds(); });
      host.appendChild(r);
    });
    box.style.display = all.length ? 'none' : '';
    var ann = all.reduce(function (s, o) { return s + (o.ann || 0); }, 0), ps = panel.querySelectorAll('p');
    ps[1].firstChild.nodeValue = (window.I18N ? I18N.fmt.won(ann) : Math.round(ann).toLocaleString('ko-KR') + __T('s11.k005', '원')); X.set(ps[2], X.krw(ann / 12));
  }
  function trade() {
    var ins = c2.querySelectorAll('input'), chips = c2.querySelectorAll('.chip'), on = {}; chips.forEach(function (c) { on[c.textContent.trim()] = c.classList.contains('chip-active'); });
    var us = on['미국'], pref = on['우대 요율'], rate = pref ? n(us ? ins[4].value : ins[3].value) : n(us ? ins[2].value : ins[1].value), amt = n(ins[6].value) * 10000;
    var ps = c2.querySelectorAll('.grid-cols-2 > .rounded-lg p'); X.set(ps[0], (__T('s11.k006', '1회 예상 수수료 ·') + ' ') + rate + '%'); X.set(ps[1], X.krw(amt * rate / 100)); X.set(ps[3], X.krw(amt * rate / 100 * 2));
  }
  var rin = c2.querySelectorAll('input'), KEYS = ['broker', 'krBase', 'usBase', 'krPref', 'usPref', 'memo', 'amt'];
  KEYS.forEach(function (k, i) { if (st.rates[k] != null) rin[i].value = st.rates[k]; });
  c2.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', trade); });
  c2.querySelectorAll('.chip').forEach(function (c) { c.addEventListener('click', function () { var t = c.textContent.trim(); if (t === '우대 요율') c.classList.toggle('chip-active'); else { c2.querySelectorAll('.chip').forEach(function (x) { if (/국내|미국/.test(x.textContent)) x.classList.toggle('chip-active', x === c); }); } c2.querySelectorAll('.chip').forEach(function (x) { x.setAttribute('aria-pressed', x.classList.contains('chip-active')); }); trade(); }); });
  var save = c2.querySelector('.btn-primary'); save.addEventListener('click', function () { KEYS.forEach(function (k, i) { st.rates[k] = rin[i].value; }); save.textContent = wr(st) ? (__T('s11.k007', '저장했어요')) : (__T('s11.k008', '저장하지 못했어요')); setTimeout(function () { save.textContent = (__T('s11.k009', '요율 저장')); }, 2000); });
  form.addEventListener('submit', function (e) { e.preventDefault(); var i = form.querySelectorAll('input'); st.funds.push({ name: i[0].value.trim(), man: n(i[1].value), pct: n(i[2].value) }); wr(st); i[0].value = ''; drawFunds(); });
  /* 저장해 둔 증권사 요율표 전체를 계산기 아래에 보여 준다. */
  function brokerTable(list) {
    if (!list.length || sec.querySelector('#brokerTable')) return;
    var PC = { KR_STOCK_ETF: '국내', US_STOCK_ETF: '미국', JP_STOCK_ETF: '일본', HK_STOCK_ETF: '홍콩' }, CH = { ONLINE: '온라인', EVENT: '이벤트' };
    var box = document.createElement('div'); box.id = 'brokerTable'; box.className = 'card-ledger mt-4 p-4';
    var add = function (parent, tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent.appendChild(e); return e; };
    add(box, 'h3', 'text-[15px] font-semibold text-ink', '저장된 증권사 요율');
    add(box, 'p', 'mt-1 text-[11px] text-quiet', '증권사를 누르면 위 계산기에 그 요율이 들어갑니다. 실제 요율은 증권사에서 확인하세요.');
    var wrap = add(box, 'div', 'mt-3'); wrap.style.overflowX = 'auto';
    var table = add(wrap, 'table', 'w-full text-[12px]'), head = add(table, 'tr');
    ['증권사', '구분', '채널', '요율(%)', '최소 수수료', '기준일', '설명'].forEach(function (c) { add(head, 'th', 'border-b border-line px-2 py-1.5 text-left font-semibold text-quiet', c); });
    list.forEach(function (x) {
      var tr = add(table, 'tr');
      [x.broker, PC[x.product_class] || x.product_class, CH[x.channel] || x.channel, x.rate_pct, x.min_fee ? x.min_fee + ' ' + (x.min_fee_ccy || '') : '-', x.as_of || '-'].forEach(function (v) { add(tr, 'td', 'border-b border-line px-2 py-1.5 align-top text-ink', v).style.whiteSpace = 'nowrap'; });
      var note = add(tr, 'td', 'border-b border-line px-2 py-1.5 align-top text-[11px] text-quiet', x.note || ''); note.style.minWidth = '260px';
      if (/^https?:\/\//.test(x.source_url || '')) { var a = add(note, 'a', 'ml-1 underline', '출처'); a.href = x.source_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      tr.style.cursor = 'pointer'; tr.addEventListener('click', function () {
        if (x.product_class !== 'KR_STOCK_ETF' && x.product_class !== 'US_STOCK_ETF') return;
        var i = (x.product_class === 'US_STOCK_ETF' ? 2 : 1) + (x.channel === 'EVENT' ? 2 : 0);
        if (rin[0].value !== x.broker) { rin[0].value = x.broker; list.filter(function (y) { return y.broker === x.broker; }).forEach(function (y) { if (y.product_class === 'KR_STOCK_ETF') rin[y.channel === 'EVENT' ? 3 : 1].value = y.rate_pct; if (y.product_class === 'US_STOCK_ETF') rin[y.channel === 'EVENT' ? 4 : 2].value = y.rate_pct; }); }
        rin[i].value = x.rate_pct; trade();
      });
    });
    sec.appendChild(box);
  }
  /* 요율 칸의 처음 값: 저장한 값이 없으면 공개 증권사 요율표의 첫 증권사 온라인 요율 */
  V.J('/api/v1/public/broker_fees').then(function (l) {
    l = Array.isArray(l) ? l : []; brokerTable(l); var b = l.filter(function (x) { return x.channel === 'ONLINE'; })[0]; if (!b || st.rates.broker != null) return;
    var kr = l.filter(function (x) { return x.broker === b.broker && x.channel === 'ONLINE' && x.product_class === 'KR_STOCK_ETF'; })[0], us = l.filter(function (x) { return x.broker === b.broker && x.channel === 'ONLINE' && x.product_class === 'US_STOCK_ETF'; })[0];
    rin[0].value = b.broker; if (kr) { rin[1].value = n(kr.rate_pct); rin[3].value = n(kr.rate_pct); } if (us) { rin[2].value = n(us.rate_pct); rin[4].value = n(us.rate_pct); } rin[5].value = (__T('s11.k010', '공개 요율표 기준이에요. 증권사 앱에서 실제 우대 조건을 확인하세요.')); trade();
  }).catch(function () { }).then(trade);
  V.load().then(function (d) {
    X.set(badge, (__T('s11.k011', '포트폴리오 평가액') + ' ') + X.krw(d.accounts.reduce(function (s, a) { return s + a.total; }, 0)));
    return H.feeInfo(d).then(function (f) { auto = (f && f.rows || []).filter(function (o) { return o.ann != null; }).map(function (o) { return { name: o.name, v: o.v, pct: o.pct, ann: o.ann }; }); });
  }).catch(function (e) { X.fail(sec, e); }).then(drawFunds);
})();
