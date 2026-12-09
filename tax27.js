/* 27년 절세계획: 상세 도구(plan27.js)와 같은 기준표(/api/v1/public/taxcalc/rules)·같은 계산식(P27.calc)을 쓴다. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, esc = V.esc, n = V.n, rules = {}, timer = null;
  var y0 = new Date().getFullYear(), years = [y0 + 1, y0, y0 - 1];
  $('tYear').innerHTML = years.map(function (y) { return '<option>' + y + '</option>'; }).join('');
  function load(y) {
    if (rules[y]) return Promise.resolve(rules[y]);
    return fetch('/api/v1/public/taxcalc/rules?year=' + y, { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) {
      if (!r.ok) throw Error(y + '년 기준표 조회 실패 — ' + ((typeof d.error === 'string' && d.error) || r.status));
      var miss = window.P27.missingKeys(d.values); if (miss.length) throw Error(y + '년 기준표 필수 항목 누락(' + miss.length + '개)');
      return (rules[y] = d.values);
    }); });
  }
  function row(k, v) { return '<tr><td>' + esc(k) + '</td><td class="r num">' + won(v) + '</td></tr>'; }
  function render(r, v) {
    var tot = Math.max(r.gross, 1), part = function (lab, val) { return '<div class="flex flex-wrap items-center justify-between gap-2"><span>' + lab + '</span><strong class="num">' + won(val) + ' <span class="text-[12px] text-quiet" style="color:#dce9dc">(' + (val / tot * 100).toFixed(1) + '%)</span></strong></div>'; };
    $('tNet').textContent = won(r.net) + ' / 년'; $('tNetSub').textContent = '월 환산 ' + won(r.net / 12) + ' · 총수입 ' + won(r.gross);
    $('tSplit').innerHTML = part('실수령액', r.net) + part('소득세', r.tax) + part('건강보험료', r.hi);
    $('tTaxRows').innerHTML = row('금융소득 세금', r.taxFin) + row('공적연금 세금', r.taxPublic) + row('사적연금 세금', r.taxPriv) + (r.taxEarned ? row('근로소득 세금', r.taxEarned) : '') + row('합계', r.tax);
    $('tHiRows').innerHTML = (r.hiIncome ? row('소득분', r.hiIncome) : '') + (r.hiProperty ? row('재산분', r.hiProperty) : '') + (r.hiBase ? row('보수월액분', r.hiBase) : '') + (r.hiExtra ? row('보수 외 소득월액분', r.hiExtra) : '') + row('합계(장기요양 포함)', r.hi);
    $('tWarn').innerHTML = r.warn.length ? r.warn.map(function (w) { return '<li class="' + (w.bad ? 'text-bad' : 'text-ink2') + '">' + esc(w.text) + '</li>'; }).join('') : '<li>기준을 넘는 항목이 없습니다.</li>';
  }
  function calc() {
    var y = n($('tYear').value), emp = $('tType').value === 'EMPLOYEE'; $('tErr').hidden = true;
    $('wSal').hidden = !emp; $('wProp').hidden = emp; $('pgStatus').textContent = '계산 중…';
    load(y).then(function (v) {
      var r = window.P27.calc(v, { type: $('tType').value, fin: n($('tFin').value) * 10000, pub: n($('tPub').value) * 10000, priv: n($('tPriv').value) * 10000, property: n($('tProp').value) * 10000, monthlySalary: n($('tSal').value) * 10000 });
      render(r, v); $('yearTag').textContent = y + '년 기준'; $('pgStatus').textContent = '계산 완료';
    }).catch(function (e) { $('pgStatus').textContent = '계산 실패'; $('tErr').textContent = e.message; $('tErr').hidden = false; });
  }
  document.querySelectorAll('main input,main select').forEach(function (el) { el.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(calc, 150); }); });
  calc();
})();
