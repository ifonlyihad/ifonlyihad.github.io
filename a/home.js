/*
 * 홈 화면 전용 스크립트.
 *  1) window.IFOnlyIProfile : 홈에서 고른 조건을 하나의 상태 객체로 관리·저장하는 어댑터 (내 정보 화면과 공유 예정)
 *  2) 계산 결과(추정치)     : 기존 Go 계산엔진(WASM, ifoCalculate)을 호출만 한다.
 *                             - 은퇴 인출 계산(소진 기간·세후 월 가용), 항목 기반 계산(투자상품별 세금, 건강보험 유형별 건보료)
 *                             세금·건보료 계산식을 이 파일에서 직접 만들지 않는다. 엔진 파일은 수정하지 않는다.
 *  3) 바로가기              : 선택 조건을 쿼리 + sessionStorage 로 넘긴다
 *  4) 공개 템플릿 미리보기  : GET /api/v1/public/taxcalc/templates 상위 3개
 */
(function () {
  'use strict';

  var STORE_KEY = 'ifonlyi.profile.v1';
  var HANDOFF_KEY = 'ifonlyi.homeHandoff.v1';

  // ---------- 선택지 -> 값 ----------
  var AGE_ESTIMATE = { '40대 후반': 48, '50대 초반': 52, '50대 후반': 58, '60대 초반': 62, '60대 중반 이상': 66 };
  var STATUS = ['직장인', '자영업', '은퇴'];
  var INSURANCE_CODE = { '직장가입자': 'employee', '지역가입자': 'regional', '피부양자': 'dependent', '잘 모르겠음': 'none' };
  var WEALTH_VALUE = { '1억': 100000000, '2억': 200000000, '3억': 300000000, '5억': 500000000, '5억 이상': 500000000 };
  var EXPENSE_VALUE = { '100만': 1000000, '200만': 2000000, '300만': 3000000, '500만': 5000000, '500만 이상': 5000000 };
  var INCOME_VALUE = { '200만': 2000000, '300만': 3000000, '500만': 5000000, '700만': 7000000 };
  var PROPERTY_VALUE = { '1억': 100000000, '3억': 300000000, '5억': 500000000, '10억': 1000000000 };
  // "이상" 선택지는 계산에 쓸 값이 필요하므로 가정값을 쓰고 화면에 표시한다.
  var WEALTH_OPEN = { '5억 이상': 700000000 };
  var EXPENSE_OPEN = { '500만 이상': 7000000 };
  // 주요 자산: 계좌 유형, 가정 수익률(%), 항목 기반 계산용 분류·가격수익률·분배수익률(%)
  var ASSET_MODEL = {
    '예금·적금': { code: 'deposit', type: 'general', rate: 3, cat: 'bank_interest', price: 0, dist: 3 },
    '국내 주식·ETF': { code: 'kr_etf', type: 'general', rate: 10, cat: 'kr_equity_etf_gain', price: 5, dist: 5 },
    '해외 주식·ETF': { code: 'us_etf', type: 'general', rate: 10, cat: 'us_etf_gain', price: 5, dist: 5, fx: 0.15 },
    '국내상장 미국 ETF': { code: 'kr_us_etf', type: 'general', rate: 10, cat: 'kr_other_etf_gain', price: 5, dist: 5 },
    '연금': { code: 'pension', type: 'pension', rate: 4 }
  };
  var ASSET_LABELS = Object.keys(ASSET_MODEL);
  var HEALTH_ORDER = [['employee', '직장가입자'], ['regional', '지역가입자'], ['dependent', '피부양자']];
  var DESTINATIONS = { whatif: '/local/retire', etf: '/calculator', tax: '/local/hidden', scenario: '/local/workspace' };
  var SINGLE = { age: AGE_ESTIMATE, status: null, health: INSURANCE_CODE, wealth: WEALTH_VALUE, expense: EXPENSE_VALUE, income: INCOME_VALUE, property: PROPERTY_VALUE };
  var START_AGE = 60, HORIZON = 40, GAIN_RATIO = 0.3;

  function emptyState() {
    return { age: '', status: '', health: '', assets: [], wealth: '', expense: '', income: '', property: '' };
  }
  function allowed(key, v) {
    if (typeof v !== 'string') return false;
    if (key === 'status') return STATUS.indexOf(v) >= 0;
    return Object.prototype.hasOwnProperty.call(SINGLE[key], v);
  }

  // ---------- 저장소(localStorage) : 사용할 수 없어도 화면은 동작한다 ----------
  function readStore(key, storage) {
    try { var raw = (storage || window.localStorage).getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeStore(key, value, storage) {
    try { (storage || window.localStorage).setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 불가 환경은 무시 */ }
  }
  function sanitize(src) {
    var out = emptyState();
    if (!src || typeof src !== 'object') return out;
    Object.keys(SINGLE).forEach(function (k) { if (allowed(k, src[k])) out[k] = src[k]; });
    var as = Array.isArray(src.assets) ? src.assets : (typeof src.assets === 'string' ? [src.assets] : []);
    out.assets = ASSET_LABELS.filter(function (l) { return as.indexOf(l) >= 0; });
    if (out.status === '직장인') out.health = '직장가입자'; // 직장인은 직장 건강보험만 선택된다
    if ((out.status === '자영업' || out.status === '은퇴') && out.health === '직장가입자') out.health = ''; // 자영업·은퇴는 직장가입자 선택 불가
    return out;
  }

  // ---------- 프로필 어댑터 ----------
  var state = sanitize(readStore(STORE_KEY));
  var listeners = [];

  function copy() { return sanitize(state); }
  function notify() { var snap = copy(); listeners.forEach(function (fn) { try { fn(snap); } catch (e) { /* 구독자 오류 격리 */ } }); }

  function derive(p) {
    p = p || state;
    return {
      estimated: true,
      ageEstimate: AGE_ESTIMATE[p.age] || null,
      insuranceCode: INSURANCE_CODE[p.health] || null,
      asset: WEALTH_VALUE[p.wealth] || null, assetOpen: !!WEALTH_OPEN[p.wealth],
      cost: EXPENSE_VALUE[p.expense] || null, costOpen: !!EXPENSE_OPEN[p.expense],
      income: INCOME_VALUE[p.income] || null,
      property: PROPERTY_VALUE[p.property] || null,
      assets: p.assets.map(function (l) { return ASSET_MODEL[l].code; })
    };
  }

  function toQuery(p) {
    var d = derive(p), q = new URLSearchParams();
    if (d.ageEstimate !== null) q.set('age', String(d.ageEstimate));
    if (d.insuranceCode) q.set('ins', d.insuranceCode);
    if (d.asset !== null) { q.set('asset', String(d.asset)); if (d.assetOpen) q.set('asset_open', '1'); }
    if (d.cost !== null) { q.set('cost', String(d.cost)); if (d.costOpen) q.set('cost_open', '1'); }
    if (d.income !== null) q.set('income', String(d.income));
    if (d.property !== null) q.set('property', String(d.property));
    if (d.assets.length) q.set('assets', d.assets.join(','));
    if (q.toString()) { q.set('est', '1'); q.set('src', 'home'); }
    return q.toString();
  }

  var IFOnlyIProfile = {
    get: copy,
    set: function (patch) {
      state = sanitize(Object.assign({}, state, patch || {}));
      writeStore(STORE_KEY, state);
      notify();
      return copy();
    },
    reset: function () { return IFOnlyIProfile.set(emptyState()); },
    subscribe: function (fn) { if (typeof fn === 'function') listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    derive: function () { return derive(state); },
    toQuery: function () { return toQuery(state); },
    storageKey: STORE_KEY
  };
  window.IFOnlyIProfile = IFOnlyIProfile;

  // ---------- 공통 도우미 ----------
  function $(id) { return document.getElementById(id); }
  function say(msg) { if (typeof window.toast === 'function') window.toast(msg); }
  function groups() { return Array.prototype.slice.call(document.querySelectorAll('#page-home [data-choice]')); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function won(n) {
    if (n >= 100000000) return (n / 100000000).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '억 원';
    return (n / 10000).toLocaleString('ko-KR') + '만 원';
  }
  function man(n) { var v = Math.round(n / 10000); return (Object.is(v, -0) ? 0 : v).toLocaleString('ko-KR') + '만 원'; }
  function withPct(v, income) { var t = man(v); return (v > 0 && income > 0) ? t + ' (' + (Math.round(v / income * 1000) / 10) + '%)' : t; }
  function signedMan(n) { var v = Math.round(n / 10000); return (v > 0 ? '+' : '') + v.toLocaleString('ko-KR') + '만 원'; }

  // ---------- 계산엔진(WASM) 로딩: 기존 /local-assets 파일을 읽기만 한다 ----------
  var enginePromise = null, rules = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = resolve;
      s.onerror = function () { reject(new Error('계산엔진 실행 파일을 불러오지 못했습니다.')); };
      document.head.appendChild(s);
    });
  }
  function validBundle(b) {
    if (!b || !b.values || typeof b.values !== 'object' || !Object.keys(b.values).length) return false;
    if (!b.tax_rule_version || !b.health_rule_version) return false;
    return Object.keys(b.values).every(function (k) { return Number.isFinite(Number(b.values[k])); });
  }
  function initEngine() {
    if (enginePromise) return enginePromise;
    enginePromise = (async function () {
      if (!window.ifoCalculate) {
        if (!window.Go) await loadScript('/a/wasm_exec.js');
        var res = await fetch('/a/taxengine.wasm', { cache: 'no-cache' });
        if (!res.ok) throw new Error('계산엔진 파일을 불러오지 못했습니다.');
        var go = new window.Go();
        var inst = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject);
        go.run(inst.instance);
        for (var i = 0; i < 100 && !window.ifoCalculate; i++) await new Promise(function (r) { setTimeout(r, 25); });
        if (!window.ifoCalculate) throw new Error('계산엔진 초기화 시간이 초과되었습니다.');
      }
      var year = new Date().getFullYear();
      var rr = await fetch('/api/v1/public/taxcalc/rules?year=' + year, { credentials: 'same-origin', cache: 'no-store' });
      var data = await rr.json().catch(function () { return {}; });
      if (!rr.ok || !validBundle(data)) throw new Error(year + '년 계산 기준표를 불러오지 못했습니다. 기준표 없이는 숫자를 만들지 않습니다.');
      rules = { year: year, bundle: data };
      runCache = {};
    })();
    enginePromise.catch(function () { enginePromise = null; }); // 다음 시도 때 다시 불러온다
    return enginePromise;
  }

  var runCache = {};
  var rulesJson = '', rulesJsonFor = null;
  function execute(sc) {
    var key = JSON.stringify(sc);
    if (runCache[key]) return runCache[key];
    // 기준표(약 20KB)를 매 호출마다 JSON으로 다시 만들지 않고 한 번만 만들어 재사용한다(건강보험 탭 계산이 수천 번 호출됨).
    if (rulesJsonFor !== rules.bundle) { rulesJsonFor = rules.bundle; rulesJson = JSON.stringify({ values: rules.bundle.values, tax_rule_version: rules.bundle.tax_rule_version, health_rule_version: rules.bundle.health_rule_version }); }
    var out = JSON.parse(window.ifoCalculate('{"scenario":' + key + ',"rules":' + rulesJson + '}'));
    if (out.error) throw new Error(out.error + (out.missingRules ? ' (누락 기준: ' + out.missingRules.join(', ') + ')' : ''));
    runCache[key] = out;
    return out;
  }

  // 월소득: 직장가입자는 급여, 그 밖의 유형은 일반(기타 종합)소득으로 연 환산해 넣는다.
  function profileFor(type, c, age) {
    var annual = c.income * 12, employee = type === 'employee';
    return {
      taxYear: rules.year, mode: 'personal', age: age, healthType: type,
      annualWage: employee ? annual : 0, otherGlobalIncome: employee ? 0 : annual,
      publicPensionGross: 0, publicPensionTaxable: 0, basicDeductionCount: 1, pensionTaxChoice: 'low',
      propertyTaxBase: employee ? 0 : (c.property || 0), includePrivatePensionInHealth: c.hasPension, nationalPensionContinue: true
    };
  }

  // 항목 기반 계산: 선택한 상품 1개의 "1년 보유" 소득(연금은 필요 인출액 즉시 인출)
  function itemsFor(label, B, need) {
    var m = ASSET_MODEL[label];
    if (m.type === 'pension') {
      return [{ mode: 'personal', account: 'pension', category: 'pension_withdrawal', label: label, amount: Math.min(B, need), taxable: -1 }];
    }
    var it = { mode: 'personal', account: 'general', category: m.cat, label: label, amount: 0, taxable: -1, principal: B, investmentYears: 1, annualReturnRate: m.price, annualDistribution: B * m.dist / 100, distributionMode: 'cash' };
    if (m.fx) it.foreignTax = B * m.dist / 100 * m.fx;
    return [it];
  }
  function runItems(type, c, items) {
    var out = execute({ mode: 'personal', profile: profileFor(type, c, c.startAge), items: items });
    var pj = out.result && out.result.investmentProjection && out.result.investmentProjection[0];
    var h = out.health || {};
    var warnings = (out.result && out.result.warnings) || [];
    var inc = 0;
    if (pj) inc = Math.max(0, (pj.additionalTax || 0) - (pj.taxRows || []).reduce(function (a, x) { return a + (x.tax || 0); }, 0)); // 종합과세로 원천징수분 외에 추가되는 세금
    if (pj) return { inc: inc, tax: pj.totalEstimatedTax, health: pj.healthPremiumAnnual, np: pj.nationalPensionAnnual, note: pj.healthDependentCheck || '', warnings: warnings };
    return { inc: inc, tax: out.result.totalEstimatedTax, health: h.totalAnnual || 0, np: (h.nationalPensionRegionalAnnual || 0) + (h.nationalPensionEmployeeAnnual || 0), note: '', warnings: warnings };
  }

  // 은퇴 인출 계산: 연금 계좌를 먼저(즉시 인출), 그다음 일반 계좌. 엔진의 인출 계획을 호출한다.
  function runWithdrawal(type, c) {
    var accounts = [];
    if (c.pensionBal > 0) accounts.push({ type: 'pension', balance: c.pensionBal });
    if (c.generalBal > 0) accounts.push({ type: 'general', balance: c.generalBal });
    var sc = {
      mode: 'personal', profile: profileFor(type, c, c.age), items: [],
      withdrawal: { startAge: c.startAge, monthlyDraw: c.draw, annualReturnRate: c.rate, horizon: HORIZON, taxableGainRatio: GAIN_RATIO, healthTypeAfter: '', annualWageAfter: type === 'employee' ? c.income * 12 : 0, accounts: accounts }
    };
    var out = execute(sc);
    var w = out.result && out.result.withdrawalProjection;
    if (!w || !w.years || !w.years.length) throw new Error('엔진이 인출 계산 결과를 돌려주지 않았습니다.');
    var y = w.years[0];
    return { depleted: !!w.depleted, depAge: w.depletionAge, depYears: w.depletionYearIndex, net: w.firstYearMonthlyNet, tax: y.tax, health: y.healthPremium, np: y.nationalPension, warnings: w.warnings || [] };
  }

  // ---------- 화면 ----------
  function paintChips() {
    groups().forEach(function (g) {
      var key = g.getAttribute('data-choice'), val = state[key];
      Array.prototype.forEach.call(g.querySelectorAll('.chip'), function (b) {
        var on = Array.isArray(val) ? val.indexOf(b.textContent) >= 0 : val === b.textContent;
        b.classList.toggle('on', on);
        if (key === 'health') {
          var emp = b.textContent === '직장가입자';
          var lock = (state.status === '직장인' && !emp) || ((state.status === '자영업' || state.status === '은퇴') && emp);
          b.style.display = lock ? 'none' : '';
        }
      });
    });
    var pg = document.querySelector('#page-home [data-choice="property"]');
    if (pg && pg.closest('.field')) pg.closest('.field').style.display = state.health === '직장가입자' ? 'none' : '';
    alignSideFoot();
  }
  function alignSideFoot() {
    var sf = document.querySelector('.sidefoot'), ft = document.querySelector('.footer');
    if (!sf || !ft) return;
    sf.style.marginBottom = '0';
    var gap = window.innerHeight - ft.getBoundingClientRect().bottom;
    sf.style.marginBottom = gap > 0 ? gap + 'px' : '0';
  }

  var REQUIRED = [['age', '연령대'], ['health', '건강보험 유형'], ['assets', '주요 자산'], ['wealth', '금융자산 규모'], ['expense', '은퇴 후 월 생활비'], ['income', '월소득']];
  function missing() {
    return REQUIRED.filter(function (r) { var v = state[r[0]]; return Array.isArray(v) ? !v.length : !v; }).map(function (r) { return r[1]; });
  }

  function renderSummary() {
    var box = $('homeSummary');
    if (!box) return;
    box.textContent = '';
    var parts = [];
    [['age', ''], ['status', ''], ['health', ''], ['assets', ''], ['wealth', '금융자산 '], ['expense', '은퇴 후 생활비 '], ['income', '월소득 '], ['property', '재산 ']].forEach(function (k) {
      var v = state[k[0]];
      if (Array.isArray(v)) { if (v.length) parts.push(v.join('+')); } else if (v) parts.push(k[1] + v);
    });
  }

  function setHero(assetText, noteText) {
    if ($('homeAsset')) $('homeAsset').textContent = assetText;
    if ($('homeAssetNote')) $('homeAssetNote').textContent = noteText;
  }
  function setRows(cells, colspanText) {
    var tb = $('homeRows');
    if (!tb) return;
    tb.textContent = '';
    var tr = el('tr');
    if (colspanText) {
      var td = el('td', '', colspanText); td.colSpan = 5; td.style.textAlign = 'left'; td.style.fontWeight = '500'; tr.appendChild(td);
    } else {
      cells.forEach(function (t) { tr.appendChild(el('td', '', t)); });
    }
    tb.appendChild(tr);
  }

  function table(headers, rows, hiRow) {
    var wrap = el('div'); wrap.style.overflowX = 'auto';
    var t = el('table', 'table');
    var th = el('thead'), hr = el('tr');
    headers.forEach(function (h) { hr.appendChild(el('th', '', h)); });
    th.appendChild(hr); t.appendChild(th);
    var tb = el('tbody');
    rows.forEach(function (r, i) {
      var tr = el('tr');
      if (i === hiRow) tr.style.background = 'var(--blue2)';
      r.forEach(function (c) {
        tr.appendChild(el('td', '', c));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb); wrap.appendChild(t);
    return wrap;
  }
  function tipTable(tbl, lines) {
    var w = el('div', 'home-tipwrap'); w.appendChild(tbl);
    var b = el('div', 'home-tipbody'); w.appendChild(b);
    w.addTip = function (t) { b.appendChild(el('p', 'tiny', t)); };
    (lines || []).forEach(w.addTip);
    return w;
  }
  function setTip0(text) { var b = $('homeTip0'); if (b) { b.textContent = ''; b.appendChild(el('p', 'tiny', text)); } }

  function heading(text, sub) {
    var f = document.createDocumentFragment();
    var h = el('h3', '', text); h.style.margin = '18px 0 4px'; f.appendChild(h);
    return f;
  }
  function note(text) { var p = el('p', 'tiny', text); p.style.margin = '6px 0 0'; p.style.lineHeight = '1.6'; return p; }

  function compute() {
    var d = derive(state);
    var W = WEALTH_OPEN[state.wealth] || d.asset, E = EXPENSE_OPEN[state.expense] || d.cost;
    var inc = d.income, prop = d.property || 0;
    var n = state.assets.length, B = W / n;
    var draw = Math.max(0, E - inc), need = draw * 12;
    var headType = (d.insuranceCode && d.insuranceCode !== 'none') ? d.insuranceCode : 'regional';
    var hasPension = state.assets.indexOf('연금') >= 0;
    var generalCount = state.assets.filter(function (l) { return ASSET_MODEL[l].type === 'general'; }).length;
    var rate = state.assets.reduce(function (s, l) { return s + ASSET_MODEL[l].rate; }, 0) / n;
    var startAge = Math.max(START_AGE, d.ageEstimate);
    var c = { age: d.ageEstimate, startAge: startAge, income: inc, property: prop, hasPension: hasPension, draw: draw, rate: rate, pensionBal: hasPension ? B : 0, generalBal: B * generalCount };

    var wd = runWithdrawal(headType, c);
    var allItems = [];
    state.assets.forEach(function (l) { allItems = allItems.concat(itemsFor(l, B, need)); });
    var base = runItems(headType, c, []);
    var byProduct = state.assets.map(function (l) {
      var r = runItems(headType, c, itemsFor(l, B, need));
      return { name: l, r: r, dTax: r.tax - base.tax, dHealth: r.health - base.health };
    });
    var total = runItems(headType, c, allItems);
    var byHealth = HEALTH_ORDER.map(function (h) { return { code: h[0], name: h[1], r: runItems(h[0], c, allItems) }; });
    var warnings = [];
    [wd.warnings, total.warnings].forEach(function (list) { list.forEach(function (x) { if (warnings.indexOf(x) < 0) warnings.push(x); }); });
    return { W: W, E: E, inc: inc, prop: prop, B: B, n: n, draw: draw, headType: headType, startAge: startAge, rate: rate, c: c, wd: wd, base: base, byProduct: byProduct, total: total, byHealth: byHealth, warnings: warnings, d: d };
  }

  function lastText(r) {
    return r.depleted ? r.depYears + '년 (' + r.depAge + '세까지)' : HORIZON + '년 이상 유지';
  }

  function renderResult(r) {
    // 시안의 "계산 기준 금융자산" 카드와 월 생활비 표
    setHero(won(r.W), (WEALTH_OPEN[state.wealth] ? state.wealth + ' → ' + won(r.W) + '으로 가정' : '선택한 금융자산 기준') + (r.n > 1 ? ' · 선택한 ' + r.n + '개 상품에 균등 배분' : ''));
    var avail = r.inc + r.wd.net, gap = avail - r.E;
    setRows([man(r.E) + (EXPENSE_OPEN[state.expense] ? ' (가정)' : ''), man(r.E * 12), lastText(r.wd), man(avail), (gap >= 0 ? '여유 ' : '부족 ') + man(Math.abs(gap))]);

    var box = $('homeResult');
    box.textContent = '';
    var healthName = HEALTH_ORDER.filter(function (h) { return h[0] === r.headType; })[0][1];
    setTip0('※ ' + r.startAge + '세부터 은퇴 후 생활비에서 월소득(' + man(r.inc) + ')을 뺀 월 ' + man(r.draw) + '을 금융자산에서 인출하는 경우의 엔진 계산입니다. ' + healthName + (r.d.insuranceCode && r.d.insuranceCode !== 'none' ? '' : '(모름은 지역가입자로 계산)') + ' 기준이며, "세후 월 가용"은 월소득 + 인출액 − 세금·건강보험료·국민연금 보험료입니다.');

    box.appendChild(heading('투자상품에 따라 세금은 어떻게 달라질까요?'));
    var invSub = '선택한 상품의 연 세금·건보료입니다(월소득만 있을 때와의 차이). 금융자산은 선택한 상품에 균등 배분했습니다. ( ) 안은 연 이자·분배금 대비 비율이며, 금융소득이 연 2,000만 원을 넘으면 종합과세로 계산됩니다.';
    var fin = function (p) { return r.B * (ASSET_MODEL[p.name].dist || 0) / 100; };
    var incAll = r.byProduct.reduce(function (a, p) { return a + fin(p); }, 0);
    var dTotTax = r.total.tax - r.base.tax, dTotHealth = r.total.health - r.base.health;
    var isoTax = r.byProduct.reduce(function (a, p) { return a + p.dTax; }, 0);
    var rows = r.byProduct.map(function (p) {
      var f = fin(p);
      var tax = p.dTax, health = p.dHealth;
      if (r.n > 1) {
        if (incAll > 0) { tax = p.dTax + (dTotTax - isoTax) * f / incAll; health = dTotHealth * f / incAll; }
      }
      var row = [p.name, withPct(tax, f), withPct(health, f)];
      if (r.n > 1) row.splice(1, 0, won(r.B));
      return row;
    });
    if (r.n > 1) rows.push(['합계', won(r.W), withPct(dTotTax, incAll), withPct(dTotHealth, incAll)]);
    var invWrap = tipTable(table(r.n > 1 ? ['투자상품', '배분 금액', '연 세금', '연 건보료'] : ['투자상품', '연 세금', '연 건보료'], rows, r.n > 1 ? rows.length - 1 : -1), [invSub]);
    box.appendChild(invWrap);
    if (r.total.inc >= 5000) {
      var cp = el('p', 'muted', '금융소득 종합과세로 추가되는 세금: ' + man(r.total.inc)); cp.style.fontWeight = '750'; cp.style.margin = '6px 0 0';
      box.appendChild(cp);
    }
    r.byProduct.forEach(function (p) {
      var m = ASSET_MODEL[p.name];
      if (m.price > 0 && m.dist > 0) invWrap.addTip(p.name + ': 시세차익 연 ' + m.price + '% (' + man(r.B * m.price / 100) + ') + 분배금 연 ' + m.dist + '% (' + man(r.B * m.dist / 100) + ')');
    });
    invWrap.addTip('※ 예금·적금: 이자소득 원천징수 / 국내 주식·ETF: 매매차익 비과세, 분배금 과세 / 국내상장 미국 ETF: 매매차익·분배금 모두 배당소득 과세(금융소득 합산) / 해외 주식·ETF: 양도소득세(기본공제 후)와 분배금 외국납부세액 / 연금: 필요 인출액을 즉시 인출하는 연금소득세. 1년 보유 후 정리하는 경우입니다.');

    box.appendChild(heading('건강보험 유형에 따라 건보료는 어떻게 달라질까요?'));
    var hSub = '월소득·선택한 투자상품·재산을 모두 반영한 첫 해 금액입니다.';
    var hi = r.byHealth.map(function (h) { return h.code; }).indexOf(r.d.insuranceCode);
    var hWrap = tipTable(table(['건강보험 유형', '월 건보료', '연 건보료', '연 국민연금 보험료'], r.byHealth.map(function (h) {
      return [h.name, man(h.r.health / 12), man(h.r.health), man(h.r.np)];
    }), hi), [hSub]);
    box.appendChild(hWrap);
    r.byHealth.forEach(function (h) { if (h.r.note && h.code === 'dependent') hWrap.addTip('※ 피부양자: ' + h.r.note); });
    hWrap.addTip(r.prop ? '※ 지역가입자 건보료에는 선택한 재산(재산세 과세표준 ' + won(r.prop) + ')이 반영되었습니다.' : '※ 재산을 선택하지 않아 지역가입자 재산 보험료는 제외했습니다.');

    var det = el('details'); det.style.marginTop = '14px';
    var sm = el('summary', 'tiny', '계산 가정과 엔진 경고 보기'); sm.style.cursor = 'pointer';
    det.appendChild(sm);
    var ul = el('ul', 'tiny'); ul.style.lineHeight = '1.7';
    [
      '모든 숫자는 추정치입니다. 계산은 기존 계산엔진 결과이며, 기준표는 ' + rules.year + '년 ' + rules.bundle.tax_rule_version + ' / ' + rules.bundle.health_rule_version + '입니다.',
      '월소득은 직장가입자이면 급여로, 그 밖의 유형이면 일반(기타 종합)소득으로 ×12 해서 넣었습니다.',
      '인출은 ' + START_AGE + '세 시작(현재 나이가 더 많으면 현재 나이)이며, 현재 금융자산은 시작 전까지 수익률만큼 성장한다고 봅니다. 계산 기간 ' + HORIZON + '년.',
      '수익률 가정(평균 ' + (Math.round(r.rate * 10) / 10) + '%): 예금·적금 3%(이자), 국내 ETF 연 10%(시세차익 5% + 분배금 5%), 국내상장 미국 ETF 연 10%(시세차익 5% + 분배금 5%), 해외 ETF 연 10%(시세차익 5% + 분배금 5%), 연금 4%. 일반계좌 인출액 중 과세 수익 비율 30%. 연금은 먼저 인출하며 전액 과세 연금소득으로 봅니다.',
      '국민연금은 만 60~64세 임의계속가입을 가정해 계산하며, 만 65세부터는 0원입니다. 직장가입자는 재산을 반영하지 않습니다.',
      '"5억 이상"은 7억, "500만 이상"은 700만으로 가정했습니다. 국민연금 수령·기타 소득은 0원으로 가정했습니다.'
    ].forEach(function (t) { ul.appendChild(el('li', '', t)); });
    r.warnings.forEach(function (t) { ul.appendChild(el('li', '', '엔진 안내: ' + t)); });
    det.appendChild(ul);
    box.appendChild(det);
  }

  function renderMessage(text, retry) {
    var box = $('homeResult');
    if (!box) return;
    box.textContent = '';
    var c = el('div', 'callout home-empty', text);
    box.appendChild(c);
    if (retry) {
      var b = el('button', 'btn soft', '다시 시도'); b.type = 'button'; b.style.marginTop = '8px';
      b.addEventListener('click', function () { scheduleCompute(0); });
      box.appendChild(b);
    }
  }

  var seq = 0, timer = null;
  function scheduleCompute(delay) {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var my = ++seq;
      renderSummary();
      var miss = missing();
      if (miss.length) {
        setHero('-', '아래 항목을 선택하면 계산합니다.');
        setRows(null, '선택이 필요한 항목: ' + miss.join(', '));
        renderMessage('선택이 필요한 항목: ' + miss.join(', ') + ' (재산은 지역가입자 건보료에만 반영되며 선택하지 않아도 됩니다.)');
        return;
      }
      renderMessage('계산엔진으로 계산하는 중입니다…');
      initEngine().then(function () {
        if (my !== seq) return;
        renderResult(compute());
      }).catch(function (e) {
        if (my !== seq) return;
        setHero('-', '계산하지 못했습니다.');
        setRows(null, '계산하지 못했습니다.');
        renderMessage('계산하지 못했습니다: ' + (e && e.message ? e.message : '알 수 없는 오류') + ' 가짜 숫자는 표시하지 않습니다.', true);
      });
    }, delay === undefined ? 150 : delay);
  }

  // ---------- 바로가기 / 입력 ----------
  function goTo(key) {
    var dest = DESTINATIONS[key];
    if (!dest) return;
    var q = toQuery(state);
    if (q) {
      writeStore(HANDOFF_KEY, { dest: key, query: q, profile: copy(), at: Date.now() }, window.sessionStorage);
      dest += '?' + q;
    }
    window.location.href = dest;
  }

  function bindChoices() {
    groups().forEach(function (g) {
      g.onclick = null; // home.html 공통 칩 핸들러 대신 상태 객체를 거쳐 갱신한다
      g.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.chip') : null;
        if (!b || !g.contains(b)) return;
        var key = g.getAttribute('data-choice'), label = b.textContent;
        if (g.hasAttribute('data-multi')) {
          var list = state[key].slice(), i = list.indexOf(label);
          if (i >= 0) list.splice(i, 1); else list.push(label);
          var mp = {}; mp[key] = list; IFOnlyIProfile.set(mp);
        } else {
          var patch = {}; patch[key] = state[key] === label ? '' : label;
          IFOnlyIProfile.set(patch);
        }
      });
    });
  }

  // ---------- 템플릿 저장 · 불러오기 (로그인 여부와 무관하게 이 브라우저에 보관) ----------
  var TPL_KEY = 'ifonlyi.home.templates.v1';
  function tplList() { var l = readStore(TPL_KEY); return Array.isArray(l) ? l : []; }
  function tplSummary(p) {
    return ['age', 'status', 'health', 'income', 'wealth', 'expense', 'property'].map(function (k) { return p[k]; }).concat([(p.assets || []).join('·')]).filter(Boolean).join(' · ');
  }
  function tplMsg(text) { var m = $('homeTplMsg'); if (m) m.textContent = text; }
  function saveTemplate() {
    var p = copy();
    if (!tplSummary(p)) { tplMsg('저장할 선택 조건이 없습니다. 조건을 먼저 선택해 주세요.'); return; }
    var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = '홈 조건 ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    var list = tplList(); list.unshift({ id: String(d.getTime()), name: name, at: d.getTime(), profile: p });
    try { window.localStorage.setItem(TPL_KEY, JSON.stringify(list.slice(0, 30))); }
    catch (e) { tplMsg('이 브라우저에서는 저장할 수 없습니다. (저장 공간 사용 불가)'); return; }
    tplMsg('템플릿을 저장했습니다: ' + name);
    var box = $('homeTplList'); if (box && box.childNodes.length) renderTplList();
  }
  function renderTplList() {
    var box = $('homeTplList'); if (!box) return;
    box.textContent = '';
    var list = tplList();
    if (!list.length) { box.appendChild(el('p', 'tiny', '저장된 템플릿이 없습니다.')); return; }
    list.forEach(function (t) {
      var row = el('div', 'home-tpl');
      var info = el('div', '');
      info.appendChild(el('b', '', t.name));
      info.appendChild(el('p', 'tiny', tplSummary(t.profile || {})));
      var b = el('button', 'btn soft', '불러오기'); b.type = 'button';
      b.addEventListener('click', function () { IFOnlyIProfile.set(sanitize(t.profile)); tplMsg('불러왔습니다: ' + t.name); });
      row.appendChild(info); row.appendChild(b); box.appendChild(row);
    });
  }
  function toggleTplList() {
    var box = $('homeTplList'); if (!box) return;
    if (box.childNodes.length) { box.textContent = ''; return; }
    renderTplList();
  }

  function bindButtons() {
    var sv = $('homeSaveTpl'), ld = $('homeLoadTpl');
    if (sv) sv.addEventListener('click', saveTemplate);
    if (ld) ld.addEventListener('click', toggleTplList);
    var show = $('homeShowResult'), reset = $('homeReset');
    if (show) show.addEventListener('click', function () { scheduleCompute(0); say('선택한 조건으로 다시 계산합니다. (추정치)'); });
    if (reset) reset.addEventListener('click', function () { IFOnlyIProfile.reset(); say('선택한 조건을 모두 초기화했습니다.'); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-home-go]'), function (b) {
      b.addEventListener('click', function () { goTo(b.getAttribute('data-home-go')); });
    });
  }

  // ---------- 공개 템플릿 미리보기 ----------
  function noteBox(box, text) {
    box.textContent = '';
    box.appendChild(el('div', 'callout home-note', text));
  }
  function loadTemplates() {
    var box = $('homeScenarioCards');
    if (!box) return;
    noteBox(box, '공개 템플릿을 불러오는 중입니다.');
    fetch('/api/v1/public/taxcalc/templates', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (list) {
        if (!Array.isArray(list)) throw new Error('unexpected response');
        var top = list.slice(0, 3);
        if (!top.length) { noteBox(box, '아직 공개된 템플릿이 없습니다.'); return; }
        box.textContent = '';
        top.forEach(function (t) {
          var card = el('a', 'card tile'); card.href = '/local/scenarios?v=lib'; card.style.display = 'block'; card.style.cursor = 'pointer';
          card.appendChild(el('span', 'tag', '공개 템플릿'));
          card.appendChild(el('h3', '', String(t.name || '이름 없는 템플릿')));
          card.appendChild(el('p', '', String(t.description || '설명이 없습니다.')));
          var foot = el('div', 'tilefoot');
          foot.appendChild(el('span', '', t.created_at ? String(t.created_at).slice(0, 10) : '공개 템플릿'));
          foot.appendChild(el('span', 'linkbtn', '살펴보기 ↗'));
          card.appendChild(foot);
          box.appendChild(card);
        });
      })
      .catch(function () { noteBox(box, '공개 템플릿을 불러오지 못했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.'); });
  }


  // ---------- 은퇴 현금흐름 3세트 비교 (기존 Go WASM 계산엔진 재사용) ----------
  var retireSeq = 0, retireTimer = null;
  var RETIRE_PRICE_REALIZATION_2026 = 0.69; // 국토교통부 2026 공동주택 공시가격 현실화율(전국 평균)
  var RETIRE_SEARCH_STEP = 1000000, RETIRE_REFINE_STEP = 100000;
  var RETIRE_COLORS = { usable:'#b9d3c2', tax:'#ecd6a8', health:'#e4b8ab', np:'#b9c9de' };
  function retireEl(id) { return document.getElementById(id); }
  function retireWon(v) { return Math.round(Number(v)||0).toLocaleString('ko-KR') + '원'; }
  function retireMan(v) { var n=(Number(v)||0)/10000; return (n<0?'−':'')+Math.abs(n).toLocaleString('ko-KR',{maximumFractionDigits:1})+'만'; }
  function retireInputs() {
    return {
      deposit:Number(retireEl('retireDeposit').value), interest:Number(retireEl('retireInterest').value),
      publicMax:Number(retireEl('retirePublic').value), dividendMax:Number(retireEl('retireDividend').value),
      privateMax:Number(retireEl('retirePrivate').value), house:Number(retireEl('retireHouse').value),
      otherMax:Number(retireEl('retireOther').value)
    };
  }
  function retirePropertyBase(input) {
    if (!window.IfoScenario || typeof window.IfoScenario.propertyTaxBase !== 'function') throw new Error('기존 공시가격 과세표준 계산기를 불러오지 못했습니다.');
    var estimatedPublicPrice = Math.round(input.house * RETIRE_PRICE_REALIZATION_2026);
    var converted = window.IfoScenario.propertyTaxBase([{ kind:'house', name:'공동주택 평균 추정', publicPrice:estimatedPublicPrice, share:1, singleHome:false }], rules.bundle.values);
    if (converted.missing && converted.missing.length) throw new Error('주택 과세표준 기준표 누락: '+converted.missing.join(', '));
    return { base:converted.base, publicPrice:estimatedPublicPrice };
  }
  function retireScenario(amounts, input, propertyBase, interestMonthly) {
    var items=[];
    function add(account,category,label,monthly) {
      if (monthly>0) items.push({mode:'personal',account:account,category:category,label:label,amount:monthly*12,taxable:-1});
    }
    add('general','bank_interest','예금 이자',interestMonthly);
    add('general','kr_dividend','일반계좌 배당',amounts.dividend);
    add('pension','pension_withdrawal','개인연금·퇴직연금',amounts.private);
    add('general','other_global','기타소득',amounts.other);
    return { mode:'personal', profile:{
      taxYear:rules.year, mode:'personal', age:60, healthType:'regional',
      publicPensionGross:amounts.public*12, publicPensionTaxable:amounts.public*12,
      basicDeductionCount:1, pensionTaxChoice:'low', propertyTaxBase:propertyBase,
      includePrivatePensionInHealth:false, nationalPensionContinue:false
    }, items:items };
  }
  var retireEvalCache={};
  function retireEvaluate(amounts, input, propertyBase, interestMonthly) {
    var key=[amounts.public,amounts.dividend,amounts.private,amounts.other,interestMonthly].join('|')+'|'+input.deposit+'|'+input.interest+'|'+propertyBase;
    if (retireEvalCache[key]) return retireEvalCache[key];
    var out=execute(retireScenario(amounts,input,propertyBase,interestMonthly));
    var r=out.result||{}, h=out.health||{};
    var gross=interestMonthly+amounts.public+amounts.dividend+amounts.private+amounts.other;
    var tax=Number(r.totalEstimatedTax)||0, health=Number(h.totalAnnual)||0;
    var np=(Number(h.nationalPensionRegionalAnnual)||0)+(Number(h.nationalPensionEmployeeAnnual)||0);
    var net=gross-(tax+health+np)/12;
    var row={amounts:{public:amounts.public,dividend:amounts.dividend,private:amounts.private,interest:interestMonthly,other:amounts.other},gross:gross,tax:tax/12,health:health/12,np:np/12,net:net,taxAnnual:tax,healthAnnual:health};
    retireEvalCache[key]=row;
    return row;
  }
  function retireValues(max,step) {
    var a=[0]; for(var x=step;x<max;x+=step)a.push(x); if(max>0&&a[a.length-1]!==max)a.push(max); return a;
  }
  function retireBetter(candidate,best,kind,target) {
    if(!candidate||candidate.net<target-1||candidate.net>target+10000)return false;
    if(!best)return true;
    var a=kind==='tax'?candidate.taxAnnual:candidate.healthAnnual;
    var b=kind==='tax'?best.taxAnnual:best.healthAnnual;
    if(a<b-0.5)return true;
    if(Math.abs(a-b)<=0.5&&Math.abs(candidate.net-target)<Math.abs(best.net-target)-0.5)return true;
    return false;
  }
  async function retireYield(seq) { await new Promise(function(resolve){setTimeout(resolve,0);}); return seq===retireSeq; }
  async function retireOptimize(target,kind,coarse,input,propertyBase,interestMonthly,seq) {
    var seed=null;
    coarse.forEach(function(c){if(c&&c.net>=target&&( !seed || c.net<seed.net))seed=c;});
    if(!seed)return null;
    var best=null,current=Object.assign({},seed.amounts),maxima={public:input.publicMax,dividend:input.dividendMax,private:input.privateMax,other:input.otherMax};
    var keys=['public','dividend','private','other'];
    for(var pass=0;pass<2;pass++){
      for(var ki=0;ki<keys.length;ki++){
        var k=keys[ki],from=Math.max(0,current[k]-1000000),to=Math.min(maxima[k],current[k]+1000000),localBest=null;
        for(var v=from;v<=to+1;v+=10000){
          var candidateAmounts=Object.assign({},current);candidateAmounts[k]=Math.min(v,to);
          var candidate=retireEvaluate(candidateAmounts,input,propertyBase,interestMonthly);
          if(retireBetter(candidate,localBest,kind,target))localBest=candidate;
        }
        if(localBest){best=localBest;current=Object.assign({},localBest.amounts);}
        else {
          var nearest=null;
          for(var nv=from;nv<=to+1;nv+=10000){
            var nearAmounts=Object.assign({},current);nearAmounts[k]=Math.min(nv,to);
            var near=retireEvaluate(nearAmounts,input,propertyBase,interestMonthly);
            if(near.net>=target&&(!nearest||near.net<nearest.net))nearest=near;
          }
          if(nearest){best=nearest;current=Object.assign({},nearest.amounts);}
        }
        if(seq!==retireSeq)return null;
      }
      if(!(await retireYield(seq)))return null;
    }
    if(best&&best.net>=target-1&&best.net<=target+10000)return best;
    return null;
  }
  function retireChartParts(result) {
    return [
      {key:'usable',label:'실제 사용 가능 금액',value:Math.max(0,Number(result.net)||0),color:RETIRE_COLORS.usable},
      {key:'tax',label:'세금',value:Math.max(0,Number(result.tax)||0),color:RETIRE_COLORS.tax},
      {key:'health',label:'지역건강보험료',value:Math.max(0,Number(result.health)||0),color:RETIRE_COLORS.health},
      {key:'np',label:'국민연금 보험료',value:Math.max(0,Number(result.np)||0),color:RETIRE_COLORS.np}
    ].filter(function(x){return x.value>0.5;});
  }
  function retireChartDetail(result,target) {
    var parts=retireChartParts(result), lines=parts.map(function(x){
      var pct=result.gross>0?Math.abs(x.value)/result.gross*100:0;
      return x.label+'  '+(x.value<0?'−':'')+retireWon(Math.abs(x.value))+'  '+pct.toFixed(1)+'%';
    });
    lines.push('월 총수입  '+retireWon(result.gross));
    lines.push('월 실사용액  '+retireWon(result.net));
    lines.push('목표 실사용액  '+retireWon(target));
    lines.push('목표 차이  '+(result.net>=target?'+':'−')+retireWon(Math.abs(result.net-target)));
    return lines.join('\n');
  }
  function ifoLighten(hex,a){var n=parseInt(String(hex).slice(1),16);if(!isFinite(n))return hex;var c=[n>>16&255,n>>8&255,n&255].map(function(x){return Math.round(x*(1-a)+255*a);});return 'rgb('+c.join(',')+')';}
  var retireTvCharts={};
  function RetireStackSeries() {
    this._data={bars:[],barSpacing:20,visibleRange:null};
    this._rects=[];
  }
  RetireStackSeries.prototype.priceValueBuilder=function(row){
    var positive=0,negative=0;(row.parts||[]).forEach(function(p){if(p.value>=0)positive+=p.value;else negative+=p.value;});
    return [negative,positive,row.value||0];
  };
  RetireStackSeries.prototype.isWhitespace=function(row){return !row||!Array.isArray(row.parts);};
  RetireStackSeries.prototype.renderer=function(){return this;};
  RetireStackSeries.prototype.update=function(data){this._data=data||{bars:[],barSpacing:20,visibleRange:null};};
  RetireStackSeries.prototype.defaultOptions=function(){return {lastValueVisible:false,priceLineVisible:false, priceFormat:{type:'custom',minMove:1,formatter:function(v){return (v/10000).toLocaleString('ko-KR',{maximumFractionDigits:0})+'만';}}};};
  RetireStackSeries.prototype.draw=function(target,priceToCoordinate,isHovered,hitTestData){
    var self=this, data=this._data;
    target.useMediaCoordinateSpace(function(scope){
      var ctx=scope.context, spacing=Math.max(12,Number(data.barSpacing)||20), width=Math.max(18,Math.min(58,spacing*.56));
      self._rects=[];
      (data.bars||[]).forEach(function(bar){
        var row=bar.originalData;if(!row||!Array.isArray(row.parts))return;
        var pos=0,neg=0,segs=[],minTop=Infinity,maxBot=-Infinity;
        row.parts.forEach(function(part){
          var from,to;
          if(part.value>=0){from=pos;pos+=part.value;to=pos;}else{from=neg;neg+=part.value;to=neg;}
          var y1=priceToCoordinate(from),y2=priceToCoordinate(to);if(y1===null||y2===null||!Number.isFinite(y1)||!Number.isFinite(y2))return;
          var top=Math.min(y1,y2),height=Math.max(1,Math.abs(y2-y1));
          segs.push({part:part,top:top,height:height});
          if(top<minTop)minTop=top;if(top+height>maxBot)maxBot=top+height;
        });
        if(!segs.length)return;
        // 모든 탭 공통 막대 모양(세금 탭과 동일): 부드러운 그림자 + 전체 둥근 모서리 + 위쪽이 밝은 그라데이션 + 조각 사이 가는 틈
        var left0=bar.x-width/2,barH=Math.max(1,maxBot-minTop),radius=Math.min(width*.34,20,barH/2);
        var rr=function(x,y,w,h,r){ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);};
        ctx.save();ctx.shadowColor='rgba(90,70,40,.20)';ctx.shadowBlur=16;ctx.shadowOffsetY=5;ctx.fillStyle='#fff';rr(left0,minTop,width,barH,radius);ctx.fill();ctx.restore();
        ctx.save();rr(left0,minTop,width,barH,radius);ctx.clip();
        segs.forEach(function(g,si){
          var gr=ctx.createLinearGradient(0,g.top,0,g.top+g.height);gr.addColorStop(0,ifoLighten(g.part.color,.32));gr.addColorStop(1,g.part.color);
          ctx.fillStyle=gr;ctx.fillRect(left0,g.top,width,g.height);
          if(si){ctx.fillStyle='#f6efe3';ctx.fillRect(left0,g.top+g.height-1,width,2);}
        });
        ctx.restore();
        segs.forEach(function(g){
          var active=!!(isHovered&&hitTestData&&hitTestData.key===g.part.key);
          var segmentWidth=active?width+12:width,left=bar.x-segmentWidth/2;
          if(active){ctx.save();ctx.strokeStyle='#7a6a4a';ctx.lineWidth=2;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(left,g.top,segmentWidth,g.height,Math.min(6,g.height/2));else ctx.rect(left,g.top,segmentWidth,g.height);ctx.stroke();ctx.restore();}
          self._rects.push({left:left,right:left+segmentWidth,top:g.top,bottom:g.top+g.height,key:g.part.key,label:g.part.label,value:g.part.value,row:row});
        });
      });
    });
  };
  RetireStackSeries.prototype.hitTest=function(x,y){
    for(var i=this._rects.length-1;i>=0;i--){var r=this._rects[i];if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return {distance:0,type:'custom',objectId:r.key,cursorStyle:'pointer',hitTestData:{key:r.key,label:r.label,value:r.value,row:r.row}};}
    return null;
  };
  function retireEnsureTvChart(targetIndex,host){
    var L=window.LightweightCharts;if(!L||typeof L.createChart!=='function'||typeof L.CustomSeries!=='undefined'){
      if(!L||typeof L.createChart!=='function'||typeof L.prototype==='undefined'&&typeof L.CustomSeries==='undefined'){}
    }
    if(!L||typeof L.createChart!=='function'||typeof L.prototype==='undefined'&&typeof L.CustomSeries==='undefined'){}
    if(retireTvCharts[targetIndex])return retireTvCharts[targetIndex];
    if(!L||typeof L.createChart!=='function'||typeof L.createChart!=='function')throw new Error('TradingView Lightweight Charts 5.2.0을 불러오지 못했습니다.');
    var chart=L.createChart(host,{width:Math.max(320,host.clientWidth||320),height:300,layout:{background:{type:L.ColorType.Solid,color:'#f6efe3'},textColor:'#7a6f5c',fontSize:11,attributionLogo:false},grid:{vertLines:{visible:false},horzLines:{color:'rgba(120,105,80,.18)'}},rightPriceScale:{visible:false,borderColor:'#dbe4ed',scaleMargins:{top:.08,bottom:.08},minimumWidth:0},leftPriceScale:{visible:false},timeScale:{visible:false,borderColor:'#dbe4ed',barSpacing:90,minBarSpacing:50,rightOffset:1},crosshair:{mode:L.CrosshairMode.Normal,vertLine:{color:'#8094aa',width:1,style:2},horzLine:{color:'#8094aa',width:1,style:2}},handleScroll:false,handleScale:false,autoSize:true});
    var series=chart.addCustomSeries(new RetireStackSeries(),{lastValueVisible:false,priceLineVisible:false,baseLineVisible:true,baseLineColor:'#91a0b1',baseLineWidth:1,baseLineStyle:2,priceFormat:{type:'custom',minMove:1,formatter:function(v){return (v/10000).toLocaleString('ko-KR',{maximumFractionDigits:0})+'만';}}});
    var tip=host.parentNode.querySelector('.retire-chart-tooltip');
    chart.subscribeCrosshairMove(function(param){
      if(!tip)return;
      var row=param&&param.seriesData&&param.seriesData.get(series);
      if(!row||!param.point){tip.hidden=true;return;}
      var active=param.hoveredObjectId, lines=(row.parts||[]).map(function(part){var pct=row.gross>0?part.value/row.gross*100:0;return (active===part.key?'▶ ':'')+part.label+'  '+retireWon(part.value)+'  '+pct.toFixed(1)+'%';});
      lines.unshift(row.setName+' · 목표 실사용 '+retireWon(row.target));
      lines.push('소득 구성');
      (row.incomeParts||[]).forEach(function(part){lines.push(part.label+'  '+retireWon(part.value));});
      lines.push('월 총수입  '+retireWon(row.gross));
      tip.textContent=lines.join('\n');tip.hidden=false;
      var rect=host.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(rect.width-300,param.point.x+14))+'px';tip.style.top=Math.max(8,Math.min(rect.height-150,param.point.y+14))+'px';
    });
    var entry={chart:chart,series:series,host:host};retireTvCharts[targetIndex]=entry;
    if(window.ResizeObserver){entry.observer=new ResizeObserver(function(){chart.applyOptions({width:Math.max(320,host.clientWidth||320)});});entry.observer.observe(host);}
    return entry;
  }
  function retireRender(results,input,interestMonthly,targets){
    var host=retireEl('retireTargetCharts');if(!host)return;
    var L=window.LightweightCharts;
    targets.forEach(function(target,targetIndex){
      var card=host.querySelector('[data-target-index="'+targetIndex+'"]');if(!card)return;
      var list=results[target]||[],setGrid=card.querySelector('.retire-set-grid');
      if(!setGrid)return;
      setGrid.innerHTML='<div class="retire-tv-chart" id="retireTvChart'+targetIndex+'"></div><div class="retire-chart-tooltip" hidden></div><div class="retire-tv-labels"><span>01 · 입력 비율 조정</span><span>02 · 세금 최소</span><span>03 · 지역건보 최소</span></div><div class="retire-tv-legend"><span><i style="background:#b9d3c2"></i>실제 사용 가능 금액</span><span><i style="background:#ecd6a8"></i>세금</span><span><i style="background:#e4b8ab"></i>지역건강보험료</span><span><i style="background:#b9c9de"></i>국민연금 보험료</span></div>';
      var chartHost=setGrid.querySelector('.retire-tv-chart');
      var entry=retireEnsureTvChart(targetIndex,chartHost);
      var data=list.map(function(r,i){
        if(!r)return null;
        var parts=retireChartParts(r);
        var incomeParts=[
          {label:'국민연금·기타연금',value:r.amounts.public||0},
          {label:'일반계좌 배당금',value:r.amounts.dividend||0},
          {label:'개인연금·퇴직연금',value:r.amounts.private||0},
          {label:'예금이자',value:r.amounts.interest||0},
          {label:'기타소득',value:r.amounts.other||0}
        ];
        return {time:{year:2025,month:1,day:i+1},value:r.gross,gross:r.gross,net:r.net,target:target,setName:['입력 비율 조정','세금 최소','지역건보 최소'][i],parts:parts,incomeParts:incomeParts};
      });
      entry.series.setData(data.filter(Boolean));entry.chart.timeScale().fitContent();
      var summaries=card.querySelector('.retire-tv-summary');
      if(summaries)summaries.remove();
    });
  }
  function retireScaleToTarget(target,base,input,propertyBase,seq){
    var baseGross=base.public+base.dividend+base.private+base.other+base.interest;
    if(baseGross<=0)return null;
    function at(scale){var a={public:base.public*scale,dividend:base.dividend*scale,private:base.private*scale,other:base.other*scale,interest:base.interest*scale};return retireEvaluate(a,input,propertyBase,a.interest);}
    var low=0,high=1,highRow=at(high);
    while(highRow.net<target&&high<64){high*=2;highRow=at(high);}
    if(highRow.net<target)return null;
    var best=highRow;
    for(var i=0;i<64;i++){
      if(seq!==retireSeq)return null;
      var mid=(low+high)/2,row=at(mid);
      if(Math.abs(row.net-target)<Math.abs(best.net-target))best=row;
      if(row.net>=target)high=mid;else low=mid;
    }
    var lower=at(low),upper=at(high);
    if(Math.abs(lower.net-target)<Math.abs(best.net-target))best=lower;
    if(Math.abs(upper.net-target)<Math.abs(best.net-target))best=upper;
    return Math.abs(best.net-target)<=1?best:null;
  }
  async function runRetireOptimizer(seq) {
    var status=retireEl('retireOptimizerStatus');
    try {
      if(status)status.textContent='';
      await initEngine(); if(seq!==retireSeq)return;
      if(!window.IfoScenario || typeof window.IfoScenario.propertyTaxBase!=='function') throw new Error('공시가격 계산 모듈을 불러오지 못했습니다.');
      var input=retireInputs(), property=retirePropertyBase(input), interestMonthly=input.deposit*input.interest/100/12;
      retireEvalCache={};
      var targets=Array.prototype.map.call(retireEl('retireTargetCharts').querySelectorAll('.retire-target-card'),function(node){return Number(node.getAttribute('data-target-value'));});
      // 같은 입력·같은 기준표면 지난 계산 결과를 그대로 쓴다(이 브라우저 저장). 처음 한 번만 오래 걸린다.
      var cacheKey='ifo_retire_v1|'+rules.year+'|'+rules.bundle.tax_rule_version+'|'+rules.bundle.health_rule_version+'|'+JSON.stringify(input);
      try{var hit=JSON.parse(localStorage.getItem(cacheKey)||'null');if(hit&&hit.sets){retireRender(hit.sets,input,interestMonthly,targets);if(status)status.textContent='';return;}}catch(_){}
      if(status)status.textContent='계산 중…';
      var sets={}; targets.forEach(function(t){sets[t]=[];});
      var maxes={public:input.publicMax,dividend:input.dividendMax,private:input.privateMax,other:input.otherMax};
      var pv=retireValues(maxes.public,RETIRE_SEARCH_STEP), dv=retireValues(maxes.dividend,RETIRE_SEARCH_STEP), qv=retireValues(maxes.private,RETIRE_SEARCH_STEP), ov=retireValues(maxes.other,RETIRE_SEARCH_STEP);
      var coarse=[] , count=0;
      for(var a=0;a<pv.length;a++)for(var b=0;b<dv.length;b++)for(var c=0;c<qv.length;c++)for(var d=0;d<ov.length;d++){
        coarse.push(retireEvaluate({public:pv[a],dividend:dv[b],private:qv[c],other:ov[d]},input,property.base,interestMonthly));
        count++; if(count%70===0){if(status)status.textContent='계산 '+count+' / '+(pv.length*dv.length*qv.length*ov.length);if(!(await retireYield(seq)))return;}
      }
      var baseAmounts={public:input.publicMax,dividend:input.dividendMax,private:input.privateMax,other:input.otherMax,interest:interestMonthly};
      for(var t of targets){
        var inputRatio=retireScaleToTarget(t,baseAmounts,input,property.base,seq);if(seq!==retireSeq)return;
        var taxBest=await retireOptimize(t,'tax',coarse,input,property.base,interestMonthly,seq);if(seq!==retireSeq)return;
        var healthBest=await retireOptimize(t,'health',coarse,input,property.base,interestMonthly,seq);if(seq!==retireSeq)return;
        function fitSelected(row){
          if(!row)return null;
          var seed={public:row.amounts.public,dividend:row.amounts.dividend,private:row.amounts.private,other:row.amounts.other,interest:row.amounts.interest};
          return retireScaleToTarget(t,seed,input,property.base,seq);
        }
        sets[t]=[inputRatio,fitSelected(taxBest),fitSelected(healthBest)];
      }
      retireRender(sets,input,interestMonthly,targets);
      try{Object.keys(localStorage).filter(function(k){return k.indexOf('ifo_retire_v1|')===0&&k!==cacheKey;}).slice(0,-20).forEach(function(k){localStorage.removeItem(k);});localStorage.setItem(cacheKey,JSON.stringify({sets:sets}));}catch(_){}
      if(status)status.textContent='';
    } catch(e) {
      if(seq!==retireSeq)return;
      if(status)status.textContent=e&&e.message?e.message:'계산 오류';
    }
  }
  function scheduleRetireOptimizer() {
    retireSeq++; var seq=retireSeq; clearTimeout(retireTimer);
    var status=retireEl('retireOptimizerStatus'); if(status)status.textContent='';
    retireTimer=setTimeout(function(){runRetireOptimizer(seq);},180);
  }
  function initRetireOptimizer() {
    var root=retireEl('retireOptimizer'); if(!root)return;
    ['retireDeposit','retireInterest','retirePublic','retireDividend','retirePrivate','retireHouse','retireOther'].forEach(function(id){var node=retireEl(id);if(node)node.addEventListener('change',scheduleRetireOptimizer);});
    var targetHost=retireEl('retireTargetCharts'); if(targetHost)targetHost.querySelectorAll('.retire-target-select').forEach(function(node){node.addEventListener('change',scheduleRetireOptimizer);});
    scheduleRetireOptimizer();
  }

  window.addEventListener('resize', alignSideFoot);
  window.addEventListener('scroll', alignSideFoot, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(alignSideFoot).observe(document.body);
  // 건강보험 탭의 계산(수백 번 엔진 호출)은 탭을 처음 열 때 시작한다. 숨은 탭 계산이 자산 탭을 느리게 하고, 폭 0에서 그래프가 깨지던 원인이다.
  var retireStarted=false;
  window.__initRetire=function(){if(retireStarted)return;retireStarted=true;initRetireOptimizer();};
  function init() {
    // 새 홈은 질문 선택에서 시작한다. 과거 홈의 '모든 금융정보 입력' 계산 흐름은 실행하지 않는다.
    // 기존 프로필/저장 데이터 어댑터는 다른 화면과의 호환을 위해 보존한다.
    if ($('home-question-start')) {
      loadTemplates();
      return;
    }
    // 새 홈(local_web/home.html)에는 옛 계산 결과 영역이 없다. 없으면 아무것도 하지 않아 콘솔 오류를 막는다.
    if (!$('homeResult')) return;
    bindChoices();
    bindButtons();
    paintChips();
    IFOnlyIProfile.subscribe(function () { paintChips(); scheduleCompute(); });
    scheduleCompute(0);
    loadTemplates();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
