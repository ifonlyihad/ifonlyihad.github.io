/* 표준 시나리오: 계산기·만약에·숨은 변수·포트폴리오가 같은 형식으로 저장하고 불러온다.
 *
 * 저장 위치(기존 계산기 저장소 그대로)
 *   로그인 모드: /api/v1/taxcalc/scenarios   (서버 PostgreSQL)
 *   로컬 모드  : IndexedDB ifonlyi-local-taxcalc-v1 / scenarios
 * 표준 형식
 *   { mode, profile(소득·가입 정보), items(수익 항목), extra: { v:2, source, accounts[], realEstate[] } }
 *   - profile : 계산 엔진이 쓰는 기본정보(소득·가입 유형 포함)
 *   - items   : 계산 엔진이 쓰는 수익 항목
 *   - extra   : 엔진이 쓰지 않는 보조 정보. 계좌별 금액, 부동산(공시가격)
 * 같은 이름·같은 모드로 저장하면 새로 만들지 않고 덮어쓴다(같은 이름은 1개만 남는다).
 */
(function () {
  'use strict';
  const VERSION = 2;
  const CALC_DB = 'ifonlyi-local-taxcalc-v1';
  // 포트폴리오 계좌 유형 5종(설계 문서 기준)
  const ACCOUNT_TYPES = [['comprehensive', '종합'], ['pension', '개인연금'], ['irp', '퇴직연금'], ['isa', 'ISA'], ['general', '일반']];
  const REAL_ESTATE_KINDS = [['house', '주택'], ['land', '토지'], ['building', '건축물']];

  const isCloud = () => {
    const body = document.body;
    if (body && body.dataset && body.dataset.runMode) return body.dataset.runMode === 'cloud';
    const path = location.pathname;
    return path.startsWith('/calculator/account') || path.startsWith('/app');
  };

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max || 60);

  function normalizeAccounts(list) {
    const types = new Set(ACCOUNT_TYPES.map(row => row[0]));
    return (Array.isArray(list) ? list : []).map(row => ({
      type: types.has(row && row.type) ? row.type : 'general',
      name: text(row && row.name, 40),
      amount: Math.max(0, Math.round(num(row && row.amount)))
    })).filter(row => row.amount > 0 || row.name);
  }

  function normalizeRealEstate(list) {
    const kinds = new Set(REAL_ESTATE_KINDS.map(row => row[0]));
    return (Array.isArray(list) ? list : []).map(row => {
      const share = num(row && row.share);
      return {
        kind: kinds.has(row && row.kind) ? row.kind : 'house',
        name: text(row && row.name, 40),
        publicPrice: Math.max(0, Math.round(num(row && row.publicPrice))),
        share: share > 0 && share <= 1 ? share : 1,
        singleHome: !!(row && row.singleHome)
      };
    }).filter(row => row.publicPrice > 0 || row.name);
  }

  // 은퇴/인출 설계 입력(선택). 은퇴/인출 설계 화면이 저장하고, 다른 화면은 건드리지 않고 그대로 보존한다.
  const RETIRE_NUM = ['taxYear', 'age', 'retireAge', 'livingCost', 'monthlyDraw', 'monthlyPension', 'monthlyPensionTaxable', 'wageAfter', 'rate', 'gainRatio', 'horizon'];
  function normalizeRetire(r) {
    if (!r || typeof r !== 'object') return null;
    const out = { v: 1 };
    RETIRE_NUM.forEach(k => { out[k] = num(r[k]); });
    out.healthAfter = ['employee', 'regional', 'dependent', 'none'].includes(r.healthAfter) ? r.healthAfter : 'regional';
    const s = r.snapshot;
    if (s && typeof s === 'object') {
      out.snapshot = { asOf: text(s.asOf, 10), ruleVersion: text(s.ruleVersion, 80), balanceAtStart: num(s.balanceAtStart), firstYearMonthlyNet: num(s.firstYearMonthlyNet), depletionAfterMonths: num(s.depletionAfterMonths), years: num(s.years) };
    }
    return out;
  }

  function buildExtra(source, accounts, realEstate, retire) {
    const extra = { v: VERSION, source: text(source, 20), accounts: normalizeAccounts(accounts), realEstate: normalizeRealEstate(realEstate) };
    const r = normalizeRetire(retire);
    if (r) extra.retire = r;
    return extra;
  }

  // 오래된 저장분(extra 없음)도 같은 모양으로 읽는다.
  function readExtra(scenario) {
    const extra = (scenario && scenario.extra) || {};
    return { v: VERSION, source: text(extra.source, 20), accounts: normalizeAccounts(extra.accounts), realEstate: normalizeRealEstate(extra.realEstate), retire: normalizeRetire(extra.retire) };
  }

  // 공시가격 -> 재산세 과세표준(원). 건보료 지역가입자 재산 계산 입력값.
  // 비율은 건보 기준표(rules.values)에서만 읽는다. 값이 없으면 계산하지 않고 missing 에 키를 담는다.
  function propertyTaxBase(realEstate, ruleValues) {
    const values = ruleValues || {};
    const missing = new Set();
    const detail = [];
    let base = 0;
    normalizeRealEstate(realEstate).forEach(row => {
      let key;
      if (row.kind === 'land') key = 'property_fair_ratio_land';
      else if (row.kind === 'building') key = 'property_fair_ratio_building';
      else if (row.singleHome) key = row.publicPrice <= 300000000 ? 'property_fair_ratio_house_single_1' : row.publicPrice <= 600000000 ? 'property_fair_ratio_house_single_2' : 'property_fair_ratio_house_single_3';
      else key = 'property_fair_ratio_house';
      const ratio = values[key];
      if (typeof ratio !== 'number' || !(ratio > 0)) { missing.add(key); return; }
      const taxBase = Math.round(row.publicPrice * row.share * ratio);
      base += taxBase;
      detail.push({ name: row.name, kind: row.kind, ratioKey: key, ratio, taxBase });
    });
    return { base, detail, missing: Array.from(missing) };
  }

  const reqP = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  function openCalcDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(CALC_DB, 1);
      request.onupgradeneeded = () => { // 계산기를 한 번도 열지 않았어도 같은 구조로 만든다.
        const database = request.result;
        database.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
        database.createObjectStore('profiles', { keyPath: 'mode' });
        database.createObjectStore('scenarios', { keyPath: 'id', autoIncrement: true });
        database.createObjectStore('rules', { keyPath: 'year' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function cloudFetch(path, options) {
    const response = await fetch(path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, options || {}));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || `요청 실패 (${response.status})`);
    return data;
  }

  const cleanItems = items => (Array.isArray(items) ? items : []).map(item => { const copy = Object.assign({}, item); delete copy.id; return copy; });

  // 저장. 같은 이름·같은 모드가 있으면 덮어쓴다. 반환: { id, name, mode, updated }
  async function save(input) {
    const name = text(input && input.name, 60);
    if (!name) throw Error('시나리오 이름을 입력하세요.');
    const mode = input.mode === 'corporate' ? 'corporate' : 'personal';
    const scenario = { mode, profile: Object.assign({}, input.profile || {}, { mode }), items: cleanItems(input.items) };
    // retire 를 넘기지 않은 저장(만약에·숨은 변수 등)은 같은 이름에 저장돼 있던 은퇴/인출 설계 입력을 지우지 않고 보존한다.
    const keepRetire = input.retire === undefined;
    if (isCloud()) {
      const list = await cloudFetch('/api/v1/taxcalc/scenarios');
      const same = list.filter(row => row.name === name && row.mode === mode).sort((x, y) => y.id - x.id)[0];
      let retire = input.retire;
      if (keepRetire && same) { try { retire = (await cloudFetch(`/api/v1/taxcalc/scenarios/${same.id}`)).extra?.retire; } catch (e) { retire = undefined; } }
      const extra = buildExtra(input.source, input.accounts, input.realEstate, retire);
      const body = JSON.stringify({ name, scenario, extra });
      if (same) { await cloudFetch(`/api/v1/taxcalc/scenarios/${same.id}`, { method: 'PUT', body }); return { id: same.id, name, mode, updated: true }; }
      const created = await cloudFetch('/api/v1/taxcalc/scenarios', { method: 'POST', body });
      return { id: created.id, name, mode, updated: false };
    }
    const database = await openCalcDB();
    const rows = await reqP(database.transaction('scenarios').objectStore('scenarios').getAll());
    const same = rows.filter(row => row.name === name && row.mode === mode).sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)))[0];
    const extra = buildExtra(input.source, input.accounts, input.realEstate, keepRetire && same ? (same.scenario && same.scenario.extra || {}).retire : input.retire);
    const row = { name, mode, scenario: Object.assign({}, scenario, { extra }), updated_at: new Date().toISOString() };
    if (same) row.id = same.id;
    const id = await reqP(database.transaction('scenarios', 'readwrite').objectStore('scenarios').put(row));
    return { id, name, mode, updated: !!same };
  }

  // 목록(이름당 최신 1개). 반환: [{ id, name, mode, updated_at }]
  async function list() {
    let rows;
    if (isCloud()) rows = await cloudFetch('/api/v1/taxcalc/scenarios');
    else rows = await reqP((await openCalcDB()).transaction('scenarios').objectStore('scenarios').getAll());
    rows = rows.slice().sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)) || y.id - x.id);
    const seen = new Set();
    return rows.filter(row => { const key = `${row.mode}:${row.name}`; if (seen.has(key)) return false; seen.add(key); return true; })
      .map(row => ({ id: row.id, name: row.name, mode: row.mode, updated_at: row.updated_at }));
  }

  // 불러오기. 반환: { mode, profile, items, extra }
  async function load(id) {
    let scenario;
    if (isCloud()) scenario = await cloudFetch(`/api/v1/taxcalc/scenarios/${encodeURIComponent(id)}`);
    else {
      const row = await reqP((await openCalcDB()).transaction('scenarios').objectStore('scenarios').get(Number(id)));
      if (!row) throw Error('저장된 시나리오를 찾을 수 없습니다.');
      scenario = row.scenario;
    }
    return { mode: scenario.mode === 'corporate' ? 'corporate' : 'personal', profile: scenario.profile || {}, items: scenario.items || [], extra: readExtra(scenario) };
  }

  const defaultProfile = mode => ({ taxYear: new Date().getFullYear(), mode, age: 60, healthType: 'employee', basicDeductionCount: 1, isaExemption: 0, pensionTaxChoice: 'low' });

  // 포트폴리오용: 계좌별 금액만 바꾼다. 같은 이름(개인)이 이미 있으면 소득·가입 정보, 항목, 부동산은 그대로 둔다.
  async function saveAccounts(input) {
    const name = text(input && input.name, 60);
    if (!name) throw Error('시나리오 이름을 입력하세요.');
    const same = (await list()).find(row => row.name === name && row.mode === 'personal');
    const base = same ? await load(same.id) : { mode: 'personal', profile: defaultProfile('personal'), items: [], extra: readExtra({}) };
    return save({ name, mode: base.mode, profile: base.profile, items: base.items, source: input.source, accounts: input.accounts, realEstate: base.extra.realEstate, retire: base.extra.retire });
  }

  window.IfoScenario = { VERSION, ACCOUNT_TYPES, REAL_ESTATE_KINDS, isCloud, buildExtra, readExtra, normalizeAccounts, normalizeRealEstate, normalizeRetire, propertyTaxBase, save, saveAccounts, list, load };
})();
