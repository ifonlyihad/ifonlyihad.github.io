/* lite: 서버 대신 PC 에서 답하는 층. 모든 화면의 가장 먼저 읽힌다.
   - 종목 대신 '자산 한 줄'(자산 종류·평가금액·1년 받는 돈)을 PC 에 저장하고, 화면에는 종목 목록 모양으로 돌려준다(수량 1, 가격 = 평가금액).
   - 기준값(세금·건보·환율·수수료·은퇴 참고값)은 data/*.json.gz 에서 읽는다. */
(function () {
  'use strict';
  /* data/*.json 은 압축 파일(*.json.gz)로 둔다. 어느 화면이 읽든 여기서 받아 풀어 준다.
     받는 쪽에서 이미 풀린 채로 오면(앞 두 바이트가 1f 8b 가 아니면) 그대로 쓴다. */
  var net = window.fetch.bind(window);
  var real = function (input, init) {
    var url; try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return net(input, init); }
    if (url.origin !== location.origin || !/^\/data\/.+\.json$/.test(url.pathname)) return net(input, init);
    return net(url.pathname + '.gz' + url.search, init).then(function (r) {
      if (!r.ok) return r;
      return r.arrayBuffer().then(function (buf) {
        var head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
        var body = head[0] === 0x1f && head[1] === 0x8b ? new Response(buf).body.pipeThrough(new DecompressionStream('gzip')) : buf;
        return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      });
    });
  };
  var DB = 'ifo-lite-assets', dbp = null;
  var KINDS = {
    kr_stock: { name: '국내 주식', market: 'KRX', type: 'STOCK', cur: 'KRW', income: '배당금' },
    kr_etf: { name: '국내 ETF', market: 'KRX', type: 'ETF', cur: 'KRW', tax: 'EQUITY', income: '분배금' },
    kr_deriv_etf: { name: '국내 파생투자 ETF', market: 'KRX', type: 'ETF', cur: 'KRW', tax: 'DERIVATIVE', income: '분배금' },
    kr_foreign_etf: { name: '국내 해외투자 ETF', market: 'KRX', type: 'ETF', cur: 'KRW', tax: 'FOREIGN', income: '분배금' },
    us_stock: { name: '해외 주식', market: 'NASDAQ', type: 'STOCK', cur: 'USD', income: '배당금' },
    us_etf: { name: '해외 ETF', market: 'NYSE', type: 'ETF', cur: 'USD', income: '분배금' },
    deposit: { name: '정기예금', market: 'KRX', type: 'DEPOSIT', cur: 'KRW', income: '이자' }
  };
  function open() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('assets', { keyPath: 'id', autoIncrement: true }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) { return new Promise(function (res, rej) {
      var t = db.transaction('assets', mode), q = fn(t.objectStore('assets'));
      t.oncomplete = function () { res(q.result); }; t.onerror = t.onabort = function () { rej(t.error); };
    }); });
  }
  function all() { return tx('readonly', function (s) { return s.getAll(); }); }
  function row(a) {
    var k = KINDS[a.kind];
    return { id: a.id, ticker: k.name, symbol: k.name, asset_name: a.name, name: a.name, market: k.market, asset_type: k.type, currency: k.cur, current_price: a.price, price: a.price,
      tax_category: k.tax || '', change_rate: 0, change_val: 0, price_date: '', kind: a.kind, income: a.income };
  }
  window.LiteAssets = {
    KINDS: KINDS,
    list: function () { return all().then(function (l) { return l.map(row); }); },
    get: function (id) { return tx('readonly', function (s) { return s.get(Number(id)); }); },
    save: function (a) {
      if (!KINDS[a.kind]) return Promise.reject(new Error('자산 종류를 고르세요.'));
      var v = { kind: a.kind, name: String(a.name || '').trim() || KINDS[a.kind].name, price: Number(a.price) || 0, income: Number(a.income) || 0 };
      if (a.id) v.id = Number(a.id);
      if (a.bars) v.bars = a.bars;
      return tx('readwrite', function (s) {
        if (!v.id || v.bars) return s.put(v);
        // 고칠 때는 저장해 둔 일별 금액을 지키고, 종류를 바꾸면 버린다
        var q = s.get(v.id);
        q.onsuccess = function () { var old = q.result; if (old && old.bars && old.kind === v.kind) v.bars = old.bars; s.put(v); };
        return { get result() { return v.id; } };
      }).then(function (id) { window.dispatchEvent(new Event('lite-assets')); return id; });
    }
  };

  var cache = {};
  function data(path) {
    if (!cache[path]) cache[path] = real('/data/' + path, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }).catch(function (e) { delete cache[path]; throw e; });
    return cache[path];
  }
  function rules(year) {
    return Promise.all([data('tax/' + year + '.json'), data('health/' + year + '.json')]).then(function (r) {
      var values = {}, vers = r.map(function (f) {
        f.items.forEach(function (i) { var p = JSON.parse(i.parameters_json); if ('value' in p) values[i.item_code] = p.value === null ? 0 : p.value; });
        return year + '년 ' + f.rule.rule_code + '@' + f.rule.version;
      });
      return { year: year, tax_rule_version: vers[0], health_rule_version: vers[1], values: values };
    });
  }
  /* 1년 받는 돈은 매월 15일에 12분의 1씩 받는다고 본다. */
  function distributions(ids, from, to) {
    return all().then(function (l) {
      var out = [];
      l.forEach(function (a) {
        if (ids.indexOf(a.id) < 0 || !(a.income > 0)) return;
        for (var y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) for (var m = 1; m <= 12; m++) {
          var d = y + '-' + (m < 10 ? '0' : '') + m + '-15';
          if (d >= from && d <= to) out.push({ asset_id: a.id, currency: KINDS[a.kind].cur, ex_date: d, pay_date: d, amount_per_share: a.income / 12, from_manager: false });
        }
      });
      return out;
    });
  }
  /* 일별 금액은 마지막 날이 지금 평가금액이 되도록 맞춘다. 일별 금액이 없는 자산은 선을 만들지 않는다. */
  function bars(ids, from) {
    return all().then(function (l) {
      var out = {};
      l.forEach(function (a) {
        if (ids.indexOf(a.id) < 0 || !a.bars || !a.bars.length) return;
        var rate = a.price / a.bars[a.bars.length - 1][1];
        out[a.id] = a.bars.filter(function (p) { return p[0] >= from; }).map(function (p) { return [p[0], p[1] * rate]; });
      });
      return out;
    });
  }
  function reply(body, status) { return new Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
  function route(path, q) {
    var ids = String(q.get('ids') || q.get('asset_ids') || '').split(',').map(Number).filter(Boolean);
    if (path === '/api/v1/assets') return window.LiteAssets.list();
    if (path === '/api/v1/assets/dashboard') return window.LiteAssets.list().then(function (l) { return ids.length ? l.filter(function (a) { return ids.indexOf(a.id) >= 0; }) : l; });
    var p = path.replace('/api/v1/public/', '');
    if (p === 'fx_usd_krw') return data('fx.json').then(function (f) { return f[0]; });
    if (p === 'taxcalc/rules') { var y = Number(q.get('year')) || new Date().getFullYear(); return rules(y).catch(function () { return reply({ error: y + '년 기준값이 없습니다.' }, 409); }); }
    if (p === 'broker_fees') return data('broker_fees.json');
    if (p === 'asset_distributions') return distributions(ids, q.get('from') || '', q.get('to') || '');
    if (p === 'retirement/reference-data') return data('retire.json').then(function (rows) {
      return { items: rows.map(function (r) { return { dataKey: r.data_key, ageBand: r.age_band, referenceYear: r.reference_year, value: r.value, unit: r.unit, status: r.status, sourceName: r.source_name, sourceUrl: r.source_url || '', notes: r.notes || '' }; }) };
    });
    if (p === 'onboarding-template') return data('onboarding.json');
    if (p === 'etf_fees' || p === 'pf_templates') return Promise.resolve([]);
    if (p === 'asset_bars') return bars(ids, q.get('from') || '');
    if (p === 'quotes') return Promise.resolve({});
    return null;
  }
  window.fetch = function (input, init) {
    var url; try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return real(input, init); }
    if (url.origin !== location.origin || url.pathname.indexOf('/api/v1/') !== 0) return real(input, init);
    var method = String((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    var p = method === 'GET' ? route(url.pathname, url.searchParams) : null;
    if (!p) return Promise.resolve(reply({ error: '이 PC 계산판에는 서버 기능이 없습니다.' }, 404));
    return p.then(function (v) { return v instanceof Response ? v : reply(v); }, function (e) { return reply({ error: e.message }, 500); });
  };
})();
