// IFOnlyI 만약에... / 세금·건보료 숨은 변수 공통 코드: 입력 항목, 기준표·WASM 계산, 도움말, 계산기 저장 결과 불러오기.
// 화면 동작은 whatif.js / hidden.js 가 각각 맡는다.
'use strict';

const $ = id => document.getElementById(id);
// http(보안 연결이 아닌) 주소에서는 crypto.randomUUID 가 없으므로 대체 생성기를 쓴다.
const newId = () => (window.crypto && typeof crypto.randomUUID === 'function')
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (window.crypto?.getRandomValues ? crypto.getRandomValues(new Uint8Array(1))[0] : Math.random() * 256) & 15;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
const money = value => new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0)) + '원';
const DB_NAME = 'ifonlyi-local-v1';
const DB_VERSION = 2;
const runMode = document.body.dataset.runMode === 'cloud' ? 'cloud' : 'local';
const categories = [
  ['kr_stock_gain', '국내 상장주식 매매차익'],
  ['kr_other_etf_gain', '국내상장 기타 ETF 매매차익'],
  ['kr_equity_etf_gain', '국내상장 국내주식형 ETF'],
  ['us_etf_gain', '미국상장 ETF 매매차익'],
  ['us_stock_gain', '미국주식 매매차익'],
  ['us_dividend', '미국 배당'],
  ['kr_distribution', '국내 ETF 분배금'],
  ['kr_dividend', '국내 배당'],
  ['bank_interest', '이자소득'],
  ['pension_withdrawal', '사적연금 인출'],
  ['pension_old_withdrawal', '구 개인연금저축 인출'],
  ['isa_other_etf_gain', 'ISA 기타 ETF 수익'],
  ['isa_distribution', 'ISA 분배금'],
  ['other_global', '기타 종합소득']
];
const accounts = [['general', '일반계좌'], ['isa', 'ISA'], ['pension', '연금저축·IRP'], ['bank', '은행'], ['corp', '법인 일반계정']];
const help = {
  category: '수익의 세법상 분류입니다. 투자자산의 가격변동 실현과 분배금은 계좌 및 자산 분류에 따라 별도로 계산합니다.',
  account: '일반계좌·ISA·연금계좌 구분입니다. 과세 시점과 비과세·분리과세 적용에 영향을 줍니다.',
  amount: '투자 원금과 별도로 매년 발생하는 기존 과세 수익·소득 금액입니다. 투자 원금이 아닙니다.',
  taxable: '별도 연간 수익·소득 금액의 과세대상액입니다. 비워두면 해당 항목의 입력 금액을 사용합니다. 투자 분배금에는 적용되지 않으며, 일반계좌 분배금은 입력한 세전 분배금 전액을 기준으로 계산합니다.',
  foreignTax: '해외에서 실제 원천징수된 세액입니다. 만원 단위로 입력합니다.',
  saleAmount: '매도금액 기준 세금 계산이 필요한 경우 입력합니다. 수익금액과 다른 값입니다.',
  principal: '투자 시작 원금입니다. 만원 단위로 입력합니다.',
  investmentYears: '투자 기간입니다. 만기 연도에 누적 가격변동분을 실현하는 시나리오로 계산합니다.',
  annualReturnRate: '분배금을 제외한 연간 가격변동률입니다. 음수도 입력할 수 있습니다.',
  annualDistribution: '매년 수령하는 세전 분배금 금액입니다. 만원 단위로 입력합니다.',
  distributionMode: '분배금을 연말에 원금에 편입하거나 현금으로 보유할지 선택합니다.',
  majorShareholder: '국내 상장주식 대주주 요건에 해당하는 경우 선택합니다. 해당 여부에 따라 매매차익 과세 취급이 달라집니다.',
  nationalPensionContinue: '만 60~64세이고 노령연금을 수급하지 않는 사람이 국민연금 임의계속가입을 선택한 경우 켭니다.',
  regionalPensionExempt: '지역가입자의 국민연금 납부예외가 적용되는 경우 켭니다. 건강보험료 계산에는 영향을 주지 않습니다.',
  employmentInsuranceCovered: '급여에 고용보험료가 적용되는 직장가입자인 경우 켭니다.'
};

let db;
let goRuntime;
let wasmReady = false;
let rulesCache = null;
let lastResults = null;
let autoSaveTimer = null;
let helpInitialized = false;
let tipLayer;
let tipTimer;
const PAGE = document.body.dataset.page === 'hidden' ? 'hidden' : 'whatif';
const WS_KEY = PAGE === 'hidden' ? 'active-workspace-hidden' : 'active-workspace';

