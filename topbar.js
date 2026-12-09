/* 2026-11-22 상단 메뉴 하위 드롭다운: 홈·셸 화면 공통. 하위 메뉴가 있는 상위 메뉴 아래로 펼친다. */
(function () {
  var CHILDREN = {
    portfolio: [['portfolio.html', '포트폴리오 리스트'], ['pf-list.html', '포트폴리오 관리'], ['pf-accounts.html', '계좌 관리'], ['pf-trades.html', '거래내역'], ['pf-divs.html', '배당내역']],
    my: [['settings.html', '내 설정'], ['update.html', '업데이트']]
  };
  function build(nav) {
    if (!nav || nav.dataset.ddDone) return;
    nav.dataset.ddDone = '1';
    var here = __ifoPath().replace(/\/+$/, '');
    Array.prototype.slice.call(nav.children).forEach(function (item) {
      var key = item.dataset.page, kids = CHILDREN[key];
      if (!kids) return;
      var wrap = document.createElement('div');
      wrap.className = 'navitem';
      item.parentNode.insertBefore(wrap, item);
      wrap.appendChild(item);
      var dd = document.createElement('div');
      dd.className = 'dd';
      kids.forEach(function (k) {
        var a = document.createElement('a');
        a.href = k[0];
        a.textContent = k[1];
        if (k[0] === here) a.classList.add('active');
        dd.appendChild(a);
      });
      wrap.appendChild(dd);
    });
  }
  function run() { document.querySelectorAll('.sidebar .nav').forEach(build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
/* 챕터 번호: 셸 화면의 섹션 제목(h2) 앞에 "1. ", "2. " … 를 붙인다 (이미 번호가 있으면 건너뜀) */
(function () {
  function number() {
    var n = 0;
    document.querySelectorAll('.ifo-content h2').forEach(function (h) {
      var t = (h.textContent || '').trim();
      if (!t) { return; }
      n += 1;
      if (/^\d+[.)]\s/.test(t)) { return; }
      h.insertBefore(document.createTextNode(n + '. '), h.firstChild);
    });
  }
  function start() {
    var box = document.querySelector('.ifo-content');
    if (!box) {
      if (!window.__ifoChapTry) { window.__ifoChapTry = 0; }
      if (window.__ifoChapTry++ < 50) { setTimeout(start, 100); }
      return;
    }
    number();
    if (box && window.MutationObserver) {
      var pending = false;
      new MutationObserver(function () {
        if (pending) { return; }
        pending = true;
        setTimeout(function () { pending = false; number(); }, 50);
      }).observe(box, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start); } else { start(); }
})();
