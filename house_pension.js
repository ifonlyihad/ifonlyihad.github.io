/* 주택연금 월지급금(서버 house_pension 테이블: 종신·정액형). 간편·은퇴·상세 화면이 같이 쓴다.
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
  /* 데이터 업데이트로 이 PC(IndexedDB)에 받아 둔 표를 먼저 읽는다. 없으면 null(서버에서 읽는다). 저장소가 없으면 만들지 않고 닫는다. */
  function pcTable() {
    return new Promise(function (res) {
      try {
        var rq = indexedDB.open('ifonlyi-public-data-v1');
        rq.onupgradeneeded = function () { rq.transaction.abort(); res(null); };
        rq.onerror = function () { res(null); };
        rq.onsuccess = function () {
          var db = rq.result;
          if (!db.objectStoreNames.contains('house_pension')) { db.close(); res(null); return; }
          var g = db.transaction('house_pension').objectStore('house_pension').getAll();
          g.onerror = function () { db.close(); res(null); };
          g.onsuccess = function () {
            db.close(); var rows = g.result || []; if (!rows.length) { res(null); return; }
            var ages = [], prices = [], by = {};
            rows.forEach(function (r) { if (ages.indexOf(r.age) < 0) ages.push(r.age); if (prices.indexOf(r.price) < 0) prices.push(r.price); by[r.age + '|' + r.price] = r.monthly; });
            ages.sort(function (a, b) { return a - b; }); prices.sort(function (a, b) { return a - b; });
            res({ ages: ages, prices: prices, monthly: ages.map(function (a) { return prices.map(function (p) { return by[a + '|' + p] || 0; }); }) });
          };
        };
      } catch (e) { res(null); }
    });
  }
  window.HousePension = {
    monthly: monthly, note: note,
    ready: pcTable().then(function (t) { return t || fetch('/api/v1/public/house-pension', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }); }).then(function (t) { T = t; }).catch(function () { /* 안내 문구로 알린다 */ })
  };
})();