function reqP(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const store of ['scenarios', 'rules', 'settings']) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: store === 'rules' ? 'year' : store === 'settings' ? 'key' : 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getAll(store) {
  return reqP(db.transaction(store).objectStore(store).getAll());
}

function getOne(store, key) {
  return reqP(db.transaction(store).objectStore(store).get(key));
}

function put(store, value) {
  return reqP(db.transaction(store, 'readwrite').objectStore(store).put(value));
}

function remove(store, key) {
  return reqP(db.transaction(store, 'readwrite').objectStore(store).delete(key));
}

async function migrateLegacyRows() {
  const rows = await getAll('scenarios');
  for (const row of rows) {
    if (!row.scenario && row.payload?.scenario) {
      row.scenario = row.payload.scenario;
      row.comparison = row.comparison || row.payload.comparison || row.scenario;
      delete row.payload;
      await put('scenarios', row);
    }
  }
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function itemRow(item = {}) {
  // 계산기에서 불러온 항목의 분류·계좌가 목록에 없어도 바꾸지 않고 그대로 보여준다.
  const options = (list, selected, extraLabel) => {
    const full = selected && !list.some(([value]) => value === selected) ? list.concat([[selected, extraLabel || selected]]) : list;
    return full.map(([value, label]) =>
      `<option value="${esc(value)}" ${selected === value ? 'selected' : ''}>${esc(label)}</option>`
    ).join('');
  };
  const value = (key, divisor = 1) => Number(item[key] || 0) / divisor || 0;
  const distributionMode = item.distributionMode === 'reinvest' ? 'reinvest' : 'cash';
  const id = newId();
  return `<div class="item-row" data-item-id="${id}">
    <label data-help="${help.category}">소득 분류<select data-k="category">${options(categories, item.category || 'kr_other_etf_gain', item.label)}</select></label>
    <label data-help="${help.account}">계좌<select data-k="account">${options(accounts, item.account || 'general', item.account)}</select></label>
    <label data-help="${help.amount}">별도 연간 수익·소득(만원)<input data-k="amount" type="number" step="0.01" value="${value('amount', 10000)}"></label>
    <label data-help="${help.taxable}">별도소득 과세대상(만원)<input data-k="taxable" type="number" step="0.01" placeholder="자동" value="${item.taxable >= 0 ? value('taxable', 10000) : ''}"></label>
    <label data-help="${help.foreignTax}">해외세금(만원)<input data-k="foreignTax" type="number" step="0.01" value="${value('foreignTax', 10000)}"></label>
    <label data-help="${help.saleAmount}">기존 매도금액(만원)<input data-k="saleAmount" type="number" step="0.01" value="${value('saleAmount', 10000)}"></label>
    <label data-help="${help.principal}">투자 원금(만원)<input data-k="principal" type="number" min="0" step="0.01" value="${value('principal', 10000)}"></label>
    <label data-help="${help.investmentYears}">기간(년)<input data-k="investmentYears" type="number" min="0" max="100" step="1" value="${value('investmentYears')}"></label>
    <label data-help="${help.annualReturnRate}">연간 가격변동률(%)<input data-k="annualReturnRate" type="number" min="-100" max="1000" step="0.1" value="${value('annualReturnRate')}"></label>
    <label data-help="${help.annualDistribution}">연간 세전 분배금(만원)<input data-k="annualDistribution" type="number" min="0" step="0.01" value="${value('annualDistribution', 10000)}"></label>
    <label data-help="${help.distributionMode}">분배금 처리<select data-k="distributionMode"><option value="reinvest" ${distributionMode === 'reinvest' ? 'selected' : ''}>재투자</option><option value="cash" ${distributionMode === 'cash' ? 'selected' : ''}>현금 수령</option></select></label>
    <button class="remove-item" type="button" title="항목 삭제" aria-label="항목 삭제">×</button>
  </div>`;
}

function addItem(which, item) {
  const container = $(which === 'a' ? 'itemsA' : 'itemsB');
  container.insertAdjacentHTML('beforeend', itemRow(item));
  setupHelp();
  scheduleAutoSave();
}

function numberValue(row, key) {
  return Number(row.querySelector(`[data-k="${key}"]`)?.value || 0);
}

function collectItems(which) {
  const container = $(which === 'a' ? 'itemsA' : 'itemsB');
  return [...container.querySelectorAll('.item-row')].map(row => {
    const category = row.querySelector('[data-k="category"]');
    const taxableInput = row.querySelector('[data-k="taxable"]');
    return {
      mode: $('mode').value,
      account: row.querySelector('[data-k="account"]').value,
      category: category.value,
      label: category.options[category.selectedIndex]?.textContent || category.value,
      amount: numberValue(row, 'amount') * 10000,
      taxable: taxableInput.value === '' ? -1 : Number(taxableInput.value) * 10000,
      foreignTax: numberValue(row, 'foreignTax') * 10000,
      saleAmount: numberValue(row, 'saleAmount') * 10000,
      principal: numberValue(row, 'principal') * 10000,
      investmentYears: Math.trunc(numberValue(row, 'investmentYears')),
      annualReturnRate: numberValue(row, 'annualReturnRate'),
      annualDistribution: numberValue(row, 'annualDistribution') * 10000,
      distributionMode: row.querySelector('[data-k="distributionMode"]').value
    };
  });
}

function profile(which) {
  const value = key => Number($(`${which}_${key}`).value || 0);
  return {
    taxYear: Number($('taxYear').value),
    mode: $('mode').value,
    healthType: $(`${which}_healthType`).value,
    age: value('age'),
    annualWage: value('annualWage') * 10000,
    publicPensionGross: value('publicPensionGross') * 10000,
    publicPensionTaxable: value('publicPensionTaxable') * 10000,
    rentalIncome: value('rentalIncome') * 10000,
    otherGlobalIncome: value('otherGlobalIncome') * 10000,
    basicDeductionCount: 1,
    healthPremiumCurrent: value('healthPremiumCurrent') * 10000,
    propertyTaxBase: value('propertyTaxBase') * 10000,
    isaExemption: value('isaExemption') * 10000,
    pensionTaxChoice: $(`${which}_pensionTaxChoice`).value,
    includePrivatePensionInHealth: $(`${which}_includePrivatePensionInHealth`).checked,
    majorShareholder: $(`${which}_majorShareholder`).checked,
    nationalPensionContinue: $(`${which}_nationalPensionContinue`).checked,
    regionalPensionExempt: $(`${which}_regionalPensionExempt`).checked,
    employmentInsuranceCovered: $(`${which}_employmentInsuranceCovered`).checked
  };
}

function scenario(which) {
  return { mode: $('mode').value, profile: profile(which), items: collectItems(which) };
}
async function initWasm() {
  if (!window.Go) throw Error('Go WASM 런타임을 불러오지 못했습니다.');
  goRuntime = new Go();
  const response = await fetch('/a/taxengine.wasm', { cache: 'no-cache' });
  if (!response.ok) throw Error('WASM 계산엔진 파일을 불러오지 못했습니다.');
  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, goRuntime.importObject);
  goRuntime.run(instance);
  for (let attempt = 0; attempt < 100 && !window.ifoCalculate; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  if (!window.ifoCalculate) throw Error('WASM 계산엔진 초기화 시간 초과');
  wasmReady = true;
  $('engineBadge').textContent = 'Go WASM 계산엔진 준비됨';
}

function validRulesBundle(bundle) {
  if (!bundle || !bundle.values || typeof bundle.values !== 'object' || !Object.keys(bundle.values).length) return false;
  if (!bundle.tax_rule_version || !bundle.health_rule_version) return false;
  return Object.values(bundle.values).every(value => Number.isFinite(Number(value)));
}

async function loadRules(force = false) {
  const year = Number($('taxYear').value);
  let cached = null;
  if (runMode === 'local') {
    cached = await getOne('rules', year);
    if (!force && cached && validRulesBundle(cached.bundle) && Date.now() - cached.cachedAt < 7 * 86400000) {
      rulesCache = cached.bundle;
      $('ruleInfo').textContent = `캐시 기준표 · ${rulesCache.tax_rule_version} / ${rulesCache.health_rule_version} · 저장 ${new Date(cached.cachedAt).toLocaleString('ko-KR')}`;
      $('ruleBadge').textContent = '캐시 기준표';
      return rulesCache;
    }
  }

  $('status').textContent = `${year}년 기준표 확인 중`;
  const url = runMode === 'cloud'
    ? `/api/v1/taxcalc/rules?year=${year}`
    : `/api/v1/public/taxcalc/rules?year=${year}`;
  try {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || `기준표 조회 실패 (${response.status})`);
    if (!validRulesBundle(data)) throw Error('계산 기준표가 없거나 유효하지 않습니다. 임의 계산을 중단했습니다.');
    rulesCache = data;
    if (runMode === 'local') await put('rules', { year, bundle: data, cachedAt: Date.now() });
    $('ruleBadge').textContent = `${data.tax_rule_version} · ${data.health_rule_version}`;
    $('status').textContent = '기준표 확인 완료';
    return rulesCache;
  } catch (error) {
    if (runMode === 'local' && cached && validRulesBundle(cached.bundle) && confirm(
      `${year}년 최신 기준표를 확인하지 못했습니다. 마지막 저장일은 ${new Date(cached.cachedAt).toLocaleString('ko-KR')}입니다. 저장된 기준표 버전으로 추정 계산을 계속하시겠습니까?`
    )) {
      rulesCache = cached.bundle;
      $('ruleBadge').textContent = '저장 기준표 사용';
      $('ruleInfo').textContent = `주의: 저장된 기준표 사용 · ${rulesCache.tax_rule_version} / ${rulesCache.health_rule_version}`;
      $('status').textContent = '사용자 확인으로 저장된 기준표를 사용합니다.';
      return rulesCache;
    }
    rulesCache = null;
    throw error;
  }
}

