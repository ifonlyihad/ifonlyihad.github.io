window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
// 27년 절세계획. 설계서(tax-calc-.md) 3장 계산식을 서버 기준표(/api/v1/public/taxcalc/rules)로 계산한다.
// 요율·구간·임계값은 모두 기준표에서 읽고, 필수 항목이 없으면 계산을 거부한다(기본값 대체 없음).
'use strict';
(function (root) {
  const REQUIRED = ['financial_income_flat_national_rate', 'local_income_surtax_rate', 'financial_income_comprehensive_threshold',
    'pension_low_tax_threshold', 'pension_low_rate_under_70', 'pension_separate_tax_rate', 'basic_personal_deduction',
    'public_pension_deduction_limit_1', 'public_pension_deduction_limit_2', 'public_pension_deduction_limit_3', 'public_pension_deduction_max',
    'public_pension_deduction_base_2', 'public_pension_deduction_base_3', 'public_pension_deduction_base_4',
    'public_pension_deduction_rate_2', 'public_pension_deduction_rate_3', 'public_pension_deduction_rate_4',
    'health_insurance_rate', 'long_term_care_rate', 'employee_health_rate', 'health_financial_income_threshold', 'health_extra_income_threshold',
    'regional_property_deduction', 'regional_property_point_value', 'regional_property_score_60',
    'earned_deduction_limit_1', 'earned_deduction_limit_2', 'earned_deduction_limit_3', 'earned_deduction_limit_4', 'earned_deduction_max',
    'earned_deduction_base_2', 'earned_deduction_base_3', 'earned_deduction_base_4', 'earned_deduction_base_5',
    'earned_deduction_rate_1', 'earned_deduction_rate_2', 'earned_deduction_rate_3', 'earned_deduction_rate_4', 'earned_deduction_rate_5',
    'earned_tax_credit_threshold', 'earned_tax_credit_rate_1', 'earned_tax_credit_rate_2', 'earned_tax_credit_base_2',
    'earned_tax_credit_cap_general', 'earned_tax_credit_cap_middle', 'earned_tax_credit_cap_high', 'earned_tax_credit_cap_min_middle', 'earned_tax_credit_cap_min_high',
    'earned_tax_credit_wage_limit_1', 'earned_tax_credit_wage_limit_2', 'earned_tax_credit_wage_limit_3', 'earned_tax_credit_wage_rate_3', 'earned_tax_credit_wage_rate_4'];
  for (let i = 1; i <= 8; i++) REQUIRED.push(`income_tax_bracket_${i}_limit`, `income_tax_bracket_${i}_rate`, `income_tax_bracket_${i}_base_tax`);
  for (let i = 1; i <= 59; i++) { const n = String(i).padStart(2, '0'); REQUIRED.push(`regional_property_upper_${n}`, `regional_property_score_${n}`); }

  function missingKeys(v) { return REQUIRED.filter(k => !v || !Number.isFinite(Number(v[k]))); }

  // 종합소득세: base_tax는 해당 구간 시작점까지의 누적세액
  function prog(v, t) {
    if (t <= 0) return 0;
    let prev = 0;
    for (let i = 1; i <= 8; i++) {
      const lim = v[`income_tax_bracket_${i}_limit`];
      if (t <= lim) return v[`income_tax_bracket_${i}_base_tax`] + (t - prev) * v[`income_tax_bracket_${i}_rate`];
      prev = lim;
    }
    return 0;
  }
  function pubDeduction(v, inc) {
    let d;
    if (inc <= v.public_pension_deduction_limit_1) d = inc;
    else if (inc <= v.public_pension_deduction_limit_2) d = v.public_pension_deduction_base_2 + (inc - v.public_pension_deduction_limit_1) * v.public_pension_deduction_rate_2;
    else if (inc <= v.public_pension_deduction_limit_3) d = v.public_pension_deduction_base_3 + (inc - v.public_pension_deduction_limit_2) * v.public_pension_deduction_rate_3;
    else d = v.public_pension_deduction_base_4 + (inc - v.public_pension_deduction_limit_3) * v.public_pension_deduction_rate_4;
    return Math.min(d, v.public_pension_deduction_max);
  }
  function earnedDeduction(v, w) {
    if (w <= 0) return 0;
    if (w <= v.earned_deduction_limit_1) return w * v.earned_deduction_rate_1;
    if (w <= v.earned_deduction_limit_2) return v.earned_deduction_base_2 + (w - v.earned_deduction_limit_1) * v.earned_deduction_rate_2;
    if (w <= v.earned_deduction_limit_3) return v.earned_deduction_base_3 + (w - v.earned_deduction_limit_2) * v.earned_deduction_rate_3;
    if (w <= v.earned_deduction_limit_4) return v.earned_deduction_base_4 + (w - v.earned_deduction_limit_3) * v.earned_deduction_rate_4;
    return Math.min(v.earned_deduction_max, v.earned_deduction_base_5 + (w - v.earned_deduction_limit_4) * v.earned_deduction_rate_5);
  }
  // 근로소득세액공제 (엔진 estimatedEarnedCreditWithRules와 같은 식)
  // [2026-11-20 수정] 소득세법 제59조 제2항(시행 2026-07-01) 한도를 조문 그대로 계산한다. 엔진(engine.go)과 같은 수정.
  // 수정 이유: 이전 식은 3,300만~7,000만원 구간을 66만원으로 고정하고 7,000만원 초과 구간 기울기·경계가 조문과 달랐다
  //   (총급여 4천만~1.5억원에서 최대 15만원 차이).
  // 조문: 3,300만 이하 74만 / 3,300~7,000만 74만-(총급여-3,300만)x8/1000 최저 66만 /
  //       7,000만~1.2억 66만-(총급여-7,000만)x1/2 최저 50만 / 1.2억 초과 50만-(총급여-1.2억)x1/2 최저 20만.
  // 기준표 키: wage_limit_3=1.2억, wage_rate_3=0.008(3,300만~7,000만 기울기), wage_rate_4=0.5(7,000만 초과 기울기).
  //   DB 기준표 값이 종전(wage_limit_3=1억, wage_rate_4=0.005)이면 7,000만원 초과 구간이 조문과 달라진다.
  function earnedCredit(v, wage, tax) {
    if (wage <= 0 || tax <= 0) return 0;
    const c = tax <= v.earned_tax_credit_threshold ? tax * v.earned_tax_credit_rate_1 : v.earned_tax_credit_base_2 + (tax - v.earned_tax_credit_threshold) * v.earned_tax_credit_rate_2;
    let cap = v.earned_tax_credit_cap_general;
    if (wage > v.earned_tax_credit_wage_limit_1 && wage <= v.earned_tax_credit_wage_limit_2) cap = Math.max(v.earned_tax_credit_cap_middle, v.earned_tax_credit_cap_general - (wage - v.earned_tax_credit_wage_limit_1) * v.earned_tax_credit_wage_rate_3);
    if (wage > v.earned_tax_credit_wage_limit_2 && wage <= v.earned_tax_credit_wage_limit_3) cap = Math.max(v.earned_tax_credit_cap_min_middle, v.earned_tax_credit_cap_middle - (wage - v.earned_tax_credit_wage_limit_2) * v.earned_tax_credit_wage_rate_4);
    if (wage > v.earned_tax_credit_wage_limit_3) cap = Math.max(v.earned_tax_credit_cap_min_high, v.earned_tax_credit_cap_high - (wage - v.earned_tax_credit_wage_limit_3) * v.earned_tax_credit_wage_rate_4);
    return Math.min(c, cap);
  }
  function propertyScore(v, assessable) {
    if (assessable <= 0) return 0;
    const man = assessable / 10000;
    for (let i = 1; i <= 59; i++) {
      const n = String(i).padStart(2, '0');
      if (man <= v[`regional_property_upper_${n}`]) return Math.round(v[`regional_property_score_${n}`]);
    }
    return Math.round(v.regional_property_score_60);
  }

  // inp: {type:'LOCAL'|'EMPLOYEE', property, monthlySalary, fin, pub, priv} — 모두 원 단위(연 기준, 월 보수는 월)
  function calc(v, inp) {
    const miss = missingKeys(v);
    if (miss.length) throw new Error((__T('plan27.k001', '기준표 필수 항목 누락:') + ' ') + miss.slice(0, 5).join(', ') + (miss.length > 5 ? ` ${__T('plan27.k002', '외 {p0}개', {p0: (miss.length - 5)})}` : ''));
    const s = 1 + v.local_income_surtax_rate;
    const emp = inp.type === 'EMPLOYEE';
    const fin = Math.max(0, inp.fin), pub = Math.max(0, inp.pub), priv = Math.max(0, inp.priv);
    const salary = emp ? Math.max(0, inp.monthlySalary) * 12 : 0;
    const warn = [];

    // 세금
    const pubInc = Math.max(0, pub - pubDeduction(v, pub));
    const ded = v.basic_personal_deduction;
    // 직장가입자: 근로소득(급여-근로소득공제)을 먼저 깔고 그 위에 연금·금융소득을 합산한다.
    const wageInc = Math.max(0, salary - earnedDeduction(v, salary));
    const wageBase = Math.max(0, wageInc - ded);
    const wageTaxRaw = prog(v, wageBase);
    const taxEarned = emp ? Math.max(0, wageTaxRaw - earnedCredit(v, salary, wageTaxRaw)) * s : 0;
    const base0 = Math.max(0, wageInc + pubInc - ded);
    const taxPublic = (prog(v, base0) - prog(v, wageBase)) * s;
    const finThr = v.financial_income_comprehensive_threshold;
    const finExcess = Math.max(0, fin - finThr);
    let taxFin = Math.min(fin, finThr) * v.financial_income_flat_national_rate * s;
    if (finExcess > 0) taxFin += (prog(v, Math.max(0, wageInc + pubInc + finExcess - ded)) - prog(v, base0)) * s;
    const base1 = Math.max(0, wageInc + pubInc + finExcess - ded);
    const pThr = v.pension_low_tax_threshold;
    let taxPriv = Math.min(priv, pThr) * v.pension_low_rate_under_70 * s;
    if (priv > pThr) {
      const ex = priv - pThr;
      const sep = ex * v.pension_separate_tax_rate;
      const comp = (prog(v, base1 + ex) - prog(v, base1)) * s;
      taxPriv += Math.min(sep, comp);
    }
    const tax = taxFin + taxPriv + taxPublic + taxEarned;

    // 건강보험료 (장기요양 포함)
    const hr = v.health_insurance_rate, ltc = v.long_term_care_rate;
    let hiIncome = 0, hiProperty = 0, hiBase = 0, hiExtra = 0;
    if (!emp) {
      const inc = (fin > v.health_financial_income_threshold ? fin : 0) + pub * 0.5; // 사적연금 제외
      hiIncome = inc * (hr + ltc);
      const assessable = Math.max(0, inp.property - v.regional_property_deduction);
      hiProperty = propertyScore(v, assessable) * v.regional_property_point_value * 12 * (1 + ltc / hr);
    } else {
      hiBase = salary * v.employee_health_rate + salary * ltc / 2;
      const bonus = fin + pub; // 사적연금 제외
      if (bonus > v.health_extra_income_threshold) hiExtra = (bonus - v.health_extra_income_threshold) * (hr + ltc);
    }
    const hi = hiIncome + hiProperty + hiBase + hiExtra;
    const gross = fin + pub + priv + salary;

    if (fin > finThr) warn.push({ bad: true, text: (__T('plan27.k003', '금융소득 2,000만 초과: 초과분 종합소득세 합산')) });
    if (!emp && fin > v.health_financial_income_threshold) warn.push({ bad: fin > finThr, text: (__T('plan27.k004', '금융소득 1,000만 초과: 건보료 소득 전액 합산')) });
    if (emp && fin + pub > v.health_extra_income_threshold) warn.push({ bad: true, text: (__T('plan27.k005', '보수 외 소득 2,000만 초과: 소득월액 건보료 부과')) });
    if (priv > pThr) warn.push({ bad: true, text: (__T('plan27.k006', '사적연금 1,500만 초과: 16.5% 분리과세 또는 종합합산')) });
    return { gross, tax, taxEarned, taxFin, taxPriv, taxPublic, hi, hiIncome, hiProperty, hiBase, hiExtra, net: gross - tax - hi, warn };
  }

  root.P27 = { calc, missingKeys, prog, REQUIRED };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.P27;
  if (typeof document === 'undefined') return;



  // ---------------- 화면 ----------------
  const $ = id => document.getElementById(id);
  const SAVE_KEY = 'ifonlyi.plan27.saves.v1', OLD_KEY = 'ifonlyi.plan27.snapshot.v1', SLOTS = 6;
  const SL = [ // key, 라벨, min, max, step (만원), 모드, 기본값
    ['property', (__T('plan27.k007', '재산세 과세표준')), 0, 300000, 1000, 'LOCAL', 30000],
    ['salary', (__T('plan27.k008', '월 보수월액(급여)')), 0, 2000, 1, 'EMPLOYEE', 400],
    ['fin', (__T('plan27.k009', '금융소득 (이자·배당)')), 0, 10000, 100, 'ALL', 800],
    ['pub', (__T('plan27.k010', '공적연금 (연 수령액)')), 0, 6000, 50, 'ALL', 1200],
    ['priv', (__T('plan27.k011', '사적연금 (연금저축·IRP)')), 0, 6000, 10, 'ALL', 1500],
  ];
  const THR = { fin: [[1000, (__T('plan27.k012', '건보료 합산 시작 1,000만')), 'LOCAL'], [2000, (__T('plan27.k013', '종합과세 2,000만'))]], priv: [[1500, (__T('plan27.k014', '분리과세 한도 1,500만'))]],
    // 가로축 = 월 보수월액(만원). 연봉 ÷ 12. 근로소득세 한계세율이 크게 바뀌는 연봉 지점 (과세표준 구간 경계·세액공제 한도 변화)
    salary: [[2440 / 12, (__T('plan27.k015', '연봉 2,440만 · 공제 후 과세 시작')), 'EMPLOYEE'], [2870 / 12, (__T('plan27.k016', '연봉 2,870만 · 세율 6→15% 구간')), 'EMPLOYEE'], [3300 / 12, (__T('plan27.k017', '연봉 3,300만 · 세액공제 한도 74→66만')), 'EMPLOYEE'],
      [6450 / 12, (__T('plan27.k018', '연봉 6,450만 · 세율 15→24% (한계 16→25%)')), 'EMPLOYEE'], [10440 / 12, (__T('plan27.k019', '연봉 1억 440만 · 세율 24→35% (한계 26→38%)')), 'EMPLOYEE'], [16760 / 12, (__T('plan27.k020', '연봉 1억 6,760만 · 세율 35→38%')), 'EMPLOYEE']] };
  // 베이지 화면에 맞춘 파스텔 색
  const COLOR = { net: '#b9d3c2', tax: '#ecd6a8', hi: '#e4b8ab' };
  const STRONG = { net: '#8fbca3', tax: '#dfbd72', hi: '#d99989' };
  const GRAPH_BG = [246, 239, 227]; // 그래프 바탕 #f6efe3
  const NAME = { net: (__T('plan27.k021', '실수령액')), tax: (__T('plan27.k022', '소득세')), hi: (__T('plan27.k023', '건강보험료')) };
  const SHORT = { net: (__T('plan27.k024', '실수령')), tax: (__T('plan27.k022', '소득세')), hi: (__T('plan27.k025', '건보료')) };
  const UPGOOD = { net: true, tax: false, hi: false };
  const TYPE_COLOR = { LOCAL: '#cfe0ef', EMPLOYEE: '#e0d4ee' }; // 지역 = 연한 하늘, 직장 = 연한 라일락
  const TYPE_INK = { LOCAL: '#7fa6c6', EMPLOYEE: '#a48cc4' }; // 같은 색의 선·글자용 진한 단계
  const TYPE_SHORT = { LOCAL: (__T('plan27.k026', '지역')), EMPLOYEE: (__T('plan27.k027', '직장')) };
  const st = { onlySame: true, finT: null, confirm: null, type: 'LOCAL', val: {}, init: {}, initType: 'LOCAL', saves: Array.from({ length: SLOTS }, () => null), baseSel: 'init', r26: null, r27: null, err: '', bar: null, area: null, series: null, aseries: null, rows: [], hov: null, base: 1, axis: 'fin', areaPts: [], msg: '' };
  SL.forEach(s => { st.val[s[0]] = s[6]; st.init[s[0]] = s[6]; });

  const man = v => Math.round(Number(v) || 0) * 10000;
  function won(v) {
    v = Math.round(Number(v) || 0); const neg = v < 0; v = Math.abs(v);
    if (window.I18N && I18N.lang !== 'ko') return (neg ? '-' : '') + I18N.fmt.won(v);
    const eok = Math.floor(v / 1e8), m = Math.round((v % 1e8) / 1e4);
    const t = eok && m ? `${__T('plan27.k028', '{p0}억 {p1}만 원', {p0: (eok.toLocaleString('ko-KR')), p1: (m.toLocaleString('ko-KR'))})}` : eok ? `${__T('plan27.k029', '{p0}억 원', {p0: (eok.toLocaleString('ko-KR'))})}` : `${__T('plan27.k030', '{p0}만 원', {p0: (m.toLocaleString('ko-KR'))})}`;
    return (neg ? '-' : '') + t;
  }
  const sign = v => (v > 0 ? '+' : '') + won(v);
  const manLabel = v => (window.I18N && I18N.lang !== 'ko') ? I18N.fmt.man(v * 1e4) : (v >= 10000 ? `${__T('plan27.k031', '{p0}억', {p0: (Math.floor(v / 10000).toLocaleString('ko-KR'))})}` + (v % 10000 ? ` ${__T('plan27.k032', '{p0}만', {p0: ((v % 10000).toLocaleString('ko-KR'))})}` : '') : `${__T('plan27.k032', '{p0}만', {p0: (v.toLocaleString('ko-KR'))})}`) + (' ' + __T('plan27.k033', '원'));
  const pc = (a, b) => (b ? (a / b * 100) : 0).toFixed(1) + '%';
  const setStatus = (t, bad) => { $('status').textContent = t || ''; $('status').className = 'status' + (bad ? ' p27-bad' : ''); };
  const typName = t => t === 'LOCAL' ? (__T('plan27.k034', '지역가입자')) : (__T('plan27.k035', '직장가입자'));
  const badge = t => `<em class="p27-tb" style="--c:${TYPE_COLOR[t]}">${TYPE_SHORT[t]}</em>`;
  window.__p27Cur = () => ({ type: st.type, val: Object.assign({}, st.val) }); // 홈 '소득 기준 확인' 카드가 조건 입력의 현재 값을 읽는다
  const inputs = o => { o = o || { type: st.type, val: st.val }; return { type: o.type, property: man(o.val.property), monthlySalary: man(o.val.salary), fin: man(o.val.fin), pub: man(o.val.pub), priv: man(o.val.priv) }; };
  // 금액 증감: upGood=true면 늘어날 때 초록(실수령), false면 늘어날 때 빨강(세금·건보료)
  function dEl(v, upGood) {
    if (Math.abs(v) < 5000) return ('<span class="p27-flat">' + __T('plan27.k036', '변화 없음') + '</span>');
    const up = v > 0; return `<span class="${up === upGood ? 'p27-good' : 'p27-badc'}">${up ? '▲' : '▼'} ${sign(v)}</span>`;
  }
  // 퍼센트 차이: (other − base) / base
  function pd(other, base, upGood) {
    if (!base) return '<span class="p27-flat">-</span>';
    const v = (other - base) / base * 100;
    if (Math.abs(v) < 0.05) return '<span class="p27-flat">±0%</span>';
    return `<span class="${(v > 0) === upGood ? 'p27-good' : 'p27-badc'}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
  }
  const rate = (k, v) => /_rate$/.test(k) ? (v * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%' : String(v);
  const KEYNAME = { long_term_care_rate: (__T('plan27.k037', '장기요양보험료율')), health_insurance_rate: (__T('plan27.k038', '건강보험료율')), employee_health_rate: (__T('plan27.k039', '직장 본인 건강보험료율')), regional_property_point_value: (__T('plan27.k040', '재산 점수당 금액')) };

  // ---------- 저장 (최대 3개) ----------
  function readSaves() {
    try {
      const a = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (Array.isArray(a)) return seedSaves(Array.from({ length: SLOTS }, (_, i) => (a[i] && a[i].val ? a[i] : null)));
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null'); // 예전 1개 저장분 이어받기
      if (old && old.val) return seedSaves([Object.assign({ t: Date.now() }, old)].concat(Array.from({ length: SLOTS - 1 }, () => null)));
    } catch (e) { /* 저장소 사용 불가 */ }
    return seedSaves(Array.from({ length: SLOTS }, () => null));
  }
  // 4~6번 빈 슬롯에 처음 한 번만 넣는 예시 (세금·건보료 차이가 크게 나는 조합). 넣은 뒤에는 일반 저장처럼 수정·삭제할 수 있다.
  const SEED_KEY = 'ifonlyi.plan27.seeded.v1';
  const SEEDS = [
    { name: (__T('plan27.k041', '요청 조합')), val: { fin: 2000, pub: 2000, priv: 5000, property: 200000, salary: 400 } }, // 금융 2천 · 공적 2천 · 사적 5천 · 재산 20억
    { name: (__T('plan27.k042', '건보 극대')), val: { fin: 1100, pub: 1200, priv: 0, property: 200000, salary: 400 } },    // 금융 1,100 + 재산 20억, 사적연금 없음 → 건보 비중 최대
    { name: (__T('plan27.k043', '문턱 1,010만')), val: { fin: 1010, pub: 1200, priv: 0, property: 30000, salary: 400 } },  // 금융 1,000만 초과 직후 → 건보료 급증
  ];
  function seedSaves(a) {
    try { if (localStorage.getItem(SEED_KEY)) return a; } catch (e) { /* 저장소 없으면 이번 화면에서만 */ }
    SEEDS.forEach((sd, k) => { const i = SLOTS - SEEDS.length + k; if (i >= 0 && !a[i]) a[i] = { type: 'LOCAL', val: Object.assign({}, sd.val), name: sd.name, t: 0, seed: true }; });
    try { localStorage.setItem(SEED_KEY, '1'); localStorage.setItem(SAVE_KEY, JSON.stringify(a)); } catch (e) { /* 저장소 사용 불가 */ }
    return a;
  }
  // 빈 슬롯에 저장하고, 가득 차면 가장 오래된 것을 덮어쓴다
  function saveToSlot(type, val, name) {
    let i = st.saves.findIndex(x => !x), over = false;
    if (i < 0) { i = st.saves.reduce((m, x, k) => (x.t || 0) < (st.saves[m].t || 0) ? k : m, 0); over = true; }
    st.saves[i] = { type, val: Object.assign({}, val), t: Date.now(), name: name || (over ? st.saves[i].name : '') };
    return { i, over };
  }
  function writeSaves() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(st.saves)); return true; } catch (e) { return false; } }
  const lab = v => manLabel(v).replace(' 원', '');
  function summary(s) { return `${__T('plan27.k044', '금융 {p0} · 공적 {p1} · 사적 {p2}', {p0: (lab(s.val.fin)), p1: (lab(s.val.pub)), p2: (lab(s.val.priv))})}` + (s.type === 'LOCAL' ? ` ${__T('plan27.k045', '· 재산 {p0}', {p0: (lab(s.val.property))})}` : ` ${__T('plan27.k046', '· 월급 {p0}', {p0: (lab(s.val.salary))})}`); }
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slotName = i => (st.saves[i] && st.saves[i].name) || `${__T('plan27.k047', '저장{p0}', {p0: (i + 1)})}`;
  // 조건 입력 제목 오른쪽 드롭다운: 비교 기준 선택 + 저장·수정·삭제를 레이어 팝업에서 처리
  function renderPop() {
    const b = baseState(), cf = st.confirm;
    $('pickBtn').innerHTML = `<span>${__T('plan27.k048', '비교 기준')}</span><b>${esc(b.name)}</b><i>▾</i>`;
    let h = `<div class="p27-pop-h">${__T('plan27.k049', '비교 기준 · 저장한 설정')} <small>${__T('plan27.k050', '(최대 {p0}개, 행을 누르면 비교 기준이 됩니다)', {p0: (SLOTS)})}</small></div>`;
    h += `<div class="p27-pop-row${st.baseSel === 'init' ? ' sel' : ''}" data-pick="init"><b>${__T('plan27.k051', '처음 값')}</b><span></span><span>${__T('plan27.k052', '이 화면을 열었을 때의 값')}</span><span></span></div>`;
    st.saves.forEach((sv, i) => {
      if (!sv) { h += `<div class="p27-pop-row empty"><b>${__T('plan27.k047', '저장{p0}', {p0: (i + 1)})}</b><span></span><span>${__T('plan27.k053', '비어 있음')}</span><span></span></div>`; return; }
      const ask = k => cf && cf.k === k && cf.i === i;
      h += `<div class="p27-pop-row${st.baseSel === i ? ' sel' : ''}" data-pick="${i}"><input class="nm" data-name="${i}" value="${esc(slotName(i))}" maxlength="12" aria-label="${__T('plan27.k054', '저장 이름')}">${badge(sv.type)}<span>${summary(sv)}</span>` +
        `<span class="acts"><button type="button" data-load="${i}">${__T('plan27.k055', '불러오기')}</button><button type="button" data-over="${i}"${ask('over') ? ' class="ask"' : ''}>${ask('over') ? (__T('plan27.k056', '덮어쓸까요?')) : (__T('plan27.k057', '수정'))}</button><button type="button" data-del="${i}"${ask('del') ? ' class="ask"' : ''}>${ask('del') ? (__T('plan27.k058', '삭제할까요?')) : (__T('plan27.k059', '삭제'))}</button></span></div>`;
    });
    h += `<div class="p27-pop-f"><button type="button" id="snap" class="primary">${__T('plan27.k060', '현재설정 저장')}</button><span class="muted-small">${__T('plan27.k061', '수정 = 지금 슬라이더 값으로 덮어쓰기 · 빈 칸에 저장하고, 가득 차면 가장 오래된 것을 덮어씁니다.')}</span></div>`;
    $('pop').innerHTML = h;
  }
  function baseState() {
    const i = st.baseSel;
    if (i !== 'init' && st.saves[i]) { const s = st.saves[i]; return { type: s.type, val: s.val, name: slotName(Number(i)) }; }
    return { type: st.initType, val: st.init, name: (__T('plan27.k051', '처음 값')) };
  }
  function setVals(type, val) {
    st.type = type; SL.forEach(s => { if (val[s[0]] !== undefined) { st.val[s[0]] = val[s[0]]; $('r_' + s[0]).value = val[s[0]]; } });
    syncMode();
  }

  async function fetchRules(y) {
    const res = await fetch(`/api/v1/public/taxcalc/rules?year=${y}`, { credentials: 'same-origin', cache: 'no-store' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${__T('plan27.k062', '{p0}년 기준표 조회 실패 —', {p0: (y)})} ` + ((typeof d.error === 'string' && d.error) || (d.error && d.error.message) || res.status));
    const miss = missingKeys(d.values);
    if (miss.length) throw new Error(`${__T('plan27.k063', '{p0}년 기준표 필수 항목 누락({p1}개)', {p0: (y), p1: (miss.length)})}`);
    return d;
  }

  // ---------- 슬라이더 ----------
  function buildSliders() {
    $('sliders').innerHTML = SL.map(s => `<div class="p27-sl" id="w_${s[0]}"><label for="r_${s[0]}"><span>${s[1]}</span><output id="o_${s[0]}"></output></label><input type="range" id="r_${s[0]}" min="${s[2]}" max="${s[3]}" step="${s[4]}" value="${s[6]}"><i class="p27-d" id="d_${s[0]}"></i></div>`).join('');
    SL.forEach(s => $('r_' + s[0]).addEventListener('input', e => { st.val[s[0]] = Number(e.target.value); render(); }));
  }
  function relevant() { return SL.filter(s => s[5] === 'ALL' || s[5] === st.type); }
  function syncMode() {
    $('mLocal').className = st.type === 'LOCAL' ? 'p27-on loc' : 'secondary';
    $('mEmp').className = st.type === 'EMPLOYEE' ? 'p27-on emp' : 'secondary';
    SL.forEach(s => { $('w_' + s[0]).hidden = s[5] !== 'ALL' && s[5] !== st.type; });
    if (!relevant().some(s => s[0] === st.axis)) st.axis = 'fin';
    $('axisSel').innerHTML = relevant().map(s => `<option value="${s[0]}"${s[0] === st.axis ? ' selected' : ''}>${s[1]}</option>`).join('');
  }

  // ---------- 공통 차트 옵션 ----------
  function chartOpts(minW) {
    const c = getComputedStyle(document.body), grid = 'rgba(120,105,80,.18)';
    return {
      autoSize: true,
      layout: { background: { type: 'solid', color: 'transparent' }, textColor: c.color || '#444', fontSize: 12, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,.95)' } },
      rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0 }, minimumWidth: minW },
      timeScale: { visible: false, fixLeftEdge: false, fixRightEdge: false },
      handleScroll: false, handleScale: false,
    };
  }
  // 차트 좌표는 그림 영역(pane) 기준이므로, 겹쳐 그리는 요소는 pane 위치만큼 옮긴다.
  function paneOff(id) {
    const c = $(id).querySelector('canvas'); if (!c) return [0, 0, 0, 0];
    const a = c.getBoundingClientRect(), b = $(id).getBoundingClientRect(); return [a.left - b.left, a.top - b.top, a.width, a.height];
  }
  const zeroBase = orig => { const r = orig(); if (r && r.priceRange) r.priceRange.minValue = 0; return r; };

  // ---------- 1) 막대 차트: 저장 1·2·3 / 올해 / 현재설정 (높이 = 1년 총수입 금액, 조각 글자 = 비중 %) ----------
  // TradingView Lightweight Charts의 커스텀 시리즈로 둥근 막대를 직접 그린다.
  const bgRgb = () => { const p = document.querySelector('.panel'), m = String(p ? getComputedStyle(p).backgroundColor : '').match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : [255, 253, 248]; };
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixHex = (h, to, a) => { const c = hexRgb(h), t = Array.isArray(to) ? to : hexRgb(to); return 'rgb(' + c.map((x, i) => Math.round(x * (1 - a) + t[i] * a)).join(',') + ')'; };
  const POS = i => 3 * i + 1;
  class StackedRenderer {
    constructor() { this._d = null; this._o = null; }
    update(d, o) { this._d = d; this._o = o; }
    draw(target, conv) {
      target.useBitmapCoordinateSpace(scope => {
        const d = this._d, o = this._o; if (!d || !d.bars || !d.visibleRange) return;
        const ctx = scope.context, hr = scope.horizontalPixelRatio, vr = scope.verticalPixelRatio, bg = o.bg || [246, 239, 227];
        const w = Math.max(8, d.barSpacing * 2.0) * hr, h0 = o.hov && o.hov.i >= 0 ? o.hov : null;
        const rr = (x, y, ww, hh, r) => { ctx.beginPath(); ctx.roundRect(x, y, ww, hh, r); };
        for (let k = d.visibleRange.from; k < d.visibleRange.to; k++) {
          const b = d.bars[k], v = b.originalData; if (!v || v.total === undefined) continue;
          const x = b.x * hr - w / 2, yB = conv(0), yT = conv(v.total); if (yB === null || yT === null) continue;
          const yb = yB * vr, yt = yT * vr, H = yb - yt; if (H < 2) continue;
          const r = Math.min(w * 0.05, 4 * hr, H / 2);
          const vals = [['net', 0, v.net], ['tax', v.net, v.net + v.tax], ['hi', v.net + v.tax, v.total]];
          const col = seg => !h0 ? COLOR[seg] : (h0.i === v.i && h0.seg === seg ? STRONG[seg] : mixHex(COLOR[seg], bg, .62));
          // 부드러운 그림자
          ctx.save(); ctx.shadowColor = 'rgba(90,70,40,.20)'; ctx.shadowBlur = 16 * hr; ctx.shadowOffsetY = 5 * hr; ctx.fillStyle = '#fff'; rr(x, yt, w, H, r); ctx.fill(); ctx.restore();
          // 막대 전체를 둥근 모양으로 잘라 조각을 쌓는다
          ctx.save(); rr(x, yt, w, H, r); ctx.clip();
          vals.forEach(([seg, a, bb], si) => {
            const y1 = conv(a), y2 = conv(bb); if (y1 === null || y2 === null) return;
            const ya = y1 * vr, yc = y2 * vr, hh = ya - yc; if (hh <= 0) return;
            const c = col(seg), g = ctx.createLinearGradient(0, yc, 0, ya); g.addColorStop(0, c.startsWith('#') ? mixHex(c, '#ffffff', .32) : c); g.addColorStop(1, c);
            ctx.fillStyle = g; ctx.fillRect(x, yc, w, hh);
            if (si) { ctx.fillStyle = `rgb(${bg.join(',')})`; ctx.fillRect(x, ya - 1 * hr, w, 2 * hr); } // 조각 사이 가는 틈
          });
          ctx.restore();
          // 선택한 조각: 살짝 넓게 튀어나오는 진한 파스텔 (테두리 없음)
          if (h0 && h0.i === v.i) {
            const [seg, a, bb] = vals.find(z => z[0] === h0.seg), y1 = conv(a), y2 = conv(bb);
            if (y1 !== null && y2 !== null) {
              const ya = y1 * vr, yc = y2 * vr, hh = Math.max(ya - yc, 5 * hr), e = 3 * hr;
              ctx.save(); ctx.shadowColor = 'rgba(90,70,40,.28)'; ctx.shadowBlur = 12 * hr; ctx.shadowOffsetY = 3 * hr; ctx.fillStyle = STRONG[seg];
              rr(x - e, yc - (hh - (ya - yc)) / 2, w + 2 * e, hh, Math.min(3 * hr, hh / 2)); ctx.fill(); ctx.restore();
            }
          }
        }
      });
    }
  }
  class StackedView {
    constructor() { this._r = new StackedRenderer(); }
    renderer() { return this._r; }
    update(d, o) { this._r.update(d, o); }
    priceValueBuilder(row) { return [0, row.total, row.total]; }
    isWhitespace(row) { return row.total === undefined; }
    defaultOptions() { return { hov: { i: -1, seg: '' }, bg: [246, 239, 227] }; } // hov는 null이면 옵션 병합에서 오류가 나므로 i = -1 로 '선택 없음'을 나타냄
  }
  // 값은 '현재설정 1년 총수입 = 100'인 % 단위로 둔다 (세로축 눈금이 20%·40%… 처럼 떨어지게)
  const pcu = x => x / (st.base || 1) * 100;
  const segV = r => [['net', 0, pcu(r.net)], ['tax', pcu(r.net), pcu(r.net + r.tax)], ['hi', pcu(r.net + r.tax), pcu(r.net + r.tax + r.hi)]];
  // 세로축: 금액 · 현재설정 1년 총수입을 100%로 본 비율. 기준이 바뀌면 포매터를 새로 지정해야 축 글자가 갱신된다.
  const isV2 = () => document.body.classList.contains('v2-home');
  const barFmt = base => p => isV2() ? won(p / 100 * (base || 1) / 12).replace(' 원', '') : `${Math.round(p)}%  ·  ${won(p / 100 * (base || 1)).replace(' 원', '')}`; // V2 홈: % 없이 월 금액만
  function ensureBar() {
    if (st.bar || !window.LightweightCharts) return;
    const LW = window.LightweightCharts, o = chartOpts(120);
    o.localization = { priceFormatter: barFmt(st.base) };
    o.rightPriceScale = Object.assign({}, o.rightPriceScale, { borderVisible: false, scaleMargins: { top: 0.06, bottom: isV2() ? 0.13 : 0.07 } });
    o.crosshair = { vertLine: { visible: false, labelVisible: false }, horzLine: { visible: false, labelVisible: false } };
    st.bar = LW.createChart($('chart'), o);
    st.series = st.bar.addCustomSeries(new StackedView(), { hov: { i: -1, seg: '' }, bg: GRAPH_BG, priceLineVisible: false, lastValueVisible: false,
      // V2 홈: 실수령액이 87%라 건보료·소득세 조각이 얇게 보이므로, 세로 눈금 아래쪽을 잘라(실수령 막대 아래 일부 생략) 두 조각을 크게 그린다.
      autoscaleInfoProvider: orig => { const r = orig(); if (r && r.priceRange && isV2() && st.rows && st.rows.length) { const nets = st.rows.map(x => pcu(x.res.net)).filter(Number.isFinite); if (nets.length) r.priceRange.minValue = Math.max(0, Math.min(...nets) - 20); } return r; } });
    st.series.createPriceLine({ price: 100, color: 'rgba(120,105,80,.55)', lineWidth: 1, lineStyle: LW.LineStyle.Dashed, axisLabelVisible: true, axisLabelColor: '#8a7e6b', axisLabelTextColor: '#fff', title: '' }); // 현재설정 = 100% 기준선
    st.bar.subscribeCrosshairMove(onBarHover);
    new ResizeObserver(() => fitBar()).observe($('chart'));
  }
  function paintBars() {
    const n = st.rows.length, a = [];
    for (let t = 0; t <= 3 * n; t++) {
      const r = st.rows.find(x => POS(x.i) === t);
      a.push(r ? { time: r.time, i: r.i, net: pcu(r.res.net), tax: pcu(r.res.tax), hi: pcu(r.res.hi), total: pcu(r.res.net + r.res.tax + r.res.hi) } : { time: 86400 * t });
    }
    st.series.setData(a);
  }
  function fitBar() {
    if (!st.bar || !st.rows.length) return;
    st.bar.timeScale().setVisibleLogicalRange({ from: -0.5, to: 3 * st.rows.length + 1.5 });
    placeBar();
  }
  // 지시선: 막대 가장자리(x0, 조각 가운데 mid) → 세로로 라벨 높이(y)까지 → 라벨. 라벨을 위아래로 벌려도 선이 끊기지 않게 꺾는다.
  function elbow(x0, mid, y, w) {
    const xv = x0 + 9, d = Math.abs(y - mid);
    return `<div class="p27-ld" style="left:${x0}px;top:${mid}px;width:9px"></div>` + (d > 0.5 ? `<div class="p27-ldv" style="left:${xv}px;top:${Math.min(mid, y)}px;height:${d}px"></div>` : '') + `<div class="p27-ld" style="left:${xv}px;top:${y}px;width:${Math.max(3, w - 9)}px"></div>`;
  }
  function placeBar() {
    if (!st.bar || !st.rows.length) return;
    const ts = st.bar.timeScale(), [ox] = paneOff('chart');
    const cvb = $('chart').querySelector('canvas').getBoundingClientRect(), sbb = $('seglabels').getBoundingClientRect(), sox = cvb.left - sbb.left, oy = cvb.top - sbb.top; /* 조각 글자·지시선은 #seglabels 기준 */
    const slot = Math.abs((ts.logicalToCoordinate(1) || 0) - (ts.logicalToCoordinate(0) || 0)), bw = Math.max(8, slot * 2.0);
    const last = st.rows.length - 1;
    let xl = '', sl = '';
    st.rows.forEach(r => {
      const x0 = ts.logicalToCoordinate(POS(r.i)); if (x0 === null) return; const x = x0 + ox, xs = x0 + sox;
      if (isV2()) { // V2 홈: 막대 이름은 가입자 구분(지역가입자·직장가입자)만, 두 막대의 높이·줄을 같게. 설명은 마우스오버.
        const tipx = r.kind === 'cur' ? (__T('plan27.k064', '지금 설정한 값 (비교 기준)')) : r.kind === 'alt' ? (__T('plan27.k065', '같은 총수입을 급여로 받을 때')) : (__T('plan27.k066', '올해(2026) 기준표를 적용한 값'));
        xl += `<div class="xn v2xn${r.kind === 'cur' ? ' cur' : ''}" data-tip="${tipx}" style="left:${x}px;--c:${TYPE_COLOR[r.type]}"><div class="xr1"><span>${typName(r.type)}</span></div>${r.role === '현재 선택' ? '<small class="rl now">현재 선택</small>' : ''}</div>`;
      } else
      xl += `<div class="xn${r.kind === 'cur' ? ' cur' : ''}" style="left:${x}px;--c:${TYPE_COLOR[r.type]}"><div class="xr1"><span>${r.short || r.label}</span>${badge(r.type)}</div>${r.role ? `<small class="rl ${r.role === '현재 선택' ? 'now' : 'base'}">${r.role}</small>` : ''}</div>`;
      const names = [], thin = [], tot = r.res.gross || 1;
      segV(r.res).forEach(([seg, a, b]) => {
        const y0 = st.series.priceToCoordinate(a), y1 = st.series.priceToCoordinate(b);
        if (y0 === null || y1 === null) return;
        const top = Math.min(y0, y1) + oy, h = Math.abs(y0 - y1), mid = top + h / 2, on = st.hov && st.hov.i === r.i && st.hov.seg === seg;
        const txt = isV2() ? won(r.res[seg] / 12).replace(' 원', '') : (r.res[seg] / tot * 100).toFixed(1) + '%'; // V2 홈: % 대신 월 금액
        if (r.i === last) names.push({ seg, mid, txt, on });
        else if (h >= 22) sl += `<div class="p27-seg${on ? ' on' : ''}" style="left:${xs}px;top:${mid}px"><b>${txt}</b></div>`;
        else thin.push({ seg, mid, txt, on });
      });
      // 얇은 조각의 %는 막대 오른쪽에 색 점+지시선과 함께 표시하고, 서로 14px 이상 떨어지게 위아래로 벌린다
      thin.sort((p, q) => p.mid - q.mid);
      thin.forEach((m, k) => { m.y = k && m.mid - thin[k - 1].y < 14 ? thin[k - 1].y + 14 : m.mid; });
      thin.forEach(m => { sl += `${elbow(xs + bw / 2 + 1, m.mid, m.y, 12)}<div class="p27-seg side${m.on ? ' on' : ''}" style="left:${xs + bw / 2 + 13}px;top:${m.y}px"><i style="background:${STRONG[m.seg]}"></i><b>${m.txt}</b></div>`; });
      // 현재설정 막대: 오른쪽에 '이름 %'를 가는 지시선과 함께 표시 (겹치면 위아래로 벌림)
      names.sort((p, q) => p.mid - q.mid);
      names.forEach((m, k) => { m.y = k && m.mid - names[k - 1].y < 15 ? names[k - 1].y + 15 : m.mid; });
      names.forEach(m => { sl += `${elbow(xs + bw / 2 + 2, m.mid, m.y, 18)}<div class="p27-nm${m.on ? ' on' : ''}" style="left:${xs + bw / 2 + 20}px;top:${m.y}px">${NAME[m.seg]} <b>${m.txt}</b></div>`; });
    });
    $('xlabels').innerHTML = xl; $('seglabels').innerHTML = sl; $('seglabels').className = 'p27-ov';
  }
  function onBarHover(p) {
    const tip = $('tip'); let nh = null;
    if (p && p.point && p.time !== undefined) {
      const row = st.rows.find(r => r.time === p.time);
      const price = row ? st.series.coordinateToPrice(p.point.y) : null;
      if (row && price !== null) {
        const f = segV(row.res).find(([, a, b]) => price >= a && price <= b);
        if (f) nh = { i: row.i, seg: f[0] };
      }
    }
    const changed = (nh && nh.i) !== (st.hov && st.hov.i) || (nh && nh.seg) !== (st.hov && st.hov.seg) || !nh !== !st.hov;
    st.hov = nh;
    if (changed) { clearTimeout(st.pt); st.pt = setTimeout(() => { st.series.applyOptions({ hov: st.hov || { i: -1, seg: '' } }); paintBars(); placeBar(); }, 0); }
    if (!nh) { tip.hidden = true; return; }
    const r = st.rows[nh.i], cur = st.rows.find(x => x.kind === 'cur') || st.rows[st.rows.length - 1], seg = nh.seg, isCur = r.kind === 'cur';
    const R = r.res, G = R.gross || 1;
    const pp = d => Math.abs(d) < 0.05 ? '±0%p' : `${d > 0 ? '+' : ''}${d.toFixed(1)}%p`;
    const line = (k, label, extra) => `<div class="t-row${k === seg ? ' on' : ''}"><span>${label}</span><b>${isV2() ? `${won(R[k] / 12)}(월) <small>연 ${won(R[k])}</small>` : `${won(R[k])} <small>${pc(R[k], G)}</small>`}</b></div>`;
    // 비교: 이 막대가 현재설정보다 얼마나 많고 적은지 (현재설정 = 100%)
    const METRIC = [['gross', (__T('plan27.k067', '1년 총수입')), true], ['tax', (__T('plan27.k022', '소득세')), false], ['hi', (__T('plan27.k023', '건강보험료')), false], ['net', (__T('plan27.k021', '실수령액')), true]];
    const word = (a, b) => Math.abs(a - b) < 5000 ? (__T('plan27.k068', '같음')) : (a > b ? (__T('plan27.k069', '많음')) : (__T('plan27.k070', '적음')));
    let cmp;
    if (!isCur) {
      cmp = `<div class="t-h">${__T('plan27.k071', '현재설정({p0})과 비교 — 이 막대는 현재설정보다', {p0: (won(cur.res.gross))})}</div>` + METRIC.map(([k, name, up]) => `<div class="t-row"><span>${name}</span><b>${pd(R[k], cur.res[k], up)} <small>${won(Math.abs(R[k] - cur.res[k]))} ${word(R[k], cur.res[k])}</small></b></div>`).join('') +
        `<div class="t-row"><span>${__T('plan27.k072', '비중 차이')}</span><b><small>${__T('plan27.k073', '실수령 {p0} · 소득세 {p1} · 건보료 {p2}', {p0: (pp(R.net / G * 100 - cur.res.net / cur.res.gross * 100)), p1: (pp(R.tax / G * 100 - cur.res.tax / cur.res.gross * 100)), p2: (pp(R.hi / G * 100 - cur.res.hi / cur.res.gross * 100))})}</small></b></div>`;
    } else {
      const others = st.rows.filter(x => x.kind !== 'cur');
      cmp = others.length ? `<div class="t-h">${__T('plan27.k074', '다른 막대는 현재설정({p0})보다', {p0: (won(cur.res.gross))})}</div><table class="t-cmp"><tr><th></th><th>${__T('plan27.k075', '총수입')}</th><th>${__T('plan27.k022', '소득세')}</th><th>${__T('plan27.k025', '건보료')}</th><th>${__T('plan27.k024', '실수령')}</th></tr>` +
        others.map(o => `<tr><td>${o.short || o.label}</td>${METRIC.map(([k, , up]) => `<td>${pd(o.res[k], cur.res[k], up)}</td>`).join('')}</tr>`).join('') + '</table>' : ('<div class="t-sub">' + __T('plan27.k076', '저장한 설정이 없습니다. 현재설정 저장을 눌러 보세요.') + '</div>');
    }
    const inc = r.inc || { fin: 0, pub: 0, priv: 0, salary: 0 };
    const incRows = [[(__T('plan27.k077', '금융소득')), inc.fin], [(__T('plan27.k078', '공적연금')), inc.pub], [(__T('plan27.k079', '사적연금')), inc.priv]].concat(r.type === 'EMPLOYEE' ? [[(__T('plan27.k080', '연 급여 (월급×12)')), inc.salary]] : []).map(([n, v]) => `<div class="t-row"><span>${n}</span><b>${won(v)} <small>${pc(v, G)}</small></b></div>`).join('');
    tip.innerHTML = `<div class="t-name">${r.label} ${badge(r.type)} <small>${r.sub}</small></div>` +
      `<div class="t-big">${won(R.gross)}</div><div class="t-sub">${__T('plan27.k081', '1년 총수입 (세금·건보료 내기 전) · 한 달 {p0}', {p0: (won(R.gross / 12))})}</div>` +
      `<div class="t-sel"><i style="background:${STRONG[seg]}"></i>${NAME[seg]} <b>${pc(R[seg], G)}</b></div>` +
      `<div class="t-sep"></div>${line('tax', '소득세')}${line('hi', '건강보험료')}<div class="t-sep"></div>` +
      `<div class="t-row${seg === 'net' ? ' on' : ''}"><span>${__T('plan27.k082', '실수령액 1년')}</span><b>${won(R.net)} <small>${pc(R.net, G)}</small></b></div><div class="t-row${seg === 'net' ? ' on' : ''}"><span>${__T('plan27.k083', '실수령액 한 달')}</span><b>${won(R.net / 12)}</b></div>` +
      `<div class="t-sep"></div><div class="t-h">${__T('plan27.k084', '총수입 구성 (1년)')}</div>${incRows}<div class="t-sep"></div>${cmp}`;
    tip.hidden = false;
    // 말풍선은 선택한 조각을 가리지 않도록 막대 옆(오른쪽에 자리가 없으면 왼쪽)에 둔다.
    const w = $('chartbox').clientWidth, [tx, ty] = paneOff('chart');
    const ts = st.bar.timeScale(), bx = ts.logicalToCoordinate(POS(nh.i)) + tx, half = Math.abs((ts.logicalToCoordinate(1) || 0) - (ts.logicalToCoordinate(0) || 0)) * 0.4 + 16;
    const left = bx + half + tip.offsetWidth <= w - 4 ? bx + half : bx - half - tip.offsetWidth;
    tip.style.left = Math.max(4, left) + 'px';
    // 말풍선이 막대 그래프 칸보다 길어도 잘리지 않게, 화면(창) 안에서만 위치를 제한한다.
    const cbr = $('chartbox').getBoundingClientRect(), vh = window.innerHeight || 800;
    let topPx = p.point.y + ty - tip.offsetHeight / 2;
    topPx = Math.min(topPx, vh - cbr.top - tip.offsetHeight - 6);
    topPx = Math.max(topPx, 6 - cbr.top);
    tip.style.top = topPx + 'px';
  }

  // ---------- 2) 영역 그래프 ----------
  function ensureArea() {
    if (st.area || !window.LightweightCharts) return;
    const LW = window.LightweightCharts, o = chartOpts(90);
    o.localization = { priceFormatter: p => won(p * 1e4).replace(' 원', '') };
    o.crosshair = { horzLine: { visible: false, labelVisible: false } };
    st.area = LW.createChart($('area'), o);
    const mk = c => st.area.addSeries(LW.AreaSeries, { lineColor: STRONG[c], topColor: COLOR[c], bottomColor: COLOR[c], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: zeroBase });
    st.aseries = { hi: mk('hi'), tax: mk('tax'), net: mk('net') };
    st.area.subscribeCrosshairMove(onAreaHover);
    st.area.subscribeClick(p => {
      if (p.time === undefined) return; const pt = st.areaPts[Math.round(p.time / 86400) - 1]; if (!pt) return;
      st.val[st.axis] = pt.v; $('r_' + st.axis).value = pt.v; render();
    });
    new ResizeObserver(() => fitArea()).observe($('area'));
  }
  function fitArea() {
    if (!st.area || !st.areaPts.length) return;
    st.area.timeScale().setVisibleLogicalRange({ from: 0, to: st.areaPts.length - 1 });
    placeArea();
  }
  function renderArea() {
    ensureArea(); if (!st.area) return;
    const [key, label, min, max, step] = SL.find(s => s[0] === st.axis) || SL[2];
    const pts = [];
    for (let v = min, idx = 0; v <= max; v += step, idx++) {
      let r; try { r = calc(st.r27.values, inputs({ type: st.type, val: Object.assign({}, st.val, { [key]: v }) })); } catch (e) { return; }
      pts.push({ v, idx, r, time: 86400 * (idx + 1) });
    }
    st.areaPts = pts;
    st.aseries.hi.setData(pts.map(p => ({ time: p.time, value: (p.r.net + p.r.tax + p.r.hi) / 1e4 })));
    st.aseries.tax.setData(pts.map(p => ({ time: p.time, value: (p.r.net + p.r.tax) / 1e4 })));
    st.aseries.net.setData(pts.map(p => ({ time: p.time, value: p.r.net / 1e4 })));
    fitArea(); requestAnimationFrame(fitArea);
    $('areaTitle').textContent = `${__T('plan27.k085', '{p0}이(가) 달라지면 (다른 값은 지금 그대로)', {p0: (label)})}`;
  }
  function placeArea() {
    if (!st.area || !st.areaPts.length) return;
    const [key, , min, max, step] = SL.find(s => s[0] === st.axis), ts = st.area.timeScale(), [ox, oy] = paneOff('area');
    // 눈금 사이 값(예: 연봉÷12)도 그릴 수 있게 앞뒤 눈금의 좌표를 보간한다 (소수 눈금은 차트가 좌표를 주지 않음)
    const X = v => {
      const f = (v - min) / step, lo = Math.floor(f), hi = Math.ceil(f), xa = ts.logicalToCoordinate(lo), xb = ts.logicalToCoordinate(hi);
      if (xa === null || xb === null) return null;
      return ox + xa + (xb - xa) * (f - lo);
    };
    const Y = v => { const y = st.aseries.net.priceToCoordinate(v / 1e4); return y === null ? null : y + oy; };
    let xl = '', ov = '';
    for (let k = 0; k <= 5; k++) { const v = min + Math.round(k * (max - min) / 5 / step) * step, x = X(v); if (x !== null) xl += `<span style="left:${x}px">${manLabel(v)}</span>`; }
    let ti = 0;
    const pw = paneOff('area')[2], side = x => (x - ox > pw * 0.6 ? ' rt' : ''); // 오른쪽에 치우친 선은 글자를 선 왼쪽에 둔다
    (THR[key] || []).forEach(([v, t, only]) => { if (only && only !== st.type) return; const x = X(v); if (x !== null) ov += `<div class="p27-vl thr${side(x)}" style="left:${x}px;--t:${2 + (ti++) * 18}px"><em>${t}</em></div>`; });
    st.saves.forEach((s, i) => { if (!s || s.type !== st.type) return; const x = X(s.val[key]); if (x !== null) ov += `<div class="p27-vl sv${side(x)}" style="left:${x}px;--c:${TYPE_INK[s.type]};--t:${2 + (ti + 1 + i) * 18}px"><em>${esc(slotName(i))} ${manLabel(s.val[key])}</em></div>`; });
    const xc = X(st.val[key]); if (xc !== null) ov += `<div class="p27-vl cur${side(xc)}" style="left:${xc}px;--t:${2 + ti * 18}px"><em>${__T('plan27.k086', '현재 {p0}', {p0: (manLabel(st.val[key]))})}</em></div>`;
    // 면마다 % 전부 표시: 눈금 위치마다 + 현재 위치(금액 포함)
    const band = (pt, x, strong) => {
      let h = '', a = 0;
      ['net', 'tax', 'hi'].forEach(seg => {
        const b = a + pt.r[seg], y0 = Y(a), y1 = Y(b); a = b;
        if (y0 === null || y1 === null) return;
        const hh = Math.abs(y0 - y1); if (hh < (strong ? 20 : 13)) return;
        h += `<div class="p27-al${strong ? ' cur' : ''}" style="left:${x}px;top:${(y0 + y1) / 2}px"><b>${pc(pt.r[seg], pt.r.gross)}</b>${strong && hh >= 34 ? `<small>${won(pt.r[seg])}</small>` : ''}</div>`;
      });
      return h;
    };
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const v = min + Math.round(f * (max - min) / step) * step, x = X(v), pt = st.areaPts[Math.round((v - min) / step)];
      if (x !== null && pt && (xc === null || Math.abs(x - xc) > 60)) ov += band(pt, x, false);
    }
    const cpt = st.areaPts[Math.round((st.val[key] - min) / step)]; if (xc !== null && cpt) ov += band(cpt, xc + 46, true);
    $('axlabels').innerHTML = xl; $('areaov').innerHTML = ov;
  }
  function onAreaHover(p) {
    const tip = $('atip');
    const pt = p && p.point && p.time !== undefined ? st.areaPts[Math.round(p.time / 86400) - 1] : null;
    if (!pt) { tip.hidden = true; return; }
    const r = pt.r, label = (SL.find(s => s[0] === st.axis) || [])[1], [tx, ty] = paneOff('area');
    tip.innerHTML = `<div class="t-name">${label} <b>${manLabel(pt.v)}</b>${__T('plan27.k087', '일 때')} <small>${__T('plan27.k088', '(클릭하면 이 값으로 이동)')}</small></div>` +
      ['net', 'tax', 'hi'].map(k => `<div class="t-row"><span><i style="background:${STRONG[k]}"></i>${NAME[k]}</span><b>${pc(r[k], r.gross)} <small>${__T('plan27.k089', '{p0} (월 {p1})', {p0: (won(r[k])), p1: (won(r[k] / 12))})}</small></b></div>`).join('');
    tip.hidden = false;
    const w = $('areabox').clientWidth;
    tip.style.left = Math.max(4, Math.min(p.point.x + tx + 18, w - tip.offsetWidth - 4)) + 'px';
    tip.style.top = Math.max(4, p.point.y + ty - 20) + 'px';
  }

  // ---------- 절세 조합 찾기 ----------
  // 금융소득 + 사적연금 합계(T)를 고정하고 금융소득을 10만 원씩 바꿔 가며 세금+건보료를 계산한다.
  // 절세 조합 찾기는 선택한 '비교 기준'의 저장값(월 보수월액·공적연금·재산세 과표·금융·사적연금)만 쓴다. 슬라이더 값은 쓰지 않는다.
  const finBase = () => baseState();
  const finVal = (fin, priv) => Object.assign({}, finBase().val, { fin, priv });
  function findPlans(T, type) {
    const out = [];
    // 슬라이더 눈금(금융 100만, 사적연금 50만)에 맞는 값만 후보로 삼는다 (불러왔을 때 슬라이더와 계산값이 어긋나지 않게)
    for (let fin = Math.ceil(Math.max(0, T - 6000) / 100) * 100; fin <= Math.min(T, 10000); fin += 100) {
      const priv = T - fin; if (priv < 0 || priv > 6000 || priv % 50) continue;
      const res = calc(st.r27.values, inputs({ type, val: finVal(fin, priv) }));
      out.push({ fin, priv, res, cost: res.tax + res.hi });
    }
    return out;
  }
  function openFinder() {
    $('fin').innerHTML = `<div class="p27-pop-h">${__T('plan27.k090', '절세 조합 찾기')} <small>${__T('plan27.k091', '(선택한')} <b>${__T('plan27.k048', '비교 기준')}</b>${__T('plan27.k092', '의 저장값(월 보수월액·공적연금·재산세 과표)을 그대로 쓰고, 총액을 맞춘 채 금융소득·사적연금 조합만 최적화합니다. 슬라이더 값은 쓰지 않습니다)')}</small></div>` +
      `<div class="p27-fin-in"><span id="finSal"></span><span class="p27-plus">+</span><label>${__T('plan27.k093', '금융소득 + 사적연금 합계')} <input id="finT" type="number" min="0" max="16000" step="100"> ${__T('plan27.k094', '만원 (1년)')}</label><span id="finTot"></span></div>` +
      `<div class="muted-small" style="margin:-4px 0 8px">${__T('plan27.k095', '나머지 생활비는 예금 원금·ISA 등 세금·건보료가 안 붙는 돈에서 꺼낸다고 봅니다. 합계는 금융소득 최대 1억 + 사적연금 최대 6,000만 범위입니다.')}</div><div id="finRes"></div>`;
    st.finT = null; fillFinder();
  }
  // 비교 기준이 직장이 아닐 때의 직장 표: 저장된 월급(지역 설정에 남아 있던 기본값일 뿐)은 쓰지 않고,
  // 같은 총수입에서 공적연금을 뺀 금액(Rt)을 월급·금융소득·사적연금으로 나눠 받는 경우를 모두 계산한다. 월급은 1만 원 단위.
  function planTableFlex(base, baseRes, refCost, baseTotal, T, curT) {
    const B = base.val, Rt = baseTotal - B.pub, type = 'EMPLOYEE';
    const title = `<div class="p27-ft-h">${badge(type)}<b>${typName(type)}</b><small>${__T('plan27.k096', '월급은 고정하지 않고 총수입에 맞춰 계산 · 공적연금 {p0} · 총수입 {p1} 고정', {p0: (manLabel(B.pub)), p1: (manLabel(baseTotal))})}</small></div>`;
    if (Rt <= 0) return title + ('<div class="t-sub" style="padding:8px 4px">' + __T('plan27.k097', '공적연금만으로 이미 총수입을 넘어서 월급을 계산할 수 없습니다.') + '</div>');
    const all = [];
    for (let fin = 0; fin <= Math.min(Rt, 10000); fin += 100) for (let priv = 0; priv <= Math.min(6000, Rt - fin); priv += 50) {
      const sal = Math.round((Rt - fin - priv) / 12), res = calc(st.r27.values, inputs({ type, val: Object.assign({}, B, { fin, priv, salary: sal }) }));
      all.push({ fin, priv, sal, res, cost: res.tax + res.hi });
    }
    if (!all.length) return title + ('<div class="t-sub" style="padding:8px 4px">' + __T('plan27.k098', '이 총수입으로는 계산할 수 없습니다.') + '</div>');
    const best = all.reduce((m, x) => x.cost < m.cost - 1 ? x : m, all[0]);
    const bestTax = all.reduce((m, x) => x.res.tax < m.res.tax - 1 ? x : m, all[0]);
    const salOnly = all.find(x => x.fin === 0 && x.priv === 0);
    const cap = Math.min(1500, Math.floor(Rt / 50) * 50), salPriv = all.find(x => x.fin === 0 && x.priv === cap);
    const cands = [{ name: (__T('plan27.k099', '세금+건보료가 가장 적은 조합')), save: (__T('plan27.k100', '직장 절세 최소')), x: best }, { name: (__T('plan27.k101', '세금만 가장 적은 조합')), save: (__T('plan27.k102', '직장 세금 최소')), x: bestTax }, { name: (__T('plan27.k103', '월급만 받기')), save: (__T('plan27.k104', '직장 월급만')), x: salOnly }, { name: `${__T('plan27.k105', '월급 + 사적연금 {p0} (저율 한도)', {p0: (lab(cap))})}`, save: (__T('plan27.k106', '직장 월급+연금')), x: salPriv }].filter(c => c.x);
    const rows = [];
    cands.forEach(c => { const same = rows.find(r => r.x.fin === c.x.fin && r.x.priv === c.x.priv); if (same) same.name += ' · ' + c.name; else rows.push(Object.assign({}, c)); });
    const canCmp = T === curT, two = v => `<td>${won(v)}<small>${__T('plan27.k107', '월 {p0}', {p0: (won(v / 12))})}</small></td>`;
    const note = (canCmp ? `<p class="p27-ft-note">${__T('plan27.k108', '같은 총수입({p0})일 때 직장가입자의 가장 적은 조합은 비교 기준({p1})보다 세금+건보료가', {p0: (manLabel(baseTotal)), p1: (typName(base.type))})} <b>${won(Math.abs(best.cost - refCost))}</b> ${best.cost < refCost ? (__T('plan27.k109', '적습니다')) : (__T('plan27.k110', '많습니다'))}.</p>` : '') +
      ('<p class="p27-ft-note">' + __T('plan27.k111', '월급은 1만 원 단위로 반올림하므로 총수입이 몇만 원 차이날 수 있습니다.') + '</p>');
    return title + `<table class="p27-ft"><colgroup><col style="width:23%"><col style="width:11%"><col style="width:11%"><col style="width:11%"><col style="width:12%"><col style="width:11%"><col style="width:10%"><col style="width:11%"></colgroup><thead><tr><th>${__T('plan27.k112', '조합')}</th><th>${__T('plan27.k113', '총수입 (연)')}</th><th>${__T('plan27.k114', '세금')}</th><th>${__T('plan27.k023', '건강보험료')}</th><th>${__T('plan27.k115', '세금+건보료')}</th><th>${__T('plan27.k024', '실수령')}</th><th>${__T('plan27.k116', '비교 기준 대비')}</th><th></th></tr></thead><tbody>` +
      rows.map(r => {
        const x = r.x, R = x.res, d = x.cost - refCost, same = o => o.fin === x.fin && o.priv === x.priv;
        const tags = (same(bestTax) ? ('<span class="p27-mini t">' + __T('plan27.k117', '세금만 최소') + '</span>') : '') + (same(best) ? ('<span class="p27-mini c">' + __T('plan27.k118', '세금+건보료 최소') + '</span>') : '');
        return `<tr${same(best) ? ' class="best"' : ''}><td class="l"><b>${r.name}</b><small>${__T('plan27.k119', '월급 월 {p0} · 금융 {p1} · 사적연금 {p2}', {p0: (manLabel(x.sal)), p1: (manLabel(x.fin)), p2: (manLabel(x.priv))})}</small>${tags}</td>` +
          `<td>${won(R.gross)}<small>${__T('plan27.k107', '월 {p0}', {p0: (won(R.gross / 12))})}</small></td>${two(R.tax)}${two(R.hi)}<td><b>${won(x.cost)}</b><small>${__T('plan27.k120', '총수입의 {p0}', {p0: (pc(x.cost, R.gross))})}</small></td>${two(R.net)}` +
          (canCmp ? `<td>${Math.abs(d) < 5000 ? '<span class="p27-flat">같음</span>' : `<b>${won(Math.abs(d))} ${d < 0 ? '적음' : '많음'}</b>`}</td>` : '<td><span class="p27-flat">-</span></td>') +
          `<td class="acts"><button type="button" data-fload="${x.fin},${x.priv},${type},${x.sal}">${__T('plan27.k055', '불러오기')}</button><button type="button" data-fsave="${x.fin},${x.priv},${type},${x.sal}" data-name="${r.save}">${__T('plan27.k121', '슬롯에 저장')}</button></td></tr>`;
      }).join('') + '</tbody></table>' + note;
  }
  // 한 가입자 유형의 결과 표 — 두 표 모두 '급여 포함 총수입'(= 비교 기준의 총수입)에 맞춘다.
  //  직장: 월 보수월액·공적연금 고정, 금융+사적연금 = 총수입 − 연 급여 − 공적연금
  //  지역: 공적연금 고정,            금융+사적연금 = 총수입 − 공적연금
  //  비교 기준과 같은 유형의 표는 맨 위에 '비교 기준 값' 줄을 둔다.
  function planTable(type, T, curT) {
    const base = finBase(), B = base.val, sameType = base.type === type;
    const baseRes = calc(st.r27.values, inputs({ type: base.type, val: B })), refCost = baseRes.tax + baseRes.hi;
    const baseTotal = (base.type === 'EMPLOYEE' ? B.salary * 12 : 0) + B.pub + T; // 만원
    if (type === 'EMPLOYEE' && !sameType) return planTableFlex(base, baseRes, refCost, baseTotal, T, curT); // 지역 기준이면 저장된 월급(기본값)을 쓰지 않는다
    const Tt = Math.round((baseTotal - (type === 'EMPLOYEE' ? B.salary * 12 : 0) - B.pub) / 50) * 50; // 이 표에서 금융+사적연금으로 채울 금액
    const head = type === 'LOCAL' ? `${__T('plan27.k122', '재산세 과표 {p0} · 공적연금 {p1} · 총수입 {p2} 고정', {p0: (manLabel(B.property)), p1: (manLabel(B.pub)), p2: (manLabel(baseTotal))})}` : `${__T('plan27.k123', '월 보수월액 {p0} (연 {p1}) · 공적연금 {p2} · 총수입 {p3} 고정', {p0: (manLabel(B.salary)), p1: (manLabel(B.salary * 12)), p2: (manLabel(B.pub)), p3: (manLabel(baseTotal))})}`;
    const title = `<div class="p27-ft-h">${badge(type)}<b>${typName(type)}</b><small>${head}</small></div>`;
    const all = Tt >= 0 ? findPlans(Tt, type) : [];
    if (!all.length) return title + `<div class="t-sub" style="padding:8px 4px">${Tt < 0 ? '월 보수월액·공적연금만으로 이미 총수입을 넘어서 맞출 수 없습니다.' : '이 총수입으로는 계산할 수 없습니다 (금융 1억 + 사적연금 6,000만 범위).'}</div>`;
    const best = all.reduce((m, x) => x.cost < m.cost - 1 ? x : m, all[0]);
    const bestTax = all.reduce((m, x) => x.res.tax < m.res.tax - 1 ? x : m, all[0]);
    const goal = Math.min(Tt, 1000), capped = all.reduce((m, x) => Math.abs(x.fin - goal) < Math.abs(m.fin - goal) ? x : m, all[0]);
    const pre = type === 'LOCAL' ? (__T('plan27.k026', '지역')) : (__T('plan27.k027', '직장'));
    const cands = [{ name: (__T('plan27.k099', '세금+건보료가 가장 적은 조합')), save: `${__T('plan27.k124', '{p0} 절세 최소', {p0: (pre)})}`, x: best }, { name: (__T('plan27.k101', '세금만 가장 적은 조합')), save: `${__T('plan27.k125', '{p0} 세금 최소', {p0: (pre)})}`, x: bestTax }, { name: (__T('plan27.k126', '금융소득 1,000만 이하로 묶기')), save: `${__T('plan27.k127', '{p0} 금융1천이하', {p0: (pre)})}`, x: capped }, { name: (__T('plan27.k128', '금융소득으로만 받기')), save: `${__T('plan27.k129', '{p0} 금융만', {p0: (pre)})}`, x: all[all.length - 1] }];
    const rows = [];
    cands.forEach(c => { const same = rows.find(r => r.x.fin === c.x.fin); if (same) same.name += ' · ' + c.name; else rows.push(Object.assign({}, c)); });
    const canCmp = T === curT; // 합계를 바꿔 본 경우엔 비교 기준과 같은 총수입이 아니므로 대비를 표시하지 않음
    if (sameType && canCmp) rows.unshift({ name: (__T('plan27.k130', '비교 기준 값')), save: '', ref: true, x: { fin: B.fin, priv: B.priv, res: baseRes, cost: refCost } });
    const note = (canCmp && !sameType ? `<p class="p27-ft-note">${__T('plan27.k131', '같은 총수입({p0})일 때 {p1}의 가장 적은 조합은 비교 기준({p2})보다 세금+건보료가', {p0: (manLabel(baseTotal)), p1: (typName(type)), p2: (typName(base.type))})} <b>${won(Math.abs(best.cost - refCost))}</b> ${best.cost < refCost ? (__T('plan27.k109', '적습니다')) : (__T('plan27.k110', '많습니다'))}.</p>` : '') +
      (best.fin === bestTax.fin ? '' : `<p class="p27-ft-note"><b>${__T('plan27.k132', '세금만')}</b> ${__T('plan27.k133', '보면')} <b>${__T('plan27.k134', '금융 {p0} + 사적 {p1}', {p0: (lab(bestTax.fin)), p1: (lab(bestTax.priv))})}</b>${__T('plan27.k135', '이 가장 적고(세금 {p0}),', {p0: (won(bestTax.res.tax))})} <b>${__T('plan27.k136', '건보료까지 합치면')}</b> <b>${__T('plan27.k134', '금융 {p0} + 사적 {p1}', {p0: (lab(best.fin)), p1: (lab(best.priv))})}</b>${__T('plan27.k137', '이 가장 적습니다({p0}). 순서가 바뀐 이유: 뒤쪽 조합은 세금이 {p1} 더 많지만 건보료가 {p2} 적기 때문입니다.', {p0: (won(best.cost)), p1: (won(Math.max(0, best.res.tax - bestTax.res.tax))), p2: (won(Math.max(0, bestTax.res.hi - best.res.hi)))})}</p>`);
    const two = v => `<td>${won(v)}<small>${__T('plan27.k107', '월 {p0}', {p0: (won(v / 12))})}</small></td>`;
    return title + `<table class="p27-ft"><colgroup><col style="width:23%"><col style="width:11%"><col style="width:11%"><col style="width:11%"><col style="width:12%"><col style="width:11%"><col style="width:10%"><col style="width:11%"></colgroup><thead><tr><th>${__T('plan27.k112', '조합')}</th><th>${__T('plan27.k113', '총수입 (연)')}</th><th>${__T('plan27.k114', '세금')}</th><th>${__T('plan27.k023', '건강보험료')}</th><th>${__T('plan27.k115', '세금+건보료')}</th><th>${__T('plan27.k024', '실수령')}</th><th>${__T('plan27.k116', '비교 기준 대비')}</th><th></th></tr></thead><tbody>` +
      rows.map(r => {
        const x = r.x, R = x.res, d = x.cost - refCost;
        const tags = r.ref ? '' : (x.fin === bestTax.fin ? ('<span class="p27-mini t">' + __T('plan27.k117', '세금만 최소') + '</span>') : '') + (x.fin === best.fin ? ('<span class="p27-mini c">' + __T('plan27.k118', '세금+건보료 최소') + '</span>') : '');
        return `<tr${!r.ref && x.fin === best.fin ? ' class="best"' : ''}><td class="l"><b>${r.name}</b><small>${__T('plan27.k138', '금융 {p0} · 사적연금 {p1}', {p0: (manLabel(x.fin)), p1: (manLabel(x.priv))})}</small>${tags}</td>` +
          `<td>${won(R.gross)}<small>${__T('plan27.k107', '월 {p0}', {p0: (won(R.gross / 12))})}</small></td>${two(R.tax)}${two(R.hi)}<td><b>${won(x.cost)}</b><small>${__T('plan27.k120', '총수입의 {p0}', {p0: (pc(x.cost, R.gross))})}</small></td>${two(R.net)}` +
          (r.ref ? ('<td><span class="p27-flat">' + __T('plan27.k139', '기준') + '</span></td>') : canCmp ? `<td>${Math.abs(d) < 5000 ? '<span class="p27-flat">같음</span>' : `<b>${won(Math.abs(d))} ${d < 0 ? '적음' : '많음'}</b>`}</td>` : '<td><span class="p27-flat">-</span></td>') +
          `<td class="acts"><button type="button" data-fload="${x.fin},${x.priv},${type}">${__T('plan27.k055', '불러오기')}</button>${r.save ? `<button type="button" data-fsave="${x.fin},${x.priv},${type}" data-name="${r.save}">${__T('plan27.k121', '슬롯에 저장')}</button>` : ''}</td></tr>`;
      }).join('') + '</tbody></table>' + note;
  }
  function fillFinder() {
    if ($('fin').hidden || !$('finRes')) return;
    const base = finBase(), B = base.val, curT = B.fin + B.priv, T = Math.round((st.finT === null ? curT : st.finT) / 50) * 50, inp = $('finT');
    if (document.activeElement !== inp) inp.value = st.finT === null ? curT : st.finT;
    const order = base.type === 'EMPLOYEE' ? ['EMPLOYEE', 'LOCAL'] : ['LOCAL', 'EMPLOYEE'];
    $('finSal').innerHTML = base.type === 'EMPLOYEE' ? `<b>${__T('plan27.k140', '월 급여 {p0}', {p0: (manLabel(B.salary))})}</b><small>${__T('plan27.k141', '연 {p0} · 비교 기준 {p1} 저장값', {p0: (manLabel(B.salary * 12)), p1: (esc(base.name))})}</small>` : `<b>${__T('plan27.k142', '재산세 과표 {p0}', {p0: (manLabel(B.property))})}</b><small>${__T('plan27.k143', '지역가입자 · 비교 기준 {p0} 저장값', {p0: (esc(base.name))})}</small>`;
    const first = order[0], tot = first === 'LOCAL' ? B.pub + T : B.salary * 12 + B.pub + T;
    $('finTot').innerHTML = `= <b>${__T('plan27.k144', '총액 {p0}', {p0: (manLabel(tot))})}</b><small>${__T('plan27.k145', '{p0}공적연금 {p1} + 합계 {p2}', {p0: (first === 'LOCAL' ? '' : `${__T('plan27.k146', '연 급여 {p0} +', {p0: (lab(B.salary * 12))})} `), p1: (lab(B.pub)), p2: (lab(T))})}</small>`;
    $('finRes').innerHTML = order.map(t => planTable(t, T, curT)).join('');
  }

  // ---------- 3) 무엇이 바뀌었나 ----------
  function renderChanges(b, cb, c26, c27, alt) {
    const chips = [];
    if (b.type !== st.type) chips.push(`${__T('plan27.k147', '가입자 유형 {p0} → {p1}', {p0: (typName(b.type)), p1: (typName(st.type))})}`);
    else relevant().forEach(s => { const o = b.val[s[0]], n = st.val[s[0]]; if (o !== n) chips.push(`${s[1].replace(/ \(.*/, '')} ${manLabel(o)} → <b>${manLabel(n)}</b> (${n > o ? '+' : '-'}${manLabel(Math.abs(n - o))})`); });
    const card = k => {
      const v = c27[k], o = cb[k], up = UPGOOD[k];
      const mo = !!$('v2Kpis'); // V2 홈: 카드는 월 금액, 연 금액은 마우스오버
      return `<div class="p27-kpi" style="--c:${STRONG[k]}"${mo ? ` ${__T('plan27.k150', 'data-tip="연 {p0}\n한 달 {p1}\n{p2} 대비 연 {p3}"', {p0: (won(v)), p1: (won(v / 12)), p2: (esc(b.name)), p3: (won(v - o))})}` : ''}><div class="k1"><span>${NAME[k]}${mo ? (__T('plan27.k151', '(월)')) : ''}</span><b>${won(mo ? v / 12 : v)}</b></div><small>${__T('plan27.k148', '{p0}총수입의 {p1}', {p0: (mo ? '' : `${__T('plan27.k149', '한 달 {p0} ·', {p0: (won(v / 12))})} `), p1: (pc(v, c27.gross))})}</small>` +
        (mo && Math.abs(v - o) < 5000 ? '' : `<div class="p27-kd">${__T('plan27.k152', '{p0} 대비 {p1} ({p2}) · 비중 {p3} →', {p0: (esc(b.name)), p1: (pd(v, o, up)), p2: (dEl(mo ? (v - o) / 12 : v - o, up)), p3: (pc(o, cb.gross))})} <b>${pc(v, c27.gross)}</b></div>`) + '</div>'; // V2 홈: 변화 없으면 이 줄을 숨김
    };
    const diffs = REQUIRED.filter(k => st.r26.values[k] !== st.r27.values[k]);
    const dtext = diffs.length ? `${__T('plan27.k153', '※ 올해와 2027 기준표가 다른 항목: {p0}. 그래서 같은 입력이라도 2027년은 건보료 {p1}, 소득세 {p2} 차이입니다. (2027 세금 기준은 아직 확정 전이라 올해 값을 그대로 쓴 추정치입니다.)', {p0: (diffs.map(k => `${KEYNAME[k] || k} ${rate(k, st.r26.values[k])} → ${rate(k, st.r27.values[k])}`).join(', ')), p1: (sign(c27.hi - c26.hi)), p2: (sign(c27.tax - c26.tax))})}` : (__T('plan27.k154', '※ 올해와 2027 기준표가 같아 두 해의 결과가 같습니다.'));
    $('ruleNote').textContent = dtext;
    let altHtml = '';
    if (alt) {
      const a = alt.res, d = (a.tax + a.hi) - (c27.tax + c27.hi), dn = a.net - c27.net;
      const word = (v, p, q) => Math.abs(v) < 5000 ? (__T('plan27.k068', '같음')) : (v > 0 ? p : q);
      altHtml = `<div class="p27-alt"><b>${__T('plan27.k155', '같은 총수입 {p0}을 급여(월 {p1})로 받으면', {p0: (won(c27.gross)), p1: (won(c27.gross / 12))})}</b>` +
        `<span>${__T('plan27.k156', '세금 {p0} · 건보료 {p1} · 실수령 {p2}', {p0: (won(a.tax)), p1: (won(a.hi)), p2: (won(a.net))})} <small>${__T('plan27.k157', '(월 {p0})', {p0: (won(a.net / 12))})}</small></span>` +
        `<span class="p27-altd">${__T('plan27.k158', '지금(지역)보다 세금+건보료')} <b>${won(Math.abs(d))} ${word(d, (__T('plan27.k069', '많음')), (__T('plan27.k070', '적음')))}</b> ${__T('plan27.k159', '· 실수령 월')} <b>${won(Math.abs(dn / 12))} ${word(dn, (__T('plan27.k069', '많음')), (__T('plan27.k070', '적음')))}</b></span></div>`;
    }
    $('changes').innerHTML =
      `<div class="p27-chg"><b class="p27-chg-t">${__T('plan27.k160', '무엇이 바뀌었나')}</b><span class="p27-cmpnote">${__T('plan27.k048', '비교 기준')} <b>${esc(b.name)}</b> → <b>${__T('plan27.k161', '지금 설정')}</b></span>${chips.length ? chips.map(c => `<span class="p27-chip">${c}</span>`).join('') : `<span class="p27-none">${__T('plan27.k162', '{p0}과 같은 값입니다. 슬라이더를 움직이면 어디가 얼마나 바뀌는지 여기에 나옵니다.', {p0: (esc(b.name))})}</span>`}</div>` +
      ($('v2Kpis') ? '' : `<div class="p27-kpis">${card('net')}${card('tax')}${card('hi')}</div>`) + altHtml;
    if ($('v2Kpis')) $('v2Kpis').innerHTML = `<div class="p27-kpis">${card('net')}${card('tax')}${card('hi')}</div>`;
    { const sm = document.querySelector('.v2-cond > summary'); if (sm) sm.setAttribute('data-tip', ($('changes').innerText + '\n' + $('alerts').innerText).replace(/\n{2,}/g, '\n').trim()); }
  }

  // ---------- 4) 상세 비교표 (비교 기준 = 27년 현재설정) ----------
  function renderTable(cur) {
    const cols = st.rows, n = cols.length;
    const vs = (c, other, base, up) => c.kind === 'cur' ? ('<small class="p27-vs">' + __T('plan27.k163', '비교 기준 (100%)') + '</small>') : `<small class="p27-vs">${__T('plan27.k164', '현재설정 대비 {p0}', {p0: (pd(other, base, up))})}</small>`;
    const money = (c, v, key) => `<b>${won(v)}</b><small>${__T('plan27.k165', '한 달 {p0} · 총수입의 {p1}', {p0: (won(v / 12)), p1: (pc(v, c.res.gross))})}</small>` + vs(c, v, cur.res[key], UPGOOD[key]);
    const cell = (c, html) => `<td${c.kind === 'cur' ? ' class="cur"' : ''}>${html}</td>`;
    const row = (title, cls, f) => `<tr class="${cls}"><th scope="row">${title}</th>${cols.map(c => cell(c, f(c))).join('')}</tr>`;
    const ded = c => c.res.tax + c.res.hi;
    const subTax = c => `${__T('plan27.k166', '금융 {p0}', {p0: (won(c.res.taxFin))})}<br>${__T('plan27.k167', '사적연금 {p0}', {p0: (won(c.res.taxPriv))})}<br>${__T('plan27.k168', '공적연금 {p0}', {p0: (won(c.res.taxPublic))})}` + (c.type === 'EMPLOYEE' ? `<br>${__T('plan27.k169', '근로 {p0}', {p0: (won(c.res.taxEarned))})}` : '');
    const subHi = c => c.type === 'LOCAL' ? `${__T('plan27.k170', '소득분 {p0}', {p0: (won(c.res.hiIncome))})}<br>${__T('plan27.k171', '재산분 {p0}', {p0: (won(c.res.hiProperty))})}` : `${__T('plan27.k172', '보수분 {p0}', {p0: (won(c.res.hiBase))})}<br>${__T('plan27.k173', '보수 외 소득분 {p0}', {p0: (won(c.res.hiExtra))})}`;
    $('cmp').style.minWidth = (n <= 5 ? 130 + n * 150 : 120 + n * 112) + 'px'; // 막대가 많아도 현재설정 열까지 한 화면에 보이게 열 폭을 줄임
    $('cmp').innerHTML = `<colgroup><col class="c0">${cols.map(() => '<col>').join('')}</colgroup><thead><tr><th>${__T('plan27.k174', '항목')}</th>${cols.map(c => `<th class="${c.kind === 'cur' ? 'cur' : ''}" style="border-top:4px solid ${TYPE_INK[c.type]}">${c.label} ${badge(c.type)}<small>${c.sub}</small></th>`).join('')}</tr></thead><tbody>` +
      row((__T('plan27.k175', '가입자 유형')), 'p27-r-x', c => badge(c.type) + ' ' + typName(c.type)) +
      row((__T('plan27.k067', '1년 총수입') + '<small>' + __T('plan27.k176', '세금·건보료 내기 전') + '</small>'), 'p27-r-x', c => `<b>${won(c.res.gross)}</b><small>${__T('plan27.k177', '한 달 {p0}', {p0: (won(c.res.gross / 12))})}</small>` + vs(c, c.res.gross, cur.res.gross, true)) +
      row((__T('plan27.k178', '└ 총수입 구성')), 'p27-sub', c => `${__T('plan27.k179', '금융소득 {p0}', {p0: (won(c.inc.fin))})}<br>${__T('plan27.k168', '공적연금 {p0}', {p0: (won(c.inc.pub))})}<br>${__T('plan27.k167', '사적연금 {p0}', {p0: (won(c.inc.priv))})}` + (c.type === 'EMPLOYEE' ? `<br>${__T('plan27.k180', '급여(연) {p0}', {p0: (won(c.inc.salary))})}` : '')) +
      row((__T('plan27.k021', '실수령액')), 'p27-r-net', c => money(c, c.res.net, 'net')) +
      row((__T('plan27.k022', '소득세')), 'p27-r-tax', c => money(c, c.res.tax, 'tax')) +
      row((__T('plan27.k181', '└ 소득세 내역')), 'p27-sub', subTax) +
      row((__T('plan27.k023', '건강보험료') + '<small>' + __T('plan27.k182', '장기요양 포함') + '</small>'), 'p27-r-hi', c => money(c, c.res.hi, 'hi')) +
      row((__T('plan27.k183', '└ 건강보험료 내역')), 'p27-sub', subHi) +
      row((__T('plan27.k184', '공제 합계') + '<small>' + __T('plan27.k185', '소득세 + 건강보험료') + '</small>'), 'p27-r-sum', c => `<b>${won(ded(c))}</b><small>${__T('plan27.k165', '한 달 {p0} · 총수입의 {p1}', {p0: (won(ded(c) / 12)), p1: (pc(ded(c), c.res.gross))})}</small>` + vs(c, ded(c), ded(cur), false)) +
      `</tbody>`;
  }

  // 같은 총수입을 월급(직장가입자)으로 받는다고 보고 다시 계산한다 (재산·금융·연금 항목은 없는 것으로)
  function employeeEquiv(g) {
    const res = calc(st.r27.values, { type: 'EMPLOYEE', property: 0, monthlySalary: g / 12, fin: 0, pub: 0, priv: 0 });
    return { kind: 'alt', label: (__T('plan27.k186', '같은 금액을 급여로')), short: (__T('plan27.k187', '급여로')), sub: `${__T('plan27.k188', '직장가입자 · 월급 {p0}', {p0: (won(g / 12))})}`, type: 'EMPLOYEE', inc: { fin: 0, pub: 0, priv: 0, salary: g }, res };
  }
  const incomeOf = (type, val) => ({ fin: man(val.fin), pub: man(val.pub), priv: man(val.priv), salary: type === 'EMPLOYEE' ? man(val.salary) * 12 : 0 });
  // ---------- 전체 ----------
  function render() {
    renderPop();
    const b = baseState();
    relevant().forEach(s => {
      $('o_' + s[0]).textContent = manLabel(st.val[s[0]]);
      const d = $('d_' + s[0]), diff = st.val[s[0]] - (b.val[s[0]] || 0);
      if (b.type === st.type && diff) { d.textContent = `${__T('plan27.k189', '{p0} 대비 {p1}{p2}', {p0: (b.name), p1: (diff > 0 ? '▲ +' : '▼ -'), p2: (manLabel(Math.abs(diff)))})}`; d.className = 'p27-d ' + (diff > 0 ? 'up' : 'down'); } else { d.textContent = ''; d.className = 'p27-d'; }
    });
    $('ruleBadge').textContent = st.r26 && st.r27 ? `${__T('plan27.k190', '2026 {p0} · 2027 {p1}(추정 기준)', {p0: (st.r26.tax_rule_version), p1: (st.r27.tax_rule_version)})}` : (__T('plan27.k191', '기준표 확인 중'));
    if (st.err) { setStatus(st.err, true); return; }
    if (!st.r26 || !st.r27) return;
    let cb, c26, c27, saved = [], alt = null;
    try {
      const inp = inputs(); c27 = calc(st.r27.values, inp); c26 = calc(st.r26.values, inp); cb = calc(st.r27.values, inputs(b));
      if (st.type === 'LOCAL') alt = employeeEquiv(c27.gross);
      if (st.baseSel === 'init') saved.push({ kind: 'init', role: (__T('plan27.k048', '비교 기준')), label: (__T('plan27.k051', '처음 값')), short: (__T('plan27.k051', '처음 값')), sub: (__T('plan27.k192', '이 화면을 연 처음 값 · 27년 기준')), type: b.type, inc: incomeOf(b.type, b.val), res: cb });
      st.saves.forEach((s, i) => { if (!s || (st.onlySame && s.type !== st.type && st.baseSel !== i)) return; saved.push({ kind: 'save', slot: i, role: st.baseSel === i ? (__T('plan27.k048', '비교 기준')) : '', label: slotName(i), sub: (__T('plan27.k193', '27년 기준')), type: s.type, inc: incomeOf(s.type, s.val), res: calc(st.r27.values, inputs(s)) }); });
    } catch (e) { setStatus(e.message, true); return; }
    setStatus(st.msg || ''); st.msg = '';
    $('alerts').innerHTML = c27.warn.map(w => `<span class="p27-badge${w.bad ? ' bad' : ''}">${w.bad ? '🚨' : '⚠️'} ${w.text}</span>`).join('');
    renderChanges(b, cb, c26, c27, alt);
    $('selNote').innerHTML = `<b>${__T('plan27.k194', '지금 선택')}</b> ${__T('plan27.k195', '{p0} {p1} · 금융 {p2} · 공적 {p3} · 사적 {p4} · {p5}', {p0: (badge(st.type)), p1: (typName(st.type)), p2: (lab(st.val.fin)), p3: (lab(st.val.pub)), p4: (lab(st.val.priv)), p5: (st.type === 'LOCAL' ? (__T('plan27.k196', '재산') + ' ') + lab(st.val.property) : (__T('plan27.k197', '월급') + ' ') + lab(st.val.salary))})}` +
      `<span class="sep">|</span><b>${__T('plan27.k048', '비교 기준')}</b> ${esc(b.name)}<span class="sep">|</span>${__T('plan27.k198', '막대 높이는')} <b>${__T('plan27.k199', '현재설정 총수입 = 100%')}</b> ${__T('plan27.k200', '기준{p0}', {p0: (st.onlySame ? (' ' + __T('plan27.k201', '· 선택한 가입자 유형만 표시')) : '')})}`;
    ensureBar();
    st.base = c27.gross || 1;
    st.rows = saved.concat([{ kind: 'y26', label: (__T('plan27.k202', '올해 (2026)')), short: (__T('plan27.k203', '올해')), sub: (__T('plan27.k204', '현재 입력 · 2026 기준표')), type: st.type, inc: incomeOf(st.type, st.val), res: c26 }].concat(alt ? [alt] : []).concat([{ kind: 'cur', role: (__T('plan27.k205', '현재 선택')), label: (__T('plan27.k206', '27년 현재설정')), short: (__T('plan27.k207', '현재설정')), sub: (__T('plan27.k208', '지금 값 · 비교 기준')), type: st.type, inc: incomeOf(st.type, st.val), res: c27 }])).map((r, i) => Object.assign(r, { i, time: 86400 * (3 * i + 1) }));
    // V2 홈: 막대는 '현재 상태' 와 바로 옆 '직장(같은 금액을 급여로)' 두 개만 보여 준다.
    if (document.body.classList.contains('v2-home')) { const same26 = ['net', 'tax', 'hi'].every(k => Math.round(c26[k] / 12 / 10000) === Math.round(c27[k] / 12 / 10000)); /* 월 만원 단위로 같게 보이면 같은 막대 */ const ord = same26 ? { cur: 0, alt: 1 } : { y26: 0, cur: 1, alt: 2 }; /* 올해와 현재설정이 같으면 같은 막대를 두 번 그리지 않음 */ st.rows = st.rows.filter(r => r.kind in ord).sort((a, b) => ord[a.kind] - ord[b.kind]); st.rows = st.rows.map((r, i) => Object.assign(r, { i, time: 86400 * (3 * i + 1) })); }
    if (st.series) { st.bar.applyOptions({ localization: { priceFormatter: barFmt(st.base) } }); paintBars(); fitBar(); requestAnimationFrame(fitBar); }
    renderArea();
    renderTable(st.rows.find(x => x.kind === 'cur') || st.rows[st.rows.length - 1]);
    const tc = $('v2TaxCards');
    if (tc) tc.innerHTML = [[(__T('plan27.k209', '실수령액(월)')), c27.net], [(__T('plan27.k210', '소득세(월)')), c27.tax], [(__T('plan27.k211', '건강보험료(월)')), c27.hi]].map(([n, v]) => `<div class="v2-taxcard"><span>${n}</span><b>${won(v / 12)}</b></div>`).join('');
    { const th = document.querySelector('.v2-taxhead h2'); if (th) th.setAttribute('data-tip', `${__T('plan27.k212', '실수령액(월) {p0} · 연 {p1}\n소득세(월) {p2} · 연 {p3}\n건강보험료(월) {p4} · 연 {p5}', {p0: (won(c27.net / 12)), p1: (won(c27.net)), p2: (won(c27.tax / 12)), p3: (won(c27.tax)), p4: (won(c27.hi / 12)), p5: (won(c27.hi))})}`); }
    fillFinder();
    $('notes').innerHTML = (__T('plan27.k213', '※ 설계서 기준: 사적연금은 건보료에서 제외, 지역가입자 금융소득은 1,000만 원 초과 시 전액 합산. 직장가입자는 근로소득세(근로소득공제·세액공제, 기본공제 본인만)를 포함하며 4대보험 근로자 부담분·각종 공제·장기요양 경감·정산은 반영하지 않았습니다. 확정 세액·고지액이 아니며 종목·비중을 추천하지 않습니다. 차트:') + ' ' + '<a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a>');
  }

  async function init() {
    buildSliders(); syncMode();
    st.saves = readSaves();
    const last = st.saves.reduce((m, s, i) => s && !s.seed && (m < 0 || (s.t || 0) >= (st.saves[m].t || 0)) ? i : m, -1);
    st.baseSel = last >= 0 ? last : 'init';
    const rebase = () => { if (st.baseSel === 'init') { st.init = Object.assign({}, st.val); st.initType = st.type; } };
    $('mLocal').addEventListener('click', () => { st.type = 'LOCAL'; rebase(); syncMode(); render(); });
    $('mEmp').addEventListener('click', () => { st.type = 'EMPLOYEE'; st.axis = 'salary'; rebase(); syncMode(); render(); }); // 직장 전환 시 월 보수월액 축을 먼저 보여 줌
    $('onlySame').addEventListener('change', e => { st.onlySame = e.target.checked; render(); });
    $('axisSel').addEventListener('change', e => { st.axis = e.target.value; render(); });
    const pop = $('pop'), btn = $('pickBtn');
    const fin = $('fin'), fbtn = $('finBtn');
    const closeFin = () => { fin.hidden = true; };
    const closePop = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', ev => { ev.stopPropagation(); closeFin(); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden)); });
    fbtn.addEventListener('click', ev => { ev.stopPropagation(); closePop(); fin.hidden = !fin.hidden; if (!fin.hidden) openFinder(); });
    document.addEventListener('click', ev => { if (!ev.target.closest('#pickWrap')) closePop(); if (!ev.target.closest('#finWrap')) closeFin(); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { closePop(); closeFin(); } });
    fin.addEventListener('input', ev => { if (ev.target.id === 'finT') { st.finT = Math.max(0, Math.min(16000, Math.round(Number(ev.target.value) || 0))); fillFinder(); } });
    fin.addEventListener('click', ev => {
      ev.stopPropagation();
      const b = ev.target.closest('button'); if (!b) return;
      const l = b.getAttribute('data-fload'), sv = b.getAttribute('data-fsave');
      if (l !== null) { const [f, p, ty, sl] = l.split(','), F = Number(f), P = Number(p); setVals(ty, sl === undefined ? finVal(F, P) : Object.assign(finVal(F, P), { salary: Number(sl) })); st.msg = `${__T('plan27.k214', '{p0} · 금융 {p1} · 사적연금 {p2}을 불러왔습니다.', {p0: (typName(ty)), p1: (manLabel(F)), p2: (manLabel(P))})}`; render(); }
      if (sv !== null) { const [f, p, ty, sl] = sv.split(','), { i, over } = saveToSlot(ty, sl === undefined ? finVal(Number(f), Number(p)) : Object.assign(finVal(Number(f), Number(p)), { salary: Number(sl) }), b.getAttribute('data-name')); done(`${__T('plan27.k215', '{p0}에 {p1}했습니다. ({p2})', {p0: (slotName(i)), p1: (over ? (__T('plan27.k216', '덮어 저장')) : (__T('plan27.k217', '저장'))), p2: (b.getAttribute('data-name'))})}`); }
    });
    const done = m => { st.msg = m; writeSaves() || (st.msg = m + (' ' + __T('plan27.k218', '(이 브라우저에 저장하지 못해 이번 화면에서만 유지됩니다)'))); render(); };
    pop.addEventListener('change', ev => { const i = ev.target.getAttribute('data-name'); if (i !== null && st.saves[i]) { st.saves[i].name = ev.target.value.trim().slice(0, 12); st.saves[i].seed = false; done((__T('plan27.k219', '이름을 바꿨습니다.'))); } });
    pop.addEventListener('click', ev => {
      ev.stopPropagation(); // 팝업 안 클릭은 바깥 클릭(닫기)으로 처리하지 않는다 (다시 그리면서 대상 요소가 사라지기 때문)
      if (ev.target.closest('input')) return;
      const b = ev.target.closest('button');
      if (b) {
        const prev = st.confirm; st.confirm = null;
        if (b.id === 'snap') {
          const { i, over } = saveToSlot(st.type, st.val, '');
          st.baseSel = i; done(`${__T('plan27.k220', '{p0}에 {p1}했습니다.', {p0: (slotName(i)), p1: (over ? (__T('plan27.k216', '덮어 저장')) : (__T('plan27.k217', '저장')))})}`); return;
        }
        const l = b.getAttribute('data-load'), o = b.getAttribute('data-over'), d = b.getAttribute('data-del');
        if (l !== null && st.saves[l]) { setVals(st.saves[l].type, st.saves[l].val); st.baseSel = Number(l); st.msg = `${__T('plan27.k221', '{p0}을 불러왔습니다.', {p0: (slotName(Number(l)))})}`; render(); return; }
        if (o !== null && st.saves[o]) {
          if (prev && prev.k === 'over' && prev.i === Number(o)) { Object.assign(st.saves[o], { seed: false, type: st.type, val: Object.assign({}, st.val), t: Date.now() }); st.baseSel = Number(o); done(`${__T('plan27.k222', '{p0}을 지금 값으로 수정했습니다.', {p0: (slotName(Number(o)))})}`); } else { st.confirm = { k: 'over', i: Number(o) }; render(); }
          return;
        }
        if (d !== null && st.saves[d]) {
          if (prev && prev.k === 'del' && prev.i === Number(d)) { const nm = slotName(Number(d)); st.saves[d] = null; if (st.baseSel === Number(d)) st.baseSel = 'init'; done(`${__T('plan27.k223', '{p0}을 삭제했습니다.', {p0: (nm)})}`); } else { st.confirm = { k: 'del', i: Number(d) }; render(); }
          return;
        }
        return;
      }
      const row = ev.target.closest('[data-pick]');
      if (row) { const p = row.getAttribute('data-pick'); st.baseSel = p === 'init' ? 'init' : Number(p); st.confirm = null; closePop(); render(); }
    });
    render();
    try { [st.r26, st.r27] = await Promise.all([fetchRules(2026), fetchRules(2027)]); st.err = ''; }
    catch (e) { st.err = (__T('plan27.k224', '계산할 수 없습니다 —') + ' ') + e.message; }
    render();
  }
  // 홈(탭)에 들어 있을 때는 숨은 탭에서 그래프를 만들면 폭이 0이라 깨지고 첫 화면도 느려진다 → 세금 탭을 처음 열 때 시작한다.
  let started = false;
  const start = () => { if (started || !document.getElementById('sliders')) return; started = true; init(); }; // 계산 함수(P27)만 빌려 쓰는 화면에는 슬라이더가 없어 시작하지 않는다
  if (document.getElementById("homeTab-tax")) window.__initPlan27 = start;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
