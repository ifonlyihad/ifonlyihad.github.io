/* 내 포트폴리오 새 화면. HTML 문자열을 쓰지 않고 DOM 만 만든다.
   - 로그인했으면 서버 API, 아니면 브라우저 Local DB(local_api.js)를 쓴다.
   - 포트폴리오 리스트·계좌 리스트는 기존 pf-groups.js 를 수정 없이 불러 쓴다. */
(function () {
  'use strict';
  var KEYS = { pflist: 'pf_list', pfaccounts: 'pf_accounts', portfolio: 'pf_main', accounts: 'pf_acc', holdings: 'pf_hold', assets: 'pf_assets', transactions: 'pf_tx', incomes: 'pf_inc', allocation: 'pf_alloc', dashboard: 'pf_dash', etfhome: 'pf_etfhome', etfanalysis: 'pf_etfanalysis', etfcompare: 'pf_etfcompare', etfhome2: 'pf_etfhome2', etfview2: 'pf_etfview2' };
  var META = {
    pflist: ['포트폴리오 리스트', '포트폴리오를 고르면 아래에 계좌와 보유종목·수익현황·세금·건보료가 나옵니다. 포트폴리오는 최대 12개까지 만들 수 있습니다.'],
    pfaccounts: ['계좌 리스트', '포트폴리오에 계좌를 추가하거나 연결하고, 계좌의 보유종목을 확인합니다.'],
    portfolio: ['내 포트폴리오', '계좌·예수금·보유종목·수익률·매도 이력을 실제 원장과 시세로 관리합니다.'],
    accounts: ['계좌 관리', '금융기관과 계좌 유형별 투자 계좌를 관리합니다.'],
    holdings: ['보유자산', '계좌별 ETF·주식 보유 현황과 평가금액을 관리합니다.'],
    assets: ['금융상품 검색', '등록된 금융상품을 검색하고 과세 분류를 확인합니다.'],
    transactions: ['매매 내역', '매수·매도 거래 원장을 조회합니다.'],
    incomes: ['배당·분배금 수령 내역', '계좌별 배당·분배금·이자·연금 수령 내역을 등록하고 세금 계산에 연결합니다.'],
    allocation: ['자산 구성 분석', '자산군·계좌·통화별 구성 현황을 분석합니다.'],
    dashboard: ['ETF 리스트', '국내·미국 금융상품 시세와 시장 지수를 실시간으로 봅니다.'],
    etfhome: ['ETF 홈', '국내 ETF 등락·거래대금·신고가·신규상장·자금 유입을 한눈에 봅니다.'],
    etfanalysis: ['ETF 분석', '미국 ETF 의 SEC 보유종목·N-PORT 공시를 조회하고 비교합니다.'],
    etfcompare: ['ETF 비교', '국내·미국 ETF 를 그룹별로 비교하고 종목 상세를 봅니다.'],
    etfhome2: ['ETF 차트', '국내 ETF 순유입·순유출·거래 급증·분배율 상위 5개를 기존 앱 디자인으로 봅니다. (새 화면 시험)'],
    etfview2: ['ETF 상세·비교', '해외·국내 ETF의 가격·기술지표, 수익률, 분배금·비용, 보유종목, 자금 흐름을 한 화면에서 모두 봅니다. (새 화면 시험)']
  };
  var PF_KEYS = ['pflist', 'pfaccounts'];
  var GRID_JS = '/static/dash/dashboard/static/ag-grid-community.min.js?v=36.0.0';
  var CHART_JS = '/static/dash/dashboard/static/ag-charts-community.js';

  /* ---------- DOM 도우미 ---------- */
  function h(tag, attrs) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      (Array.isArray(c) ? c : [c]).forEach(function (x) {
        if (x == null || x === false) return;
        e.appendChild(x.nodeType ? x : document.createTextNode(String(x)));
      });
    }
    return e;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function fmt(v) { return v == null || v === '' ? '—' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 }); }
  function loadScript(src, mark) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src; if (mark) s.dataset.aiPortfolio = '1';
      s.onload = ok; s.onerror = function () { bad(new Error('스크립트를 불러오지 못했습니다: ' + src)); };
      document.body.appendChild(s);
    });
  }
  var gridReady = null;
  function needGrid() { if (window.agGrid) return Promise.resolve(); return gridReady || (gridReady = loadScript(GRID_JS)); }

  /* ---------- 기존 pf-groups.js 가 쓰는 전역 (user.html 과 같은 이름) ---------- */
  window.$ = function (s) { return document.querySelector(s); };
  window.$$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  window.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.fmt = fmt;
  window.head = function () { return ''; }; // 제목은 새 화면 상단(홈과 같은 자리)에 있다.
  window.pageMeta = {};
  Object.keys(META).forEach(function (k) { window.pageMeta[k] = ['MY PORTFOLIO', META[k][0], META[k][1]]; });
  window.currentPage = 'pflist';
  window.apiRequest = function (path, method, body) {
    var o = { method: method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) o.body = JSON.stringify(body);
    return fetch(path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (p) {
        if (!r.ok) throw new Error(p.error || p.message || ('요청 실패 (' + r.status + ')'));
        return p;
      });
    });
  };
  window.go = function (k) { show(k, true); };
  function getRows(t) {
    return fetch('/api/v1/' + t, { credentials: 'same-origin' }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || '데이터 조회 실패'); return Array.isArray(d) ? d : []; });
    });
  }

  /* ---------- 화면 공통 ---------- */
  var activeGrid = null;
  var seq = 0;
  function root() { return document.getElementById('pagecontent'); }
  function setHead(k) {
    var t = document.querySelector('.ifo-page-intro h1'), p = document.querySelector('.ifo-page-intro p');
    if (t) t.textContent = META[k][0];
    if (p) p.textContent = META[k][1];
    var crumb = document.querySelector('.ifo-crumb'); if (crumb) crumb.textContent = '홈 / 내 포트폴리오 / ' + META[k][0];
    document.title = META[k][0] + ' · IFOnlyI';
    Array.prototype.forEach.call(document.querySelectorAll('.ifo-nav a[data-page]'), function (a) { a.classList.toggle('active', a.dataset.page === KEYS[k]); });
  }
  function unmount() {
    if (activeGrid) { try { activeGrid.destroy(); } catch (e) { /* 이미 정리됨 */ } activeGrid = null; }
    Array.prototype.forEach.call(document.querySelectorAll('[data-ai-portfolio]'), function (n) { if (n.tagName !== 'SCRIPT') n.remove(); });
    clear(root());
  }
  function panel(title, tag) {
    return h('section', { class: 'panel' }, h('div', { class: 'section-head' }, h('h2', { text: title }), tag ? h('span', { class: 'tag', text: tag }) : null));
  }
  function note(text, isErr) { return h('div', { class: isErr ? 'pfn-err' : 'pfn-empty', text: text }); }

  function show(k, push) {
    if (!META[k]) k = 'pflist';
    if (k === 'pfaccounts') k = 'pflist'; // 계좌 리스트는 포트폴리오 리스트 화면 아래에 합쳐졌다
    window.currentPage = k;
    // 금융상품 검색 이하 화면은 깜박임·미끄러지는 효과(전환·플래시)를 끈다. 그 위의 화면(포트폴리오·계좌 리스트, 계좌 관리, 보유자산)은 그대로 둔다.
    document.body.classList.add('ifo-noanim'); // 모든 페이지 효과 없음(app-shell 과 동일)
    if (push) { try { history.pushState(null, '', '/local/portfolio?v=' + k); } catch (e) { /* 주소 변경 불가 */ } }
    setHead(k);
    var my = ++seq;
    unmount();
    var run;
    if (PF_KEYS.indexOf(k) >= 0) run = showPF(k);
    else if (k === 'portfolio') run = showMain(my);
    else if (k === 'assets' || k === 'dashboard') run = showAssets(my);
    else if (k === 'etfhome') run = showAssets(my, '/etf-home', true);
    else if (k === 'etfanalysis') run = showAssets(my, '/etf-analysis', true);
    else if (k === 'etfcompare') run = showAssets(my, '/etf', true);
    else if (k === 'etfhome2') run = showAssets(my, '/etf-home2', true);
    else if (k === 'etfview2') run = showAssets(my, '/etf-view2', true);
    else if (k === 'allocation') run = showAlloc(my);
    else run = showList(k, my);
    run.catch(function (e) { if (my !== seq) return; unmount(); var p = panel('불러오지 못했습니다'); p.appendChild(note(e.message || String(e), true)); root().appendChild(p); });
  }

  /* 포트폴리오 리스트 / 계좌 리스트: 기존 pf-groups.js 를 그대로 쓴다 */
  function showPF(k) {
    return Promise.resolve().then(function () { return window.PFG && window.PFG.pages[k] ? window.PFG.pages[k]() : null; });
  }

  /* 내 포트폴리오: 서버가 주는 화면 조각을 DOM 으로 옮겨 붙인다 */
  function showMain(my) {
    var host = root();
    host.appendChild(note('포트폴리오를 불러오는 중입니다.'));
    return fetch('/pf/fragment', { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('포트폴리오 화면을 불러오지 못했습니다 (' + res.status + ')');
      return res.json();
    }).then(function (frag) {
      if (my !== seq) return null;
      clear(host);
      var doc = new DOMParser().parseFromString(frag.html || '', 'text/html');
      Array.prototype.slice.call(doc.body.childNodes).forEach(function (n) { host.appendChild(document.importNode(n, true)); });
      var st = document.createElement('style'); st.dataset.aiPortfolio = '1'; st.textContent = frag.css || ''; document.head.appendChild(st);
      return fetch('/static/shared/css/shared.css', { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (t) {
        var c = document.createElement('style'); c.dataset.aiPortfolio = '1';
        c.textContent = t.replace(/:root\s*\{/g, '.pf-root{').replace(/body\.theme-/g, '.pf-root.theme-');
        document.head.appendChild(c);
        return loadSeq([{ src: CHART_JS }, { src: '/static/shared/js/shared.js' }, { src: '/static/shared/js/live-quotes.js' }, { src: '/static/v3/portfolio/portfolio.js' }]);
      }).then(function () { if (typeof window.onload === 'function') return window.onload(); })
        .then(function () {
          if (my !== seq || !window.PFT) return;
          var bar = h('div', { class: 'pfg' }, h('div', { class: 'panel pft-bar', 'data-pft-line': '' }));
          host.insertBefore(bar, host.firstChild);
          window.PFT.fill(host);
        });
    });
  }

  /* 계좌 관리·보유자산·매매 내역·배당 수령 내역: AG Grid 목록 */
  var COLS = {
    accounts: [{ field: 'id', headerName: 'ID', maxWidth: 80 }, { field: 'account_name', headerName: '계좌명', minWidth: 150 }, { field: 'institution_name', headerName: '금융기관' }, { field: 'account_type', headerName: '계좌 유형' }, { field: 'currency', headerName: '통화', maxWidth: 90 }, { field: 'is_active', headerName: '상태', valueFormatter: function (p) { return p.value === false ? '중지' : '사용'; } }, { field: 'created_at', headerName: '등록일' }],
    holdings: [{ field: 'id', headerName: 'ID', maxWidth: 75 }, { field: 'account_id', headerName: '계좌 ID' }, { field: 'asset_id', headerName: '상품 ID' }, { field: 'asset_name', headerName: '상품명', minWidth: 180 }, { field: 'quantity', headerName: '보유 수량', type: 'numericColumn' }, { field: 'average_price', headerName: '평균단가', type: 'numericColumn', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'valuation_amount', headerName: '평가금액', type: 'numericColumn', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'valuation_date', headerName: '평가 기준일' }],
    transactions: [{ field: 'id', headerName: 'ID', maxWidth: 70 }, { field: 'transaction_date', headerName: '거래일' }, { field: 'transaction_type', headerName: '거래 유형' }, { field: 'account_id', headerName: '계좌 ID' }, { field: 'asset_id', headerName: '상품 ID' }, { field: 'quantity', headerName: '수량' }, { field: 'unit_price', headerName: '단가', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'fee', headerName: '수수료', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'total_amount', headerName: '거래금액', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'currency', headerName: '통화' }, { field: 'exchange_rate', headerName: '환율' }],
    incomes: [{ field: 'id', headerName: 'ID', maxWidth: 70 }, { field: 'payment_date', headerName: '지급일' }, { field: 'income_type', headerName: '소득 유형' }, { field: 'asset_name', headerName: '종목' }, { field: 'gross_amount', headerName: '세전 금액', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'tax_amount', headerName: '원천징수', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'net_amount', headerName: '실수령액', valueFormatter: function (p) { return fmt(p.value); } }, { field: 'currency', headerName: '통화' }, { field: 'exchange_rate', headerName: '환율' }]
  };
  var ENDPOINT = { accounts: 'accounts', holdings: 'holdings', transactions: 'transactions', incomes: 'income-records' };
  var ADD = { accounts: '계좌 등록', holdings: '보유자산 등록', transactions: '매매 내역 등록', incomes: '배당·분배금 수령 등록' };
  var GRID_OPTS = { defaultColDef: { sortable: true, filter: true, resizable: true, flex: 1, minWidth: 100 }, pagination: true, paginationPageSize: 25, paginationPageSizeSelector: [10, 25, 50, 100], animateRows: false, localeText: { noRowsToShow: '등록된 데이터가 없습니다.' } };

  function toolbar(k, onRefresh, extra) {
    var count = h('span', { class: 'tag', id: 'pfnCount', text: '조회 중' });
    var q = h('input', { type: 'search', placeholder: '전체 컬럼 검색', oninput: function (e) { if (activeGrid) activeGrid.setGridOption('quickFilterText', e.target.value); } });
    var bar = h('div', { class: 'pfn-bar' }, q, count, h('span', { class: 'grow' }),
      extra || null,
      h('button', { type: 'button', class: 'secondary', onclick: onRefresh, text: '새로고침' }),
      h('button', { type: 'button', class: 'secondary', onclick: function () { if (activeGrid) activeGrid.exportDataAsCsv({ fileName: 'ifonlyi-' + k + '.csv' }); }, text: 'CSV 다운로드' }));
    return bar;
  }
  function showList(k, my) {
    var p = panel(META[k][0], '로그인하면 서버 데이터, 아니면 이 브라우저(Local DB)');
    var add = h('button', { type: 'button', text: '＋ ' + ADD[k], onclick: function () { openForm(k); } });
    p.appendChild(toolbar(k, function () { show(k); }, add));
    var gridBox = h('div', { class: 'pfn-grid' });
    p.appendChild(gridBox);
    root().appendChild(p);
    return Promise.all([needGrid(), getRows(ENDPOINT[k] || k)]).then(function (res) {
      if (my !== seq) return;
      var rows = res[1];
      document.getElementById('pfnCount').textContent = rows.length + '건';
      activeGrid = window.agGrid.createGrid(gridBox, Object.assign({ rowData: rows, columnDefs: COLS[k] }, GRID_OPTS));
    });
  }

  /* 금융상품 검색: 원본 화면(/asset-dashboard)의 구조·CSS·스크립트를 수정 없이 이 화면에 불러온다.
     iframe 을 쓰지 않고, 원본 HTML 을 DOMParser 로 읽어 요소를 옮기고 CSS·스크립트를 원래 순서대로 붙인다. */
  // 원본 CSS 를 이 화면 영역(.pfn-asset) 안에서만 적용되게 선택자를 바꾼다 (바깥 사이드바·상단에 번지지 않게).
  function splitTop(t) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c === '(' || c === '[') depth++;
      if (c === ')' || c === ']') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out;
  }
  function scopeSel(sel) {
    return splitTop(sel).map(function (x) {
      x = x.trim();
      if (/^:root/.test(x)) return x.replace(/^:root/, 'body'); // 기본 변수는 body 에 두고 body.theme-* 가 덮어쓴다
      if (/^body\.theme-/.test(x)) return x;
      if (/^(html|body)(?![\w-])/.test(x)) return x.replace(/^(html|body)/, '.pfn-asset');
      return '.pfn-asset ' + x;
    }).join(',');
  }
  function rulesText(rules) {
    var out = '';
    Array.prototype.forEach.call(rules, function (r) {
      if (r.type === 1) out += scopeSel(r.selectorText) + '{' + r.style.cssText + '}';
      else if (r.type === 4) out += '@media ' + r.conditionText + '{' + rulesText(r.cssRules) + '}';
      else if (r.type === 12) out += '@supports ' + r.conditionText + '{' + rulesText(r.cssRules) + '}';
      else out += r.cssText;
    });
    return out;
  }
  function scopeCss(t) {
    try { var sh = new CSSStyleSheet(); sh.replaceSync(String(t)); return rulesText(sh.cssRules); } catch (e) { return ''; }
  }
  // 여러 스크립트를 동시에 내려받고, 실행은 적은 순서대로 한다 (async=false).
  function loadSeq(list) {
    return Promise.all(list.filter(function (it) { return !(/ag-grid-community\.min\.js/.test(it.src) && window.agGrid); }).map(function (it) {
      return new Promise(function (ok, bad) {
        var sc = document.createElement('script');
        sc.src = it.src; if (it.module) sc.type = 'module'; else sc.async = false;
        sc.dataset.aiPortfolio = '1';
        sc.onload = ok; sc.onerror = function () { bad(new Error('스크립트를 불러오지 못했습니다: ' + it.src)); };
        document.body.appendChild(sc);
      });
    }));
  }
  function preload(list) {
    list.forEach(function (it) {
      if (/ag-grid-community\.min\.js/.test(it.src) && window.agGrid) return;
      var l = document.createElement('link'); l.rel = it.module ? 'modulepreload' : 'preload'; if (!it.module) l.as = 'script'; l.href = it.src;
      l.dataset.aiPortfolio = '1'; document.head.appendChild(l);
    });
  }
  /* ai 에서 가져온 ETF 화면(이 서버의 /etf-home, /etf-analysis, /etf)은 금융상품 검색과 같은 방식으로 화면 요소·CSS·스크립트를 직접 붙인다(iframe 없음). */
  function frameQuery(name) {
    var v = new URLSearchParams(location.search).get(name);
    return v ? '?' + name + '=' + encodeURIComponent(v) : '';
  }
  // 한 화면의 스크립트들은 하나의 함수 안에서 이어 실행한다(화면을 다시 열어도 const 이름이 겹치지 않게).
  function runWrapped(list) {
    return Promise.all(list.map(function (it) { return fetch(it.src, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('스크립트를 불러오지 못했습니다: ' + it.src); return r.text(); }); })).then(function (texts) {
      var sc = document.createElement('script'); sc.dataset.aiPortfolio = '1';
      sc.textContent = '(function(){\n' + texts.join('\n;\n') + '\n})();';
      document.body.appendChild(sc);
    });
  }
  function showAssets(my, url, wrapScripts) {
    var wrap = h('div', { class: 'pfn-asset' });
    wrap.style.visibility = 'hidden'; // 화면이 다 붙을 때까지 숨겨 빈 화면·깜박임 방지
    var reveal = function () { wrap.style.visibility = ''; };
    root().appendChild(wrap);
    return fetch(url || '/asset-dashboard', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('금융상품 검색 화면을 불러오지 못했습니다 (' + r.status + ')');
      return r.text();
    }).then(function (html) {
      if (my !== seq) return null;
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var pre = Array.prototype.map.call(doc.querySelectorAll('script[src]'), function (sc) { return { src: sc.getAttribute('src'), module: sc.type === 'module' }; });
      preload(pre); // 스크립트를 미리 동시에 내려받기 시작 (실행은 화면 요소를 붙인 뒤)
      var hrefs = Array.prototype.map.call(doc.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.getAttribute('href'); });
      return Promise.all(hrefs.map(function (u) { return fetch(u, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }); })).then(function (css) {
        if (my !== seq) return null;
        css.forEach(function (t) { var st = document.createElement('style'); st.dataset.aiPortfolio = '1'; st.textContent = scopeCss(t); document.head.appendChild(st); });
        Array.prototype.slice.call(doc.body.children).forEach(function (n) { if (n.tagName !== 'SCRIPT') wrap.appendChild(document.importNode(n, true)); });
        var list = Array.prototype.map.call(doc.querySelectorAll('script[src]'), function (sc) { return { src: sc.getAttribute('src'), module: sc.type === 'module' }; });
        return (wrapScripts ? runWrapped(list) : loadSeq(list)).then(function (v) { reveal(); return v; }, function (e) { reveal(); throw e; });
      });
    }).catch(function (e) { reveal(); throw e; });
  }

  /* 자산 구성 분석: 보유자산을 상품·통화별로 합산 */
  function showAlloc(my) {
    var p = panel('상품별 구성', '보유자산 평가금액 기준 · 추정치');
    var gridBox = h('div', { class: 'pfn-grid' });
    p.appendChild(h('div', { class: 'pfn-bar' }, h('span', { class: 'tag', id: 'pfnCount', text: '조회 중' })));
    p.appendChild(gridBox);
    root().appendChild(p);
    return Promise.all([needGrid(), getRows('holdings')]).then(function (res) {
      if (my !== seq) return;
      var sum = {}, total = {};
      res[1].forEach(function (r) {
        var cur = r.currency || 'KRW', key = (r.asset_name || ('상품 ' + r.asset_id)) + '|' + cur;
        var v = Number(r.valuation_amount) || 0;
        sum[key] = (sum[key] || 0) + v; total[cur] = (total[cur] || 0) + v;
      });
      var rows = Object.keys(sum).map(function (key) {
        var parts = key.split('|'), cur = parts[1];
        return { name: parts[0], currency: cur, amount: sum[key], share: total[cur] > 0 ? sum[key] / total[cur] * 100 : 0 };
      }).sort(function (a, b) { return b.amount - a.amount; });
      document.getElementById('pfnCount').textContent = rows.length + '건';
      activeGrid = window.agGrid.createGrid(gridBox, Object.assign({ rowData: rows, columnDefs: [
        { field: 'name', headerName: '상품명', minWidth: 200 }, { field: 'currency', headerName: '통화', maxWidth: 100 },
        { field: 'amount', headerName: '평가금액', type: 'numericColumn', valueFormatter: function (q) { return fmt(q.value); } },
        { field: 'share', headerName: '통화 내 비중(%)', type: 'numericColumn', valueFormatter: function (q) { return fmt(q.value); } }
      ] }, GRID_OPTS));
    });
  }

  /* ---------- 등록 팝업 (DOM 만 사용) ---------- */
  var ACCT_TYPES = [['GENERAL', '일반 위탁계좌'], ['ISA', 'ISA'], ['PENSION_SAVINGS', '연금저축'], ['IRP', 'IRP'], ['US_STOCK', '해외주식 계좌'], ['DEPOSIT', '예금'], ['CASH', '현금'], ['OTHER', '기타']];
  function sel(name, opts, req) { return h('select', { name: name, required: req }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); }
  function inp(name, type, req, extra) { return h('input', Object.assign({ name: name, type: type, required: req }, extra || {})); }
  function field(label, el) { return h('label', { text: label }, el); }
  function formFields(k, accounts, assets) {
    var accOpts = accounts.map(function (a) { return [a.id, a.account_name + ' (#' + a.id + ')']; });
    var assetOpts = assets.map(function (a) { return [a.id, (a.asset_name || a.name) + ' · ' + (a.ticker || a.symbol) + ' (' + a.market + ')']; });
    var cur = sel('currency', [['KRW', 'KRW'], ['USD', 'USD']]);
    if (k === 'accounts') return [field('계좌명 *', inp('account_name', 'text', true, { placeholder: '예: 국내주식 위탁계좌' })), field('금융기관', inp('institution_name', 'text', false)), field('계좌 유형 *', sel('account_type', ACCT_TYPES, true)), field('통화', cur)];
    var asset = sel('asset_id', assetOpts, k !== 'incomes');
    if (k === 'incomes') {
      asset.insertBefore(h('option', { value: '', text: '종목 미지정(이자·기타)' }), asset.firstChild); asset.value = '';
      return [field('계좌 *', sel('account_id', accOpts, true)), field('종목(선택)', asset), field('소득 유형 *', sel('income_type', [['DIVIDEND', '주식 배당금'], ['DISTRIBUTION', 'ETF 분배금'], ['INTEREST', '이자'], ['PENSION', '연금 수령'], ['OTHER', '기타']])), field('지급일 *', inp('payment_date', 'date', true)), field('세전 금액 *', inp('gross_amount', 'number', true, { min: 0, step: 'any' })), field('원천징수 세액', inp('tax_amount', 'number', false, { min: 0, step: 'any' })), field('통화', cur)];
    }
    if (k === 'holdings') return [field('계좌 *', sel('account_id', accOpts, true)), field('금융상품 *', asset), field('보유 수량 *', inp('quantity', 'number', true, { min: 0, step: 'any' })), field('평균 매입단가 *', inp('average_price', 'number', true, { min: 0, step: 'any' })), field('현재 단가', inp('current_price', 'number', false, { min: 0, step: 'any' })), field('평가 기준일', inp('valuation_date', 'date', false))];
    return [field('계좌 *', sel('account_id', accOpts, true)), field('금융상품 *', asset), field('거래 유형 *', sel('transaction_type', [['BUY', '매수'], ['SELL', '매도']])), field('거래일 *', inp('transaction_date', 'date', true)), field('수량 *', inp('quantity', 'number', true, { min: 0.00000001, step: 'any' })), field('단가 *', inp('unit_price', 'number', true, { min: 0, step: 'any' })), field('수수료', inp('fee', 'number', false, { min: 0, step: 'any', value: '0' })), field('통화', cur)];
  }
  function openForm(k) {
    var need = k === 'holdings' || k === 'transactions' || k === 'incomes';
    var pre = need ? Promise.all([getRows('accounts'), getRows('assets')]) : Promise.resolve([[], []]);
    pre.then(function (res) {
      var accounts = res[0], assets = res[1];
      if (need && !accounts.length) { alert('먼저 계좌를 등록하세요.'); return; }
      if (need && !assets.length && k !== 'incomes') { alert('등록된 금융상품이 없습니다.'); return; }
      var err = h('div', { class: 'pfn-err' });
      var close = function () { back.remove(); };
      var form = h('form', {}, h('div', { class: 'pfn-form' }, formFields(k, accounts, assets)), err,
        h('div', { class: 'pfn-actions' }, h('button', { type: 'button', class: 'secondary', onclick: close, text: '취소' }), h('button', { type: 'submit', text: '저장하기' })));
      var back = h('div', { class: 'pfn-back', onclick: function (e) { if (e.target === back) close(); } }, h('div', { class: 'pfn-modal' }, h('h2', { text: ADD[k] }), form));
      document.body.appendChild(back);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var o = {}, num = ['account_id', 'asset_id', 'quantity', 'average_price', 'current_price', 'unit_price', 'fee', 'exchange_rate', 'gross_amount', 'tax_amount'];
        new FormData(form).forEach(function (v, key) { if (v === '') return; o[key] = num.indexOf(key) >= 0 ? Number(v) : v; });
        if (k === 'transactions' && !(o.quantity > 0)) { err.textContent = '매수·매도 수량은 0보다 커야 합니다.'; return; }
        window.apiRequest('/api/v1/' + ENDPOINT[k], 'POST', o).then(function () { close(); show(k); }).catch(function (x) { err.textContent = '저장하지 못했습니다: ' + x.message; });
      });
    }).catch(function (x) { alert('등록에 필요한 목록을 불러오지 못했습니다: ' + x.message); });
  }

  /* ---------- 시작: 로그인 여부로 서버/Local DB 결정 ---------- */
  var NEED = { pflist: 'pf', pfaccounts: 'pf', portfolio: 'main', accounts: 'grid', holdings: 'grid', transactions: 'grid', incomes: 'grid', allocation: 'grid', assets: '' };
  function start() {
    var k = new URLSearchParams(location.search).get('v');
    if (!META[k]) k = 'pflist';
    var need = NEED[k];
    setHead(k); // 라이브러리 로드 전에 제목·메뉴를 먼저 맞춰 첫 화면의 제목 바뀜(번쩍임)을 막는다
    // 로그인 확인과 필요한 스크립트 내려받기를 동시에 시작한다.
    var auth = fetch('/api/v1/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.ok; }, function () { return false; });
    var libs = [];
    if (need === 'pf' || need === 'main') libs.push({ src: '/static/ifo/pf-tax.js?v=20261111e' });
    if (need === 'pf') libs.push({ src: '/static/ifo/pf-groups.js?v=20261232' });
    var libsDone = loadSeq(libs);
    var gridDone = need === 'grid' ? needGrid() : Promise.resolve();
    auth.then(function (logged) {
      document.body.dataset.runMode = logged ? 'cloud' : 'local';
      return logged ? null : loadScript('/a/local_api.js');
    }).then(function () { return Promise.all([libsDone, gridDone]); }).then(function () { show(k, false); }).catch(function (e) {
      var p = panel('불러오지 못했습니다'); p.appendChild(note(e.message || String(e), true)); root().appendChild(p);
    });
    window.addEventListener('popstate', function () { var v = new URLSearchParams(location.search).get('v'); show(META[v] ? v : 'pflist', false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