async function calculate(scenarioData) {
  if (runMode === 'cloud') {
    const options = {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scenarioData)
    };
    const [taxResponse, healthResponse] = await Promise.all([
      fetch('/api/v1/taxcalc/calculate', options),
      fetch('/api/v1/taxcalc/health', options)
    ]);
    const [tax, health] = await Promise.all([taxResponse.json(), healthResponse.json()]);
    if (!taxResponse.ok) throw Error(tax.error || tax.message || '세금 계산 실패');
    if (!healthResponse.ok) throw Error(health.error || health.message || '건보료 계산 실패');
    return { result: tax, health };
  }
  if (!wasmReady) throw Error('WASM 계산엔진이 준비되지 않았습니다.');
  if (!validRulesBundle(rulesCache)) throw Error('유효한 세금·건보료 기준표가 없어 계산을 중단했습니다.');
  const output = JSON.parse(window.ifoCalculate(JSON.stringify({ scenario: scenarioData, rules: rulesCache })));
  if (output.error) throw Error(output.error + (output.missingRules ? ` · 누락 기준: ${output.missingRules.join(', ')}` : ''));
  return output;
}

const num = value => Number(value) || 0;
const firstProjection = output => output?.result?.investmentProjection?.[0] || null;

function summarizeOutput(output) {
    const first = firstProjection(output);
    return {
      tax: first ? first.totalEstimatedTax : output.result.totalEstimatedTax,
      health: first ? first.healthPremiumAnnual : output.health.totalAnnual,
      pension: first ? first.nationalPensionAnnual : num(output.health.nationalPensionRegionalAnnual) + num(output.health.nationalPensionEmployeeAnnual),
      net: first ? first.netCashAvailable : output.result.netAdditional,
      totalBurden: first ? first.totalAnnualBurden : output.result.totalEstimatedTax + output.health.totalAnnual + num(output.health.nationalPensionRegionalAnnual) + num(output.health.nationalPensionEmployeeAnnual),
      corpTax: num(output.result.corporateTax) + num(output.result.corporateLocalTax),
      healthExtra: first ? first.healthExtraAnnual : output.result.healthExtraAnnual,
      financial: output.result.financialIncome,
      settlement: output.result.estimatedSettlement
    };
}


