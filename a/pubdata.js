/* PC 계산 계층(wails3 방식). 화면이 부르던 공개 읽기 API(/api/v1/public/..., /api/v1/assets[/dashboard])를
 * 이 브라우저의 IndexedDB(ifonlyi-public-data-v1, data_sync.js 가 채움)로 답한다. 계산(대시보드 통계·분배금·은퇴 계산)도 PC 가 한다.
 * 서버에는 받은 데이터가 없을 때(가져오기 전)만 묻고, 그때도 계산은 PC 에서 한다. 로그인 여부와 무관하다.
 * 반드시 /a/local_api.js 보다 먼저 불러온다(local_api.js 가 이 fetch 를 realFetch 로 잡는다). */
(function () {
  'use strict';
  if (window.PubData) return;
  var DB_NAME = 'ifonlyi-public-data-v1', STALE_MS = 3 * 86400000;
  var realFetch = window.fetch.bind(window);
  var num = function (v) { v = Number(v); return isFinite(v) ? v : 0; };

  /* ---------- IndexedDB (data_sync.js 와 같은 구조) ---------- */
  var dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var rq = indexedDB.open(DB_NAME, 3);
      rq.onupgradeneeded = function (e) { // data_sync.js 와 같은 구조(버전 3)
        var db = rq.result;
        function mk(n, o) { if (!db.objectStoreNames.contains(n)) return db.createObjectStore(n, o); return null; }
        mk('meta', { keyPath: 'k' }); mk('assets', { keyPath: 'id' }); mk('bars2', { keyPath: 'a' }); mk('recent', { keyPath: 'a' }); mk('hold2', { keyPath: 'a' });
        mk('distributions', { autoIncrement: true }); mk('fx', { keyPath: ['base', 'quote', 'date'] }); mk('etf_cost', { autoIncrement: true });
        ['bars', 'etf_holdings'].forEach(function (o) { if (db.objectStoreNames.contains(o)) db.deleteObjectStore(o); });
        if (e.oldVersion > 0 && e.oldVersion < 2) { var ms = rq.transaction.objectStore('meta'); ['bars_first', 'bars_last', 'sync.last_ok'].forEach(function (k) { ms.delete(k); }); }
        mk('broker_fees', { autoIncrement: true }); mk('retirement', { autoIncrement: true }); mk('templates', { keyPath: 'id' }); mk('rules', { keyPath: 'year' }); mk('sync_log', { autoIncrement: true });
        var ds = rq.transaction.objectStore('distributions');
        if (!ds.indexNames.contains('asset_id')) ds.createIndex('asset_id', 'asset_id'); // 버전 3: 분배금을 필요한 종목만 읽는다
      };
      rq.onsuccess = function () { rq.result.onversionchange = function () { rq.result.close(); dbp = null; }; res(rq.result); };
      rq.onerror = function () { dbp = null; rej(rq.error); };
    });
    return dbp;
  }
  function rp(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function st(store) { return openDB().then(function (db) { return db.transaction(store, 'readonly').objectStore(store); }); }
  function getAll(store, range) { return st(store).then(function (s) { return rp(s.getAll(range)); }); }
  function getAllIdx(store, idx, range) { return st(store).then(function (s) { return rp(s.index(idx).getAll(range)); }); }
  function count(store) { return st(store).then(function (s) { return rp(s.count()); }); }
  function getMeta(k) { return st('meta').then(function (s) { return rp(s.get(k)); }).then(function (r) { return r ? r.v : undefined; }); }

  /* ---------- 받은 데이터 상태·업데이트 안내 팝업 ---------- */
  var statePromise = null;
  function dataState() {
    if (statePromise) return statePromise;
    statePromise = Promise.all([count('assets'), getMeta('sync.last_ok')]).then(function (r) {
      return { assets: r[0], lastOk: r[1] || '', stale: !r[1] || Date.now() - Date.parse(r[1]) > STALE_MS };
    }).catch(function () { return { assets: 0, lastOk: '', stale: true }; });
    return statePromise;
  }
  function resetCaches() { statePromise = null; dash = null; }
  var nagged = false;
  function nag(s) {
    return; /* lite: 받아 둘 서버 데이터가 없다 */
    if (nagged) return; nagged = true;
    var p = location.pathname;
    if (p === '/update' || p.indexOf('/admin') === 0 || p.indexOf('/login') === 0) return;
    try { if (sessionStorage.getItem('ifo_pd_nag')) return; } catch (e) { }
    function seen() { try { sessionStorage.setItem('ifo_pd_nag', '1'); } catch (e) { } }
    function show() {
      if (!document.body || document.getElementById('pd-nag')) return;
      var d = document.createElement('div'); d.id = 'pd-nag';
      d.setAttribute('style', 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px');
      var lang = (window.I18N && I18N.lang) || ''; if (!lang) { try { lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('ifo_lang') || navigator.language || 'ko'; } catch (e) { lang = 'ko'; } }
      var day = s.lastOk ? s.lastOk.slice(0, 10) : '';
      var L = { ko: ['데이터 업데이트', '받아 둔 데이터가 오래됐습니다(마지막 업데이트 ' + day + '). 지금 업데이트할까요?', '이 PC에 받아 둔 데이터가 없습니다. 데이터를 받아 두면 이 PC에서 바로 계산해 훨씬 빠릅니다.', '나중에', '지금 업데이트'],
        en: ['Data update', 'The data on this PC is old (last update ' + day + '). Update now?', 'There is no data on this PC yet. Download it to calculate on this PC, much faster.', 'Later', 'Update now'],
        ja: ['データ更新', 'このPCのデータが古くなっています（最終更新 ' + day + '）。今すぐ更新しますか？', 'このPCにはまだデータがありません。ダウンロードするとこのPCで計算でき、ずっと速くなります。', 'あとで', '今すぐ更新'] }[String(lang).slice(0, 2)];
      if (!L) L = ['Data update', 'The data on this PC is old. Update now?', 'There is no data on this PC yet. Download it to calculate on this PC.', 'Later', 'Update now'];
      var msg = s.lastOk ? L[1] : L[2];
      d.innerHTML = '<div role="dialog" aria-modal="true" style="max-width:380px;width:100%;background:var(--card,#fff);color:var(--ink,#111);border-radius:14px;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.3);font:15px/1.5 system-ui,sans-serif">' +
        '<h3 style="margin:0 0 8px;font-size:17px">' + L[0] + '</h3><p style="margin:0 0 16px">' + msg + '</p>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-no style="padding:9px 14px;border-radius:9px;border:1px solid #8886;background:transparent;color:inherit;cursor:pointer">' + L[3] + '</button>' +
        '<button type="button" data-yes style="padding:9px 14px;border-radius:9px;border:0;background:#3b6df0;color:#fff;cursor:pointer">' + L[4] + '</button></div></div>';
      d.querySelector('[data-no]').onclick = function () { seen(); d.remove(); };
      d.querySelector('[data-yes]').onclick = function () { seen(); location.href = '/update'; };
      document.body.appendChild(d);
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }
  // 받은 데이터를 쓸 수 있으면 true. 없거나 오래됐으면 팝업(한 번)을 띄운다.
  function ready(needAssets) {
    return dataState().then(function (s) {
      if (s.stale) nag(s);
      return needAssets ? s.assets > 0 : s.lastOk !== '' || s.assets > 0;
    });
  }

  /* ---------- 응답 만들기 ---------- */
  function json(body, status) { return new Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Ifo-Source': 'pc' } }); }
  function idsOf(q) { return String(q.get('asset_ids') || '').split(',').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return n > 0; }); }
  function ymd(d) { var m = d.getMonth() + 1, dd = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd; }
  function shiftDay(s, days) { var t = Date.parse(s + 'T00:00:00Z') - days * 86400000; return new Date(t).toISOString().slice(0, 10); }

  /* ---------- 대시보드(종목 목록 + 통계): 일봉으로 PC 에서 계산. Rust assets.rs compute_stats 와 같은 규칙 ---------- */
  function rateSince(bars, base) {
    var n = bars.length; if (!n) return null; var last = bars[n - 1];
    for (var i = n - 2; i >= 0; i--) {
      if (bars[i].d > base) continue;
      if (bars[i].c <= 0) return null;
      return (last.c - bars[i].c) / bars[i].c * 100;
    }
    return null;
  }
  function volAvg(bars, after) { var s = 0, k = 0; bars.forEach(function (b) { if (b.d > after || b.v == null) return; s += b.v; k++; }); return k ? s / k : null; }
  function distSummary(rows, now) {
    var by = {}, cur = '';
    rows.forEach(function (r) { (by[r.ex_date] = by[r.ex_date] || []).push(r); if (!cur) cur = r.currency || ''; });
    var cut = ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())), today = ymd(now), annual = 0;
    Object.keys(by).forEach(function (d) { if (by[d].length > 1) return; if (d >= cut && d <= today) annual += num(by[d][0].amount); });
    return { annual: annual, cur: cur };
  }
  // 2026-11-27 일봉은 PC 에 받지 않는다(data_sync.js 의 PC_BARS). 일봉이 필요한 응답(현재가 목록·대시보드·일봉)은 서버에 맡긴다.
  // 예전에 받아 둔 일봉은 더 갱신되지 않으므로 쓰지 않는다.
  var PC_BARS = false;
  var dash = null;
  function buildDashboard() {
    if (dash) return dash;
    var now = new Date(), cutoff = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 50)), dcut = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 366));
    var cutDay = Math.floor(Date.parse(cutoff + 'T00:00:00Z') / 86400000), dayS = function (d) { return new Date(d * 86400000).toISOString().slice(0, 10); };
    var compute = function () { return Promise.all([getAll('assets'), getAll('recent'), getAll('distributions'), getAll('etf_cost')]).then(function (r) {
      var assets = r[0].filter(function (a) { return a.is_active !== 0; }), byBars = {}, byDist = {}, cost = {};
      r[1].forEach(function (rc) { var out = []; for (var i = 0; i < rc.t.length; i++) if (rc.t[i] >= cutDay && rc.c[i] != null) out.push({ a: rc.a, d: dayS(rc.t[i]), c: rc.c[i], v: rc.v[i], h: rc.h[i], l: rc.l[i] }); if (out.length) byBars[rc.a] = out; });
      r[2].forEach(function (d) { if (d.ex_date >= dcut) (byDist[d.asset_id] = byDist[d.asset_id] || []).push(d); });
      r[3].forEach(function (c) { var o = cost[c.asset_id]; if (!o || String(c.as_of || '') > String(o.as_of || '')) cost[c.asset_id] = c; });
      assets.sort(function (a, b) { return a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : (a.market < b.market ? -1 : a.market > b.market ? 1 : 0); });
      var out = assets.map(function (a) {
        var bars = (byBars[a.id] || []).sort(function (x, y) { return x.d < y.d ? -1 : 1; }), n = bars.length, last = n ? bars[n - 1] : null, prev = n > 1 && bars[n - 2].c > 0 ? bars[n - 2].c : null;
        var series = []; for (var i = Math.max(n - 12, 1); i < n; i++) { var p = bars[i - 1].c; if (p <= 0) continue; series.push({ t: bars[i].d.slice(5), r: (bars[i].c - p) / p * 100 }); }
        var price = last ? last.c : null, m = {
          price: price, change_val: last && prev != null ? last.c - prev : null, change_rate: last && prev != null ? (last.c - prev) / prev * 100 : null,
          today_high: last ? last.h : null, today_low: last ? last.l : null, volume: last ? last.v : null, price_date: last ? last.d : null,
          id: a.id, symbol: a.ticker, market: a.market, name: a.name, asset_type: a.asset_type, currency: a.currency,
          rate_7d: last ? rateSince(bars, shiftDay(last.d, 7)) : null, rate_30d: last ? rateSince(bars, shiftDay(last.d, 30)) : null,
          vol_7d_avg: last ? volAvg(bars, shiftDay(last.d, 7)) : null, vol_30d_avg: last ? volAvg(bars, shiftDay(last.d, 30)) : null,
          bars: series, expense_ratio: cost[a.id] && cost[a.id].total != null ? cost[a.id].total : null, dist_annual: null, dist_yield: null, dist_currency: null
        };
        var dl = byDist[a.id];
        if (dl && dl.length) {
          dl.sort(function (x, y) { return x.ex_date < y.ex_date ? 1 : -1; });
          var s = distSummary(dl, now);
          if (s.annual > 0) { m.dist_annual = s.annual; m.dist_currency = s.cur; if (price > 0 && (!s.cur || s.cur === a.currency)) m.dist_yield = s.annual / price * 100; }
        }
        return m;
      });
      return out;
    }); };
    // 계산한 목록은 업데이트 시각이 같은 동안 IndexedDB(meta)에 두고 화면을 옮길 때마다 다시 계산하지 않는다(약 0.9초 → 수십 ms).
    dash = dataState().then(function (s) {
      return getMeta('dash_cache').then(function (c) {
        if (c && s.lastOk && c.ver === s.lastOk && c.rows) return c.rows;
        return compute().then(function (rows) {
          if (s.lastOk) openDB().then(function (db) { var t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put({ k: 'dash_cache', v: { ver: s.lastOk, rows: rows } }); }).catch(function () { });
          return rows;
        });
      });
    });
    // 저장해 둔 시세가 있으면(나이와 무관) 먼저 덮어서 내려 주고, 오래됐으면 뒤에서 새로 받는다.
    dash = dash.then(function (rows) { return getMeta('quotes').then(function (c) { if (c && c.map) applyQuotes(rows, c.map); return rows; }, function () { return rows; }); });
    dash.catch(function () { dash = null; });
    dash.then(function (rows) { overlayQuotes(rows); });
    return dash;
  }
  /* 현재가: 서버에서는 가벼운 시세(/api/v1/public/quotes)만 받아 일봉 계산값 위에 덮는다(서버 계산 규칙과 같다: 시세 날짜 >= 마지막 일봉 날짜).
     받는 동안 화면은 일봉 기준으로 먼저 그려지고, 같은 행 객체에 값이 채워진다. 서버에 quotes 가 없으면(404) 조용히 건너뛴다. */
  var quoteRun = null, QUOTE_TTL = 180000;
  function applyQuotes(rows, q) {
    var by = {}; rows.forEach(function (m) { by[m.id] = m; });
    Object.keys(q).forEach(function (id) {
      var m = by[id], x = q[id]; if (!m || !x || !(x.price > 0)) return;
      if (m.price_date && x.price_date && String(x.price_date).slice(0, 10) < m.price_date) return;
      m.price = x.price; m.price_date = x.price_date; m.today_high = x.high; m.today_low = x.low; m.volume = x.volume;
      m.change_val = x.change_amount != null ? x.change_amount : (x.prev_close != null ? x.price - x.prev_close : m.change_val);
      m.change_rate = x.change_rate != null ? x.change_rate : (x.prev_close > 0 ? (x.price - x.prev_close) / x.prev_close * 100 : m.change_rate);
      if (m.dist_annual > 0 && (!m.dist_currency || m.dist_currency === m.currency)) m.dist_yield = m.dist_annual / x.price * 100;
    });
  }
  // 시세는 보유·조회 종목만 받는다: (1) 이 브라우저 포트폴리오의 보유 종목 (2) 화면이 PubData.want(ids)로 알려 준 종목(최근 300개 기억).
  function watchIds() {
    var set = {}, saved = []; try { saved = JSON.parse(localStorage.getItem('ifo_pd_watch') || '[]'); } catch (e) { }
    saved.forEach(function (i) { set[i] = 1; });
    var read = (indexedDB.databases ? indexedDB.databases() : Promise.resolve([{ name: 'ifonlyi-local-data-v1' }])).then(function (l) {
      if (!l.some(function (d) { return d.name === 'ifonlyi-local-data-v1'; })) return;
      return new Promise(function (res) {
        var rq = indexedDB.open('ifonlyi-local-data-v1'); rq.onerror = function () { res(); };
        rq.onsuccess = function () {
          var db = rq.result, names = ['holdings', 'pf_holdings', 'pf_sold'].filter(function (n) { return db.objectStoreNames.contains(n); });
          if (!names.length) { db.close(); return res(); }
          var t = db.transaction(names, 'readonly'), left = names.length;
          names.forEach(function (n) { var r = t.objectStore(n).getAll(); r.onsuccess = function () { r.result.forEach(function (h) { var a = num(h.asset_id); if (a > 0) set[a] = 1; }); if (--left === 0) { db.close(); res(); } }; r.onerror = function () { if (--left === 0) { db.close(); res(); } }; });
        };
      });
    }).catch(function () { });
    return read.then(function () { return Object.keys(set).map(Number); });
  }
  function want(ids) {
    var cur = []; try { cur = JSON.parse(localStorage.getItem('ifo_pd_watch') || '[]'); } catch (e) { }
    var seen = {}, out = []; (ids || []).concat(cur).forEach(function (i) { i = num(i); if (i > 0 && !seen[i]) { seen[i] = 1; out.push(i); } });
    try { localStorage.setItem('ifo_pd_watch', JSON.stringify(out.slice(0, 300))); } catch (e) { }
  }
  // 받은 시세는 IndexedDB(meta)에 3분간 두고 화면을 옮겨도 다시 받지 않는다. 그 뒤에는 한 번만 새로 받는다.
  function overlayQuotes(rows) {
    if (quoteRun || !rows || !rows.length) return;
    quoteRun = Promise.all([getMeta('quotes'), watchIds()]).then(function (r) {
      var c = r[0], have = {}; rows.forEach(function (m) { have[m.id] = 1; });
      var ids = r[1].filter(function (i) { return have[i]; }).slice(0, 300);
      if (!ids.length) return;
      if (c && c.map && Date.now() - c.t < QUOTE_TTL && ids.every(function (i) { return c.map[i]; })) return; // 이미 덮어 두었다
      return realFetch('/api/v1/public/quotes?asset_ids=' + ids.join(','), { credentials: 'same-origin' }).then(function (rs) { return rs.ok ? rs.json() : null; }).then(function (q) {
        if (!q) return; applyQuotes(rows, q);
        var map = Object.assign({}, c && c.map || {}, q);
        return openDB().then(function (db) { var t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put({ k: 'quotes', v: { t: Date.now(), map: map } }); });
      });
    }).catch(function () { }).then(function () { setTimeout(function () { quoteRun = null; }, QUOTE_TTL); });
  }

  /* ---------- 은퇴 계산 WASM ---------- */
  var retireP = null;
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('계산 엔진 스크립트를 불러오지 못했습니다.')); }; document.head.appendChild(s); }); }
  function loadRetire() {
    if (retireP) return retireP;
    retireP = (typeof Go === 'function' ? Promise.resolve() : loadScript('/a/wasm_exec.js?v=1')).then(function () {
      return realFetch('/a/taxengine_retire.wasm?v=1').then(function (r) { if (!r.ok) throw new Error('은퇴 계산 엔진을 불러오지 못했습니다.'); return r.arrayBuffer(); });
    }).then(function (buf) {
      var go = new Go(); return WebAssembly.instantiate(buf, go.importObject).then(function (m) {
        go.run(m.instance);
        return new Promise(function (res, rej) { var t0 = Date.now(); (function w() { if (typeof globalThis.ifoRetireCalculate === 'function') return res(globalThis.ifoRetireCalculate); if (Date.now() - t0 > 5000) return rej(new Error('계산 엔진 시작 실패')); setTimeout(w, 20); })(); });
      });
    });
    retireP.catch(function () { retireP = null; });
    return retireP;
  }
  function serverJSON(url) { return realFetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function rulesFor(year) {
    return getAll('rules').then(function (all) {
      var r = all.filter(function (x) { return x.year === year; })[0], vals = {};
      if (r) {
        Object.assign(vals, r.tax, r.health);
        var v = String(r.version || '').split(', ');
        return { values: vals, tax_rule_version: year + '년 ' + (v[0] || ''), health_rule_version: year + '년 ' + (v[1] || v[0] || '') };
      }
      return serverJSON('/api/v1/public/taxcalc/rules?year=' + year); // 받은 기준표가 없으면 값만 서버에서 받고 계산은 PC
    });
  }
  function latestFx() {
    return getAll('fx').then(function (all) {
      var best = null; all.forEach(function (x) { if (x.base === 'USD' && x.quote === 'KRW' && (!best || x.date > best.date)) best = x; });
      if (best) return { usdKRW: best.rate, fxDate: best.date };
      return serverJSON('/api/v1/public/fx_usd_krw').then(function (d) { return d ? { usdKRW: d.usd_krw, fxDate: d.rate_date } : { usdKRW: 0, fxDate: '' }; });
    });
  }
  function retireCalc(bodyText) {
    var req; try { req = JSON.parse(bodyText || '{}'); } catch (e) { return Promise.resolve(json({ error: '요청 본문을 읽을 수 없습니다.', code: 'INVALID_JSON' }, 400)); }
    var year = num(req.taxYear) || new Date().getFullYear();
    return ready(false).then(function () { return Promise.all([rulesFor(year), latestFx(), loadRetire()]); }).then(function (r) {
      var out = r[2](JSON.stringify({ request: req, rules: r[0] || {}, usdKRW: r[1].usdKRW, fxDate: r[1].fxDate }));
      var o = JSON.parse(out); return json(o.body, o.status);
    }).catch(function (e) { return json({ error: String(e && e.message || e), code: 'PC_CALC_FAILED' }, 500); });
  }

  /* ---------- 경로별 처리 ---------- */
  var P = '/api/v1/public/';
  function handle(path, q, method, bodyFn) {
    if (method === 'POST' && path === P + 'retirement/calculate') return bodyFn().then(retireCalc);
    if (method !== 'GET') return null;
    if (PC_BARS && path === '/api/v1/assets/dashboard') return ready(true).then(function (ok) { return ok ? buildDashboard().then(json) : null; });
    if (PC_BARS && path === '/api/v1/assets') return ready(true).then(function (ok) {
      return ok ? buildDashboard().then(function (rows) { return json(rows.map(function (m) { return { asset_name: m.name, asset_type: m.asset_type, currency: m.currency, current_price: m.price, id: m.id, market: m.market, price_date: m.price_date, tax_category: '', ticker: m.symbol }; })); }) : null;
    });
    if (path === P + 'fx_usd_krw') return ready(false).then(function (ok) { return ok ? getAll('fx').then(function (all) {
      var lim = q.get('date') || '9999', best = null; all.forEach(function (x) { if (x.base === 'USD' && x.quote === 'KRW' && x.date <= lim && (!best || x.date > best.date)) best = x; });
      return best ? json({ rate_date: best.date, usd_krw: best.rate }) : null; }) : null; });
    if (path === P + 'taxcalc/rules') return ready(false).then(function (ok) {
      if (!ok) return null; var y = parseInt(q.get('year'), 10) || new Date().getFullYear();
      return getAll('rules').then(function (all) { if (!all.some(function (x) { return x.year === y; })) return null; return rulesFor(y).then(function (r) { r.year = y; r.published_at = new Date().toISOString(); return json(r); }); });
    });
    if (path === P + 'retirement/reference-data') return ready(false).then(function (ok) { return ok ? getAll('retirement').then(function (rows) { return rows.length ? json({ items: rows.slice().sort(function (x, y) { return x.dataKey < y.dataKey ? -1 : x.dataKey > y.dataKey ? 1 : x.ageBand < y.ageBand ? -1 : x.ageBand > y.ageBand ? 1 : x.referenceYear - y.referenceYear; }) }) : null; }) : null; });
    if (path === P + 'broker_fees') return ready(false).then(function (ok) { return ok ? getAll('broker_fees').then(function (rows) {
      var seq = {}, n = 0; rows.forEach(function (r) { if (!(r.broker in seq)) seq[r.broker] = n++; }); // 증권사는 받은 순서(DB 정렬)를 지키고 그 안에서 상품·채널 순
      rows = rows.slice().sort(function (x, y) { return seq[x.broker] - seq[y.broker] || (x.class < y.class ? -1 : x.class > y.class ? 1 : 0) || (x.channel < y.channel ? -1 : x.channel > y.channel ? 1 : 0); });
      return rows.length ? json(rows.map(function (r) { return { as_of: r.as_of, broker: r.broker, channel: r.channel, min_fee: r.min_fee == null ? 0 : r.min_fee, min_fee_ccy: r.min_ccy, note: r.note, product_class: r.class, rate_pct: r.rate, source_kind: r.kind, source_url: r.source_url }; })) : null; }) : null; });
    if (path === P + 'etf_fees') return ready(false).then(function (ok) { if (!ok) return null; var ids = idsOf(q); if (!ids.length || ids.length > 300) return json([]);
      return getAll('etf_cost').then(function (rows) {
        var want = {}; ids.forEach(function (i) { want[i] = 1; }); var best = {};
        rows.forEach(function (c) { if (!want[c.asset_id] || c.total == null) return; var o = best[c.asset_id]; if (!o || String(c.as_of || '') > String(o.as_of || '')) best[c.asset_id] = c; });
        return json(Object.keys(best).map(function (k) { var c = best[k]; return { asset_id: c.asset_id, fee_pct: c.total, ter_pct: c.ter, other_expense_pct: c.other, trading_cost_pct: c.trading, actual_cost_pct: c.actual, as_of: c.as_of || '', source: c.source || '' }; }));
      }); });
    if (PC_BARS && path === P + 'asset_bars') return ready(true).then(function (ok) { if (!ok) return null; var ids = idsOf(q), from = q.get('from') || '';
      if (!ids.length || ids.length > 300) return json({}); if (from.length !== 10) return json({ error: '기간이 올바르지 않습니다.', code: 'PORTFOLIO_ERROR' }, 400);
      var fromDay = Math.floor(Date.parse(from + 'T00:00:00Z') / 86400000);
      return openDB().then(function (db) { var os = db.transaction('bars2', 'readonly').objectStore('bars2');
        return Promise.all(ids.map(function (id) { return rp(os.get(id)); })).then(function (recs) {
          var out = {}; recs.forEach(function (rc, i) { if (!rc) return; var rows = []; for (var k = 0; k < rc.t.length; k++) if (rc.t[k] >= fromDay && rc.c[k] > 0) rows.push([new Date(rc.t[k] * 86400000).toISOString().slice(0, 10), rc.c[k]]); if (rows.length) out[ids[i]] = rows; }); return json(out); }); }); });
    if (path === P + 'asset_distributions') return ready(true).then(function (ok) { if (!ok) return null; var ids = idsOf(q), from = q.get('from') || '', to = q.get('to') || '';
      if (!ids.length || ids.length > 300) return json([]); if (from.length !== 10 || to.length !== 10) return json({ error: '기간이 올바르지 않습니다.', code: 'PORTFOLIO_ERROR' }, 400);
      var want = {}; ids.forEach(function (i) { want[i] = 1; }); var uniq = Object.keys(want).map(Number);
      // 요청한 종목의 분배금(색인 asset_id)과 종목 정보만 읽는다. 전체를 읽으면 한 번에 0.7초쯤 걸린다.
      return openDB().then(function (db) {
        var t = db.transaction(['distributions', 'assets'], 'readonly'), di = t.objectStore('distributions').index('asset_id'), as = t.objectStore('assets');
        return Promise.all([Promise.all(uniq.map(function (id) { return rp(di.getAll(id)); })).then(function (l) { return [].concat.apply([], l); }),
          Promise.all(uniq.map(function (id) { return rp(as.get(id)); })).then(function (l) { return l.filter(Boolean); })]);
      }).then(function (r) {
        var cur = {}; r[1].forEach(function (a) { if (want[a.id]) cur[a.id] = a.currency; });
        var by = {}; r[0].forEach(function (d) { if (!want[d.asset_id] || !(d.amount > 0) || d.amount >= 1e8 || d.source === 'NAVER' || d.ex_date < from || d.ex_date > to) return; (by[d.asset_id] = by[d.asset_id] || []).push(d); });
        var rank = function (s) { return s === 'KIND' ? 1 : s === 'YAHOO' ? 9 : 5; }, out = [];
        Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).forEach(function (id) {
          var cnt = {}; by[id].forEach(function (d) { cnt[d.source] = (cnt[d.source] || 0) + 1; });
          var src = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || rank(a) - rank(b) || (a < b ? -1 : 1); })[0];
          // 고른 출처의 줄 + 운용사 자료 줄(고른 출처에 같은 지급일·금액이 이미 있으면 빼서 두 번 세지 않는다).
          var has = {}; by[id].forEach(function (d) { if (d.source === src) has[d.pay_date + '|' + d.amount] = 1; });
          by[id].filter(function (d) { return d.source === src || (d.from_manager && !has[d.pay_date + '|' + d.amount]); }).sort(function (a, b) { return a.ex_date < b.ex_date ? -1 : 1; }).forEach(function (d) { out.push({ asset_id: id, currency: d.currency || cur[id] || '', ex_date: d.ex_date, pay_date: d.pay_date || '', amount_per_share: d.amount, from_manager: !!d.from_manager }); });
        });
        return json(out); }); });
    if (path === P + 'pf_templates') return ready(false).then(function (ok) { return ok ? getAll('templates').then(function (rows) { return rows.length ? latestFx().then(function (fx) { return json(rows.map(function (r) { var t = JSON.parse(r.json); if (fx.usdKRW > 0) t.usd_krw = fx.usdKRW; return t; }).sort(function (x, y) { return num(y.id) - num(x.id); })); }) : null; }) : null; });
    var m = /^\/api\/v1\/public\/pf_templates\/([^/]+)\/full$/.exec(path);
    if (m) return ready(false).then(function (ok) { return ok ? st('templates').then(function (s) { return rp(s.get(decodeURIComponent(m[1]))); }).then(function (r) { return r && r.full_json ? json(JSON.parse(r.full_json)) : null; }) : null; });
    return null;
  }

  window.fetch = function (input, init) {
    var url; try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return realFetch(input, init); }
    if (url.origin !== location.origin || url.pathname.indexOf('/api/v1/') !== 0) return realFetch(input, init);
    var method = String((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    var p;
    try {
      p = handle(url.pathname, url.searchParams, method, function () {
        if (init && init.body != null) return Promise.resolve(typeof init.body === 'string' ? init.body : String(init.body));
        return typeof input !== 'string' && input.clone ? input.clone().text() : Promise.resolve('');
      });
    } catch (e) { p = null; }
    if (!p) return realFetch(input, init);
    return p.then(function (res) { return res || realFetch(input, init); }, function () { return realFetch(input, init); });
  };

  window.PubData = { want: want, state: dataState, reset: resetCaches, dashboard: buildDashboard };
  window.addEventListener('storage', function (e) { if (e.key === 'ifo_sync_progress') { var p; try { p = JSON.parse(e.newValue || '{}'); } catch (x) { p = {}; } if (!p.running) resetCaches(); } });
})();
