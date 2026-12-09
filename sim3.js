// 절세 시뮬레이션: 27년 절세계획과 같은 기준표(/api/v1/public/taxcalc/rules)·계산식(P27)을 쓴다.
// 사적연금 분리과세 = P27.calc(priv=연 수령액), 종합과세 = 같은 기준표로 기본공제 후 누진세율 적용. 모든 값은 추정치.
'use strict';
(function () {
  const $ = id => document.getElementById(id), won = n => Math.round(n).toLocaleString('ko-KR') + '원';
  let rules = null, way = 'pension';
  async function load() {
    const y = new Date().getFullYear();
    for (const yy of [y + 1, y, y - 1]) {
      try {
        const r = await fetch('/api/v1/public/taxcalc/rules?year=' + yy, { cache: 'no-store' });
        const d = await r.json();
        if (r.ok && d.values && !window.P27.missingKeys(d.values).length) return { v: d.values, year: yy };
      } catch (e) { /* 다음 해 시도 */ }
    }
    return null;
  }
  function compute(v, monthlyMan, type) {
    const annual = Math.max(0, monthlyMan) * 10000 * 12, s = 1 + v.local_income_surtax_rate;
    const sep = window.P27.calc(v, { type: type === 'emp' ? 'EMPLOYEE' : 'LOCAL', fin: 0, pub: 0, priv: annual, property: 0, monthlySalary: 0 });
    const compTax = window.P27.prog(v, Math.max(0, annual - v.basic_personal_deduction)) * s;
    return { annual, pension: { tax: sep.tax, hi: sep.hi }, comp: { tax: compTax } };
  }
  function render() {
    const out = $('simNet'), sub = $('simTax');
    if (!rules) { out.textContent = '기준표 없음'; sub.textContent = '세금 기준표를 불러오지 못해 계산하지 않았습니다.'; return; }
    const r = compute(rules.v, Number($('simMonthly').value), $('simInsurance').value);
    const t = way === 'comp' ? r.comp.tax : r.pension.tax, hi = way === 'comp' ? null : r.pension.hi;
    out.textContent = won((r.annual - t - (hi || 0)) / 12) + ' / 월';
    sub.textContent = '연 수령 ' + won(r.annual) + ' · 세금 ' + won(t) + (hi == null ? ' · 건보료 미반영' : ' · 건보료 ' + won(hi)) + ' (' + rules.year + '년 기준, 추정)';
    const c = $('simCmp');
    if (c) c.innerHTML = '<div class="flex flex-wrap items-center justify-between gap-2"><span>사적연금 분리과세 세금</span><b>' + won(r.pension.tax) + '</b></div><div class="flex flex-wrap items-center justify-between gap-2"><span>종합과세 세금(다른 소득 없음 가정)</span><b>' + won(r.comp.tax) + '</b></div>' +
      '<p class="text-[12px] text-quiet">두 방식의 세금 차이: ' + won(r.comp.tax - r.pension.tax) + ' (양수면 분리과세가 적음). 사적연금은 기준표 규칙상 건보 소득에서 제외됩니다.</p>';
  }
  function bind() {
    const m = $('simMonthly'), g = $('simRange');
    g.addEventListener('input', () => { m.value = g.value; render(); });
    m.addEventListener('input', () => { g.value = m.value; render(); });
    $('simInsurance').addEventListener('change', render);
    document.querySelectorAll('[data-way]').forEach(b => b.addEventListener('click', () => {
      way = b.dataset.way; document.querySelectorAll('[data-way]').forEach(x => x.classList.toggle('chip-active', x === b)); render();
    }));
  }
  async function init() { bind(); rules = await load(); render(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