// 도움말 팝업의 "입력 예시" 줄: 입력칸의 이름으로 예시를 찾는다.
const helpExamples = {
  healthType: '직장가입자 선택', age: '60', annualWage: '6000 → 연 6,000만원', publicPensionGross: '1200 → 연 1,200만원',
  publicPensionTaxable: '800 → 과세대상 800만원', pensionTaxChoice: '분리과세 선택', includePrivatePensionInHealth: '체크하면 건보 소득에 포함',
  healthPremiumCurrent: '25 → 월 25만원', rentalIncome: '500 → 연 500만원', otherGlobalIncome: '300 → 연 300만원',
  propertyTaxBase: '20000 → 과세표준 2억원', isaExemption: '0(기준표 기본 한도) 또는 200', majorShareholder: '대주주면 체크',
  nationalPensionContinue: '만 60~64세 임의계속가입이면 체크', regionalPensionExempt: '납부예외면 체크', employmentInsuranceCovered: '고용보험 적용 직장가입자면 체크',
  taxYear: '2026', mode: '개인 또는 법인', calcSource: '저장: 2026 배당 시나리오'
};
const itemExamples = {
  category: '미국 배당', account: 'ISA', amount: '1000 → 연 1,000만원', taxable: '비우면 자동', foreignTax: '15 → 15만원', saleAmount: '5000 → 5,000만원',
  principal: '10000 → 1억원', investmentYears: '5', annualReturnRate: '4.5', annualDistribution: '400 → 연 400만원', distributionMode: '재투자 또는 현금'
};
function exampleHtml(element) {
  const control = element.matches('input,select') ? element : element.querySelector('input,select');
  const text = control && (helpExamples[(control.id || '').replace(/^[ab]_/, '')] || itemExamples[control.dataset?.k]);
  return text ? `<small>입력 예시: ${esc(text)}</small>` : '';
}

