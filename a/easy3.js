/* 간편 은퇴 계산: 기존 계산 API(/api/v1/public/retirement/calculate)를 그대로 쓴다. 입력은 핵심 항목만, 나머지 가정은 기존 화면의 기본값. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, esc = V.esc, n = V.n, timer = null, mid = 1;
  var man = function (v) { return won(n(v)); };
  function acc(type, name, id) { return { type: type, name: name, balance: Math.max(0, n($(id).value)) * 10000 }; }
  function payload() {
    var emp = $('healthType').value === 'employee';
    return { taxYear: new Date().getFullYear(), age: n($('age').value), startAge: n($('startAge').value), horizon: n($('horizon').value), monthlyExpense: n($('expense').value) * 10000, inflationRate: n($('inflation').value),
      monthlyPublicPension: n($('publicPension').value) * 10000, monthlyPrivatePension: n($('privatePension').value) * 10000, monthlyOtherIncome: 0, healthType: $('healthType').value, annualWage: emp ? n($('monthlyWage').value) * 120000 : 0, propertyTaxBase: 0,
      taxableGainRatio: 0.3, accounts: [acc('pension', '연금저축·IRP·DC형', 'aPension'), acc('general', '일반(미국 ETF)', 'aGeneral'), acc('isa', 'ISA', 'aIsa'), acc('us_direct', '미국 직투', 'aUs')],
      annualInterestIncome: 0, annualDividendIncome: 0, generalETFType: 'us_listed', generalReturn: 10, generalDividend: 3, isaReturn: 10, isaDividend: 3, usBuyPrice: 100, usSellPrice: 110, usDividend: 3, pensionReturn: 4, pensionDividend: 3 };
  }
  function dep(l) { return l.depleted ? l.depletionAge + '세 ' + l.depletionMonth + '개월 차' : '기간 내 고갈 없음'; }
  function render(d) {
    var S = d.scenarios, L = S.map(function (s) { return s.living; }), names = ['보수적', '중립적', '공격적'], y0 = function (l) { return (l.years && l.years[0]) || {}; };
    $('eCards').innerHTML = S.map(function (s, i) { var l = L[i]; return '<div class="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface2/40 p-3"><span><strong>' + names[i] + ' · 연 ' + n(s.portfolioReturnRate).toFixed(2) + '%</strong><span class="text-[12px] text-quiet" style="display:block">자산 고갈: ' + esc(dep(l)) + '</span></span><strong class="num">월 ' + man(y0(l).netAnnual / 12) + '</strong></div>'; }).join('');
    var rows = [['계좌잔액 가중 연수익률'].concat(S.map(function (s) { return n(s.portfolioReturnRate).toFixed(2) + '%'; })), ['월 생활비(첫해)'].concat(L.map(function (l) { return man(y0(l).monthlyExpense); })),
      ['예상 세금(월, 첫해)'].concat(L.map(function (l) { return man(n(y0(l).tax) / 12); })), ['예상 건보료(월, 첫해)'].concat(L.map(function (l) { return man(n(y0(l).healthPremium) / 12); })),
      ['월 세후 가용소득(첫해)'].concat(L.map(function (l) { return man(n(y0(l).netAnnual) / 12); })), ['자산 고갈 시점'].concat(L.map(dep)), ['계산 종료 금융자산'].concat(L.map(function (l) { return man(l.balanceAtEnd); }))];
    $('eRows').innerHTML = rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td>' + r.slice(1).map(function (v) { return '<td class="r num">' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('');
    $('eYears').innerHTML = (L[mid].years || []).map(function (y) { return '<tr><td>' + y.yearIndex + '년 차</td><td>' + y.age + '세</td><td class="r num">' + man(y.annualExpense) + '</td><td class="r num">' + man(y.annualIncome) + '</td><td class="r num">' + man(y.drawn) + '</td><td class="r num">' + man(y.tax) + '</td><td class="r num">' + man(y.healthPremium) + '</td><td class="r num">' + man(y.balanceEnd != null ? y.balanceEnd : y.endBalance) + '</td></tr>'; }).join('');
    $('ruleBadge').textContent = (d.taxRuleVersion || '') + (d.healthRuleVersion ? ' · ' + d.healthRuleVersion : ''); $('pgStatus').textContent = '계산 완료';
  }
  function calc() {
    $('eErr').hidden = true; $('pgStatus').textContent = '계산 중…';
    var p = payload();
    try {
      if (p.startAge < p.age) throw Error('은퇴 나이는 현재 나이 이상이어야 합니다.');
      if (p.accounts.every(function (a) { return a.balance === 0; })) throw Error('계좌 잔액을 1개 이상 입력하세요.');
      if (p.healthType === 'employee' && p.annualWage <= 0) throw Error('직장가입자는 월 보수액을 입력해 주세요.');
    } catch (e) { fail(e.message); return; }
    fetch('/api/v1/public/retirement/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw Error(j.error || j.message || '계산에 실패했습니다.'); return j; }); }).then(render).catch(function (e) { fail(e.message); });
  }
  function fail(m) { $('pgStatus').textContent = '계산 실패'; $('eErr').textContent = m + ' 기준표가 없거나 필수 항목이 누락되면 임의로 계산하지 않습니다.'; $('eErr').hidden = false; }
  function sched() { clearTimeout(timer); timer = setTimeout(calc, 250); }
  document.querySelectorAll('main input,main select').forEach(function (el) { el.addEventListener('input', function () { if (el.id === 'healthType') $('wageWrap').hidden = el.value !== 'employee'; sched(); }); });
  $('eLoad').addEventListener('click', function () {
    V.load().then(function (d) {
      if (!d.real) { $('pgStatus').textContent = '불러올 포트폴리오 없음'; return; }
      var s = { pension: 0, isa: 0, general: 0, us: 0 };
      d.accounts.forEach(function (a) { var k = /연금|IRP|DC/i.test(a.type + a.name) ? 'pension' : /ISA/i.test(a.type + a.name) ? 'isa' : 'general'; s[k] += a.total; });
      $('aPension').value = Math.round(s.pension / 10000); $('aIsa').value = Math.round(s.isa / 10000); $('aGeneral').value = Math.round(s.general / 10000); $('aUs').value = 0; sched();
    });
  });
  calc();
})();
