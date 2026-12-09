window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 13 로그인과 계정 — 시안 원본 마크업, 상태 문구만 실제 로그인 여부로 바꾼다. */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('account');
  X.goBtns(sec, { '프로필 관리': 'settings.html', '프로필 설정 보기': 'settings.html', '샘플 계속 보기': '/' });
  sec.querySelectorAll('button').forEach(function (b) { if (b.textContent.trim().indexOf('템플릿 둘러보기') === 0) b.remove(); });
  Promise.resolve(V.authed()).then(function (a) {
    var h2 = sec.querySelector('h2'), intro = h2.nextElementSibling, cur = sec.querySelector('.eyebrow + h3');
    if (a) { X.set(h2, (__T('s13.k001', '로그인되어 있어요. 데이터는 내 계정에 저장돼요.'))); X.set(intro, (__T('s13.k002', '로그인하면 서버에 저장돼 다른 기기에서도 이어서 볼 수 있어요. 금융기관 계좌는 연결하지 않으며 비밀번호도 요구하지 않습니다.'))); X.set(cur, (__T('s13.k003', '로그인됨 · 서버 저장'))); }
    else { X.set(intro, (__T('s13.k004', '로그인 없이도 이용할 수 있어요. 로그인하면 서버에 저장돼 다른 기기에서도 이어서 볼 수 있어요. 금융기관 계좌는 연결하지 않습니다.'))); }
    var desc = cur.nextElementSibling; X.set(desc, a ? (__T('s13.k005', '포트폴리오는 내 계정의 서버 저장소에, 프로필·수수료 설정은 이 기기의 브라우저에 보관됩니다.')) : (__T('s13.k006', '포트폴리오·프로필·수수료 가정은 이 기기의 브라우저 저장소에 보관됩니다. 로그인하지 않아도 샘플 화면을 계속 둘러볼 수 있습니다.')));
    var ps = sec.querySelectorAll('.grid.gap-2 p, .sm\\:grid-cols-2 p'); var m = {};
    sec.querySelectorAll('p').forEach(function (p) {
      var t = p.textContent.trim();
      if (t === '브라우저에서 사용 가능') X.set(p, a ? (__T('s13.k007', '서버 저장 사용 가능')) : (__T('s13.k008', '브라우저에서 사용 가능')));
      if (t === '샘플 계산·포트폴리오') X.set(p, a ? (__T('s13.k009', '내 포트폴리오·계산')) : (__T('s13.k010', '샘플 계산·포트폴리오')));
      if (t === '아직 미연결') X.set(p, a ? (__T('s13.k011', '연결됨')) : (__T('s13.k012', '로그인 가능')));
      if (t === 'Google·네이버·이메일 로그인') X.set(p, a ? (__T('s13.k013', '현재 로그인된 계정으로 이용 중')) : (__T('s13.k014', '상단의 로그인 버튼에서 시작')));
      if (t === '로그인 버튼이 아직 연결되지 않았어요') X.set(p, (__T('s13.k015', '비밀번호·금융기관 로그인 정보는 입력하지 마세요')));
      if (/^현재 이 샘플 앱에는/.test(t)) X.set(p, (__T('s13.k016', '이 서비스는 금융기관 계좌를 연동하지 않아요. 로그인 여부와 관계없이 금융기관 로그인 정보는 어디에도 입력하지 마세요. 기기를 바꾸면 브라우저에만 저장한 값은 따라가지 않습니다.')));
      if (t === '현재 브라우저의 로컬 저장소' && a) X.set(p, (__T('s13.k017', '서버 DB(내 계정)')));
    });
  }).catch(function (e) { X.fail(sec, e); });
})();