function setupHelp() {
  if (helpInitialized) return;
  helpInitialized = true;
  tipLayer = document.createElement('div');
  tipLayer.className = 'help-layer';
  tipLayer.setAttribute('role', 'tooltip');
  document.body.appendChild(tipLayer);
  document.querySelectorAll('[data-help]').forEach(element => {
    if (!element.hasAttribute('tabindex') && !['INPUT', 'SELECT', 'BUTTON'].includes(element.tagName)) element.tabIndex = 0;
  });
  const show = element => {
    clearTimeout(tipTimer);
    tipLayer.innerHTML = `<strong>${esc(element.textContent?.trim().slice(0, 55) || '항목 설명')}</strong>${esc(element.dataset.help)}${exampleHtml(element)}<small>안내 문구이며 세법·공단의 최종 판단을 대신하지 않습니다.</small>`;
    const rect = element.getBoundingClientRect();
    tipLayer.style.left = `${Math.max(10, Math.min(innerWidth - 330, rect.left))}px`;
    tipLayer.style.top = `${Math.max(10, Math.min(innerHeight - 160, rect.bottom + 7))}px`;
    tipLayer.classList.add('show');
  };
  const hide = () => {
    tipTimer = setTimeout(() => tipLayer.classList.remove('show'), 180);
  };
  document.addEventListener('pointerover', event => {
    const element = event.target.closest('[data-help]');
    if (element) show(element);
    if (event.target.closest('.help-layer')) clearTimeout(tipTimer);
  });
  document.addEventListener('pointerout', event => {
    if (event.target.closest('[data-help]') || event.target.closest('.help-layer')) hide();
  });
  document.addEventListener('focusin', event => {
    const element = event.target.closest('[data-help]');
    if (element) show(element);
  });
  document.addEventListener('focusout', event => {
    if (event.target.closest('[data-help]')) hide();
  });
  document.addEventListener('click', event => {
    const element = event.target.closest('[data-help]');
    if (element && matchMedia('(hover: none)').matches) {
      tipLayer.classList.contains('show') ? tipLayer.classList.remove('show') : show(element);
    } else if (!element && !event.target.closest('.help-layer')) {
      tipLayer.classList.remove('show');
    }
  });
}

function workspaceSnapshot() {
  return {
    mode: $('mode').value, taxYear: Number($('taxYear').value),
    a: Object.assign(scenario('a'), { extra: extraOf('a') }),
    b: document.getElementById('itemsB') ? Object.assign(scenario('b'), { extra: extraOf('b') }) : undefined
  };
}

function scheduleAutoSave() {
  if (runMode !== 'local' || !db) return;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(async () => {
    try {
      await put('settings', { key: WS_KEY, value: workspaceSnapshot(), updatedAt: Date.now() });
      $('storageBadge').textContent = 'IndexedDB 자동 저장됨';
    } catch (error) {
      $('status').textContent = `자동 저장 실패: ${error.message}`;
    }
  }, 250);
}

function applyProfile(which, scenarioData) {
  const data = scenarioData?.profile || {};
  const fields = [
    'healthType', 'age', 'annualWage', 'publicPensionGross', 'publicPensionTaxable',
    'rentalIncome', 'otherGlobalIncome', 'healthPremiumCurrent', 'propertyTaxBase', 'isaExemption'
  ];
  for (const key of fields) {
    const element = $(`${which}_${key}`);
    if (!element) continue;
    const raw = data[key];
    element.value = key === 'healthType' ? (raw || 'employee') : Number(raw || 0) / (key === 'age' ? 1 : 10000);
  }
  $(`${which}_pensionTaxChoice`).value = data.pensionTaxChoice || 'low';
  $(`${which}_includePrivatePensionInHealth`).checked = Boolean(data.includePrivatePensionInHealth);
  for (const key of ['majorShareholder', 'nationalPensionContinue', 'regionalPensionExempt', 'employmentInsuranceCovered']) {
    $(`${which}_${key}`).checked = Boolean(data[key]);
  }
}

function applyScenario(which, scenarioData) {
  if (!scenarioData) return;
  const container = $(which === 'a' ? 'itemsA' : 'itemsB');
  if (!container) return; // 이 화면에 없는 쪽(숨은 변수 화면의 B)은 건너뛴다.
  applyProfile(which, scenarioData);
  container.innerHTML = '';
  (scenarioData.items || []).forEach(item => container.insertAdjacentHTML('beforeend', itemRow(item)));
  applyExtra(which, scenarioData.extra);
  setupHelp();
}

function applyWorkspace(workspace) {
  $('mode').value = workspace.mode || workspace.a?.mode || 'personal';
  $('taxYear').value = workspace.taxYear || workspace.a?.profile?.taxYear || 2026;
  applyScenario('a', workspace.a);
  if (workspace.b || workspace.a) applyScenario('b', workspace.b || workspace.a);
}

