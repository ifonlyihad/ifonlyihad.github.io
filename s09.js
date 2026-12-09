window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 09 데이터 5단계 — 시안 원본 마크업, 단계 상태는 내 데이터에서 읽는다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('data');
  X.goBtns(sec, { '내 데이터 연결': 'pf-accounts.html', '연결 방법 보기': 'import.html' });
  var CHK = sec.querySelector('.bg-sageSoft svg').outerHTML;
  V.load().then(function (d) {
    var A = d.accounts, H = d.holdings;
    return Promise.all(A.map(function (a) { return Promise.all([V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }), V.J('/api/accounts/' + a.id + '/sold').catch(function () { return []; })]); })).then(function (rs) {
      var divs = rs.reduce(function (s, r) { return s + (r[0] || []).length; }, 0), sold = rs.reduce(function (s, r) { return s + (r[1] || []).length; }, 0);
      var ok = [A.some(function (a) { return a.total > 0; }), A.some(function (a) { return a.principal > 0; }), divs > 0, H.length > 0, H.some(function (h) { return h.buy > 0; }) || sold > 0];
      var done = ok.filter(Boolean).length, pct = done * 20;
      var intro = sec.querySelector('h2 + p'); X.sub(intro, (__T('s09.k001', '지금은 5단계가 모두 채워진 샘플이에요.')), done === 5 ? (__T('s09.k002', '지금은 5단계가 모두 채워져 있어요.')) : (__T('s09.k003', '지금은') + ' ') + done + (__T('s09.k004', '단계가 채워져 있어요. 비어 있는 단계는 아래에서 확인해 보세요.')));
      var pp = sec.querySelector('.card-ledger p.font-semibold'); pp.firstChild.nodeValue = (__T('s09.k005', '진행률') + ' ') + done + '/5 '; X.set(pp.querySelector('span'), done === 5 ? (__T('s09.k006', '· 모든 단계가 준비됐어요')) : (__T('s09.k007', '· 비어 있는 단계를 채워 보세요')));
      sec.querySelector('.h-1\\.5 .h-full').style.width = pct + '%'; X.set(sec.querySelector('.font-mono.text-\\[10px\\]'), pct + '%');
      sec.querySelectorAll('.lg\\:grid-cols-5 > div').forEach(function (c, i) {
        var tag = c.querySelector('span.rounded-full');
        if (!ok[i]) { tag.className = 'flex h-5 w-5 items-center justify-center rounded-full border border-line text-quiet'; tag.innerHTML = ''; c.style.opacity = '.8'; }
      });
      var ft = sec.querySelector('.border-t.bg-surface2\\/50 p'); X.set(ft, done === 5 ? (__T('s09.k008', '모든 단계가 채워져 있어요. 값을 바꾸면 이 화면과 다른 화면의 숫자가 함께 바뀝니다.')) : (__T('s09.k009', '입력은 계좌·종목 화면과 거래내역 가져오기에서 할 수 있어요. 채울수록 화면의 숫자가 더 정확해집니다.')));
    });
  }).catch(function (e) { X.fail(sec, e); });
})();
