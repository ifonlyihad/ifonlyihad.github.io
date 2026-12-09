// IFOnlyI Local 모드: 로그인 없이 앱 화면(/local, /calculator)이 쓰는 데이터 요청(/api/..., /api/v1/...)을
// 이 브라우저의 IndexedDB 로 처리한다. 서버 쪽 포트폴리오 코드(ai_portfolio_api.go, portfolio_groups_api.go)와 같은
// 규칙·같은 응답 이름을 쓴다. 공개 시세·종목 API 는 그대로 서버로 보낸다. 지원하지 않는 요청은 숨기지 않고 오류로 알린다.
(function () {
  'use strict';
  const DB_NAME = 'ifonlyi-local-data-v1';
  const V1_STORES = ['accounts', 'holdings', 'transactions'];
  const PF_STORES = ['pf_accounts', 'pf_holdings', 'pf_sold', 'pf_cash', 'pf_portfolios', 'pf_templates'];
  const MAX_PORTFOLIOS = 12;
  const ACCOUNT_TYPES = ['종합', '개인연금', '퇴직연금', 'IRP', 'ISA', '정기예금', '일반'];
  const PALETTE = ['#4f7cf0', '#22a06b', '#a855f7', '#f08a24', '#e0568a', '#0ea5e9', '#84a30d', '#c9a27a', '#14b8a6', '#8b5cf6', '#64748b', '#d97706'];
  const realFetch = window.fetch.bind(window);
  let dbPromise = null;

  // ---------- IndexedDB ----------
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        V1_STORES.concat(PF_STORES).forEach(name => { if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id', autoIncrement: true }); });
        if (!db.objectStoreNames.contains('pf_history')) db.createObjectStore('pf_history', { keyPath: 'k' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  function run(store, mode, fn) {
    return openDB().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const request = fn(t.objectStore(store));
      t.oncomplete = () => resolve(request ? request.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  const getAll = store => run(store, 'readonly', s => s.getAll());
  const getOne = (store, id) => run(store, 'readonly', s => s.get(id));
  const putRow = (store, row) => run(store, 'readwrite', s => s.put(row));
  const addRow = (store, row) => run(store, 'readwrite', s => s.add(row));
  const delRow = (store, id) => run(store, 'readwrite', s => s.delete(id));

  // ---------- 응답 ----------
  class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
  const fail = (status, message) => { throw new HttpError(status, message); };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  async function readBody(input, init) {
    try {
      if (init && typeof init.body === 'string') return JSON.parse(init.body);
      if (input && typeof input !== 'string' && input.clone) return await input.clone().json();
    } catch (_) { /* 본문 없음 */ }
    return {};
  }
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const retPct = (value, cost) => (cost > 0 ? (value - cost) / cost * 100 : 0);

  // ---------- 종목·시세 (서버의 공개 데이터) ----------
  // 예전에는 전 종목 대시보드(약 2.5MB)를 통째로 받았다. 이제는 가벼운 전체 목록(/api/v1/assets, 이름·티커 검색용)을 한 번 받고,
  // 시세·분배금·일봉이 필요한 보유 종목만 /api/v1/assets/dashboard?ids= 로 따로 받아 덮어쓴다.
  let lightPromise = null, pricedAt = 0, pricedIds = '', pricedMap = new Map();
  function loadLight() {
    if (!lightPromise) {
      lightPromise = realFetch('/api/v1/assets', { credentials: 'same-origin' })
        .then(r => (r.ok ? r.json() : []))
        .then(list => (Array.isArray(list) ? list : []).map(a => ({ id: a.id, symbol: a.ticker, name: (window.I18N && I18N.dataName ? I18N.dataName(a.market, a.ticker, a.asset_name) : a.asset_name), market: a.market, asset_type: a.asset_type, currency: a.currency, price: a.current_price, income: a.income, price_date: a.price_date, change_rate: 0 })))
        .catch(() => { lightPromise = null; return []; });
    }
    return lightPromise;
  }
  window.addEventListener('lite-assets', () => { lightPromise = null; pricedIds = ''; pricedMap = new Map(); taxCatsMemo = null; });
  async function loadAssets() {
    const [light, holdings] = await Promise.all([loadLight(), getAll('pf_holdings').catch(() => [])]);
    const ids = [...new Set((holdings || []).map(h => Number(h.asset_id)).filter(Boolean))].sort((x, y) => x - y).join(',');
    if (ids && (ids !== pricedIds || Date.now() - pricedAt > 30000)) {
      try {
        const r = await realFetch('/api/v1/assets/dashboard?ids=' + ids, { credentials: 'same-origin' });
        const rows = r.ok ? await r.json() : [];
        pricedMap = new Map((Array.isArray(rows) ? rows : []).map(a => [Number(a.id), a]));
        pricedIds = ids; pricedAt = Date.now();
      } catch (e) { /* 가벼운 목록의 가격으로 계속한다 */ }
    }
    const byId = new Map();
    const list = light.map(a => { const p = pricedMap.get(Number(a.id)); const m = p || a; byId.set(Number(a.id), m); return m; });
    return { list, byId };
  }
  async function assetInfo(id) {
    const a = (await loadAssets()).byId.get(Number(id));
    if (!a) return null;
    return { id: Number(a.id), ticker: a.symbol, name: a.name, market: a.market, currency: a.currency, domestic: a.market === 'KRX', price: num(a.price), rate: num(a.change_rate), income: num(a.income) };
  }

  // ---------- 계산 ----------
  async function totalsByAccount() {
    const [holdings, assets] = await Promise.all([getAll('pf_holdings'), loadAssets()]);
    const out = new Map();
    for (const h of holdings) {
      const a = assets.byId.get(Number(h.asset_id));
      if (!a) continue;
      let t = out.get(h.account_id);
      if (!t) { t = { DomCost: 0, DomValue: 0, DomETF: 0, OvsCost: 0, OvsValue: 0, Count: 0 }; out.set(h.account_id, t); }
      t.Count++;
      const cost = num(h.buy_price) * num(h.quantity), value = num(a.price) * num(h.quantity);
      if (a.market === 'KRX') { t.DomCost += cost; t.DomValue += value; if (a.asset_type === 'ETF') t.DomETF += value; } else { t.OvsCost += cost; t.OvsValue += value; }
    }
    return out;
  }
  const emptyTotals = () => ({ DomCost: 0, DomValue: 0, DomETF: 0, OvsCost: 0, OvsValue: 0, Count: 0 });

  async function snapshot(accountId) {
    const acc = await getOne('pf_accounts', accountId);
    if (!acc) return;
    const t = (await totalsByAccount()).get(accountId) || emptyTotals();
    const realized = (await getAll('pf_sold')).filter(s => s.account_id === accountId).reduce((n, s) => n + num(s.profit_amount), 0);
    const date = today();
    await putRow('pf_history', {
      k: accountId + '|' + date, account_id: accountId, log_date: date,
      domestic_value: t.DomValue, domestic_cost: t.DomCost, overseas_value: t.OvsValue, overseas_cost: t.OvsCost,
      invested_capital: t.DomCost + t.OvsCost, realized_profit: realized,
      cash_krw: num(acc.cash_krw), cash_usd: num(acc.cash_usd), principal_krw: num(acc.principal_krw), principal_usd: num(acc.principal_usd)
    });
  }

  async function accountViews(portfolioId) {
    let accounts = (await getAll('pf_accounts')).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id);
    if (portfolioId > 0) accounts = accounts.filter(a => a.portfolio_id === portfolioId);
    const totals = await totalsByAccount();
    return accounts.map(a => {
      const t = totals.get(a.id) || emptyTotals();
      return {
        id: a.id, name: a.name, account_type: a.account_type || '일반', active: num(a.active), cash_krw: num(a.cash_krw), cash_usd: num(a.cash_usd),
        holding_count: t.Count, domestic_value: t.DomValue, domestic_etf_value: t.DomETF, domestic_cost: t.DomCost, domestic_return: retPct(t.DomValue, t.DomCost),
        overseas_value: t.OvsValue, overseas_cost: t.OvsCost, overseas_return: retPct(t.OvsValue, t.OvsCost),
        portfolio_id: a.portfolio_id == null ? null : a.portfolio_id
      };
    });
  }

  async function portfolioViews() {
    const list = (await getAll('pf_portfolios')).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id).map(p => ({
      id: p.id, name: p.name, color: p.color, active: num(p.active), kind: p.kind === 'simple' ? 'simple' : 'pro', is_real: num(p.is_real) ? 1 : 0, account_count: 0, holding_count: 0, cash_krw: 0, cash_usd: 0,
      domestic_value: 0, domestic_cost: 0, domestic_return: 0, overseas_value: 0, overseas_cost: 0, overseas_return: 0, total_krw: 0, total_usd: 0,
      created_at: String(p.created_at || '').slice(0, 10)
    }));
    const idx = new Map(list.map((p, i) => [p.id, i]));
    for (const a of await accountViews(0)) {
      if (a.portfolio_id == null || !idx.has(a.portfolio_id)) continue;
      const p = list[idx.get(a.portfolio_id)];
      p.account_count++; p.holding_count += a.holding_count; p.cash_krw += a.cash_krw; p.cash_usd += a.cash_usd;
      p.domestic_value += a.domestic_value; p.domestic_cost += a.domestic_cost; p.overseas_value += a.overseas_value; p.overseas_cost += a.overseas_cost;
    }
    list.forEach(p => {
      p.domestic_return = retPct(p.domestic_value, p.domestic_cost); p.overseas_return = retPct(p.overseas_value, p.overseas_cost);
      p.total_krw = p.domestic_value + p.cash_krw; p.total_usd = p.overseas_value + p.cash_usd;
    });
    return list;
  }

  async function createPortfolio(name, kind) {
    const n = (await getAll('pf_portfolios')).length;
    if (n >= MAX_PORTFOLIOS) fail(409, '포트폴리오는 최대 12개까지 만들 수 있습니다.');
    if ((await getAll('pf_portfolios')).some(p => p.name === name)) fail(409, '같은 이름의 포트폴리오가 이미 있습니다.');
    return addRow('pf_portfolios', { name, color: PALETTE[n % PALETTE.length], sort_order: n, active: 1, kind: kind === 'simple' ? 'simple' : 'pro', is_real: 0, created_at: new Date().toISOString() });
  }
  async function createAccount(name, type, cashKRW, portfolioId) {
    const sort = (await getAll('pf_accounts')).reduce((m, a) => Math.max(m, num(a.sort_order)), 0) + 1;
    return addRow('pf_accounts', {
      name, account_type: type, cash_krw: cashKRW || 0, cash_usd: 0, active: 1, sort_order: sort,
      principal_krw: 0, principal_usd: 0, trading_started: 0, portfolio_id: portfolioId == null ? null : portfolioId
    });
  }
  const cleanName = (s, max) => { s = String(s == null ? '' : s).trim(); return s && [...s].length <= max ? s : ''; };
  const ownAccount = async id => { const a = await getOne('pf_accounts', id); if (!a) fail(404, 'not found'); return a; };

  // ---------- 라우터 ----------
  // 서버의 공개 투자 템플릿(로그인 없이 읽는 API). 서버에 닿지 않으면 오류로 알린다(빈 목록으로 숨기지 않는다).
  async function serverPublicTemplates() {
    const r = await realFetch('/api/v1/public/pf_templates', { credentials: 'same-origin' });
    const data = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(data)) fail(r.status || 502, '서버의 공개 템플릿을 불러오지 못했습니다.');
    return data.map(t => { const c = {}; return Object.assign({}, t, { id: 's' + t.id, mine: false, accounts: (t.accounts || []).map(a => { c[a.account_type] = (c[a.account_type] || 0) + 1; return Object.assign({}, a, { name: `${a.account_type} ${c[a.account_type]}` }); }) }); });
  }

  // 현재 USD/KRW 환율. 전용 공개 API 를 먼저 쓰고, 없으면 공개 템플릿의 환율을 빌려 쓴다. 모르면 0.
  let fxMemo = null;
  function localUsdKrw() { // 같은 화면에서 여러 계산이 동시에 부르므로 60초 동안 한 번만 조회한다
    if (!fxMemo || Date.now() - fxMemo.t > 60000) { const t = Date.now(); fxMemo = { t, p: localUsdKrwFetch().then(v => { if (!(v > 0) && fxMemo && fxMemo.t === t) fxMemo = null; return v; }) }; }
    return fxMemo.p;
  }
  async function localUsdKrwFetch() {
    try { const r = await realFetch('/api/v1/public/fx_usd_krw', { credentials: 'same-origin' }); const d = r.ok ? await r.json() : null; if (d && num(d.usd_krw) > 0) return num(d.usd_krw); } catch (_) { /* 다음 방법 */ }
    try { return Number(((await serverPublicTemplates()).find(t => num(t.usd_krw) > 0) || {}).usd_krw) || 0; } catch (_) { return 0; }
  }

  // ---------- 포트폴리오 세금·건보료 (서버 portfolio_tax_core.go 와 같은 규칙을 브라우저에서 계산) ----------
  // 세금 = 엔진(항목들) − 엔진(항목 없음). 계좌·종목별 값은 그 항목을 뺐을 때 줄어드는 금액(참고값)입니다.
  // A = 올해 확정 + 보유 종목 오늘 전량 매도 가정, B = 올해 확정(올해 판 손익). 배당·분배금 일정은 이 브라우저에 없어서
  // C(연말 예상)는 계산하지 않고 null 로 돌려줍니다(화면에는 '—').
  let ptWasm = null, ptRulesCache = null, ptRulesPending = null;
  const ptSummaryPending = new Map();
  async function ptEngine() {
    if (window.ifoCalculate) return;
    if (!ptWasm) {
      ptWasm = (async () => {
        if (!window.Go) {
          await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/a/wasm_exec.js'; s.onload = res; s.onerror = () => rej(new Error('Go WASM 런타임을 불러오지 못했습니다.')); document.head.appendChild(s); });
        }
        const go = new Go();
        const r = await realFetch('/a/taxengine.wasm', { cache: 'no-cache' });
        if (!r.ok) throw new Error('WASM 계산엔진 파일을 불러오지 못했습니다.');
        const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), go.importObject);
        go.run(instance);
        for (let i = 0; i < 100 && !window.ifoCalculate; i++) await new Promise(x => setTimeout(x, 25));
        if (!window.ifoCalculate) throw new Error('WASM 계산엔진 초기화 시간 초과');
      })().catch(e => { ptWasm = null; throw e; });
    }
    await ptWasm;
  }
  async function ptRules(year) {
    if (ptRulesCache && ptRulesCache.year === year) return ptRulesCache.b;
    if (ptRulesPending && ptRulesPending.year === year) return ptRulesPending.p; // 동시에 부르면 한 번만 받는다
    const p = (async () => {
      const r = await realFetch('/api/v1/public/taxcalc/rules?year=' + year, { credentials: 'same-origin', cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.values || !Object.keys(d.values).length || !d.tax_rule_version || !d.health_rule_version) throw new Error(d.error || '세금·건보료 기준표를 불러오지 못했습니다.');
      ptRulesCache = { year, b: d };
      return d;
    })();
    ptRulesPending = { year, p };
    try { return await p; } finally { if (ptRulesPending && ptRulesPending.p === p) ptRulesPending = null; }
  }
  // 계산기에서 저장한 '개인' 프로필(이 브라우저 IndexedDB). 없으면 계산기와 같은 기본값.
  function ptProfile(year) {
    const def = { taxYear: year, mode: 'personal', age: 60, healthType: 'employee', basicDeductionCount: 1, isaExemption: 0, pensionTaxChoice: 'low' };
    return new Promise(resolve => {
      let req;
      try { req = indexedDB.open('ifonlyi-local-taxcalc-v1', 1); } catch (_) { resolve(def); return; }
      req.onupgradeneeded = () => { const d = req.result; ['items', 'scenarios'].forEach(n => d.createObjectStore(n, { keyPath: 'id', autoIncrement: true })); d.createObjectStore('profiles', { keyPath: 'mode' }); d.createObjectStore('rules', { keyPath: 'year' }); };
      req.onerror = () => resolve(def);
      req.onsuccess = () => {
        try {
          const g = req.result.transaction('profiles').objectStore('profiles').get('personal');
          g.onsuccess = () => resolve(Object.assign(def, g.result || {}, { mode: 'personal', taxYear: year }));
          g.onerror = () => resolve(def);
        } catch (_) { resolve(def); }
      };
    });
  }
  const ptAcctType = t => ({ '개인연금': 'PENSION_SAVINGS', '퇴직연금': 'IRP', 'IRP': 'IRP', 'ISA': 'ISA' }[String(t || '').trim()] || 'GENERAL');
  const ptTaxAccount = at => (at === 'ISA' ? 'isa' : at === 'PENSION_SAVINGS' || at === 'IRP' ? 'pension' : 'general');
  // 서버 taxCategoryForAsset 과 같은 규칙. 국내 ETF 의 주식형/기타 구분은 서버가 알려 주는 종목 세금 분류(tax_category)에 EQUITY 가 들어 있는지로 정한다.
  function ptCategory(at, market, assetType, taxCat) {
    const t = String(assetType || '').toUpperCase(), m = market === 'KRX' ? 'KRX' : 'US', eq = String(taxCat || '').toUpperCase().includes('EQUITY');
    if (at === 'PENSION_SAVINGS' || at === 'IRP') return 'pension_inner_gain';
    if (at === 'ISA') { if (t === 'ETF') return eq ? 'isa_domestic_etf_gain' : 'isa_other_etf_gain'; return m === 'KRX' ? 'isa_domestic_stock_gain' : 'isa_other_etf_gain'; }
    if (t === 'ETF') { if (m === 'US') return 'us_etf_gain'; return eq ? 'kr_equity_etf_gain' : 'kr_other_etf_gain'; }
    return m === 'US' ? 'us_stock_gain' : 'kr_stock_gain';
  }
  // 종목별 세금 분류(서버 공개 목록 /api/v1/assets 의 tax_category). 받지 못하면 빈 값으로 두고 기타 ETF 로 계산한다.
  let taxCatsMemo = null;
  function ptTaxCats() { // /api/v1/assets 는 전체 종목 목록이라 무겁다 → 5분 동안 한 번만 받는다(실패하면 다음에 다시 시도)
    if (!taxCatsMemo || Date.now() - taxCatsMemo.t > 300000) {
      const t = Date.now();
      taxCatsMemo = { t, p: (async () => {
        try {
          const r = await realFetch('/api/v1/assets', { credentials: 'same-origin' });
          if (!r.ok) throw new Error('assets');
          const list = await r.json();
          return new Map((Array.isArray(list) ? list : []).map(x => [Number(x.id), String(x.tax_category || '')]));
        } catch (_) { if (taxCatsMemo && taxCatsMemo.t === t) taxCatsMemo = null; return new Map(); }
      })() };
    }
    return taxCatsMemo.p;
  }
  function ptGainItem(acctType, market, assetType, taxCat, name, label, gain, sale, warns) {
    if (String(assetType).toUpperCase() === 'DEPOSIT') return null; // 정기예금은 매매차익이 없다(이자만 과세)
    const at = ptAcctType(acctType);
    let cat = ptCategory(at, market, assetType, taxCat), amount = gain;
    if (at === 'ISA' && gain < 0) { cat = 'isa_loss'; amount = Math.abs(gain); }
    if (cat === 'kr_other_etf_gain' && gain < 0) { warns.push(name + ': 국내 기타 ETF 손실은 과세자료 확인 없이 세금 상계로 반영하지 않았습니다.'); return null; }
    return { mode: 'personal', account: ptTaxAccount(at), category: cat, label, amount, taxable: -1, saleAmount: Math.max(0, sale) };
  }
  async function ptSummary(query) {
    const todayStr = today(), year = Number(todayStr.slice(0, 4));
    const fail0 = error => ({ ok: false, error, year, as_of: todayStr });
    const portfolios = (await getAll('pf_portfolios')).filter(p => num(p.active) === 1).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id);
    const want = Number(query.get('portfolio_id')) || 0;
    const pf = portfolios.find(p => p.id === want) || portfolios[0];
    if (!pf) return fail0('활성 포트폴리오가 없습니다.');
    try { await ptEngine(); } catch (e) { return fail0(e.message); }
    let rules, profile;
    try { rules = await ptRules(year); } catch (e) { return fail0(e.message); }
    profile = await ptProfile(year);
    const accounts = (await getAll('pf_accounts')).filter(a => num(a.active) === 1 && a.portfolio_id === pf.id);
    const accById = new Map(accounts.map(a => [a.id, a]));
    const assets = await loadAssets();
    const taxCats = await ptTaxCats();
    const holdings = (await getAll('pf_holdings')).filter(h => accById.has(h.account_id));
    const sold = (await getAll('pf_sold')).filter(s => accById.has(s.account_id) && String(s.sell_date || '').slice(0, 4) === String(year));
    const warns = [];
    let fx = 0;
    if (holdings.some(h => { const a = assets.byId.get(Number(h.asset_id)); return a && a.market !== 'KRX'; }) || sold.some(s => s.currency === 'USD')) {
      fx = await localUsdKrw();
      if (!(fx > 0)) return Object.assign(fail0('USD/KRW 환율을 가져오지 못해 해외 종목 세금을 계산하지 못했습니다.'), { portfolio_id: pf.id, portfolio_name: pf.name });
    }
    const noCat = holdings.some(h => { const a = assets.byId.get(Number(h.asset_id)); return a && a.market === 'KRX' && String(a.asset_type).toUpperCase() === 'ETF' && !taxCats.get(Number(a.id)); });
    if (noCat) warns.push('서버에서 일부 국내 ETF의 주식형/기타 구분 정보를 받지 못해 기타 ETF로 계산했습니다.');
    const itemsB = [], liq = [];
    for (const s of sold) {
      const a = s.asset_id ? assets.byId.get(Number(s.asset_id)) : null;
      const usd = s.currency === 'USD', rate = usd ? fx : 1;
      const acc = accById.get(s.account_id);
      const it = ptGainItem(acc.account_type, a ? a.market : (usd ? 'US' : 'KRX'), a ? a.asset_type : 'STOCK', a ? taxCats.get(Number(a.id)) : '', s.ticker_name, s.ticker_name + ' 매도 실현손익 (' + s.sell_date + ')', num(s.profit_amount) * rate, num(s.sell_price) * num(s.quantity) * rate, warns);
      if (it) itemsB.push({ it, accountId: s.account_id, holdingId: 0 });
    }
    for (const h of holdings) {
      const a = assets.byId.get(Number(h.asset_id)); if (!a) continue;
      const qty = num(h.quantity), price = num(a.price);
      if (qty <= 0) continue;
      if (price <= 0) { warns.push(a.name + ': 시세가 없어 세금 계산에서 제외했습니다.'); continue; }
      const rate = a.market === 'KRX' ? 1 : fx, acc = accById.get(h.account_id);
      const it = ptGainItem(acc.account_type, a.market, a.asset_type, taxCats.get(Number(a.id)), a.name, a.name + ' 평가손익(오늘 전량 매도 가정)', (price - num(h.buy_price)) * qty * rate, price * qty * rate, warns);
      if (it) liq.push({ it, accountId: h.account_id, holdingId: h.id });
    }
    // 배당·분배금: 서버 자료(asset_distributions)를 받아 서버 계산(portfolio_tax_core.go)과 같은 규칙으로 R(받은 것)·E(받을 예상)로 나눈다.
    const itemsE = [];
    let distOk = true;
    const heldIds = [...new Set(holdings.map(h => Number(h.asset_id)))];
    let dists = [];
    if (heldIds.length) {
      try {
        const dr = await realFetch('/api/v1/public/asset_distributions?asset_ids=' + heldIds.join(',') + '&from=' + (year - 1) + '-01-01&to=' + year + '-12-31', { credentials: 'same-origin' });
        dists = await dr.json();
        if (!dr.ok || !Array.isArray(dists)) throw new Error('dist');
      } catch (_) { distOk = false; dists = []; }
    }
    const incomeCat = (kind, at, market) => {
      const k = kind === 'DIVIDEND' ? 'dividend' : 'distribution';
      if (at === 'PENSION_SAVINGS' || at === 'IRP') return 'pension_' + k;
      if (at === 'ISA') return 'isa_' + k;
      return (market === 'KRX' ? 'kr_' : 'us_') + k;
    };
    const dRows = [];
    for (const h of holdings.slice().sort((a, b) => a.id - b.id)) for (const d of dists.filter(x => Number(x.asset_id) === Number(h.asset_id)).sort((a, b) => String(a.ex_date).localeCompare(String(b.ex_date)))) dRows.push({ h, d });
    const annFuture = new Set();
    for (const { h, d } of dRows) if (String(d.ex_date).slice(0, 4) === String(year) && d.ex_date > todayStr) annFuture.add(h.id);
    const seenD = new Set();
    for (const { h, d } of dRows) {
      const key = h.id + '|' + d.ex_date; if (seenD.has(key)) continue; seenD.add(key);
      const a = assets.byId.get(Number(h.asset_id)); if (!a) continue;
      const price = num(a.price), per = num(d.amount_per_share), qty = num(h.quantity);
      if (price > 0 && per > price * 0.5) { warns.push(a.name + ': ' + d.ex_date + ' 분배금 ' + per + '가 현재가 ' + price + '에 비해 비정상적으로 커서 제외했습니다.'); continue; }
      const payAt = d.pay_date || d.ex_date, ey = String(d.ex_date).slice(0, 4);
      let ph = '';
      if (ey === String(year)) ph = (d.ex_date <= todayStr && payAt <= todayStr) ? 'R' : 'E';
      else if (ey === String(year - 1) && (year + String(d.ex_date).slice(4, 10)) > todayStr && !annFuture.has(h.id)) ph = 'E';
      if (!ph || qty <= 0 || per <= 0) continue;
      const rate = String(d.currency || a.currency).toUpperCase() === 'USD' ? fx : 1;
      const amt = per * qty * rate, at = ptAcctType(accById.get(h.account_id).account_type);
      const cat = String(a.asset_type).toUpperCase() === 'DEPOSIT' ? 'bank_interest' : incomeCat(String(a.asset_type).toUpperCase() === 'STOCK' ? 'DIVIDEND' : 'DISTRIBUTION', at, a.market === 'KRX' ? 'KRX' : 'US');
      const it = { mode: 'personal', account: ptTaxAccount(at), category: cat, label: a.name + (ph === 'R' ? ' 받은 ' : ' 받을 예상 ') + (cat === 'bank_interest' ? '이자' : '분배·배당금') + (ph === 'R' ? ' (' + d.ex_date + ')' : ''), amount: amt, taxable: -1 };
      if (cat === 'us_dividend' || cat === 'us_distribution') it.foreignTax = amt * 0.15;
      (ph === 'R' ? itemsB : itemsE).push({ it, accountId: h.account_id, holdingId: h.id });
    }
    const itemsA = itemsB.concat(liq), itemsC = itemsB.concat(itemsE);
    const run = (list, skip) => {
      const items = list.filter(x => !skip || !skip(x)).map(x => x.it);
      const out = JSON.parse(window.ifoCalculate(JSON.stringify({ scenario: { mode: 'personal', profile, items }, rules })));
      if (out.error) throw new Error(out.error + (out.missingRules ? ' · 누락 기준: ' + out.missingRules.join(', ') : ''));
      return { tax: num(out.result.totalEstimatedTax), health: num(out.result.healthTotalAnnual), fin: num(out.result.financialIncome) };
    };
    let all = {}, accOut = {}, holdOut = {}, finA = 0, finB = 0, finC = null, empty, baseA, baseB, baseC = null;
    try {
      empty = run([]); baseA = run(itemsA); baseB = run(itemsB);
      if (distOk) { baseC = run(itemsC); finC = baseC.fin; }
      finA = baseA.fin; finB = baseB.fin;
      all = { tax_a: Math.round(baseA.tax - empty.tax), tax_b: Math.round(baseB.tax - empty.tax), tax_c: baseC ? Math.round(baseC.tax - empty.tax) : null, health_a: Math.round(baseA.health - empty.health), health_b: Math.round(baseB.health - empty.health), health_c: baseC ? Math.round(baseC.health - empty.health) : null };
      for (const a of accounts) {
        if (!itemsA.some(x => x.accountId === a.id)) continue; // 종목·매도 기록이 없는 계좌(템플릿으로 가져온 계좌 등)는 계산하지 않음
        const n = { tax_c: null, health_c: null };
        if (baseC) { const rc = run(itemsC, x => x.accountId === a.id); n.tax_c = Math.round(baseC.tax - rc.tax); n.health_c = Math.round(baseC.health - rc.health); }
        const ra = run(itemsA, x => x.accountId === a.id), rb = run(itemsB, x => x.accountId === a.id);
        n.tax_a = Math.round(baseA.tax - ra.tax); n.health_a = Math.round(baseA.health - ra.health);
        n.tax_b = Math.round(baseB.tax - rb.tax); n.health_b = Math.round(baseB.health - rb.health);
        accOut[a.id] = n;
      }
      for (const x of liq) {
        const ra = run(itemsA, y => y.holdingId === x.holdingId && y.holdingId !== 0);
        const rcH = baseC ? run(itemsC, y => y.holdingId === x.holdingId && y.holdingId !== 0) : null;
        holdOut[x.holdingId] = { tax_a: Math.round(baseA.tax - ra.tax), tax_b: 0, tax_c: rcH ? Math.round(baseC.tax - rcH.tax) : null, health_a: Math.round(baseA.health - ra.health), health_b: 0, health_c: rcH ? Math.round(baseC.health - rcH.health) : null };
      }
    } catch (e) { return Object.assign(fail0(e.message), { portfolio_id: pf.id, portfolio_name: pf.name }); }
    const thr = num(rules.values.financial_income_comprehensive_threshold), hthr = num(rules.values.health_financial_income_threshold);
    if (!distOk) warns.push('서버에서 배당·분배금 자료를 받지 못해 연말 예상은 계산하지 않았습니다.');
    const top = itemsA.slice().sort((a, b) => Math.abs(b.it.amount) - Math.abs(a.it.amount)).slice(0, 5).map(x => ({ label: x.it.label, amount: Math.round(x.it.amount), kind: x.it.category }));
    return { ok: true, year, as_of: todayStr, fx, portfolio_id: pf.id, portfolio_name: pf.name, rule_version: { tax: rules.tax_rule_version, health: rules.health_rule_version },
      all, fin_a: finA, fin_b: finB, fin_c: finC, comp_threshold: thr, health_threshold: hthr,
      comp_left_b: Math.max(0, thr - finB), comp_left_c: finC == null ? null : Math.max(0, thr - finC), health_left_b: Math.max(0, hthr - finB), health_left_c: finC == null ? null : Math.max(0, hthr - finC),
      prev: {}, accounts: accOut, holdings: holdOut, top, warnings: warns, note: '추정치입니다. 실제 신고·고지액과 다를 수 있습니다.' };
  }

  async function handlePF(path, method, query, input, init) {
    let m;
    const body = () => readBody(input, init);

    if (path === 'tickers_all' && method === 'GET') {
      return (await loadAssets()).list.map(a => ({ id: a.id, code: a.symbol, name: a.name })).sort((x, y) => String(x.name).localeCompare(String(y.name), 'ko'));
    }
    if (path === 'pf_assets/search' && method === 'GET') {
      const q = String(query.get('q') || '').trim().toLowerCase();
      const rows = (await loadAssets()).list.filter(a => !q || String(a.symbol).toLowerCase().includes(q) || String(a.name).toLowerCase().includes(q));
      rows.sort((a, b) => (String(b.symbol).toLowerCase() === q) - (String(a.symbol).toLowerCase() === q) || (b.market === 'KRX') - (a.market === 'KRX') || String(a.name).localeCompare(String(b.name), 'ko'));
      return rows.slice(0, 30).map(a => ({ id: a.id, code: a.symbol, name: a.name, market: a.market }));
    }

    // ----- 계좌 -----
    if (path === 'accounts' && method === 'GET') {
      const holdings = await getAll('pf_holdings');
      return (await getAll('pf_accounts')).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id).map(a => ({
        id: a.id, name: a.name, sort_order: num(a.sort_order), active: num(a.active), cash_krw: num(a.cash_krw), cash_usd: num(a.cash_usd),
        holding_count: holdings.filter(h => h.account_id === a.id).length, trading_started: num(a.trading_started)
      }));
    }
    if (path === 'accounts' && method === 'POST') {
      const b = await body();
      if (!String(b.name || '').trim()) fail(400, 'name required');
      await createAccount(String(b.name).trim(), '일반', 0, null);
      return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)$/))) {
      const id = Number(m[1]); const acc = await ownAccount(id);
      if (method === 'PUT') {
        const b = await body();
        Object.assign(acc, { name: b.name, sort_order: num(b.sort_order), active: num(b.active), principal_krw: num(b.principal_krw), principal_usd: num(b.principal_usd) });
        await putRow('pf_accounts', acc); return { ok: true };
      }
      if (method === 'DELETE') {
        for (const h of await getAll('pf_holdings')) if (h.account_id === id) await delRow('pf_holdings', h.id);
        for (const s of await getAll('pf_sold')) if (s.account_id === id) await delRow('pf_sold', s.id);
        for (const c of await getAll('pf_cash')) if (c.account_id === id) await delRow('pf_cash', c.id);
        for (const h of await getAll('pf_history')) if (h.account_id === id) await delRow('pf_history', h.k);
        await delRow('pf_accounts', id); return { ok: true };
      }
    }
    if ((m = path.match(/^accounts\/(\d+)\/type$/)) && method === 'PUT') {
      const acc = await ownAccount(Number(m[1])); const b = await body();
      if (!ACCOUNT_TYPES.includes(b.account_type)) fail(400, '계좌 유형은 종합, 개인연금, 퇴직연금, ISA, 일반 중 하나입니다.');
      acc.account_type = b.account_type; await putRow('pf_accounts', acc); return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/start_trading$/)) && method === 'POST') {
      const acc = await ownAccount(Number(m[1]));
      const t = (await totalsByAccount()).get(acc.id) || emptyTotals();
      acc.trading_started = 1; acc.principal_krw = t.DomCost + num(acc.cash_krw); acc.principal_usd = t.OvsCost + num(acc.cash_usd);
      await putRow('pf_accounts', acc); await snapshot(acc.id); return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/reset_trading$/)) && method === 'POST') {
      const acc = await ownAccount(Number(m[1]));
      Object.assign(acc, { trading_started: 0, principal_krw: 0, principal_usd: 0, cash_krw: 0, cash_usd: 0 });
      await putRow('pf_accounts', acc);
      for (const s of await getAll('pf_sold')) if (s.account_id === acc.id) await delRow('pf_sold', s.id);
      for (const c of await getAll('pf_cash')) if (c.account_id === acc.id) await delRow('pf_cash', c.id);
      for (const h of await getAll('pf_history')) if (h.account_id === acc.id) await delRow('pf_history', h.k);
      for (const h of await getAll('pf_holdings')) if (h.account_id === acc.id) { h.buy_price = 0; await putRow('pf_holdings', h); }
      return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/cash$/)) && method === 'PUT') {
      const acc = await ownAccount(Number(m[1])); const b = await body();
      acc.cash_krw = num(b.cash_krw); acc.cash_usd = num(b.cash_usd); await putRow('pf_accounts', acc); return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/cash\/adjust$/)) && method === 'POST') {
      const acc = await ownAccount(Number(m[1])); const b = await body(); const delta = num(b.delta);
      if (delta === 0) return { ok: true };
      const usd = b.currency === 'usd' || b.currency === 'USD';
      const cash = usd ? 'cash_usd' : 'cash_krw', principal = usd ? 'principal_usd' : 'principal_krw';
      acc[cash] = num(acc[cash]) + delta;
      if (delta > 0) acc[principal] = num(acc[principal]) + delta;
      await putRow('pf_accounts', acc);
      await addRow('pf_cash', { account_id: acc.id, amount: delta, currency: usd ? 'USD' : 'KRW', note: '조정', created_at: new Date().toISOString() });
      await snapshot(acc.id); return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/sold$/)) && method === 'GET') {
      const id = Number(m[1]); await ownAccount(id);
      const soldNames = new Map(((await loadAssets()).list || []).map(a => [Number(a.id), a.name])); // 저장된 이름 대신 지금 언어의 이름
      return (await getAll('pf_sold')).filter(s => s.account_id === id).sort((a, b) => String(b.sell_date).localeCompare(String(a.sell_date)) || b.id - a.id).map(s => ({
        id: s.id, ticker_code: s.ticker_code, ticker_name: soldNames.get(Number(s.asset_id)) || s.ticker_name, quantity: num(s.quantity),
        sell_price: num(s.avg_price), avg_price: num(s.sell_price), // 서버와 같은 이름 순서(ai 화면 계약)
        currency: s.currency, profit_amount: num(s.profit_amount), sell_date: s.sell_date
      }));
    }
    // 거래내역 가져오기: 이미 일어난 매도/분배금을 기록만 한다(보유종목·예수금 잔액은 바꾸지 않음). n = 파일 안 같은 행의 순번(중복 방지).
    if ((m = path.match(/^accounts\/(\d+)\/sold$/)) && method === 'POST') {
      const id = Number(m[1]); await ownAccount(id); const b = await body();
      const qty = num(b.quantity), sp = num(b.sell_price), ap = num(b.avg_price), date = String(b.sell_date || '');
      if (!(num(b.ticker_id) > 0) || !(qty > 0) || !(sp > 0) || ap < 0 || date.length !== 10) fail(400, '종목·수량·매도가·매도일을 확인하세요.');
      const info = await assetInfo(Number(b.ticker_id)); if (!info) fail(404, '종목을 찾을 수 없습니다.');
      const same = (await getAll('pf_sold')).filter(s => s.account_id === id && Number(s.asset_id) === Number(b.ticker_id) && s.sell_date === date && Math.abs(num(s.quantity) - qty) < 1e-9 && Math.abs(num(s.sell_price) - sp) < 1e-6).length;
      if (num(b.n) > 0 && same >= num(b.n)) return { ok: true, duplicate: true };
      await addRow('pf_sold', { account_id: id, asset_id: Number(b.ticker_id), ticker_code: info.ticker, ticker_name: info.name, quantity: qty, avg_price: ap, sell_price: sp, currency: info.domestic ? 'KRW' : 'USD', profit_amount: (sp - ap) * qty, sell_date: date, created_at: new Date().toISOString() });
      await snapshot(id); return { ok: true };
    }
    if ((m = path.match(/^accounts\/(\d+)\/dividends$/)) && method === 'GET') {
      const id = Number(m[1]); await ownAccount(id);
      return (await getAll('pf_cash')).filter(c => c.account_id === id && String(c.note || '').startsWith('분배금')).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id).map(c => ({ id: c.id, amount: num(c.amount), currency: c.currency, note: c.note, date: String(c.created_at).slice(0, 10) }));
    }
    if ((m = path.match(/^accounts\/(\d+)\/dividends$/)) && method === 'POST') {
      const id = Number(m[1]); await ownAccount(id); const b = await body();
      const amount = num(b.amount), date = String(b.date || '');
      if (!(amount > 0) || date.length !== 10) fail(400, '금액과 날짜를 확인하세요.');
      const note = ('분배금 ' + (b.code || '') + ' ' + (b.name || '')).trim(), created = date + ' 00:00:00';
      const same = (await getAll('pf_cash')).filter(c => c.account_id === id && c.note === note && c.created_at === created && Math.abs(num(c.amount) - amount) < 1e-6).length;
      if (num(b.n) > 0 && same >= num(b.n)) return { ok: true, duplicate: true };
      await addRow('pf_cash', { account_id: id, amount, currency: /^usd$/i.test(b.currency || '') ? 'USD' : 'KRW', note, created_at: created });
      return { ok: true };
    }
    if ((m = path.match(/^sold\/(\d+)$/)) && method === 'DELETE') {
      const id = Number(m[1]); if (!(await getOne('pf_sold', id))) fail(404, 'not found');
      await delRow('pf_sold', id); return { ok: true };
    }
    if (path === 'accounts_overview' && method === 'GET') {
      const totals = await totalsByAccount(); const sold = await getAll('pf_sold');
      return (await getAll('pf_accounts')).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id).map(a => {
        const t = totals.get(a.id) || emptyTotals();
        return {
          id: a.id, name: a.name, account_type: a.account_type || '일반', active: num(a.active), cash_krw: num(a.cash_krw), cash_usd: num(a.cash_usd), trading_started: num(a.trading_started),
          holding_count: t.Count, domestic_value: t.DomValue, domestic_cost: t.DomCost, domestic_return: retPct(t.DomValue, t.DomCost),
          overseas_value: t.OvsValue, overseas_cost: t.OvsCost, overseas_return: retPct(t.OvsValue, t.OvsCost),
          invested_capital: num(a.principal_krw), invested_capital_usd: num(a.principal_usd),
          realized_profit: sold.filter(s => s.account_id === a.id).reduce((n, s) => n + num(s.profit_amount), 0)
        };
      });
    }

    // ----- 보유 종목 -----
    if (path === 'holdings' && method === 'GET') {
      const aid = Number(query.get('account_id')) || 0;
      if (!aid || !(await getOne('pf_accounts', aid))) return [];
      const out = [];
      for (const h of (await getAll('pf_holdings')).filter(x => x.account_id === aid).sort((a, b) => a.id - b.id)) {
        const a = await assetInfo(h.asset_id); if (!a) continue;
        out.push({ id: h.id, symbol_id: h.asset_id, code: a.ticker, name: a.name, buy_price: num(h.buy_price), quantity: num(h.quantity), memo: h.memo || '', price: a.price, change_rate: a.rate, domestic: a.domestic, income: a.income });
      }
      return out;
    }
    if (path === 'holdings' && method === 'POST') {
      const b = await body(); const asset = num(b.ticker_id) || num(b.symbol_id);
      if (num(b.account_id) <= 0 || asset <= 0) fail(400, 'account_id/ticker_id required');
      const acc = await ownAccount(num(b.account_id));
      if (num(b.buy_price) < 0) fail(400, '평단가는 0 이상이어야 합니다');
      if (num(b.quantity) <= 0) fail(400, '수량은 0보다 커야 합니다');
      const info = await assetInfo(asset); if (!info) fail(404, '종목을 찾을 수 없습니다');
      if ((await getAll('pf_holdings')).some(h => h.account_id === acc.id && Number(h.asset_id) === asset)) fail(409, '중복 코드입니다: ' + info.ticker);
      const cashCol = info.domestic ? 'cash_krw' : 'cash_usd'; const cost = num(b.quantity) * num(b.buy_price);
      if (num(acc.trading_started) === 1 && num(acc[cashCol]) < cost) {
        const unit = info.domestic ? '원' : '$';
        fail(400, '예수금 부족: 보유 ' + Math.round(num(acc[cashCol])) + unit + ', 필요 ' + Math.round(cost) + unit);
      }
      await addRow('pf_holdings', { account_id: acc.id, asset_id: asset, buy_price: num(b.buy_price), quantity: num(b.quantity), memo: b.memo || '' });
      if (num(acc.trading_started) === 1) { acc[cashCol] = num(acc[cashCol]) - cost; await putRow('pf_accounts', acc); }
      await snapshot(acc.id); return { ok: true };
    }
    if ((m = path.match(/^holdings\/(\d+)$/))) {
      const id = Number(m[1]); const h = await getOne('pf_holdings', id); if (!h) fail(404, 'not found');
      if (method === 'PUT') {
        const b = await body();
        if (num(b.buy_price) < 0) fail(400, '평단가는 0 이상이어야 합니다');
        if (num(b.quantity) <= 0) fail(400, '수량은 0보다 커야 합니다');
        Object.assign(h, { buy_price: num(b.buy_price), quantity: num(b.quantity), memo: b.memo || '' });
        await putRow('pf_holdings', h); await snapshot(h.account_id); return { ok: true };
      }
      if (method === 'DELETE') {
        const b = await body(); const acc = await ownAccount(h.account_id);
        if (num(acc.trading_started) === 0) { await delRow('pf_holdings', id); await snapshot(acc.id); return { ok: true }; }
        const info = await assetInfo(h.asset_id); if (!info) fail(500, '종목 정보를 찾을 수 없습니다');
        const sell = num(b.sell_price) > 0 ? num(b.sell_price) : info.price;
        const qty = num(h.quantity), avg = num(h.buy_price), cashCol = info.domestic ? 'cash_krw' : 'cash_usd';
        const now = new Date();
        await addRow('pf_sold', { account_id: acc.id, asset_id: h.asset_id, ticker_code: info.ticker, ticker_name: info.name, quantity: qty, avg_price: avg, sell_price: sell, currency: info.domestic ? 'KRW' : 'USD', profit_amount: (sell - avg) * qty, sell_date: today(), created_at: now.toISOString() });
        await delRow('pf_holdings', id);
        acc[cashCol] = num(acc[cashCol]) + qty * sell; await putRow('pf_accounts', acc);
        await snapshot(acc.id); return { ok: true };
      }
    }

    // ----- 차트 -----
    if (path === 'portfolio/chart_data' && method === 'GET') {
      const aid = Number(query.get('account_id')) || 0;
      let accounts = (await getAll('pf_accounts')).map(a => a.id);
      if (aid > 0) { if (!accounts.includes(aid)) fail(404, 'not found'); accounts = [aid]; }
      const assets = await loadAssets(); const byTicker = [];
      for (const h of (await getAll('pf_holdings')).filter(x => accounts.includes(x.account_id)).sort((a, b) => a.account_id - b.account_id || a.id - b.id)) {
        const a = assets.byId.get(Number(h.asset_id)); if (!a) continue;
        const cost = num(h.buy_price) * num(h.quantity), value = num(a.price) * num(h.quantity);
        byTicker.push({ ticker: a.name, code: a.symbol, domestic: a.market === 'KRX', cost, value, rate: cost > 0 ? (value - cost) / cost * 100 : 0 });
      }
      const dates = new Map();
      for (const r of (await getAll('pf_history')).filter(x => accounts.includes(x.account_id))) {
        const d = dates.get(r.log_date) || { date: r.log_date, dom_cost: 0, dom_value: 0, ovs_cost: 0, ovs_value: 0, invested_capital: 0, realized_profit: 0 };
        d.dom_cost += num(r.domestic_cost); d.dom_value += num(r.domestic_value); d.ovs_cost += num(r.overseas_cost); d.ovs_value += num(r.overseas_value);
        d.invested_capital += num(r.invested_capital); d.realized_profit += num(r.realized_profit); dates.set(r.log_date, d);
      }
      const byDate = [...dates.values()].sort((a, b) => a.date.localeCompare(b.date));
      const pr = { d7: null, d30: null, d90: null, d365: null };
      if (byDate.length) {
        const last = byDate[byDate.length - 1], lastTotal = last.dom_value + last.ovs_value;
        const periodValue = days => {
          const c = new Date(last.date + 'T00:00:00'); c.setDate(c.getDate() - days);
          const cut = c.getFullYear() + '-' + String(c.getMonth() + 1).padStart(2, '0') + '-' + String(c.getDate()).padStart(2, '0');
          let base = null; byDate.forEach(d => { if (d.date <= cut) base = d; });
          if (!base || base.dom_value + base.ovs_value <= 0) return null;
          return (lastTotal - (base.dom_value + base.ovs_value)) / (base.dom_value + base.ovs_value) * 100;
        };
        pr.d7 = periodValue(7); pr.d30 = periodValue(30); pr.d90 = periodValue(90); pr.d365 = periodValue(365);
      }
      return { by_ticker: byTicker, by_date: byDate, period_returns: pr };
    }
    if (path === 'portfolios/chart_data' && method === 'GET') {
      const days = ['7', '30', '365', '1825'].includes(query.get('days')) ? Number(query.get('days')) : 90;
      const onlyAcc = Number(query.get('account_id')) || 0;
      const from = new Date(); from.setDate(from.getDate() - days);
      const fromStr = from.getFullYear() + '-' + String(from.getMonth() + 1).padStart(2, '0') + '-' + String(from.getDate()).padStart(2, '0');
      const assets = await loadAssets(); const portfolios = (await getAll('pf_portfolios')).filter(p => num(p.active) === 1).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id);
      const savedHistory = await getAll('pf_history');
      const accounts = (await getAll('pf_accounts')).filter(a => a.portfolio_id != null && (a.active == null || num(a.active) === 1) && (!onlyAcc || a.id === onlyAcc)); // 비활성 계좌 제외
      const holdings = (await getAll('pf_holdings')).filter(h => accounts.some(a => a.id === h.account_id));
      const series = new Map();
      // 시세는 서버 차트와 같은 일봉 원천(asset_daily_bars)에서 한 번에 받는다. (옛 /api/universe/detail 은 별도 가져오기 데이터라 시세가 오래되거나 달라 수익률이 틀어졌다.)
      const heldAssetIds = [...new Set(holdings.map(h => Number(h.asset_id)))].filter(id => assets.byId.get(id));
      let barsById = {};
      if (heldAssetIds.length) {
        const bf = new Date(from); bf.setDate(bf.getDate() - 10);
        const bfStr = bf.getFullYear() + '-' + String(bf.getMonth() + 1).padStart(2, '0') + '-' + String(bf.getDate()).padStart(2, '0');
        try { const r = await realFetch('/api/v1/public/asset_bars?asset_ids=' + heldAssetIds.join(',') + '&from=' + bfStr, { credentials: 'same-origin' }); barsById = r.ok ? (await r.json()) || {} : {}; } catch (_) { barsById = {}; }
      }
      for (const assetId of heldAssetIds) {
        series.set(assetId, (barsById[String(assetId)] || []).map(p => ({ date: String(p[0]).slice(0, 10), close: num(p[1]) })).filter(p => p.date && p.close > 0));
      }
      const out = [];
      // 해외(USD) 종목은 원화로 환산해 합친다(서버 chart_data 의 total_return·total_value 와 같은 기준). 환율은 공개 API 의 현재 환율.
      let chartFx = 0;
      if (holdings.some(h => { const a = assets.byId.get(Number(h.asset_id)); return a && a.market !== 'KRX'; })) {
        chartFx = await localUsdKrw();
      }
      for (const p of portfolios) {
        const hh = holdings.filter(h => { const acc = accounts.find(a => a.id === h.account_id); return acc && acc.portfolio_id === p.id && series.get(Number(h.asset_id)); });
        const dts = new Set();
        hh.forEach(h => series.get(Number(h.asset_id)).forEach(pt => { if (pt.date >= fromStr) dts.add(pt.date); }));
        const pointAt = (date, pxOf) => {
          let dv = 0, dc = 0, ov = 0, oc = 0;
          hh.forEach(h => {
            const px = pxOf(h, date);
            if (px == null) return;
            const dom = assets.byId.get(Number(h.asset_id)).market === 'KRX';
            if (dom) { dv += px * num(h.quantity); dc += num(h.buy_price) * num(h.quantity); } else { ov += px * num(h.quantity); oc += num(h.buy_price) * num(h.quantity); }
          });
          const pt = { date, domestic_return: retPct(dv, dc), overseas_return: retPct(ov, oc), domestic_value: dv, domestic_cost: dc, overseas_value: ov, overseas_cost: oc };
          if (ov > 0 && !(chartFx > 0)) return pt; // 환율을 모르면 합산하지 않는다(달러를 원으로 잘못 더하지 않기 위해)
          const tv = dv + ov * chartFx, tc = dc + oc * chartFx;
          pt.total_value = tv; pt.total_return = retPct(tv, tc);
          return pt;
        };
        const barPx = (h, date) => { const s = series.get(Number(h.asset_id)); for (let i = s.length - 1; i >= 0; i--) if (s[i].date <= date) return s[i].close; return null; };
        let points = [...dts].sort().map(date => pointAt(date, barPx));
        { // 마지막 점은 홈 전체(총자산·카드)가 쓰는 현재가(대시보드 가격)로 맞춘다. 일봉 마지막 값과 현재가가 달라 카드 금액·수익률이 어긋나던 문제를 막는다.
          const t0 = new Date(), todayKey = t0.getFullYear() + '-' + String(t0.getMonth() + 1).padStart(2, '0') + '-' + String(t0.getDate()).padStart(2, '0');
          const curPx = h => { const a = assets.byId.get(Number(h.asset_id)); const v = a ? num(a.price) : 0; return v > 0 ? v : barPx(h, todayKey); };
          if (hh.length && points.length) {
            const cur = pointAt(todayKey, curPx);
            if (cur.total_value != null) { if (points[points.length - 1].date >= todayKey) points[points.length - 1] = cur; else points.push(cur); }
          }
        }
        const portfolioAccountIds = accounts.filter(a => a.portfolio_id === p.id).map(a => a.id);
        const recordedDates = savedHistory.filter(h => portfolioAccountIds.includes(h.account_id)).map(h => String(h.log_date || '')).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
        if (!points.length && p.kind === 'simple') { // 간단 포트폴리오: 종목이 없으므로 입력한 투자금액을 평평한 선으로 표시
          const cashSum = (await getAll('pf_accounts')).filter(x => x.portfolio_id === p.id).reduce((n, x) => n + num(x.cash_krw), 0);
          if (cashSum > 0) { const t = new Date(), d0 = String(p.created_at || '').slice(0, 10) || fromStr, td = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); [d0 < td ? d0 : fromStr, td].forEach(date => points.push({ date, domestic_return: 0, overseas_return: 0, domestic_value: cashSum, domestic_cost: cashSum, overseas_value: 0, overseas_cost: 0, total_return: 0, total_value: cashSum })); }
        }
        const startDate = recordedDates[0] || String(p.created_at || '').slice(0, 10);
        // 시작일을 0%로 맞추는 일은 홈 화면(home.html)이 모든 선에 같은 방식으로 한다(한 점만 0 으로 바꾸면 시작점이 튀었다).
        out.push({ id: p.id, name: p.name, color: p.color, start_date: startDate, points });
      }
      return { days, series: out };
    }

    // ----- 포트폴리오 묶음 -----
    if (path === 'portfolios' && method === 'GET') {
      const unassigned = (await getAll('pf_accounts')).filter(a => a.portfolio_id == null).length;
      return { portfolios: await portfolioViews(), max: MAX_PORTFOLIOS, unassigned_accounts: unassigned };
    }
    if (path === 'portfolios' && method === 'POST') {
      const pb = await body(); const name = cleanName(pb.name, 30); if (!name) fail(400, '포트폴리오 이름을 30자 이내로 입력해 주세요.');
      return { ok: true, id: await createPortfolio(name, pb.kind) };
    }
    if (path === 'portfolio_accounts/unassigned' && method === 'GET') return (await accountViews(0)).filter(a => a.portfolio_id == null);
    if ((m = path.match(/^portfolios\/(\d+)$/))) {
      const id = Number(m[1]); const p = await getOne('pf_portfolios', id); if (!p) fail(404, 'not found');
      if (method === 'PUT') {
        const b = await body();
        if (b.name != null) {
          const name = cleanName(b.name, 30); if (!name) fail(400, '포트폴리오 이름을 30자 이내로 입력해 주세요.');
          if ((await getAll('pf_portfolios')).some(x => x.id !== id && x.name === name)) fail(409, '같은 이름의 포트폴리오가 이미 있습니다.');
          p.name = name;
        }
        if (b.active != null) p.active = num(b.active) ? 1 : 0;
        if (b.kind != null) p.kind = b.kind === 'simple' ? 'simple' : 'pro';
        if (b.is_real != null) { // 실제투자 포트폴리오는 사용자당 1개만: 하나를 켜면 나머지는 자동으로 끈다
          const on = num(b.is_real) ? 1 : 0;
          if (on) for (const x of await getAll('pf_portfolios')) if (x.id !== id && num(x.is_real)) { x.is_real = 0; await putRow('pf_portfolios', x); }
          p.is_real = on;
        }
        await putRow('pf_portfolios', p); return { ok: true };
      }
      if (method === 'DELETE') {
        for (const a of await getAll('pf_accounts')) if (a.portfolio_id === id) { a.portfolio_id = null; await putRow('pf_accounts', a); }
        await delRow('pf_portfolios', id); return { ok: true };
      }
    }
    if ((m = path.match(/^portfolios\/(\d+)\/accounts$/))) {
      const id = Number(m[1]); if (!(await getOne('pf_portfolios', id))) fail(404, 'not found');
      if (method === 'GET') return accountViews(id);
      if (method === 'POST') {
        const b = await body();
        if (num(b.account_id) > 0) { const acc = await ownAccount(num(b.account_id)); acc.portfolio_id = id; await putRow('pf_accounts', acc); return { ok: true }; }
        const name = cleanName(b.name, 40); if (!name) fail(400, '계좌 이름을 40자 이내로 입력해 주세요.');
        const type = b.account_type || '일반'; if (!ACCOUNT_TYPES.includes(type)) fail(400, '계좌 유형은 종합, 개인연금, 퇴직연금, ISA, 일반 중 하나입니다.');
        return { ok: true, id: await createAccount(name, type, 0, id) };
      }
    }
    if ((m = path.match(/^portfolios\/(\d+)\/accounts\/(\d+)$/)) && method === 'DELETE') {
      const pid = Number(m[1]); const acc = await ownAccount(Number(m[2]));
      if (!(await getOne('pf_portfolios', pid))) fail(404, 'not found');
      if (acc.portfolio_id === pid) { acc.portfolio_id = null; await putRow('pf_accounts', acc); }
      return { ok: true };
    }
    if ((m = path.match(/^portfolios\/(\d+)\/holdings$/)) && method === 'GET') {
      const pid = Number(m[1]); if (!(await getOne('pf_portfolios', pid))) fail(404, 'not found');
      const accounts = (await getAll('pf_accounts')).filter(a => a.portfolio_id === pid).sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id);
      const out = [];
      for (const acc of accounts) {
        for (const h of (await getAll('pf_holdings')).filter(x => x.account_id === acc.id).sort((a, b) => a.id - b.id)) {
          const a = await assetInfo(h.asset_id); if (!a) continue;
          out.push({ id: h.id, account_id: acc.id, account_name: acc.name, asset_id: h.asset_id, ticker: a.ticker, name: a.name, market: a.market, currency: a.currency,
            buy_price: num(h.buy_price), quantity: num(h.quantity), current_price: a.price, value: a.price * num(h.quantity), return: retPct(a.price, num(h.buy_price)), memo: h.memo || '' });
        }
      }
      return out;
    }

    // ----- 템플릿 -----
    // 공개 목록 = 서버에 올라온 전체 공개 템플릿(누구나) + 이 브라우저에서 만든 템플릿. 내 목록(scope=mine)은 이 브라우저 것만.
    // 서버 템플릿 번호는 이 브라우저 번호와 겹치지 않게 앞에 s 를 붙인다(예: s12).
    if (path === 'pf_templates' && method === 'GET') {
      const mine = query.get('scope') === 'mine';
      const local = (await getAll('pf_templates')).filter(t => mine || t.visibility === 'PUBLIC').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id).map(t => ({
        id: t.id, title: t.title, description: t.description, visibility: t.visibility, author: 'Local', mine: true,
        created_at: String(t.created_at).slice(0, 10), accounts: t.accounts.map(a => ({ name: a.name, account_type: a.account_type, amount_krw: a.amount_krw, holdings: (a.holdings || []).map(h => ({ asset_id: Number(h.asset_id), weight_pct: 0, _v: num(h.quantity) * num(h.buy_price) })) })), total_krw: t.accounts.reduce((n, a) => n + num(a.amount_krw), 0),
        breakdown: t.accounts.every(a => a.has_breakdown) ? t.accounts.reduce((b, a) => ({ deposit_krw: b.deposit_krw + num(a.cash_krw), deposit_usd: b.deposit_usd + num(a.cash_usd), domestic_stock_krw: b.domestic_stock_krw + num(a.domestic_krw) - num(a.domestic_etf_krw), domestic_etf_krw: b.domestic_etf_krw + num(a.domestic_etf_krw), overseas_stock_usd: b.overseas_stock_usd + num(a.overseas_usd) }), { deposit_krw: 0, deposit_usd: 0, domestic_stock_krw: 0, domestic_etf_krw: 0, overseas_stock_usd: 0 }) : null
      }));
      // 종목은 템플릿 안의 비중(%)만 내보낸다(수량·평단가는 화면용 응답에 넣지 않는다).
      {
        const byId = (await loadAssets()).byId, fxv = (await localUsdKrw().catch(() => 0)) || 0;
        local.forEach(t => {
          t.accounts.forEach(a => a.holdings.forEach(h => { const as = byId.get(h.asset_id); h._v = h._v * (as && String(as.currency).toUpperCase() === 'USD' ? fxv : 1); }));
          const sum = t.accounts.reduce((n, a) => n + a.holdings.reduce((m, h) => m + h._v, 0), 0);
          t.accounts.forEach(a => a.holdings.forEach(h => { h.weight_pct = sum > 0 ? Math.round(h._v / sum * 10000) / 100 : 0; delete h._v; }));
        });
      }
      if (mine) return local;
      const server = await serverPublicTemplates();
      return server.concat(local).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    }
    if (path === 'pf_templates' && method === 'POST') {
      const b = await body(); const title = cleanName(b.title, 40); if (!title) fail(400, '템플릿 이름을 40자 이내로 입력해 주세요.');
      const desc = String(b.description || '').trim(); if ([...desc].length > 200) fail(400, '설명은 200자 이내로 입력해 주세요.');
      const vis = b.visibility || 'PUBLIC'; if (!['PUBLIC', 'LINK', 'PRIVATE'].includes(vis)) fail(400, '공개 범위가 올바르지 않습니다.');
      if (!(await getOne('pf_portfolios', num(b.portfolio_id)))) fail(404, 'not found');
      const accounts = await accountViews(num(b.portfolio_id));
      if (!accounts.length) fail(400, '계좌가 없는 포트폴리오는 템플릿으로 내보낼 수 없습니다.');
      // 계좌별 총액(원화)만 저장한다. 달러 금액은 서버 환율로 환산한다(이 브라우저에는 환율이 없다).
      let fx = 0;
      if (accounts.some(a => num(a.overseas_value) + num(a.cash_usd) > 0)) {
        try { fx = await localUsdKrw(); } catch (_) { fx = 0; }
        if (!(fx > 0)) fail(503, '환율 정보를 가져오지 못해 해외 자산이 있는 포트폴리오는 템플릿으로 내보낼 수 없습니다.');
      }
      // 템플릿은 계좌정보와 종목정보를 전부 보관한다. 화면에는 합계와 비율만 보여 준다(아래 GET 에서 종목·세부는 빼고 돌려줌).
      const allHold = await getAll('pf_holdings');
      const id = await addRow('pf_templates', { title, description: desc, visibility: vis, created_at: new Date().toISOString(),
        accounts: accounts.map(a => ({ name: a.name, account_type: a.account_type, amount_krw: a.domestic_value + a.cash_krw + (num(a.overseas_value) + num(a.cash_usd)) * fx,
          cash_krw: num(a.cash_krw), cash_usd: num(a.cash_usd), domestic_krw: num(a.domestic_value), domestic_etf_krw: num(a.domestic_etf_value), overseas_usd: num(a.overseas_value), has_breakdown: true,
          holdings: allHold.filter(h => h.account_id === a.id).map(h => ({ asset_id: Number(h.asset_id), buy_price: num(h.buy_price), quantity: num(h.quantity), memo: h.memo || '' })) })) });
      return { ok: true, id };
    }
    if ((m = path.match(/^pf_templates\/(\d+)$/)) && method === 'DELETE') {
      const id = Number(m[1]); if (!(await getOne('pf_templates', id))) fail(404, 'not found');
      await delRow('pf_templates', id); return { ok: true };
    }
    if ((m = path.match(/^pf_templates\/(s?\d+)\/import$/)) && method === 'POST') {
      const tpl = m[1][0] === 's' ? (await serverPublicTemplates()).find(t => t.id === m[1]) : await getOne('pf_templates', Number(m[1])); if (!tpl) fail(404, 'not found');
      const b = await body(); const targetPid = num(b.portfolio_id); const name = targetPid > 0 ? '' : cleanName(b.name, 30);
      if (targetPid > 0) { if (!(await getOne('pf_portfolios', targetPid))) fail(404, 'not found'); } else if (!name) fail(400, '새 포트폴리오 이름을 30자 이내로 입력해 주세요.');
      const amounts = tpl.accounts.map(a => num(a.amount_krw));
      const changed = new Set();
      for (const o of b.accounts || []) {
        if (o.index < 0 || o.index >= amounts.length || num(o.amount_krw) < 0 || num(o.amount_krw) > 1e13) fail(400, '계좌 금액이 올바르지 않습니다.');
        if (Math.round(num(o.amount_krw)) !== Math.round(amounts[o.index])) changed.add(o.index);
        amounts[o.index] = num(o.amount_krw);
      }
      // 서버 공개 템플릿은 계좌·종목 전체를 서버에서 받아 온다(로그인 가져오기와 같은 결과). 화면에는 보여 주지 않는다.
      let fullAcc = null;
      if (m[1][0] === 's') {
        try { const fr = await realFetch('/api/v1/public/pf_templates/' + m[1].slice(1) + '/full', { credentials: 'same-origin' }); if (fr.ok) fullAcc = (await fr.json()).accounts; } catch (_) { fullAcc = null; }
      }
      const pid = targetPid > 0 ? targetPid : await createPortfolio(name);
      for (let i = 0; i < tpl.accounts.length; i++) {
        const ta = fullAcc && fullAcc[i] ? Object.assign({}, tpl.accounts[i], fullAcc[i]) : tpl.accounts[i];
        // 금액을 바꾸지 않은 계좌는 예수금과 종목을 그대로 만든다. 금액을 바꾼 계좌는 그 금액을 원화 예수금으로 넣는다.
        if (ta.has_breakdown && !changed.has(i)) {
          const aid = await createAccount(ta.name, ta.account_type, num(ta.cash_krw), pid);
          const acc = await getOne('pf_accounts', aid); acc.cash_usd = num(ta.cash_usd); await putRow('pf_accounts', acc);
          for (const h of ta.holdings || []) await addRow('pf_holdings', { account_id: aid, asset_id: Number(h.asset_id), buy_price: num(h.buy_price), quantity: num(h.quantity), memo: h.memo || '' });
          await snapshot(aid);
        } else await createAccount(ta.name, ta.account_type, amounts[i], pid);
      }
      return { ok: true, portfolio_id: pid };
    }

    // ----- 포트폴리오 세금·건보료 (브라우저 WASM 엔진으로 계산) -----
    if (path === 'pf_tax/summary') { // 홈이 같은 계산을 동시에 두 번 요청하므로, 진행 중인 계산은 함께 쓴다
      const key = query.toString();
      if (!ptSummaryPending.has(key)) { const pr = ptSummary(query); ptSummaryPending.set(key, pr); const done = () => { if (ptSummaryPending.get(key) === pr) ptSummaryPending.delete(key); }; pr.then(done, done); }
      return ptSummaryPending.get(key);
    }
    if (path === 'pf_tax/series') return { scope: query.get('scope') || 'pf', id: 0, points: [] };

    return undefined;
  }

  // 대시보드(/api/v1/portfolio/*)는 같은 포트폴리오 데이터로 만든다.
  async function overview() {
    const [accounts, holdings, assets] = await Promise.all([getAll('pf_accounts'), getAll('pf_holdings'), loadAssets()]);
    const totals = await totalsByAccount(); const sold = await getAll('pf_sold');
    let domValue = 0, domCost = 0, ovsValue = 0, ovsCost = 0, cashKRW = 0, cashUSD = 0;
    totals.forEach(t => { domValue += t.DomValue; domCost += t.DomCost; ovsValue += t.OvsValue; ovsCost += t.OvsCost; });
    accounts.forEach(a => { cashKRW += num(a.cash_krw); cashUSD += num(a.cash_usd); });
    // 홈 기준: 비활성 계좌는 제외하고, 계좌가 속한 포트폴리오(pf_id·pf_name)를 알려 실제투자 포트폴리오만 걸러낼 수 있게 한다.
    const pfById = new Map((await getAll('pf_portfolios')).map(p => [p.id, p]));
    const activeAcc = accounts.filter(a => a.active == null || num(a.active) === 1);
    const activeIds = new Set(activeAcc.map(a => a.id));
    const hold = holdings.filter(h => activeIds.has(h.account_id)).map(h => { const a = assets.byId.get(Number(h.asset_id)); return a ? { id: h.id, account_id: h.account_id, asset_id: Number(h.asset_id), buy_price: num(h.buy_price), quantity: num(h.quantity), name: a.name, asset_type: a.asset_type, currency: a.currency, domestic: a.market === 'KRX', market_value: num(a.price) * num(h.quantity) } : null; }).filter(Boolean);
    return {
      accounts: activeAcc.map(a => { const pf = pfById.get(a.portfolio_id); return { id: a.id, name: a.name, active: 1, pf_id: a.portfolio_id == null ? null : a.portfolio_id, pf_name: pf ? pf.name : '', cash_krw: num(a.cash_krw), cash_usd: num(a.cash_usd) }; }), holdings: hold,
      summary: { total_krw: domValue + cashKRW, total_usd: ovsValue + cashUSD, domestic_profit: domValue - domCost + sold.filter(s => s.currency === 'KRW').reduce((n, s) => n + num(s.profit_amount), 0), overseas_profit: ovsValue - ovsCost + sold.filter(s => s.currency === 'USD').reduce((n, s) => n + num(s.profit_amount), 0) },
      templates: [], latest_analysis: null, annual_income_krw: 0, annual_income_usd: 0, income_year: new Date().getFullYear(),
      usd_krw_rate: null, total_value_krw_with_fx: null, total_profit_krw_with_fx: null, total_return_pct: null, source: 'local'
    };
  }
  async function history(days) {
    const from = new Date(); from.setDate(from.getDate() - (Number(days) || 365));
    const fromStr = from.getFullYear() + '-' + String(from.getMonth() + 1).padStart(2, '0') + '-' + String(from.getDate()).padStart(2, '0');
    return (await getAll('pf_history')).filter(r => r.log_date >= fromStr).sort((a, b) => a.log_date.localeCompare(b.log_date)).map(r => ({
      date: r.log_date, domestic_value: num(r.domestic_value), overseas_value: num(r.overseas_value), cash_krw: num(r.cash_krw), cash_usd: num(r.cash_usd),
      principal_krw: num(r.principal_krw), principal_usd: num(r.principal_usd), usd_krw_rate: null
    }));
  }

  async function handleV1(path, method, query, input, init) {
    const seg = path.split('/').filter(Boolean); const head = seg[0];
    if (path === 'auth/me') return { id: 0, email: 'Local 모드', display_name: 'Local', mode: 'local' };
    if (path === 'auth/logout') return { ok: true };
    if (V1_STORES.includes(head) && seg.length === 1) {
      if (method === 'GET') return getAll(head);
      if (method === 'POST') { const row = Object.assign({}, await readBody(input, init), { created_at: new Date().toISOString() }); row.id = await addRow(head, row); return row; }
    }
    if (V1_STORES.includes(head) && seg.length === 2 && method === 'PATCH') {
      const id = Number(seg[1]); const cur = await getOne(head, id); if (!cur) fail(404, '대상을 찾지 못했습니다.');
      const row = Object.assign({}, cur, await readBody(input, init), { id, updated_at: new Date().toISOString() }); await putRow(head, row); return row;
    }
    if (head === 'accounts' && seg[2] === 'cash-transactions' && method === 'GET') return [];
    if (path === 'portfolio/overview') return overview();
    if (path === 'portfolio/history') return history(query.get('days'));
    if (path === 'portfolio/sales' || path === 'portfolio/templates' || path === 'portfolio/my-templates') return [];
    return undefined;
  }

  function isPublic(pathname, method) {
    if (pathname.startsWith('/api/v1/public/')) return true;
    if (method === 'GET' && (pathname === '/api/v1/assets' || pathname === '/api/v1/assets/dashboard')) return true;
    return false;
  }

  window.fetch = function (input, init) {
    let url;
    try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (_) { return realFetch(input, init); }
    const method = String((init && init.method) || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const p = url.pathname;
    let kind = '';
    if (url.origin === location.origin) {
      if (p.startsWith('/api/v1/') && !isPublic(p, method)) kind = 'v1';
      else if (/^\/api\/(accounts|holdings|portfolios|portfolio|portfolio_accounts|pf_assets|pf_templates|pf_tax|tickers_all|sold|accounts_overview)(\/|$)/.test(p)) kind = 'pf';
    }
    if (!kind) return realFetch(input, init);
    const rel = p.slice(kind === 'v1' ? '/api/v1/'.length : '/api/'.length);
    return (kind === 'v1' ? handleV1 : handlePF)(rel, method, url.searchParams, input, init).then(
      result => (result === undefined ? reply(501, { error: 'Local 모드에서 아직 지원하지 않는 기능입니다. (' + method + ' ' + p + ')' }) : reply(200, result)),
      error => (error instanceof HttpError ? reply(error.status, { error: error.message }) : reply(500, { error: String(error && error.message || error) }))
    );
  };
  window.IFOnlyILocalAPI = { mode: 'local', dbName: DB_NAME };
})();