// ---------- 계산기에서 저장한 결과 불러오기 ----------
// Local: 계산기(/calculator)가 이 브라우저 IndexedDB(ifonlyi-local-taxcalc-v1)에 저장한 프로필·항목·시나리오.
// 로그인: 계산기가 서버에 저장한 프로필·항목·시나리오(/api/v1/taxcalc/...).
const CALC_DB = 'ifonlyi-local-taxcalc-v1';
function openCalcDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CALC_DB, 1);
    request.onupgradeneeded = () => { // 계산기가 아직 한 번도 열리지 않았어도 같은 저장소 구조로 만든다.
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
const calcRead = (database, store, key) => reqP(key === undefined ? database.transaction(store).objectStore(store).getAll() : database.transaction(store).objectStore(store).get(key));
const calcDefaultProfile = mode => ({ taxYear: new Date().getFullYear(), mode, age: 60, healthType: 'employee', basicDeductionCount: 1, isaExemption: 0, pensionTaxChoice: 'low' });
async function calcApi(path) {
  const response = await fetch(path, { credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || `계산기 저장 결과를 불러오지 못했습니다. (${response.status})`);
  return data;
}

async function calcSourceList() {
  const list = []; // 계산기에서 저장한 시나리오만 보여준다.
  const saved = runMode === 'cloud' ? (await calcApi('/api/v1/taxcalc/scenarios')).sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)) || y.id - x.id)
    : (await calcRead(await openCalcDB(), 'scenarios')).sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)));
  const seen = new Set(); // 같은 이름(개인/법인 구분)은 가장 최근 저장본 1개만 보인다.
  saved.forEach(row => {
    const id = `${row.mode}:${row.name}`;
    if (seen.has(id)) return;
    seen.add(id);
    list.push({ key: `sc:${row.id}`, label: `저장: ${row.name}`, detail: `${row.mode === 'corporate' ? '법인' : '개인'} · ${String(row.updated_at || '').slice(0, 16).replace('T', ' ')}` });
  });
  return list;
}

async function calcScenarioByKey(key) {
  const [kind, ref] = key.split(':');
  if (kind === 'cur') {
    const mode = ref === 'corporate' ? 'corporate' : 'personal';
    if (runMode === 'cloud') {
      const data = await calcApi(`/api/v1/taxcalc/profile?mode=${mode}`);
      return { mode, profile: data.profile, items: data.items || [] };
    }
    const database = await openCalcDB();
    const savedProfile = await calcRead(database, 'profiles', mode);
    const items = (await calcRead(database, 'items')).filter(item => item.mode === mode).sort((x, y) => x.id - y.id);
    return { mode, profile: Object.assign(calcDefaultProfile(mode), savedProfile ? savedProfile.profile : {}, { mode }), items };
  }
  if (runMode === 'cloud') return calcApi(`/api/v1/taxcalc/scenarios/${encodeURIComponent(ref)}`);
  const row = await calcRead(await openCalcDB(), 'scenarios', Number(ref));
  if (!row) throw Error('저장된 계산기 결과를 찾을 수 없습니다.');
  return row.scenario;
}

async function fillCalcSources() {
  const select = $('calcSource');
  try {
    const list = await calcSourceList();
    if (select) select.innerHTML = '<option value="">저장 시나리오 선택</option>' + list.map(row => `<option value="${esc(row.key)}">${esc(row.label)}${row.key.startsWith('sc:') ? ' · ' + esc(row.detail) : ''}</option>`).join('');
  } catch (error) {
    $('status').textContent = error.message;
  }
}

// 안에 들어 있는 화면(iframe)이 스크롤 없이 아래로 길게 보이도록, 화면 높이를 바깥 앱에 알려 준다.
(function reportFrameHeight() {
  if (window.parent === window) return;
  document.documentElement.style.overflowY = 'hidden';
  const send = () => window.parent.postMessage({ ifoFrameHeight: document.documentElement.scrollHeight }, location.origin);
  window.addEventListener('load', send);
  if (window.ResizeObserver) new ResizeObserver(send).observe(document.body);
  setInterval(send, 1000);
})();

// A 조건 칸에 계산기 결과를 채운다. 성공하면 불러온 시나리오를 돌려준다.
async function loadCalcIntoA() {
  const key = $('calcSource').value;
  if (!key) throw Error('불러올 계산기 저장 결과를 먼저 선택하십시오.');
  const data = await calcScenarioByKey(key);
  const items = data.items || [];
  if (!items.length && !Number(data.profile?.annualWage)) throw Error('선택한 계산기 결과에 항목이 없습니다. 계산기에서 항목을 추가해 저장하십시오.');
  $('mode').value = data.mode === 'corporate' ? 'corporate' : 'personal';
  if (data.profile?.taxYear) $('taxYear').value = data.profile.taxYear;
  applyScenario('a', data);
  rulesCache = null;
  scheduleAutoSave();
  return data;
}


