window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 내 프로필 기본값 → 각 메뉴 입력칸. 프로필(localStorage ifonlyi.profile.v1)이 있으면 그 값으로, 없으면 아래 기본 프로필로 시작한다.
   입력칸은 aria-label 로 찾고, 값을 넣은 뒤 input 이벤트를 보내 화면 계산이 그 값으로 다시 돌게 한다. 사용자가 직접 바꾸면 그 값이 우선한다. */
(function () {
  'use strict';
  if (window.__ifoPDefault) return;
  window.__ifoPDefault = 1;
  var KEY = 'ifonlyi.profile.v1';
  // 저장된 프로필이 없을 때 쓰는 기본 프로필(최초 사용자 템플릿과 같은 값)
  var DEFAULT = { age: (__T('pdefault.k001', '50대 중반')), status: (__T('pdefault.k002', '은퇴')), health: (__T('pdefault.k003', '지역가입자')), wealth: (__T('pdefault.k004', '3억~5억 원')), expense: (__T('pdefault.k005', '200만~300만 원')), income: (__T('pdefault.k005', '200만~300만 원')), property: (__T('pdefault.k006', '5억~10억 원')) };

  function read() {
    try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p && typeof p === 'object') return p; } catch (e) { /* 저장소 사용 불가 */ }
    return DEFAULT;
  }
  // "3억~5억 원", "5억", "300만", "200만~300만 원" → 원(범위는 가운데 값). 읽지 못하면 0
  function krw(s) {
    s = String(s == null ? '' : s).replace(/[,\s원이상이하]/g, '');
    if (!s) return 0;
    var one = function (t) {
      var m = /^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만)?$/.exec(t);
      if (!m || (!m[1] && !m[2])) { var d = parseFloat(t); return isNaN(d) ? 0 : d; }
      return (parseFloat(m[1] || 0) * 1e8) + (parseFloat(m[2] || 0) * 1e4);
    };
    var parts = s.split('~').map(one).filter(function (v) { return v > 0; });
    if (!parts.length) return 0;
    return parts.reduce(function (a, b) { return a + b; }, 0) / parts.length;
  }
  function age(s) {
    s = String(s || '');
    var m = /(\d+)\s*세/.exec(s); if (m) return +m[1];
    m = /(\d+)대\s*(초반|중반|후반)?/.exec(s); if (!m) return 0;
    return +m[1] + ({ '초반': 2, '중반': 5, '후반': 8 }[m[2]] || 5);
  }
  function put(label, v) {
    if (!(v > 0)) return;
    var el = document.querySelector('input[aria-label="' + label + '"]');
    if (!el || touched) return;
    var min = el.min === '' ? -Infinity : +el.min, max = el.max === '' ? Infinity : +el.max;
    el.value = String(Math.min(max, Math.max(min, v)));
    el.dataset.pdefault = '1';
    if (el.type === 'range' && max > min) el.style.setProperty('--range-progress', ((+el.value - min) / (max - min) * 100) + '%');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // 라벨 글자로 입력칸 찾기(aria-label 이 없는 화면용). 라벨 안의 첫 숫자 입력칸에 넣는다.
  function putByLabel(text, v) {
    if (!(v > 0)) return;
    var ls = document.querySelectorAll('label');
    for (var i = 0; i < ls.length; i++) {
      if ((ls[i].textContent || '').replace(/\s+/g, ' ').trim().indexOf(text) !== 0) continue;
      var el = ls[i].querySelector('input'); if (!el || touched) continue;
      el.value = String(v); el.dataset.pdefault = '1';
      el.dispatchEvent(new Event('input', { bubbles: true })); return;
    }
  }
  function putPrefix(prefix, v) {
    if (!(v > 0)) return;
    var el = document.querySelector('input[aria-label^="' + prefix + '"]');
    if (!el || touched) return;
    var max = el.max === '' ? Infinity : +el.max;
    el.value = String(Math.min(max, v)); el.dataset.pdefault = '1';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // 사용자가 직접 만지면(실제 입력 이벤트) 더 이상 덮어쓰지 않는다. 화면이 값을 늦게 다시 그려도 기본값이 유지되도록 몇 번 다시 넣는다.
  var touched = false;
  ['input', 'change', 'pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, function (e) { if (e.isTrusted) touched = true; }, true); });
  function apply() {
    var p = read(), a = age(p.age), exp = p.expenseMan != null ? p.expenseMan * 1e4 : krw(p.expense), wealth = p.wealthEok != null ? p.wealthEok * 1e8 : krw(p.wealth), inc = p.incomeMan != null ? p.incomeMan * 1e4 : krw(p.income);
    put((__T('pdefault.k007', '현재 나이')), a);
    put((__T('pdefault.k008', '은퇴 예정 나이')), a ? (p.status === '은퇴' ? a : Math.max(60, a)) : 0);
    put((__T('pdefault.k009', '월 생활비')), Math.round(exp / 100000) * 100000);
    put((__T('pdefault.k010', '현재 금융자산')), Math.round(wealth / 100000000) * 100000000);
    put((__T('pdefault.k011', '기타 월소득 월 금액 (만원)')), Math.round(inc / 10000));
    // 27년 절세: 월 소득을 연 만원으로. 은퇴 상태면 연금 소득(공적연금), 아니면 근로·기타 과세소득으로 본다.
    var incYearMan = Math.round(inc * 12 / 10000 / 10) * 10;
    if (p.status === '은퇴') putPrefix((__T('pdefault.k012', '공적연금')), incYearMan); else putPrefix((__T('pdefault.k013', '근로·기타 과세소득')), incYearMan);
    // 수수료·연보수: 평가액(만원)을 내 금융자산으로
    putByLabel((__T('pdefault.k014', '평가액 (만원)')), Math.round(wealth / 10000));
  }
  function start() { [0, 600, 1800, 4000].forEach(function (ms) { setTimeout(function () { if (!touched) apply(); }, ms); }); }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
