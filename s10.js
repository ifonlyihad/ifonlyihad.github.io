window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 10 내 프로필 — 시안 원본 마크업, 저장은 기존 localStorage(ifonlyi.profile.v1 / myinfo.v1)와 호환. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('profile'), K = 'ifonlyi.profile.v1', M = 'ifonlyi.myinfo.v1';
  function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function wr(k, x) { try { localStorage.setItem(k, JSON.stringify(x)); return true; } catch (e) { return false; } }
  // 프로필 값 읽기: 저장된 값이 없으면 기본 프로필(최초 사용자 템플릿과 같은 값)로 시작하고, 예전 글자형 값(5억·300만)은 이 화면의 숫자 칸(억·만원)으로 바꿔 보여 준다.
  var DEF = { age: (__T('s10.k001', '50대 중반')), status: (__T('s10.k002', '은퇴')), health: (__T('s10.k003', '지역가입자')), assets: [(__T('s10.k004', '예금·적금')), (__T('s10.k005', '연금'))], wealth: (__T('s10.k006', '3억~5억 원')), expense: (__T('s10.k007', '200만~300만 원')), income: (__T('s10.k007', '200만~300만 원')), property: (__T('s10.k008', '5억~10억 원')) };
  function krw(t) { t = String(t == null ? '' : t).replace(/[,\s원이상이하]/g, ''); if (!t) return 0; var one = function (u) { var m = /^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만)?$/.exec(u); if (!m || (!m[1] && !m[2])) { var d = parseFloat(u); return isNaN(d) ? 0 : d; } return parseFloat(m[1] || 0) * 1e8 + parseFloat(m[2] || 0) * 1e4; }; var a = t.split('~').map(one).filter(function (v) { return v > 0; }); return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function ageNum(t) { t = String(t || ''); var m = /(\d+)\s*세/.exec(t); if (m) return +m[1]; m = /(\d+)대\s*(초반|중반|후반)?/.exec(t); return m ? +m[1] + ({ '초반': 2, '중반': 5, '후반': 8 }[m[2]] || 5) : 0; }
  function ageOpt(n) { return !n ? '' : n < 40 ? (__T('s10.k009', '30대')) : n < 45 ? (__T('s10.k010', '40대 초반')) : n < 50 ? (__T('s10.k011', '40대 후반')) : n < 55 ? (__T('s10.k012', '50대 초반')) : n < 60 ? (__T('s10.k013', '50대 후반')) : (__T('s10.k014', '60대 이상')); }
  function prof() {
    var s = rd(K), p = s && typeof s === 'object' ? s : JSON.parse(JSON.stringify(DEF));
    var o = ageOpt(ageNum(p.age)); if (o) p.age = o;
    if (p.wealthEok == null && krw(p.wealth)) p.wealthEok = Math.round(krw(p.wealth) / 1e8);
    if (p.expenseMan == null && krw(p.expense)) p.expenseMan = Math.round(krw(p.expense) / 1e4);
    if (p.incomeMan == null && krw(p.income)) p.incomeMan = Math.round(krw(p.income) / 1e4);
    if (p.propertyEok == null && krw(p.property)) p.propertyEok = Math.round(krw(p.property) / 1e7) / 10;
    return p;
  }
  X.goBtns(sec, { '은퇴 계산 보기': 'retire.html' });
  var form = sec.querySelector('form'), sels = form.querySelectorAll('select'), nums = form.querySelectorAll('input'), fs = form.querySelectorAll('fieldset'), p = prof(), my = rd(M) || {};
  var NK = ['wealthEok', 'expenseMan', 'incomeMan', 'propertyEok'], SK = ['age', 'status', 'health'];
  SK.forEach(function (k, i) { var has = Array.prototype.some.call(sels[i].options, function (o) { return o.text === p[k]; }); sels[i].selectedIndex = has ? Array.prototype.findIndex.call(sels[i].options, function (o) { return o.text === p[k]; }) : -1; if (!has) sels[i].insertAdjacentHTML('afterbegin', ('<option value="" selected>' + __T('s10.k015', '선택 안 함') + '</option>')); });
  NK.forEach(function (k, i) { nums[i].value = p[k] != null ? p[k] : ''; });
  // 재산 과세표준(억원): 0.1억 단위. 아파트 이름으로 찾아 넣을 수 있다.
  if (window.AptPicker && nums[3]) {
    nums[3].step = '0.1';
    var apt = document.createElement('div'); apt.className = 'sm:col-span-2 flex flex-wrap items-center gap-2'; apt.setAttribute('data-i18n-done', '1');
    apt.innerHTML = '<button type="button" class="btn-quiet text-[11px]">' + __T('apt.find', '아파트 이름으로 찾기') + '</button><span class="text-[10px] text-quiet" aria-live="polite"></span>';
    var host = nums[3].closest('label'); host.parentNode.insertBefore(apt, host.nextSibling);
    apt.querySelector('button').addEventListener('click', function () {
      window.AptPicker.open(function (r) {
        var eok = Math.round(r.base / 1e7) / 10; nums[3].value = eok;
        apt.querySelector('span').textContent = __T('apt.filled', '{p0} 전용 {p1}㎡ 과세표준 {p2} → {p3}억원을 넣었습니다. 프로필 저장을 눌러야 저장됩니다.', { p0: r.name, p1: r.size, p2: window.AptPicker.man(r.base / 1e4), p3: eok });
      });
    });
  }
  function toggles(f, on) { f.querySelectorAll('button').forEach(function (b) { var t = b.textContent.trim(), s = on.indexOf(t) >= 0; b.setAttribute('aria-pressed', s); b.classList.toggle('chip-active', s); var ic = b.querySelector('svg'); if (ic) ic.style.display = s ? '' : 'none'; b.addEventListener('click', function () { var q = !b.classList.contains('chip-active'); b.classList.toggle('chip-active', q); b.setAttribute('aria-pressed', q); if (ic) ic.style.display = q ? '' : 'none'; }); }); }
  toggles(fs[0], p.assets || []); toggles(fs[1], my.interest || []);
  function picked(f) { return Array.prototype.filter.call(f.querySelectorAll('button'), function (b) { return b.classList.contains('chip-active'); }).map(function (b) { return b.textContent.trim(); }); }
  var msg = form.querySelector('p'), tag = sec.querySelector('.rounded-full span, span.inline-flex');
  form.addEventListener('submit', function (e) {
    e.preventDefault(); var q = rd(K) || {};
    SK.forEach(function (k, i) { q[k] = sels[i].value ? sels[i].options[sels[i].selectedIndex].text : ''; });
    NK.forEach(function (k, i) { q[k] = nums[i].value === '' ? null : Number(nums[i].value); });
    q.wealth = q.wealthEok == null ? '' : q.wealthEok + (__T('s10.k016', '억')); q.expense = q.expenseMan == null ? '' : q.expenseMan + (__T('s10.k017', '만')); q.income = q.incomeMan == null ? '' : q.incomeMan + (__T('s10.k017', '만')); q.property = q.propertyEok == null ? '' : q.propertyEok + (__T('s10.k016', '억'));
    q.assets = picked(fs[0]); var ok = wr(K, q) && wr(M, { interest: picked(fs[1]) });
    X.set(msg, ok ? (__T('s10.k018', '프로필을 저장했습니다. 오늘의 요약에도 반영됩니다.')) : (__T('s10.k019', '이 브라우저에 저장하지 못했습니다(저장 공간 차단/부족).')));
  });
})();