// ---------- 부동산(공시가격)·계좌별 금액 ----------
// 표준 시나리오(scenario_std.js)와 같은 형식. 부동산은 공시가격 -> 재산세 과세표준으로 환산해 위 재산세 과세표준 칸에 넣는다.
const man = value => Math.round((Number(value) || 0) / 10000);
const extraState = { a: { realEstate: [], accounts: [] }, b: { realEstate: [], accounts: [] } };
let extraRulesLoading = false;
const extraBlock = which => document.querySelector(`.extra-block[data-extra="${which}"]`);
const extraOf = which => IfoScenario.buildExtra(PAGE, extraState[which].accounts, extraState[which].realEstate);

function mountExtra(which) {
  const field = $(`${which}_propertyTaxBase`);
  if (!field || extraBlock(which)) return;
  const anchor = field.closest('.fields');
  if (!anchor) return;
  anchor.insertAdjacentHTML('afterend', `<div class="extra-block" data-extra="${which}">
<div class="subhead"><h3 data-help="공시가격으로 보유한 부동산을 입력하면 공정시장가액비율을 적용해 재산세 과세표준을 자동 계산하고 위 재산세 과세표준 칸에 넣습니다. 건강보험료(지역가입자) 재산 계산에 쓰입니다.">부동산 (공시가격)</h3><button class="secondary small" type="button" data-extra-add="re">+ 부동산 추가</button></div>
<div class="re-rows"></div><small class="re-note"></small>
<div class="subhead"><h3 data-help="계좌 유형별 금액입니다. 시나리오에 함께 저장되어 포트폴리오·계산기 등 다른 메뉴에서도 같은 값을 불러옵니다.">계좌별 금액</h3><button class="secondary small" type="button" data-extra-add="acc">+ 계좌 추가</button></div>
<div class="acc-rows"></div></div>`);
  const block = extraBlock(which);
  block.addEventListener('click', event => {
    const add = event.target.closest('[data-extra-add]');
    if (add) {
      if (add.dataset.extraAdd === 're') extraState[which].realEstate.push({ kind: 'house', name: '', publicPrice: 0, share: 1, singleHome: false });
      else extraState[which].accounts.push({ type: 'general', name: '', amount: 0 });
      renderExtra(which); recalcExtra(which, true); scheduleAutoSave(); return;
    }
    const del = event.target.closest('[data-extra-del]');
    if (del) {
      const [kind, index] = del.dataset.extraDel.split(':');
      extraState[which][kind === 're' ? 'realEstate' : 'accounts'].splice(Number(index), 1);
      renderExtra(which); recalcExtra(which, true); scheduleAutoSave();
    }
  });
  const onEdit = event => {
    const el = event.target.closest('[data-xk]');
    if (!el) return;
    const [kind, index] = el.dataset.xr.split(':');
    const row = extraState[which][kind === 're' ? 'realEstate' : 'accounts'][Number(index)];
    if (!row) return;
    const key = el.dataset.xk;
    if (key === 'name') row.name = el.value;
    else if (key === 'kind') row.kind = el.value;
    else if (key === 'type') row.type = el.value;
    else if (key === 'publicPrice') row.publicPrice = Math.max(0, Math.round(Number(el.value || 0) * 10000));
    else if (key === 'amount') row.amount = Math.max(0, Math.round(Number(el.value || 0) * 10000));
    else if (key === 'share') row.share = Math.min(1, Math.max(0.01, Number(el.value || 100) / 100));
    else if (key === 'singleHome') row.singleHome = el.checked;
    if (key === 'kind') renderExtra(which);
    if (kind === 're') recalcExtra(which, true);
  };
  block.addEventListener('input', onEdit);
  block.addEventListener('change', onEdit);
  renderExtra(which); recalcExtra(which, false);
}

