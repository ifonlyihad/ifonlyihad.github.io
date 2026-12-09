/* 세금·건보료 경계선 알림 — 왼쪽 메뉴 '내 정보' 아래 항목(색깔·마우스오버 메시지) + 상단 띠 배너.
   login-popup.js 가 모든 화면(홈 포함)에서 불러온다. HTML 문자열(innerHTML)을 쓰지 않는다.
   단계: 안전(<80%) 초록 / 주의(80~100%) 주황 / 초과(>100%) 빨강. 숫자는 추정치.
   API 는 XMLHttpRequest 로 부른다(비로그인 화면의 local_api.js 가 fetch 를 가로채기 때문). */
(function () {
  'use strict';
  if (window.__ifoBoundary) return; window.__ifoBoundary = 1;
  var LEVEL = {
    safe: { name: '안전', color: '#668778', bg: '#eef4f0' },
    caution: { name: '주의', color: '#b7791f', bg: '#fbf3e4' },
    over: { name: '초과', color: '#b04a4a', bg: '#fbeeee' },
    none: { name: '로그인', color: '#9a968e', bg: '#f3f1ec' }
  };
  var LINK = 'plan27-detail.html?v=fin';
  var css = '.ifo-tip{white-space:pre-line}.ba-item{display:flex!important;align-items:center;gap:6px}.ba-dot{width:9px;height:9px;border-radius:50%;flex:0 0 9px;display:inline-block}'
    + '.ba-pill{margin-left:auto;white-space:nowrap;font-size:10px;font-weight:800;border-radius:999px;padding:2px 7px;color:#fff}'
    + '.ba-banner{display:flex;align-items:center;gap:10px;border-radius:12px;padding:10px 14px;margin:0 0 16px;font-size:12px;line-height:1.5;border:1px solid}'
    + '.ba-banner b{white-space:nowrap}.ba-banner .ba-msg{flex:1;min-width:0}.ba-banner a{font-weight:750;white-space:nowrap;color:inherit}'
    + '.ba-banner .ba-x{background:none!important;border:0;color:inherit!important;font-size:16px;cursor:pointer;padding:0 4px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function req(url) {
    return new Promise(function (res) {
      var x = new XMLHttpRequest(); x.open('GET', url, true); x.withCredentials = true;
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (_) {} res({ status: x.status, data: d }); };
      x.onerror = function () { res({ status: 0, data: null }); };
      x.send();
    });
  }

  /* 메뉴에서 '내 정보' 그룹(머리 + 펼침 상자)을 찾는다: 홈(nav.nav button.grp) / 다른 화면(.ifo-nav a) */
  function findMyGroup() {
    var nav = document.querySelector('.ifo-nav') || document.querySelector('nav.nav') || document.querySelector('.nav');
    if (!nav) return null;
    var heads = nav.querySelectorAll('button.grp, a');
    for (var i = 0; i < heads.length; i++) {
      var t = heads[i].textContent || '';
      if (t.indexOf('내 정보') >= 0 && t.indexOf('▾') >= 0) return { nav: nav, head: heads[i], box: heads[i].nextElementSibling };
    }
    return null;
  }

  function makeItem(g) {
    var tag = g.head.tagName === 'BUTTON' ? 'button' : 'a';
    var it = el(tag, 'ba-item');
    if (tag === 'a') it.href = LINK; else { it.type = 'button'; it.addEventListener('click', function (e) { e.stopPropagation(); location.href = LINK; }); }
    it.dataset.page = 'boundary_alert';
    var ico = el('span', 'ico'); var dot = el('span', 'ba-dot'); ico.appendChild(dot);
    it.appendChild(ico); it.appendChild(document.createTextNode('경계선 알림'));
    var pill = el('span', 'ba-pill', '…'); it.appendChild(pill);
    var after = g.box && g.box.tagName === 'DIV' ? g.box : g.head;
    after.parentNode.insertBefore(it, after.nextSibling);
    return { item: it, dot: dot, pill: pill };
  }

  function paintItem(x, level, tip) {
    var L = LEVEL[level] || LEVEL.none;
    x.dot.style.background = L.color;
    x.pill.textContent = L.name; x.pill.style.background = L.color;
    x.item.title = tip; x.item.setAttribute('aria-label', '경계선 알림: ' + L.name + '. ' + tip);
  }

  function banner(level, msgs) {
    if (level !== 'caution' && level !== 'over') return;
    var key = 'ifo.ba.closed.' + level + '.' + new Date().toISOString().slice(0, 10);
    try { if (sessionStorage.getItem(key)) return; } catch (_) {}
    var top = document.querySelector('.ifo-topbar') || document.querySelector('header.topbar');
    if (!top || document.querySelector('.ba-banner')) return;
    var L = LEVEL[level];
    var b = el('div', 'ba-banner'); b.setAttribute('role', 'status');
    b.style.color = L.color; b.style.background = L.bg; b.style.borderColor = L.color;
    b.appendChild(el('b', null, '● 경계선 ' + L.name));
    b.appendChild(el('span', 'ba-msg', msgs.join('  ·  ')));
    var a = el('a', null, '자세히'); a.href = LINK; b.appendChild(a);
    var x = el('button', 'ba-x', '×'); x.type = 'button'; x.setAttribute('aria-label', '배너 닫기');
    x.addEventListener('click', function () { b.remove(); try { sessionStorage.setItem(key, '1'); } catch (_) {} });
    b.appendChild(x);
    top.parentNode.insertBefore(b, top.nextSibling);
  }

  function run(tries) {
    var g = findMyGroup();
    if (!g) { if (tries < 30) setTimeout(function () { run(tries + 1); }, 100); return; }
    if (document.querySelector('.ba-item')) return;
    var x = makeItem(g);
    req('/api/v1/auth/me').then(function (me) {
      var logged = me.status === 200 && me.data && me.data.id > 0 && me.data.mode !== 'local';
      if (!logged) { paintItem(x, 'none', '로그인하면 내 포트폴리오 기준으로 금융소득 경계선(종합과세 2,000만원 등)을 알려 드려요.'); return; }
      return req('/api/v1/pro/alerts').then(function (r) {
        if (r.status !== 200 || !r.data) { paintItem(x, 'none', (r.data && r.data.error) || '지금은 계산할 수 없어요.'); x.pill.textContent = '확인 불가'; return; }
        var list = r.data.alerts || [];
        var tip = list.length ? list.map(function (a) { return '[' + (LEVEL[a.level] || LEVEL.none).name + '] ' + a.message; }).join('\n') : '확인할 경계선이 없어요.';
        paintItem(x, r.data.level || 'safe', tip + '\n(' + (r.data.note || '추정치') + ')');
        // 상단 경계선 경고 배너는 표시하지 않는다. 왼쪽 메뉴의 경계선 알림은 유지한다.
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { run(0); }, { once: true }); else run(0);
})();
