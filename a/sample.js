window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
if (window.I18N) I18N.load(["sample"]);
/* 샘플 데이터 + 입력 단계(L1~L5) 안내 (비로그인 Local 모드 전용). 설계: SAMPLE_LEVELS_DESIGN.md
   - 샘플은 이 브라우저의 IndexedDB(ifonlyi-local-data-v1)에만 만들고 서버로 보내지 않는다. 샘플 행에는 sample:1 을 붙인다.
   - 화면 맨 위 막대: "샘플입니다 + 단계 선택기". 화면마다 필요한 단계가 부족하면 안내 줄을 보인다.
   - 로그인 상태이거나 계정 모드 화면에서는 아무것도 하지 않는다. */
(function () {
  'use strict';
  if (window.__ifoSample) return;
  window.__ifoSample = 1;
  var DB_NAME = 'ifonlyi-local-data-v1';
  var STORES = ['accounts', 'holdings', 'transactions', 'pf_accounts', 'pf_holdings', 'pf_sold', 'pf_cash', 'pf_portfolios', 'pf_templates'];
  var LS_KEY = 'ifo_sample_v1', LS_HIDE = 'ifo_sample_hide_v1';
  var LEVELS = [
    { n: 1, t: (__T('sample.k001', '평가금액')), d: (__T('sample.k002', '계좌별 현재 평가금액만 입력해도 총자산·계좌 구성이 보입니다.')) },
    { n: 2, t: (__T('sample.k003', '원금·입출금')), d: (__T('sample.k004', '원금(입금액)을 더하면 원금 대비 손익을 볼 수 있습니다.')) },
    { n: 3, t: (__T('sample.k005', '분배금')), d: (__T('sample.k006', '배당·이자 수령액을 더하면 금융소득 경계선과 건강보험 영향을 가늠합니다.')) },
    { n: 4, t: (__T('sample.k007', '종목·수량')), d: (__T('sample.k008', '종목과 수량을 더하면 종목·통화 구성, 배당·비용 리포트가 열립니다.')) },
    { n: 5, t: (__T('sample.k009', '평단가·매도')), d: (__T('sample.k010', '평단가와 매도 내역을 더하면 양도세·절세 매도 플래너·원장·신고 리포트가 열립니다.')) }
  ];

  /* ---------- 화면별 요구 단계 ---------- */
  function reqFor() {
    var p = location.pathname.replace(/\/+$/, '') || '/', v = new URLSearchParams(location.search).get('v') || '';
    if (/^\/\/__none/.test(p)) return { lv: 5, msg: (__T('sample.k011', '올해 주식 세금·절세 매도 플래너·실현손익 원장·세무 신고 리포트는 평단가와 매도 내역(L5)이 있어야 계산됩니다.')), go: '/local/portfolio?v=pflist' };
    if (/^\/\/fees/.test(p)) return { lv: 4, msg: (__T('sample.k012', '배당·비용 리포트는 보유 종목과 수량(L4 이상)이 있어야 분배금·비용을 계산합니다. 평단가·매도(L5)까지 있으면 더 정확합니다.')), go: '/local/portfolio?v=pflist' };
    if (/^\/\/portfolio/.test(p)) {
      if (/^(portfolio|hold|holdings|allocation|profit)$/.test(v)) return { lv: 4, msg: (__T('sample.k013', '이 화면은 종목과 수량(L4 이상)을 입력해야 채워집니다.')), go: '/local/portfolio?v=pflist' };
      if (/^(sold|trades)$/.test(v)) return { lv: 5, msg: (__T('sample.k014', '매매 내역은 평단가와 매도 내역(L5)을 입력해야 채워집니다.')), go: '/local/portfolio?v=pflist' };
      if (/^(div|dividend|dividends)$/.test(v)) return { lv: 3, msg: (__T('sample.k015', '분배금 수령 내역(L3 이상)을 입력해야 채워집니다.')), go: '/local/portfolio?v=pflist' };
      if (/^(pflist|pfaccounts|accounts|)$/.test(v)) return { lv: 1, msg: (__T('sample.k016', '먼저 포트폴리오와 계좌를 만들고 계좌별 평가금액(L1)을 입력해 보세요.')), go: '' };
      return null;
    }
    if (p === '/') return { lv: 1, msg: (__T('sample.k017', '계좌별 평가금액(L1)만 입력해도 총자산과 계좌 구성이 보입니다. 단계를 올릴수록 수익률·세금 요약이 채워집니다.')), go: '/local/portfolio?v=pflist' };
    return null;
  }

  /* ---------- IndexedDB ---------- */
  var dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var rq = indexedDB.open(DB_NAME, 2);
      rq.onupgradeneeded = function () {
        var db = rq.result;
        STORES.forEach(function (n) { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id', autoIncrement: true }); });
        if (!db.objectStoreNames.contains('pf_history')) db.createObjectStore('pf_history', { keyPath: 'k' });
      };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(store, mode), r = fn(t.objectStore(store));
        t.oncomplete = function () { res(r ? r.result : undefined); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  var all = function (s) { return tx(s, 'readonly', function (o) { return o.getAll(); }); };
  var add = function (s, row) { return tx(s, 'readwrite', function (o) { return o.add(row); }); };
  var put = function (s, row) { return tx(s, 'readwrite', function (o) { return o.put(row); }); };
  var del = function (s, id) { return tx(s, 'readwrite', function (o) { return o.delete(id); }); };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

  /* ---------- 단계 판정 (저장하지 않고 매번 계산) ---------- */
  function detectLevel(d) {
    var accts = d.accounts, hold = d.holdings, cash = d.cash;
    if (!accts.length) return 0;
    var lv = 0;
    var hasAmt = accts.some(function (a) { return num(a.cash_krw) > 0 || num(a.cash_usd) > 0; }) || hold.length > 0;
    if (hasAmt) lv = 1; else return 0;
    var l2 = accts.some(function (a) { return num(a.principal_krw) > 0 || num(a.principal_usd) > 0; }) || cash.some(function (c) { return /^(입금|출금)/.test(String(c.note || '')); });
    if (!l2) return lv; lv = 2;
    var l3 = cash.some(function (c) { return /^분배금/.test(String(c.note || '')); });
    if (!l3) return lv; lv = 3;
    if (!hold.length) return lv;
    lv = 4;
    if (hold.some(function (h) { return num(h.buy_price) > 0; })) lv = 5;
    return lv;
  }
  function readAll() {
    return Promise.all([all('pf_accounts'), all('pf_holdings'), all('pf_cash'), all('pf_sold'), all('pf_portfolios')]).then(function (r) {
      return { accounts: r[0], holdings: r[1], cash: r[2], sold: r[3], portfolios: r[4] };
    });
  }

  /* ---------- 샘플 종목 조회 (공개 종목 목록에서 티커로 찾는다) ---------- */
  var TICKERS = [['VOO', 'US'], ['QQQ', 'US'], ['SCHD', 'US'], ['IEF', 'US'], ['329750', 'KRX'], ['0072R0', 'KRX']];
  function loadSampleAssets() {
    var BUY0 = ymd(new Date(new Date().setDate(new Date().getDate() - 365)));
    try { var c = JSON.parse(sessionStorage.getItem('ifo_sample_assets_v3') || 'null'); if (c && Date.now() - c.t < 3600000 && c.m && Object.keys(c.m).length >= TICKERS.length) return Promise.resolve(c); } catch (_) { /* 다시 받는다 */ }
    return Promise.all([
      fetch('/api/v1/assets/dashboard?symbols=' + TICKERS.map(function (t) { return t[0]; }).join(','), { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : []; }),
      fetch('/api/v1/public/fx_usd_krw', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
    ]).then(function (r) {
      var list = Array.isArray(r[0]) ? r[0] : [], m = {};
      TICKERS.forEach(function (t) {
        var a = list.filter(function (x) { return String(x.symbol) === t[0] && (t[1] === 'KRX' ? x.market === 'KRX' : x.market !== 'KRX'); })[0];
        if (a) m[t[0]] = { id: Number(a.id), name: a.name, market: a.market, currency: a.currency, price: num(a.price), dist: num(a.dist_annual), distCur: a.dist_currency || a.currency, bars: [] };
      });
      var out = { t: Date.now(), m: m, fx: num(r[1] && r[1].usd_krw), fxOn: {} };
      var ids = Object.keys(m).map(function (k) { return m[k].id; });
      var from = new Date(); from.setDate(from.getDate() - 400);
      return fetch('/api/v1/public/asset_bars?asset_ids=' + ids.join(',') + '&from=' + ymd(from), { credentials: 'same-origin' })
        .then(function (rb) { return rb.ok ? rb.json() : {}; }).catch(function () { return {}; })
        .then(function (bars) {
          Object.keys(m).forEach(function (k) {
            m[k].bars = ((bars || {})[String(m[k].id)] || []).map(function (p) { return [String(p[0]).slice(0, 10), num(p[1])]; }).filter(function (p) { return p[1] > 0; });
            var b = buyPoint(m[k], BUY0); m[k].buyDate = b ? b[0] : ''; m[k].bp = b ? b[1] : 0;
          });
          // 미국 종목은 "매수일" 환율로 환전한다(매수일은 종목마다 다를 수 있어 날짜별로 받는다).
          var dates = {}; Object.keys(m).forEach(function (k) { if (m[k].market !== 'KRX' && m[k].buyDate) dates[m[k].buyDate] = 1; });
          return Promise.all(Object.keys(dates).map(function (d) {
            return fetch('/api/v1/public/fx_usd_krw?date=' + d, { credentials: 'same-origin' }).then(function (x) { return x.ok ? x.json() : {}; }).catch(function () { return {}; }).then(function (j) { out.fxOn[d] = num(j && j.usd_krw); });
          })).then(function () {
            if (Object.keys(m).length >= TICKERS.length && out.fx > 0) { try { sessionStorage.setItem('ifo_sample_assets_v3', JSON.stringify(out)); } catch (_) { /* 용량 부족이면 무시 */ } }
            return out;
          });
        });
    });
  }
  // 매수 종가: 1년 전 그날(없으면 그 이전 가장 가까운 거래일) 종가. 그 이전 일봉이 없는 종목(1년이 안 된 상품)은 1년 이내 첫 거래일 종가. 일봉이 없으면 null.
  function buyPoint(a, date) {
    var v = null;
    for (var i = 0; i < a.bars.length; i++) { if (a.bars[i][0] <= date) v = a.bars[i]; else break; }
    if (!v && a.bars.length) v = a.bars[0];
    return v;
  }
  // 해당 날짜(이전 가장 가까운 거래일)의 종가. 일봉이 없으면 현재가.
  function pxAt(a, date) {
    var v = null;
    for (var i = 0; i < a.bars.length; i++) { if (a.bars[i][0] <= date) v = a.bars[i][1]; else break; }
    if (v == null && a.bars.length) v = a.bars[0][1];
    return v != null ? v : a.price;
  }

  /* ---------- 샘플 구성 ----------
     포트폴리오 4개: 실제투자(=4계절: 금·채권·미국 S&P500·달러, 계좌 4개 각 2,500만원), S&P500·나스닥·SCHD(각 계좌 1개 1억원).
     각 계좌 예산으로 "1년 전" 종가에 살 수 있는 만큼(정수 주) 매수하고 나머지는 예수금. 미국 종목은 매수일 환율로 환전해서 매수한다.
     평단가 = 1년 전 종가(미국은 달러), 현재가 = 오늘 시세 → 수익률은 실제 1년 시세 변화. 입금·분배금·월별 기록도 1년치. */
  // 계좌: [이름, 종류, 예산(원), [[티커, 비중], ...]]  (비중 합 1: 주문 가능한 만큼 사고 나머지는 예수금)
  var PORTS = [
    { name: '실제투자', color: '#4f7cf0', real: 1, accts: [
      ['연금저축 (미국 10년 채권)', '개인연금', 25000000, [['IEF', 1]]],
      ['퇴직연금 IRP (달러)', '퇴직연금', 25000000, [['329750', 1]]],
      ['ISA (금)', 'ISA', 25000000, [['0072R0', 1]]],
      ['일반 (미국 S&P500)', '종합', 25000000, [['VOO', 1]]]
    ] },
    { name: 'S&P500', color: '#22a06b', real: 0, accts: [['S&P500 일반', '종합', 100000000, [['VOO', 1]]]] },
    { name: '나스닥', color: '#e0568a', real: 0, accts: [['나스닥 일반', '종합', 100000000, [['QQQ', 1]]]] },
    { name: 'SCHD', color: '#f08a24', real: 0, accts: [['SCHD 일반', '종합', 100000000, [['SCHD', 1]]]] }
  ];
  var SOLD_CANDS = [];

  /* ---------- 내 프로필 샘플 (간단 입력: 선택지로 저장) ----------
     대표 인물: 55세 은퇴, 지역가입자, 금융자산 2.5억(연금 1억·ISA 5천만·일반 1억), 금융소득 월 100만, 생활비 월 300만, 사적연금 월 100만, 재산세 과세표준(시세) 5억.
     프로필 화면은 선택지만 있어 가장 가까운 값으로 저장한다(나이 55→50대 후반, 금융자산 2.5억→3억, 월 소득=금융소득+사적연금 200만). */
  var PROFILE_KEY = 'ifonlyi.profile.v1', MYINFO_KEY = 'ifonlyi.myinfo.v1';
  var SAMPLE_PROFILE = { age: '50대 후반', status: '은퇴', health: '지역가입자', assets: ['연금', '국내 주식·ETF', '해외 주식·ETF'], wealth: '3억', expense: '300만', income: '200만', property: '5억' };
  var SAMPLE_INTEREST = { interest: ['은퇴', '금융소득', '건강보험료'] };
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function sameObj(a, b, keys) { return keys.every(function (k) { return JSON.stringify(a && a[k] != null ? a[k] : '') === JSON.stringify(b[k]); }); }
  // 비어 있을 때만 채운다(사용자가 입력한 프로필은 건드리지 않는다). 채웠거나 이미 샘플이면 true.
  function seedProfile() {
    try {
      var cur = lsGet(PROFILE_KEY), st = getState();
      var empty = !cur || !Object.keys(cur).some(function (k) { var v = cur[k]; return Array.isArray(v) ? v.length > 0 : !!v; });
      if (empty) { localStorage.setItem(PROFILE_KEY, JSON.stringify(SAMPLE_PROFILE)); if (!lsGet(MYINFO_KEY)) localStorage.setItem(MYINFO_KEY, JSON.stringify(SAMPLE_INTEREST)); return true; }
      return !!st.profile && sameObj(cur, SAMPLE_PROFILE, Object.keys(SAMPLE_PROFILE));
    } catch (_) { return false; }
  }
  function isSample(r) { return r && r.sample === 1; }

  function userRowCount(d) {
    // 계좌·종목·거래·입출금이 없으면 비어 있는 것으로 본다(이름만 만든 빈 포트폴리오는 데이터가 아니다).
    return d.accounts.filter(function (x) { return !isSample(x); }).length +
      d.holdings.filter(function (x) { return !isSample(x); }).length + d.sold.filter(function (x) { return !isSample(x); }).length + d.cash.filter(function (x) { return !isSample(x); }).length;
  }

  function seed(level) {
    return readAll().then(function (d) {
      if (userRowCount(d) > 0) throw new Error((__T('sample.k042', '내 데이터가 이미 있어 샘플을 켤 수 없습니다. (샘플은 비어 있을 때만 켤 수 있습니다)')));
      return loadSampleAssets().then(function (A) {
        if (Object.keys(A.m).length < TICKERS.length) throw new Error((__T('sample.k043', '샘플 종목을 서버에서 찾지 못했습니다. 종목 데이터가 있는 서버에서 다시 시도해 주세요.')));
        // 기존 샘플·데이터는 지우지 않는다. 이미 샘플이 있으면 새로 만들지 않는다.
        if (d.portfolios.some(isSample) || d.accounts.some(isSample)) throw new Error((__T('sample.k044', '이미 샘플 데이터가 있어 새로 만들지 않습니다. (기존 데이터는 지우지 않습니다)')));
        return build(level, A);
      });
    });
  }

  // 옛 샘플이 있는 DB에 새 구성(실제투자·S&P500·나스닥·SCHD)을 "추가"한다. 기존 행은 하나도 지우지 않는다.
  // 실제투자는 하나만 있어야 하므로 옛 샘플의 "실제투자" 표시(is_real)만 0으로 바꾼다(삭제 아님).
  function seedAdditive(level) {
    return readAll().then(function (d) {
      if (userRowCount(d) > 0) throw new Error((__T('sample.k045', '내 데이터가 이미 있어 샘플을 추가하지 않습니다.')));
      if (d.portfolios.some(function (p) { return p.name === '실제투자'; })) return false;
      return loadSampleAssets().then(function (A) {
        if (Object.keys(A.m).length < TICKERS.length) throw new Error((__T('sample.k046', '샘플 종목을 서버에서 찾지 못했습니다.')));
        sortBase = -10;
        return build(level, A).then(function () {
          return Promise.all(d.portfolios.filter(function (p) { return isSample(p) && p.is_real; }).map(function (p) { return put('pf_portfolios', Object.assign({}, p, { is_real: 0 })); }));
        }).then(function () { return true; });
      });
    });
  }

  function pickSold(A, inYear) {
    var fx = A.fx, out = [];
    function one(t, frac) {
      var a = A.m[t]; if (!a) return null;
      var dt = inYear(frac), ad = new Date(dt); ad.setDate(ad.getDate() - 150);
      var avg = Math.round(pxAt(a, ymd(ad)) * 100) / 100, sp = Math.round(pxAt(a, ymd(dt)) * 100) / 100;
      return { t: t, a: a, avg: avg, sp: sp, r: avg > 0 ? sp / avg - 1 : 0, date: ymd(dt) };
    }
    var k = one('005930', .30); if (k) { k.q = 25; out.push(k); }
    var gains = SOLD_CANDS.map(function (t) { return one(t, .55); }).filter(Boolean).sort(function (x, y) { return y.r - x.r; });
    var g = gains[0];
    if (g) { g.q = g.sp > g.avg ? Math.min(300, Math.max(1, Math.ceil(4500000 / (fx * (g.sp - g.avg))))) : 10; out.push(g); }
    var losses = SOLD_CANDS.filter(function (t) { return !g || t !== g.t; }).map(function (t) { return one(t, .80); }).filter(Boolean).sort(function (x, y) { return x.r - y.r; });
    var l = losses[0];
    if (l) { l.q = l.sp < l.avg ? Math.min(300, Math.max(1, Math.ceil(1200000 / (fx * (l.avg - l.sp))))) : 10; out.push(l); }
    return out;
  }

  var sortBase = 0;
  function build(level, A) {
    var now = new Date(), fx = A.fx, simple = level <= 3;
    var yearStart = new Date(now.getFullYear(), 0, 2);
    function ago(days) { var x = new Date(now); x.setDate(x.getDate() - days); return x; }
    function inYear(frac) { var span = Math.max(0, (now - yearStart) / 86400000 - 1); var x = new Date(yearStart); x.setDate(x.getDate() + Math.floor(span * frac)); return x; }
    var BUY = ymd(ago(365)), kr = function (a) { return a.market === 'KRX' ? 1 : fx; };
    var chain = Promise.resolve(), first = true;
    PORTS.forEach(function (P, pi) {
      chain = chain.then(function () {
        return add('pf_portfolios', { name: P.name, color: P.color, sort_order: pi + sortBase, active: 1, kind: simple ? 'simple' : 'pro', is_real: P.real, created_at: ago(366).toISOString(), sample: 1 }).then(function (pid) {
          var sub = Promise.resolve();
          P.accts.forEach(function (pl, ai) {
            sub = sub.then(function () {
              // 1년 전 예산으로 매수한 수량 (정수 주)
              var hold = [], value = 0, cost = 0, spent = 0, dom = { v: 0, c: 0 }, ovs = { v: 0, c: 0 };
              pl[3].forEach(function (w) {
                var a = A.m[w[0]]; if (!a || !a.bp) return;
                var fxb = a.market === 'KRX' ? 1 : (A.fxOn[a.buyDate] || fx), bp = a.bp, q = Math.floor(pl[2] * w[1] / (bp * fxb));
                if (q < 1) return;
                hold.push({ a: a, t: w[0], q: q, bp: Math.round(bp * 100) / 100 });
                spent += Math.round(bp * q * fxb); value += a.price * q * kr(a); cost += bp * q * fxb;
                var t = a.market === 'KRX' ? dom : ovs; t.v += a.price * q; t.c += bp * q;
              });
              var cash = pl[2] - spent; // 주문 가능한 만큼 사고 남은 돈(원)은 예수금
              var acct = Math.round(value + cash), principal = pl[2];
              var rec = {
                name: pl[0], type: pl[1], account_type: pl[1], active: 1, sort_order: pi * 10 + ai + 1, trading_started: 0, portfolio_id: pid, sample: 1,
                cash_krw: simple ? acct : cash, cash_usd: 0, principal_krw: level >= 2 ? principal : 0, principal_usd: 0
              };
              return add('pf_accounts', rec).then(function (accId) {
                var jobs = [];
                if (level >= 2) jobs.push(add('pf_cash', { account_id: accId, amount: principal, currency: 'KRW', note: '입금', created_at: ymd(ago(368)) + ' 00:00:00', sample: 1 }));
                if (level >= 3) { // 지난 1년 분배금 수령
                  hold.forEach(function (h) {
                    if (!(h.a.dist > 0)) return;
                    var monthly = h.t === 'JEPI' || h.t === 'O', per = monthly ? 12 : 4, step = monthly ? 30 : 91, rows = monthly ? 12 : 4;
                    for (var k = 0; k < rows; k++) {
                      jobs.push(add('pf_cash', { account_id: accId, amount: Math.round(h.a.dist * h.q / per * 100) / 100, currency: h.a.distCur === 'USD' ? 'USD' : 'KRW', note: ((__T('sample.k005', '분배금') + ' ') + h.t + ' ' + h.a.name).trim(), created_at: ymd(ago(step * k + 20)) + ' 00:00:00', sample: 1 }));
                    }
                  });
                }
                if (level >= 4) {
                  hold.forEach(function (h) { jobs.push(add('pf_holdings', { account_id: accId, asset_id: h.a.id, buy_price: level >= 5 ? h.bp : 0, quantity: h.q, memo: '', sample: 1 })); });
                  for (var m = 12; m >= 0; m--) { // 월별 기록: 보유 수량 × 그날 종가
                    var d = new Date(now); d.setMonth(d.getMonth() - m); var ds = ymd(d), dv = 0, ov = 0;
                    hold.forEach(function (h) { var v = pxAt(h.a, ds) * h.q; if (h.a.market === 'KRX') dv += v; else ov += v; });
                    jobs.push(put('pf_history', { k: accId + '|' + ds, account_id: accId, log_date: ds, domestic_value: dv, domestic_cost: dom.c, overseas_value: ov, overseas_cost: ovs.c, invested_capital: dom.c + ovs.c, realized_profit: 0, cash_krw: cash, cash_usd: 0, principal_krw: principal, principal_usd: 0 }));
                  }
                }
                if (level >= 5 && first) { // 올해 매도 3건
                  first = false;
                  pickSold(A, inYear).forEach(function (sd) {
                    jobs.push(add('pf_sold', { account_id: accId, asset_id: sd.a.id, ticker_code: sd.t, ticker_name: sd.a.name, quantity: sd.q, avg_price: sd.avg, sell_price: sd.sp, currency: sd.a.market === 'KRX' ? 'KRW' : 'USD', profit_amount: (sd.sp - sd.avg) * sd.q, sell_date: sd.date, created_at: new Date().toISOString(), sample: 1 }));
                  });
                }
                return Promise.all(jobs);
              });
            });
          });
          return sub;
        });
      });
    });
    return chain.then(function () { var pf = seedProfile(); setState({ on: true, level: level, profile: pf ? 1 : 0 }); });
  }

  function getState() { try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null') || {}; } catch (_) { return {}; } }
  function setState(s) { try { if (s) localStorage.setItem(LS_KEY, JSON.stringify(s)); else localStorage.removeItem(LS_KEY); } catch (_) { /* 저장 불가 */ } }

  /* ---------- 화면 ---------- */
  var CSS = '' +
    '#ifoSampleBar{position:fixed;top:0;left:50%;transform:translateX(-50%);width:calc(100% - 64px);max-width:1536px;box-sizing:border-box;z-index:2147483000;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:7px 16px;background:#fff7e3;border-bottom:1px solid #e6dac4;color:#5a4528;font:600 13px/1.4 system-ui,"Noto Sans KR",sans-serif;box-shadow:0 1px 4px rgba(90,69,40,.08)}' +
    '#ifoSampleBar b{color:#9a5b00}#ifoSampleBar .sp{flex:1 1 auto}' +
    '#ifoSampleBar{min-height:44px!important;height:auto!important;box-sizing:border-box!important;padding:6px 0!important;align-content:center}#ifoSampleBar .ifo-smp-chip{height:26px!important;min-height:0!important;padding:0 10px!important;line-height:24px!important;font-size:12px!important;border-radius:13px!important}' +
    'html.ifo-has-samplebar body{padding-top:44px}html.ifo-has-samplebar .ifo-sidebar,html.ifo-has-samplebar .sidebar{top:44px!important;bottom:0}' +
    '.ifo-smp-chip{border:1px solid #d9c9a8;background:#fffdf8;color:#5a4528;border-radius:999px;padding:3px 11px;font-family:inherit;font-size:12px;font-weight:600;line-height:1.4;cursor:pointer}' +
    '.ifo-smp-chip:hover{background:#f6efe3}.ifo-smp-chip.on{background:#4f7cf0;border-color:#4f7cf0;color:#fff}.ifo-smp-chip.need{border-color:#e08a00;box-shadow:0 0 0 2px rgba(224,138,0,.25)}' +
    '#ifoSampleBar .ifo-smp-chip,#ifoLvLine .ifo-smp-chip{background:#fffdf8!important;color:#5a4528!important;border:1px solid #d9c9a8!important;box-shadow:none}#ifoSampleBar .ifo-smp-chip.on,#ifoLvLine .ifo-smp-chip.on{background:#4f7cf0!important;border-color:#4f7cf0!important;color:#fff!important}#ifoSampleBar .ifo-smp-chip.need,#ifoLvLine .ifo-smp-chip.need{border-color:#e08a00!important;box-shadow:0 0 0 2px rgba(224,138,0,.25)}' +
    '#ifoSampleBar .ifo-smp-btn,#ifoLvLine .ifo-smp-btn,#ifoSmpModal .ifo-smp-btn{background:#fff!important;color:#5a4528!important;border:1px solid #d9c9a8!important}#ifoSampleBar .ifo-smp-btn.pri,#ifoLvLine .ifo-smp-btn.pri,#ifoSmpModal .ifo-smp-btn.pri{background:#4f7cf0!important;border-color:#4f7cf0!important;color:#fff!important}' +
    '.ifo-smp-btn{border:1px solid #d9c9a8;background:#fff;color:#5a4528;border-radius:8px;padding:4px 12px;font-family:inherit;font-size:12px;font-weight:600;line-height:1.4;cursor:pointer}.ifo-smp-btn.pri{background:#4f7cf0;border-color:#4f7cf0;color:#fff}.ifo-smp-btn:disabled{opacity:.55;cursor:default}' +
    '#ifoLvLine{margin:10px 16px 0;padding:10px 14px;border:1px solid #e6dac4;border-left:4px solid #e08a00;border-radius:10px;background:#fffaf0;color:#5a4528;font:500 13px/1.55 system-ui,"Noto Sans KR",sans-serif;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}' +
    '#ifoLvLine .msg{flex:1 1 320px}#ifoLvLine .x{border:0;background:none;color:#8a7452;font-size:18px;cursor:pointer;line-height:1}' +
    '#ifoSmpModal{position:fixed;inset:0;z-index:2147483100;background:rgba(40,30,15,.45);display:flex;align-items:center;justify-content:center}' +
    '#ifoSmpModal .box{background:#fffdf8;border:1px solid #e6dac4;border-radius:14px;max-width:420px;width:calc(100% - 32px);padding:20px;color:#3b3226;font:500 14px/1.6 system-ui,"Noto Sans KR",sans-serif}' +
    '#ifoSmpModal .row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function css() { if (document.getElementById('ifoSmpCss')) return; var s = el('style'); s.id = 'ifoSmpCss'; s.textContent = CSS; document.head.appendChild(s); }
  function modal(msg, okText, onOk) {
    var m = el('div'); m.id = 'ifoSmpModal'; var b = el('div', 'box'); b.appendChild(el('div', '', msg));
    var row = el('div', 'row'), no = el('button', 'ifo-smp-btn', (__T('sample.k048', '취소'))), ok = el('button', 'ifo-smp-btn pri', okText);
    no.type = ok.type = 'button'; no.onclick = function () { m.remove(); }; ok.onclick = function () { m.remove(); onOk(); };
    row.appendChild(no); row.appendChild(ok); b.appendChild(row); m.appendChild(b); document.body.appendChild(m);
  }
  function flash(msg) { var t = el('div', '', msg); t.style.cssText = 'position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:2147483200;background:#3b3226;color:#fff;padding:8px 16px;border-radius:8px;font:600 13px system-ui'; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 4000); }

  function showErr(msg) {
    var bar = document.getElementById('ifoSampleBar'); if (!bar) return;
    var e = document.getElementById('ifoSmpErr'); if (!e) { e = el('span'); e.id = 'ifoSmpErr'; e.style.cssText = 'flex:1 1 100%;color:#b42318;font-weight:700'; bar.appendChild(e); }
    e.textContent = msg;
  }
  function applyLevel(lv, btns) {
    btns.forEach(function (b) { b.disabled = true; });
    flash((__T('sample.k049', '샘플을 L')) + lv + (' ' + __T('sample.k050', '단계로 채우는 중…')));
    seed(lv).then(function () { location.reload(); }).catch(function (e) { btns.forEach(function (b) { b.disabled = false; }); var m = (__T('sample.k051', '샘플을 만들지 못했습니다:') + ' ') + (e && e.message ? e.message : (__T('sample.k052', '알 수 없는 오류'))); if (window.console) console.error('[sample]', e); showErr(m); flash(m); });
  }

  function mountBar(data, curLv, sampleOn) {
    css();
    var bar = el('div'); bar.id = 'ifoSampleBar';
    var btns = [];
    var req = reqFor();
    if (sampleOn) {
      bar.appendChild(el('b', '', (__T('sample.k053', '샘플입니다'))));
      bar.appendChild(el('span', '', (__T('sample.k054', '실제 내 데이터가 아닙니다 · 입력 단계를 눌러 보세요'))));
      LEVELS.forEach(function (L) {
        var b = el('button', 'ifo-smp-chip' + (L.n === curLv ? ' on' : '') + (req && L.n === req.lv && curLv < req.lv ? ' need' : ''), 'L' + L.n + ' ' + L.t);
        b.type = 'button'; b.title = L.d; b.onclick = function () { if (L.n !== curLv) applyLevel(L.n, btns); }; btns.push(b); bar.appendChild(b);
      });
      bar.appendChild(el('span', 'sp'));
    } else {
      bar.appendChild(el('b', '', (__T('sample.k055', '처음이신가요?'))));
      bar.appendChild(el('span', '', (__T('sample.k056', '입력하기 전에 샘플 데이터로 모든 화면을 둘러볼 수 있습니다.'))));
      bar.appendChild(el('span', 'sp'));
      var go = el('button', 'ifo-smp-btn pri', (__T('sample.k057', '샘플로 둘러보기'))); go.type = 'button'; btns.push(go);
      go.onclick = function () { applyLevel(5, btns); };
      bar.appendChild(go);
    }
    document.documentElement.classList.add('ifo-has-samplebar');
    document.body.appendChild(bar);
  }

  function mountLine(curLv, sampleOn) {
    var req = reqFor();
    if (!req || curLv >= req.lv) return;
    var key = location.pathname + location.search + '|' + req.lv;
    try { var h = JSON.parse(localStorage.getItem(LS_HIDE) || '{}'); if (h[key]) return; } catch (_) { /* 표시 */ }
    css();
    var line = el('div'); line.id = 'ifoLvLine';
    var msg = el('div', 'msg');
    var b = el('b', '', (__T('sample.k058', '이 화면은 L')) + req.lv + (' ' + __T('sample.k059', '필요 · 내 입력은') + ' ') + (curLv ? 'L' + curLv : (__T('sample.k060', '아직 없음'))) + ' '); msg.appendChild(b);
    msg.appendChild(document.createTextNode(req.msg));
    line.appendChild(msg);
    var stepper = el('div'); stepper.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap';
    LEVELS.forEach(function (L) { var c = el('span', 'ifo-smp-chip' + (L.n === curLv ? ' on' : '') + (L.n === req.lv ? ' need' : ''), 'L' + L.n); c.title = L.t + ' — ' + L.d; c.style.cursor = 'help'; stepper.appendChild(c); });
    line.appendChild(stepper);
    if (!sampleOn && curLv === 0) { var sb = el('button', 'ifo-smp-btn', (__T('sample.k061', '샘플로 보기'))); sb.type = 'button'; sb.onclick = function () { applyLevel(req.lv, [sb]); }; line.appendChild(sb); }
    if (req.go && location.pathname + location.search !== req.go) { var a = el('a', 'ifo-smp-btn pri', (__T('sample.k062', '입력하러 가기'))); a.href = req.go; a.style.textDecoration = 'none'; line.appendChild(a); }
    var x = el('button', 'x', '×'); x.type = 'button'; x.title = (__T('sample.k063', '이 안내 닫기')); x.onclick = function () { line.remove(); try { var hh = JSON.parse(localStorage.getItem(LS_HIDE) || '{}'); hh[key] = 1; localStorage.setItem(LS_HIDE, JSON.stringify(hh)); } catch (_) { /* 저장 불가 */ } };
    line.appendChild(x);
    var host = document.querySelector('.ifo-content') || document.querySelector('main') || document.body;
    host.insertBefore(line, host.firstChild);
  }

  function mountProfileNote() {
    if (!/^\/\/settings/.test(location.pathname)) return;
    var v = new URLSearchParams(location.search).get('v') || 'profile';
    if (v !== 'profile' || !getState().profile) return;
    css();
    var n = el('div'); n.id = 'ifoLvLine'; n.style.borderLeftColor = '#4f7cf0';
    var m = el('div', 'msg');
    m.appendChild(el('b', '', (__T('sample.k064', '샘플 프로필 ·') + ' ')));
    m.appendChild(document.createTextNode((__T('sample.k065', '55세 은퇴, 지역가입, 금융자산 2.5억(연금 1억·ISA 5천만·일반 1억), 금융소득 월 100만, 사적연금 월 100만, 생활비 월 300만, 재산세 과세표준(시세) 5억을 이 화면의 선택지에 가장 가까운 값으로 저장했습니다(50대 후반·3억·월 소득 200만·생활비 300만·재산 5억). 선택지는 간단 입력이고, 정확한 종목·수익은 거래내역(L5)으로 입력합니다.'))));
    n.appendChild(m);
    var host = document.querySelector('.ifo-content') || document.querySelector('main') || document.body;
    host.insertBefore(n, host.firstChild);
  }

  function loggedIn(cb) {
    var x = new XMLHttpRequest();
    x.open('GET', '/api/v1/auth/me'); x.withCredentials = true;
    x.onload = function () { cb(x.status === 200); }; x.onerror = function () { cb(false); }; x.send();
  }

  window.IFOSample = { seed: seed, level: function () { return readAll().then(detectLevel); } };

  function autoOnce() { // 같은 탭 세션에서 자동 시도는 한 번만(새로고침 반복 방지). 저장소를 못 쓰면 자동 시도를 하지 않는다.
    try { if (sessionStorage.getItem('ifo_sample_auto')) return false; sessionStorage.setItem('ifo_sample_auto', '1'); return true; } catch (_) { return false; }
  }
  // 관리자가 만든 샘플(초기 셋업)이 배포돼 있고 이 브라우저가 아직 받지 않았으면 true.
  // 그때는 onboarding.js 가 관리자 샘플을 채우므로 내장 샘플을 자동으로 만들지 않는다(둘이 겹치면 먼저 끝난 쪽만 남았다).
  function adminSampleComing() {
    try { if (localStorage.getItem('ifo_onboard_applied_v2')) return Promise.resolve(false); } catch (_) { /* 저장 불가 */ }
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('GET', '/api/v1/public/onboarding-template', true);
      x.timeout = 8000;
      x.onload = function () { var on = false; try { var t = JSON.parse(x.responseText); on = !!(t && t.enabled && (t.portfolios || []).length); } catch (_) { /* 응답 이상: 내장 샘플 */ } resolve(on); };
      x.onerror = x.ontimeout = function () { resolve(false); };
      x.send(null);
    });
  }
  function start() {
    if (document.body.dataset.runMode === 'account') return;
    loggedIn(function (yes) {
      if (yes) return;
      readAll().then(function (d) {
        var first = userRowCount(d) === 0 && !d.portfolios.some(isSample) && !d.accounts.some(isSample) && !getState().off;
        return (first ? adminSampleComing() : Promise.resolve(false)).then(function (coming) {
        if (coming) return;
        var sampleOn = d.portfolios.some(isSample) || d.accounts.some(isSample), lv = detectLevel(d);
        var onlySample = userRowCount(d) === 0;
        if (!sampleOn && onlySample && !getState().off && autoOnce()) { // 첫 방문: 샘플을 자동으로 채운다(세션당 한 번, 실패해도 반복하지 않음)
          mountBar(d, lv, false);
          var bar = document.getElementById('ifoSampleBar'); if (bar) { var n = el('span', '', (__T('sample.k066', '샘플 데이터를 준비하는 중…'))); n.id = 'ifoSmpWait'; bar.insertBefore(n, bar.children[2] || null); }
          seed(5).then(function () { location.reload(); }).catch(function (e) { if (window.console) console.error('[sample]', e); showErr((__T('sample.k067', '샘플을 자동으로 만들지 못했습니다:') + ' ') + (e && e.message ? e.message : (__T('sample.k052', '알 수 없는 오류'))) + (' ' + __T('sample.k068', '· "샘플로 둘러보기"를 눌러 다시 시도할 수 있습니다.'))); var w = document.getElementById('ifoSmpWait'); if (w) w.remove(); });
          return;
        }
        if (sampleOn && onlySample && !getState().off && !d.portfolios.some(function (p) { return p.name === '실제투자'; })) { // 옛 샘플만 있으면 새 구성을 추가(한 세션에 한 번)
          var added = false; try { added = !!sessionStorage.getItem('ifo_sample_add'); sessionStorage.setItem('ifo_sample_add', '1'); } catch (_) { added = true; }
          if (!added) { seedAdditive(getState().level || 5).then(function (ok) { if (ok) location.reload(); }).catch(function (e) { if (window.console) console.error('[sample]', e); showErr((__T('sample.k069', '새 샘플을 추가하지 못했습니다:') + ' ') + (e && e.message ? e.message : (__T('sample.k052', '알 수 없는 오류')))); }); }
        }
        if (sampleOn || onlySample) mountBar(d, lv, sampleOn);
        mountLine(lv, sampleOn);
        mountProfileNote();
        });
      }).catch(function () { /* IndexedDB 를 못 쓰면 아무것도 보이지 않는다 */ });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