function renderExtra(which) {
  const block = extraBlock(which);
  if (!block) return;
  const state = extraState[which];
  block.querySelector('.re-rows').innerHTML = state.realEstate.map((row, i) => `<div class="fields extra-row">
<label>종류<select data-xk="kind" data-xr="re:${i}">${IfoScenario.REAL_ESTATE_KINDS.map(([v, t]) => `<option value="${v}"${row.kind === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label>이름<input data-xk="name" data-xr="re:${i}" type="text" maxlength="40" value="${esc(row.name || '')}"></label>
<label>공시가격(만원)<input data-xk="publicPrice" data-xr="re:${i}" type="number" min="0" value="${man(row.publicPrice)}"></label>
<label>지분(%)<input data-xk="share" data-xr="re:${i}" type="number" min="1" max="100" value="${Math.round((row.share || 1) * 100)}"></label>
${row.kind === 'house' ? `<label>1세대 1주택<input data-xk="singleHome" data-xr="re:${i}" type="checkbox"${row.singleHome ? ' checked' : ''}></label>` : ''}
<button class="secondary small" type="button" data-extra-del="re:${i}">삭제</button></div>`).join('');
  block.querySelector('.acc-rows').innerHTML = state.accounts.map((row, i) => `<div class="fields extra-row">
<label>유형<select data-xk="type" data-xr="acc:${i}">${IfoScenario.ACCOUNT_TYPES.map(([v, t]) => `<option value="${v}"${row.type === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label>계좌 이름<input data-xk="name" data-xr="acc:${i}" type="text" maxlength="40" value="${esc(row.name || '')}"></label>
<label>금액(만원)<input data-xk="amount" data-xr="acc:${i}" type="number" min="0" value="${man(row.amount)}"></label>
<button class="secondary small" type="button" data-extra-del="acc:${i}">삭제</button></div>`).join('');
  setupHelp();
}

function recalcExtra(which, fire) {
  const field = $(`${which}_propertyTaxBase`);
  const note = extraBlock(which)?.querySelector('.re-note');
  if (!field || !note) return;
  const rows = extraState[which].realEstate;
  if (!rows.length) { field.readOnly = false; note.textContent = '부동산을 추가하면 공시가격에서 재산세 과세표준을 자동 계산합니다.'; return; }
  if (!rulesCache) {
    field.readOnly = false;
    note.textContent = '기준표를 확인하는 중입니다.';
    if (!extraRulesLoading) {
      extraRulesLoading = true;
      loadRules().then(() => { extraRulesLoading = false; recalcAllExtra(true); }).catch(() => { extraRulesLoading = false; note.textContent = '기준표를 불러오지 못해 환산하지 못했습니다. 재산세 과세표준을 직접 입력하십시오.'; });
    }
    return;
  }
  const result = IfoScenario.propertyTaxBase(rows, rulesCache.values);
  if (result.missing.length) {
    field.readOnly = false;
    note.textContent = `기준표에 공정시장가액비율이 없어 환산하지 못했습니다(${result.missing.join(', ')}). 재산세 과세표준을 직접 입력하십시오.`;
    return;
  }
  field.readOnly = true;
  field.value = man(result.base);
  note.textContent = `공시가격×지분×공정시장가액비율로 환산한 재산세 과세표준 ${money(result.base)}을 위 칸에 자동 반영했습니다.`;
  if (fire) field.dispatchEvent(new Event('input', { bubbles: true }));
}

const recalcAllExtra = fire => ['a', 'b'].forEach(which => { if (extraBlock(which)) recalcExtra(which, fire); });

function applyExtra(which, extra) {
  if (!extraBlock(which)) mountExtra(which);
  if (!extraBlock(which)) return;
  const data = IfoScenario.readExtra({ extra });
  extraState[which] = { realEstate: data.realEstate, accounts: data.accounts };
  renderExtra(which);
  recalcExtra(which, false);
}

function copyExtra(target, source) {
  extraState[target] = JSON.parse(JSON.stringify(extraState[source]));
  renderExtra(target);
  recalcExtra(target, false);
}

// 현재 A 조건(소득·가입 정보, 항목, 계좌별 금액, 부동산)을 표준 시나리오로 저장한다. 같은 이름은 덮어쓴다.
async function saveStdScenario() {
  const name = ($('scName').value || '').trim();
  if (!name) throw Error('저장 이름을 입력하십시오.');
  const data = scenario('a');
  const saved = await IfoScenario.save({ name, mode: data.mode, profile: data.profile, items: data.items, source: PAGE, accounts: extraState.a.accounts, realEstate: extraState.a.realEstate });
  await fillCalcSources();
  if ($('calcSource')) $('calcSource').value = `sc:${saved.id}`;
  $('status').textContent = saved.updated ? `"${name}" 저장본을 덮어썼습니다. 계산기·다른 메뉴에서도 이 이름으로 불러옵니다.` : `"${name}"을 저장했습니다. 계산기·다른 메뉴에서도 이 이름으로 불러옵니다.`;
  return saved;
}

mountExtra('a');
mountExtra('b');
if ($('scSave')) $('scSave').onclick = () => saveStdScenario().catch(error => { $('status').textContent = error.message; });
