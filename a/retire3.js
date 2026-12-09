/* 은퇴 생활비: 기존 상세 화면(plan.js)과 같은 Go WASM 엔진(ifoPlanCalculate)·같은 기준표·같은 요청 형식을 쓴다. 입력은 핵심 항목만. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, esc = V.esc, n = V.n, won = V.won, ready = false, rules = null, timer = null;
  var man = function (v) { return Math.round(n(v)) * 10000; };
  function eok(v) { v = Math.round(n(v)); var neg = v < 0; v = Math.abs(v); var e = Math.floor(v / 1e8), m = Math.round((v % 1e8) / 1e4); var s = e && m ? e.toLocaleString('ko-KR') + '억 ' + m.toLocaleString('ko-KR') + '만원' : e ? e.toLocaleString('ko-KR') + '억원' : m.toLocaleString('ko-KR') + '만원'; return (neg ? '-' : '') + s; }
  function initWasm() {
    if (!window.Go) return Promise.reject(Error('Go WASM 런타임을 불러오지 못했습니다.'));
    var go = new Go();
    return fetch('/a/taxengine_plan.wasm', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw Error('WASM 계산엔진 파일을 불러오지 못했습니다.'); return r.arrayBuffer(); })
      .then(function (b) { return WebAssembly.instantiate(b, go.importObject); }).then(function (x) { go.run(x.instance); return new Promise(function (res, rej) { var i = 0, t = setInterval(function () { if (window.ifoPlanCalculate) { clearInterval(t); res(); } else if (++i > 100) { clearInterval(t); rej(Error('WASM 계산엔진 초기화 시간 초과')); } }, 25); }); })
      .then(function () { ready = true; });
  }
  function loadRules(year) {
    if (rules && rules.asked === year) return Promise.resolve(rules);
    var tries = [], ys = []; for (var y = year; y >= Math.max(2024, year - 3); y--) ys.push(y);
    return ys.reduce(function (p, y) { return p.then(function (ok) { if (ok) return ok; return fetch('/api/v1/public/taxcalc/rules?year=' + y, { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.values || !Object.keys(d.values).length || !d.tax_rule_version || !d.health_rule_version) throw Error(y + '년 기준표 없음'); d.asked = year; d.used = y; rules = d; return d; }); }).catch(function (e) { tries.push(e.message); return null; }); }); }, Promise.resolve(null))
      .then(function (d) { if (!d) throw Error('세금 기준표 조회 실패 — ' + tries.join(' / ')); return d; });
  }
  function request(r) {
    var asset = man($('asset').value), h = $('health').value, a = n($('age').value);
    return { scenario: { mode: 'personal', items: [], profile: { taxYear: r.used, mode: 'personal', age: a, healthType: h, basicDeductionCount: 1, pensionTaxChoice: 'low', propertyTaxBase: 0 } },
      plan: { startAge: n($('retireAge').value), monthlyExpense: man($('expense').value), monthlyPublicPension: man($('pubPension').value), monthlyPrivatePension: man($('privPension').value), monthlyOtherIncome: 0, incomeIndexed: false, inflationRate: n($('infl').value), annualReturnRate: n($('rate').value), horizon: Math.round(n($('horizon').value)) || 40, taxableGainRatio: 0, healthTypeAfter: h, drawMode: 'order', accounts: [{ type: 'general', name: '일반계좌', balance: asset }] },
      rules: { values: r.values, tax_rule_version: r.tax_rule_version, health_rule_version: r.health_rule_version } };
  }
  function chart(L) {
    var ys = L.years || [], mx = Math.max.apply(null, ys.map(function (y) { return n(y.endBalance); }).concat([1])), W = 760, H = 180, bw = W / Math.max(ys.length, 1);
    $('rChart').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + (H + 22) + '" width="100%" role="img" aria-label="연말 잔여자산">' + ys.map(function (y, i) { var h = (H - 10) * n(y.endBalance) / mx; return '<g><title>' + y.age + '세 ' + eok(y.endBalance) + '</title><rect x="' + (i * bw + 1) + '" y="' + (H - h) + '" width="' + Math.max(bw - 2, 1) + '" height="' + Math.max(h, 1) + '" rx="2" fill="var(--v3-forest)" opacity=".75"/>' + (i % Math.ceil(ys.length / 10) === 0 ? '<text x="' + (i * bw + bw / 2) + '" y="' + (H + 16) + '" text-anchor="middle" font-size="12" fill="currentColor">' + y.age + '</text>' : '') + '</g>'; }).join('') + '</svg>';
  }
  function render(L) {
    var y1 = L.years[0];
    $('mExp').textContent = eok(y1.monthlyExpense); $('mInc').textContent = eok(y1.monthlyIncome); $('mDraw').textContent = eok(y1.monthlyDraw);
    if (L.depleted) { $('mDep').textContent = L.depletionAge + '세경'; $('mDepNote').textContent = '은퇴 후 약 ' + Math.floor(L.depletionAfterMonths / 12) + '년 ' + (L.depletionAfterMonths % 12) + '개월'; } else { $('mDep').textContent = '소진 없음'; $('mDepNote').textContent = '계산 기간 ' + L.years.length + '년 안에서는 자산이 남습니다.'; }
    $('rRows').innerHTML = L.years.map(function (y) { return '<tr><td>' + y.age + '세</td><td class="r num">' + eok(y.monthlyExpense) + '</td><td class="r num">' + eok(y.monthlyIncome) + '</td><td class="r num">' + eok(y.monthlyDraw) + '</td><td class="r num">' + eok(y.tax) + '</td><td class="r num">' + eok(y.healthPremium) + '</td><td class="r num">' + eok(y.endBalance) + '</td></tr>'; }).join('');
    $('rWarn').innerHTML = (L.warnings || []).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
    chart(L);
  }
  function fail(m) { $('pgStatus').textContent = '계산 실패'; $('rErr').textContent = m; $('rErr').hidden = false; }
  function calc() {
    if (!ready) return; $('rErr').hidden = true; $('pgStatus').textContent = '계산 중…';
    if (n($('retireAge').value) < n($('age').value)) { fail('은퇴 나이는 현재 나이 이상이어야 합니다.'); return; }
    loadRules(new Date().getFullYear()).then(function (r) {
      var out = JSON.parse(window.ifoPlanCalculate(JSON.stringify(request(r))));
      if (out.error) throw Error(out.error + (out.missingRules ? ' · 누락 기준: ' + out.missingRules.join(', ') : ''));
      render(out.living); $('ruleBadge').textContent = r.tax_rule_version + ' · ' + r.health_rule_version + (r.used !== r.asked ? ' (' + r.used + '년 기준표 사용)' : ''); $('pgStatus').textContent = '계산 완료';
    }).catch(function (e) { fail(e.message || String(e)); });
  }
  document.querySelectorAll('main input,main select').forEach(function (el) { el.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(calc, 200); }); });
  initWasm().then(calc).catch(function (e) { fail(e.message || String(e)); });
})();
