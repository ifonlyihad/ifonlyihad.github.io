/* 주택연금 월지급금(data/house_pension.json: 종신·정액형). 간편·은퇴·상세 화면이 같이 쓴다.
   표 사이는 비례, 85세·12억 원 위는 표 끝값, 55세 미만이나 시세 0 은 0. */
(function () {
  'use strict';
  var T = null;
  function lerp(xs, ys, x) { if (x >= xs[xs.length - 1]) return ys[ys.length - 1]; var i = 1; while (xs[i] < x) i++; return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); }
  function monthly(eok, age) {
    if (!T || !(eok > 0) || age < T.ages[0]) return 0;
    var col = T.ages.map(function (_, r) { return lerp([0].concat(T.prices), [0].concat(T.monthly[r]), eok); });
    return Math.round(lerp(T.ages, col, age) * 10000);
  }
  function note(eok, joinAge) {
    if (!(eok > 0)) return '집 시세를 넣으면 은퇴할 때 가입하는 것으로 보고 월 소득에 더해요.';
    if (!T) return '주택연금 표를 불러오지 못했어요.';
    if (joinAge < T.ages[0]) return '은퇴할 때 연소자가 만 ' + joinAge + '세라 가입 나이(55세)가 안 돼 더하지 않았어요.';
    return '주택연금 월 ' + Math.round(monthly(eok, joinAge) / 10000).toLocaleString('ko-KR') + '만원 (가입 연소자 만 ' + joinAge + '세 · 시세 ' + eok + '억 원' + (eok > 12 ? ', 12억 원 값 적용' : '') + ') · 종신 정액형 예시표 기준, 세금·건보료 없음, 가입은 공시가격 12억 원 이하';
  }
  window.HousePension = {
    monthly: monthly, note: note,
    ready: fetch('/data/house_pension.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (t) { T = t; }).catch(function () { /* 안내 문구로 알린다 */ })
  };
})();
