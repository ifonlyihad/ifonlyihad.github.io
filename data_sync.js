window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 데이터 업데이트(브라우저 IndexedDB 저장판).
 * w3(wails3)의 업데이트는 PostgreSQL 공용 데이터를 앱의 SQLite 에 넣었다. 여기서는 같은 항목을
 * 서버의 읽기 전용 API(/api/v1/public/sync/{항목})로 받아 이 브라우저의 IndexedDB(ifonlyi-public-data-v1)에 넣는다.
 * 내 포트폴리오·계좌·거래가 있는 저장소(ifonlyi-local-data-v1)는 건드리지 않는다.
 * 업데이트 중 다른 메뉴로 옮겨도 sync-pill.js 가 새 화면에서 이어서 한다(항목·종목 묶음 단위로 이어받기). */
(function () {
  'use strict';
  if (window.IfoSync) return;
  var DB_NAME = 'ifonlyi-public-data-v1', DB_VER = 4;
  var LS_PROG = 'ifo_sync_progress', LS_STATE = 'ifo_sync_state', LS_CFG = 'ifo_sync_cfg';
  var BAR_BATCH = 200;
  // 읽기 단계 가중치(합 60)는 w3 와 같다. 일봉이 가장 오래 걸린다.
  var PARTS = [
    { id: 'assets', name: (__T('data_sync.k001', '종목')), w: 3 }, { id: 'bars', name: (__T('data_sync.k002', '일봉')), w: 30 }, { id: 'distributions', name: (__T('data_sync.k003', '분배금')), w: 6 },
    { id: 'fx', name: (__T('data_sync.k004', '환율')), w: 2 }, { id: 'etf_cost', name: (__T('data_sync.k005', 'ETF 보수')), w: 3 }, { id: 'etf_holdings', name: (__T('data_sync.k006', 'ETF 구성종목')), w: 6 },
    { id: 'broker_fees', name: (__T('data_sync.k007', '증권사 수수료')), w: 2 }, { id: 'house_pension', name: (__T('data_sync.k100', '주택연금')), w: 2 }, { id: 'retirement', name: (__T('data_sync.k008', '은퇴 참조 통계')), w: 2 },
    { id: 'rules', name: (__T('data_sync.k009', '세금·건보 기준')), w: 3 }, { id: 'templates', name: (__T('data_sync.k010', '공개 템플릿')), w: 3 }
  ];
  // 2026-11-27 일봉은 받지 않는다(받기 용량의 대부분). 현재가·차트·과거 가격은 화면이 서버에서 받는다. 다시 받으려면 이 값과 pubdata.js 의 PC_BARS 를 true 로.
  var PC_BARS = false;
  if (!PC_BARS) PARTS = PARTS.filter(function (p) { return p.id !== 'bars'; });
  var TOTAL_W = PARTS.reduce(function (a, p) { return a + p.w; }, 0);

  /* ---------- IndexedDB ---------- */
  var dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var rq = indexedDB.open(DB_NAME, DB_VER);
      rq.onupgradeneeded = function (e) {
        var db = rq.result;
        function mk(n, o) { if (!db.objectStoreNames.contains(n)) return db.createObjectStore(n, o); return null; }
        mk('meta', { keyPath: 'k' });
        mk('assets', { keyPath: 'id' });
        mk('bars2', { keyPath: 'a' });   // 종목 1개 = 레코드 1개 {a, t:Int32Array(1970-01-01 이후 일수), c,v,h,l:Float64Array}
        mk('recent', { keyPath: 'a' });  // 종목별 최근 60일(대시보드용, 작게)
        mk('hold2', { keyPath: 'a' });   // ETF 1개 = 레코드 1개 {a, rows:[[기준일,출처,코드,이름,비중,티커,ISIN,통화,금액,국가,분류],...]}
        mk('distributions', { autoIncrement: true });
        mk('fx', { keyPath: ['base', 'quote', 'date'] });
        mk('etf_cost', { autoIncrement: true });
        // 옛 구조(행마다 저장)는 지우고 다시 받게 한다
        ['bars', 'etf_holdings'].forEach(function (o) { if (db.objectStoreNames.contains(o)) db.deleteObjectStore(o); });
        if (e.oldVersion > 0 && e.oldVersion < 2) { var ms = rq.transaction.objectStore('meta'); ['bars_first', 'bars_last', 'sync.last_ok'].forEach(function (k) { ms.delete(k); }); }
        mk('broker_fees', { autoIncrement: true });
        mk('house_pension', { autoIncrement: true });
        mk('retirement', { autoIncrement: true });
        mk('templates', { keyPath: 'id' });
        mk('rules', { keyPath: 'year' });
        mk('sync_log', { autoIncrement: true });
        var ds = rq.transaction.objectStore('distributions');
        if (!ds.indexNames.contains('asset_id')) ds.createIndex('asset_id', 'asset_id'); // 버전 3: 분배금을 필요한 종목만 읽는다
      };
      // 새 버전의 화면이 열리면 연결을 닫아 저장 구조 변경이 막히지 않게 한다
      rq.onsuccess = function () { rq.result.onversionchange = function () { rq.result.close(); dbp = null; }; res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
    return dbp;
  }
  function done(t) { return new Promise(function (res, rej) { t.oncomplete = function () { res(); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }
  function reqp(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function getAll(store) { return openDB().then(function (db) { return reqp(db.transaction(store, 'readonly').objectStore(store).getAll()); }); }
  function count(store) { return openDB().then(function (db) { return reqp(db.transaction(store, 'readonly').objectStore(store).count()); }); }
  function getMeta(k) { return openDB().then(function (db) { return reqp(db.transaction('meta', 'readonly').objectStore('meta').get(k)); }).then(function (r) { return r ? r.v : undefined; }); }
  function setMeta(k, v) { return openDB().then(function (db) { var t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put({ k: k, v: v }); return done(t); }); }
  // rows 를 chunk 개씩 나눠 넣는다. clear 면 먼저 비운다(같은 트랜잭션이라 중간에 실패하면 기존 값이 남는다).
  function putRows(store, rows, clear) {
    return openDB().then(function (db) {
      var CH = 20000, i = 0;
      function next() {
        if (i >= rows.length && !(clear && i === 0)) return Promise.resolve();
        var t = db.transaction(store, 'readwrite'), os = t.objectStore(store);
        if (clear && i === 0) os.clear();
        var end = Math.min(i + CH, rows.length);
        for (; i < end; i++) os.put(rows[i]);
        return done(t).then(function () { clear = false; return i < rows.length ? next() : undefined; });
      }
      return next();
    });
  }
  function dayStr(d) { return new Date(d * 86400000).toISOString().slice(0, 10); }
  /* ---------- 설정·진행 상태 ---------- */
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function getCfg() {
    var c = lsGet(LS_CFG) || {};
    return { days: Math.max(1825, parseInt(c.days, 10) || 1825), auto: c.auto === 'on' ? 'on' : 'off', every_hours: Math.max(1, parseInt(c.every_hours, 10) || 24) };
  }
  function setCfg(c) { var cur = getCfg(); lsSet(LS_CFG, { days: c.days != null ? c.days : cur.days, auto: c.auto || cur.auto, every_hours: c.every_hours != null ? c.every_hours : cur.every_hours }); return getCfg(); }
  function setProg(running, pct, stage) { lsSet(LS_PROG, { running: !!running, pct: Math.max(0, Math.min(100, Math.round(pct || 0))), stage: stage || '', ts: Date.now() }); }
  function progress() { var p = lsGet(LS_PROG); return p || { running: false, pct: 0, stage: '', ts: 0 }; }
  // 진행 중으로 적혀 있는데 몇 초째 갱신이 없으면(화면을 옮기거나 닫음) 이어받아야 한다.
  function needsResume() { var p = progress(); return !!p.running && Date.now() - p.ts > 6000 && !!lsGet(LS_STATE); }

  function fetchJSON(url) {
    return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.error || ((__T('data_sync.k011', '응답') + ' ') + r.status)); });
      return r.json();
    });
  }
  var API = '/api/v1/public/sync/';

  /* ---------- 항목별 받기·저장 ---------- */
  function replacePart(store, apiPart) {
    return fetchJSON(API + apiPart).then(function (rows) {
      rows = rows || [];
      if (!rows.length) return { n: 0, kept: true }; // 비어 있으면 기존 값을 지우지 않는다
      return putRows(store, rows, true).then(function () { return { n: rows.length }; });
    });
  }
  // 일봉: 서버가 열 형식(fmt=col)으로 종목별 {t,c,v,h,l} 배열을 준다. 옛 서버(행 배열)면 여기서 열로 바꾼다.
  function toCols(rows) {
    var out = {};
    rows.forEach(function (r) { var o = out[r.a] || (out[r.a] = { t: [], c: [], v: [], h: [], l: [] }); o.t.push(Math.floor(Date.parse(r.d + 'T00:00:00Z') / 86400000)); o.c.push(r.c); o.v.push(r.v); o.h.push(r.h); o.l.push(r.l); });
    return out;
  }
  function mergeBar(old, id, n) {
    var keep = 0; if (old && n.t.length) { while (keep < old.t.length && old.t[keep] < n.t[0]) keep++; } else if (old) keep = old.t.length;
    var len = keep + n.t.length, rec = { a: id, t: new Int32Array(len), c: new Float64Array(len), v: new Float64Array(len), h: new Float64Array(len), l: new Float64Array(len) };
    ['t', 'c', 'v', 'h', 'l'].forEach(function (k) { if (old && keep) rec[k].set(old[k].subarray(0, keep)); rec[k].set(n[k], keep); });
    return rec;
  }
  function recentOf(rec) { var k = Math.max(0, rec.t.length - 60); return { a: rec.a, t: Array.from(rec.t.subarray(k)), c: Array.from(rec.c.subarray(k)), v: Array.from(rec.v.subarray(k)), h: Array.from(rec.h.subarray(k)), l: Array.from(rec.l.subarray(k)) }; }
  function putBars(cols, state) {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(['bars2', 'recent'], 'readwrite'), bo = tx.objectStore('bars2'), ro = tx.objectStore('recent'), n = 0;
        Object.keys(cols).forEach(function (k) {
          var id = +k, c = cols[k]; if (!c.t.length) return; n += c.t.length;
          if (state.barMin == null || c.t[0] < state.barMin) state.barMin = c.t[0];
          if (state.barMax == null || c.t[c.t.length - 1] > state.barMax) state.barMax = c.t[c.t.length - 1];
          var g = bo.get(id);
          g.onsuccess = function () { var rec = mergeBar(g.result, id, c); bo.put(rec); ro.put(recentOf(rec)); };
        });
        tx.oncomplete = function () { res(n); }; tx.onerror = tx.onabort = function () { rej(tx.error); };
      });
    });
  }
  function barsPart(state, report) {
    return getAll('assets').then(function (assets) {
      var ids = assets.map(function (a) { return a.id; });
      var total = Math.max(1, Math.ceil(ids.length / BAR_BATCH)), n = state.barRows || 0;
      // 받기와 저장을 겹친다: 현재 묶음을 저장하는 동안 다음 묶음을 미리 받는다(한 번에 두 묶음까지만 메모리에 둔다).
      function get(idx) { var part = ids.slice(idx * BAR_BATCH, (idx + 1) * BAR_BATCH); return fetchJSON(API + 'bars?fmt=col&days=' + state.barDays + '&ids=' + part.join(',')).then(function (d) { return Array.isArray(d) ? toCols(d) : (d || {}); }); }
      function loop(idx, pending) {
        if (idx >= total) { state.barRows = n; return Promise.resolve({ n: n }); }
        report(idx / total);
        pending = pending || get(idx);
        return pending.then(function (cols) {
          var nextP = idx + 1 < total ? get(idx + 1) : null;
          if (nextP) nextP.catch(function () { });
          return putBars(cols, state).then(function (k) {
            n += k; state.barIdx = idx + 1; state.barRows = n; lsSet(LS_STATE, state);
            return loop(idx + 1, nextP);
          });
        });
      }
      return loop(state.barIdx || 0);
    });
  }
  // ETF 구성종목: ETF 200개씩 받아 ETF 1개 = 레코드 1개로 저장(한 번에 수백 MB 를 파싱하지 않는다).
  function holdingsPart(state, report) {
    return getAll('assets').then(function (assets) {
      var ids = assets.filter(function (a) { return a.asset_type === 'ETF'; }).map(function (a) { return a.id; });
      var total = Math.max(1, Math.ceil(ids.length / BAR_BATCH)), n = state.holdRows || 0;
      function put(obj, clear) {
        return openDB().then(function (db) { return new Promise(function (res, rej) {
          var tx = db.transaction('hold2', 'readwrite'), os = tx.objectStore('hold2'); if (clear) os.clear();
          Object.keys(obj).forEach(function (k) { os.put({ a: +k, rows: obj[k] }); });
          tx.oncomplete = res; tx.onerror = tx.onabort = function () { rej(tx.error); };
        }); });
      }
      function loop(idx) {
        if (idx >= total) { state.holdRows = n; return Promise.resolve({ n: n }); }
        report(idx / total);
        var part = ids.slice(idx * BAR_BATCH, (idx + 1) * BAR_BATCH);
        return fetchJSON(API + 'etf_holdings?fmt=col&ids=' + part.join(',')).then(function (d) {
          if (Array.isArray(d)) { // 옛 서버: 전체가 한 번에 온다 → 한 번에 저장하고 끝
            var by = {}; d.forEach(function (r) { (by[r.asset_id] = by[r.asset_id] || []).push([r.as_of, r.source, r.code, r.name, r.weight, r.ticker, r.isin, r.currency, r.value, r.country, r.asset_class]); });
            return put(by, true).then(function () { n = d.length; state.holdRows = n; return { n: n }; });
          }
          d = d || {}; Object.keys(d).forEach(function (k) { n += d[k].length; });
          return put(d, idx === 0 && !state.holdIdx).then(function () { state.holdIdx = idx + 1; state.holdRows = n; lsSet(LS_STATE, state); return loop(idx + 1); });
        });
      }
      return loop(state.holdIdx || 0);
    });
  }
  function rulesPart() {
    return fetchJSON(API + 'rules').then(function (d) {
      var rules = d.rules || {}, lines = (d.skipped || []).map(function (m) { return '  ' + m; });
      return getAll('rules').then(function (have) {
        var haveBy = {}; have.forEach(function (r) { haveBy[r.year] = r; });
        var puts = [], n = 0;
        Object.keys(rules).forEach(function (y) {
          var r = rules[y], old = haveBy[y], miss = [];
          if (old) { Object.keys(Object.assign({}, old.tax, old.health)).forEach(function (k) { if (!(k in (r.tax || {})) && !(k in (r.health || {}))) miss.push(k); }); }
          if (miss.length) { lines.push('  ' + y + (__T('data_sync.k012', '년 기준은 기존 값') + ' ') + miss.length + (__T('data_sync.k013', '개가 빠져 있어 받지 않았습니다(기존 기준 유지):') + ' ') + miss.slice(0, 3).join(', ')); return; }
          puts.push({ year: +y, tax: r.tax, health: r.health, version: r.version }); n++;
        });
        return putRows('rules', puts, false).then(function () { return { n: n, lines: lines }; });
      });
    });
  }

  function newState(mode) { return { id: Date.now(), mode: mode, started: new Date().toISOString(), done: [], lines: [], failed: 0, barIdx: 0, barRows: 0, barDays: 0, barMin: null, barMax: null, holdIdx: 0, holdRows: 0 }; }

  // 받지 않기로 한 일봉·ETF 구성종목이 예전에 받아 둔 채 남아 있으면 지운다(남겨 두면 저장 용량이 수백 MB 그대로이고 화면은 읽지 않는다).
  function dropUnused() {
    if (PC_BARS) return Promise.resolve();
    return openDB().then(function (db) {
      var t = db.transaction(['bars2', 'recent', 'hold2', 'meta'], 'readwrite');
      ['bars2', 'recent', 'hold2'].forEach(function (n) { t.objectStore(n).clear(); });
      ['bars_first', 'bars_last', 'dash_cache'].forEach(function (k) { t.objectStore('meta').delete(k); });
      return done(t);
    });
  }

  function doRun(mode, resume) {
    var state = resume ? lsGet(LS_STATE) : null;
    if (!state) state = newState(mode);
    var cfg = getCfg(), t0 = Date.now(), hb = null;
    return (state.barDays ? Promise.resolve() : computeBarDays(cfg.days).then(function (d) { state.barDays = d; })).then(function () {
      lsSet(LS_STATE, state);
      setProg(true, doneWeight(state) / TOTAL_W * 100, resume ? (__T('data_sync.k014', '이어서 진행')) : (__T('data_sync.k015', '접속 중')));
      hb = setInterval(function () { var p = progress(); if (p.running) { p.ts = Date.now(); lsSet(LS_PROG, p); } }, 2000);
      var chain = dropUnused();
      PARTS.forEach(function (p) {
        chain = chain.then(function () {
          if (state.done.indexOf(p.id) >= 0) return;
          var base = doneWeight(state);
          setProg(true, base / TOTAL_W * 100, p.name + (' ' + __T('data_sync.k016', '받는 중')));
          var job;
          if (p.id === 'bars') job = barsPart(state, function (f) { setProg(true, (base + p.w * f) / TOTAL_W * 100, (__T('data_sync.k017', '일봉 받는 중'))); });
          else if (p.id === 'rules') job = rulesPart();
          else if (p.id === 'etf_holdings') job = holdingsPart(state, function (f) { setProg(true, (base + p.w * f) / TOTAL_W * 100, (__T('data_sync.k018', 'ETF 구성종목 받는 중'))); });
          else if (p.id === 'assets') job = replacePart('assets', 'assets');
          else if (p.id === 'templates') job = replacePart('templates', 'templates');
          else job = replacePart(p.id, p.id);
          return job.then(function (r) {
            state.lines.push(p.name + ': ' + r.n + (__T('data_sync.k019', '건')) + (r.kept ? (' ' + __T('data_sync.k020', '(받은 값이 비어 있어 기존 값 유지)')) : ''));
            (r.lines || []).forEach(function (l) { state.lines.push(l); });
          }, function (e) {
            state.failed++; state.lines.push(p.name + (__T('data_sync.k021', ': 건너뜀 (')) + (e && e.message || e) + ')');
          }).then(function () { state.done.push(p.id); lsSet(LS_STATE, state); });
        });
      });
      return chain;
    }).then(function () {
      setProg(true, 98, (__T('data_sync.k022', '마무리')));
      return Promise.all([getMeta('bars_first'), getMeta('bars_last')]).then(function (m) {
        var f = state.barMin != null ? dayStr(state.barMin) : null, l = state.barMax != null ? dayStr(state.barMax) : null;
        if (f && (!m[0] || f < m[0])) m[0] = f; if (l && (!m[1] || l > m[1])) m[1] = l;
        return Promise.all([m[0] ? setMeta('bars_first', m[0]) : null, m[1] ? setMeta('bars_last', m[1]) : null]);
      });
    }).then(function () {
      var status = state.failed > 0 ? 'partial' : 'ok';
      var res = { mode: state.mode, status: status, duration: Math.round((Date.now() - t0) / 1000) + (__T('data_sync.k023', '초')), lines: state.lines };
      var work = [];
      if (status !== 'failed') work.push(setMeta('sync.last_ok', new Date().toISOString()));
      work.push(openDB().then(function (db) {
        var t = db.transaction('sync_log', 'readwrite'), os = t.objectStore('sync_log');
        os.add({ started_at: state.started, mode: state.mode, status: status, message: state.lines.join('\n') });
        var all = os.getAllKeys();
        all.onsuccess = function () { var ks = all.result; for (var i = 0; i < ks.length - 10; i++) os.delete(ks[i]); };
        return done(t);
      }));
      return Promise.all(work).then(function () { clearInterval(hb); localStorage.removeItem(LS_STATE); setProg(false, 100, ''); return res; });
    }).catch(function (e) {
      if (hb) clearInterval(hb);
      setProg(false, 0, ''); localStorage.removeItem(LS_STATE);
      return { mode: state.mode, status: 'failed', duration: '', lines: state.lines.concat([(__T('data_sync.k024', '실패:') + ' ') + (e && e.message || e)]) };
    });
  }
  function doneWeight(state) { var s = 0; PARTS.forEach(function (p) { if (state.done.indexOf(p.id) >= 0) s += p.w; }); return s; }
  // w3 와 같은 규칙: 이미 받은 날짜 이후(최근 10일 겹침)만, 가진 일봉이 요청 기간보다 짧으면 전체 기간.
  function computeBarDays(days) {
    return Promise.all([getMeta('bars_first'), getMeta('bars_last')]).then(function (m) {
      var first = m[0], last = m[1], DAY = 86400000, now = Date.now();
      if (first && last) {
        var covered = first <= new Date(now - (days - 45) * DAY).toISOString().slice(0, 10);
        var lt = Date.parse(last + 'T00:00:00Z');
        if (covered && !isNaN(lt)) { var d = Math.ceil((now - (lt - 10 * DAY)) / DAY) + 1; if (d < days) return Math.max(30, d); }
      }
      return days;
    });
  }

  // 한 번에 한 탭만 돌린다(탭·화면이 여러 개여도 중복 실행 방지).
  function withLock(fn) {
    if (!navigator.locks) return fn();
    return navigator.locks.request('ifo-sync', { ifAvailable: true }, function (lock) { return lock ? fn() : { mode: '', status: 'busy', duration: '', lines: [__T('data_sync.k027', '이미 업데이트가 진행 중입니다.')] }; });
  }
  function run(mode) { return withLock(function () { return doRun(mode || (__T('data_sync.k025', '수동')), false); }); }
  function resume() { return withLock(function () { return needsResume() ? doRun('', true) : null; }); }

  function status() {
    return Promise.all([count('assets'), count('bars2'), getMeta('sync.last_ok'), getAll('sync_log')]).then(function (r) {
      return { assets: r[0], bars: r[1], last_ok: r[2] || '', logs: r[3].slice().reverse(), cfg: getCfg() };
    });
  }
  // 자동 업데이트: 켜져 있고 마지막 성공이 주기보다 오래됐으면 한 번 돌린다.
  function maybeAuto() {
    var c = getCfg(); if (c.auto !== 'on') return Promise.resolve(null);
    return getMeta('sync.last_ok').then(function (ok) {
      if (ok && Date.now() - Date.parse(ok) < c.every_hours * 3600000) return null;
      return run((__T('data_sync.k026', '자동')));
    });
  }

  window.IfoSync = { run: run, resume: resume, status: status, progress: progress, getCfg: getCfg, setCfg: setCfg, maybeAuto: maybeAuto, needsResume: needsResume, getAll: getAll, count: count, DB_NAME: DB_NAME };
})();
