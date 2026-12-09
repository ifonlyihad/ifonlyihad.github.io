/* 템플릿 관리: 금융상품 검색과 같은 ag-grid 화면. 로그인했으면 서버 API, 아니면 브라우저 Local DB(local_api.js)를 쓴다.
   수량·평단가·평가금액은 화면에도 응답에도 없다(종목과 템플릿 안의 비중 %만 보인다). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  function money(n) { n = num(n); return n >= 1e8 ? (n / 1e8).toFixed(2) + '억원' : Math.round(n / 1e4).toLocaleString('ko-KR') + '만원'; }
  function price(v, cur) { v = num(v); return String(cur).toUpperCase() === 'USD' ? '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('ko-KR') + '원'; }
  var SORTS = [['new', '최근 등록순'], ['cnt', '종목 많은 순']];
  var gridApiHolder = null; var st = { scope: 'public', q: '', sort: 0, list: [], assets: new Map(), loading: true, error: '' }, gridApi = null, gridReady = false;


  /* 금융상품 검색(/asset-dashboard)의 CSS 를 그대로 불러와 .pfn-asset 안에서만 적용한다(portfolio.js 의 금융상품 검색과 같은 방식). */
  function splitTop(t) { var out = [], depth = 0, cur = ''; for (var i = 0; i < t.length; i++) { var c = t.charAt(i); if (c === '(' || c === '[') depth++; if (c === ')' || c === ']') depth--; if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
  function scopeSel(sel) { return splitTop(sel).map(function (x) { x = x.trim(); if (/^:root/.test(x)) return x.replace(/^:root/, 'body'); if (/^body\.theme-/.test(x)) return x; if (/^(html|body)(?![\w-])/.test(x)) return x.replace(/^(html|body)/, '.pfn-asset'); return '.pfn-asset ' + x; }).join(','); }
  function rulesText(rules) { var out = ''; Array.prototype.forEach.call(rules, function (r) { if (r.type === 1) out += scopeSel(r.selectorText) + '{' + r.style.cssText + '}'; else if (r.type === 4) out += '@media ' + r.conditionText + '{' + rulesText(r.cssRules) + '}'; else if (r.type === 12) out += '@supports ' + r.conditionText + '{' + rulesText(r.cssRules) + '}'; else out += r.cssText; }); return out; }
  function scopeCss(t) { try { var sh = new CSSStyleSheet(); sh.replaceSync(String(t)); return rulesText(sh.cssRules); } catch (e) { return ''; } }
  /* 변환한 CSS 는 12시간 동안 이 브라우저에 보관해 다음 방문부터는 내려받지도, 다시 변환하지도 않는다. */
  var CSS_KEY = 'ifo.tp.css.v2';
  function addStyle(t) { var el = document.createElement('style'); el.textContent = t; document.head.appendChild(el); }
  function loadOriginalCss() {
    try { var c = JSON.parse(localStorage.getItem(CSS_KEY) || 'null'); if (c && c.css && c.css.length && Date.now() - c.t < 432e5) { c.css.forEach(addStyle); return Promise.resolve(); } } catch (e) { /* 없으면 새로 받는다 */ }
    return fetch('/asset-dashboard', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var hrefs = Array.prototype.map.call(doc.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.getAttribute('href'); });
      return Promise.all(hrefs.map(function (u) { return fetch(u, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }); }));
    }).then(function (css) { var scoped = css.map(scopeCss); scoped.forEach(addStyle); try { localStorage.setItem(CSS_KEY, JSON.stringify({ t: Date.now(), css: scoped })); } catch (e) { /* 저장 못 해도 표시는 된다 */ } }).catch(function () { /* CSS 를 못 받으면 아래 templates.css 만으로 표시 */ });
  }

  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('스크립트를 불러오지 못했습니다')); }; document.head.appendChild(s); }); }
  function api(url, method, body) {
    return fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status)); return j; });
    });
  }
  function toast(msg, href, label) {
    var t = $('#tpToast'); t.innerHTML = esc(msg) + (href ? '<a href="' + href + '">' + esc(label) + '</a>' : ''); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 6000);
  }
  function modal(html) { $('#tpModalBody').innerHTML = html; $('#tpModal').hidden = false; }
  function closeModal() { $('#tpModal').hidden = true;  }

  function hold(t) { var out = []; (t.accounts || []).forEach(function (a) { (a.holdings || []).forEach(function (h) { out.push(h); }); }); return out; }
  function aname(id) { var a = st.assets.get(Number(id)); return a ? a.asset_name : '종목 ' + id; }
  function topNames(t) {
    var by = {}; hold(t).forEach(function (h) { by[h.asset_id] = (by[h.asset_id] || 0) + num(h.weight_pct); });
    return Object.keys(by).sort(function (x, y) { return by[y] - by[x]; }).map(aname);
  }
  function types(t) { var c = {}, o = []; (t.accounts || []).forEach(function (a) { c[a.account_type] = (c[a.account_type] || 0) + 1; }); Object.keys(c).forEach(function (k) { o.push(k + (c[k] > 1 ? ' ' + c[k] : '')); }); return o.join(', ') || '-'; }
  function cond(t) { // 주요 조건: 계좌 수와 자산 비중
    var out = ['계좌 ' + (t.accounts || []).length + '개'], b = t.breakdown;
    if (b) {
      var fx = num(t.usd_krw), parts = [['국내주식', num(b.domestic_stock_krw)], ['국내ETF', num(b.domestic_etf_krw)], ['해외', num(b.overseas_stock_usd) * fx], ['예수금', num(b.deposit_krw) + num(b.deposit_usd) * fx]], sum = parts.reduce(function (n, p) { return n + p[1]; }, 0);
      if (sum > 0) parts.forEach(function (p) { if (p[1] > 0) out.push(p[0] + ' ' + Math.round(p[1] / sum * 100) + '%'); });
    }
    return out.join(' · ');
  }
  function result(t) { var n = topNames(t); return n.length ? '종목 ' + n.length + '개 · ' + n.slice(0, 3).join(', ') + (n.length > 3 ? ' 외' : '') : '종목 정보 없음'; }
  function haystack(t) { return [t.title, t.description, t.author, topNames(t).join(' ')].join(' ').toLowerCase(); }
  function shown() {
    var q = st.q.trim().toLowerCase(), k = SORTS[st.sort][0];
    var l = st.list.filter(function (t) { return !q || haystack(t).indexOf(q) >= 0; });
    l.sort(function (a, b) {
      if (k === 'cnt') return hold(b).length - hold(a).length;
      return String(b.created_at).localeCompare(String(a.created_at)) || String(b.id).localeCompare(String(a.id));
    });
    return l;
  }

  function theme() { // 금융상품 검색 화면(dashboard.js buildThemeObj)과 같은 색
    return agGrid.themeQuartz.withParams({ backgroundColor: '#f4f1ed', foregroundColor: '#1c1917', headerBackgroundColor: '#e7e5e4', headerTextColor: '#a8a29e', borderColor: '#e7e5e4', oddRowBackgroundColor: '#eae6e1', accentColor: '#d97706', rowHoverColor: '#e7e5e4', selectedRowBackgroundColor: '#e7e5e4' });
  }
  function initGrid(rows) {
    var ctr = { wrapText: true, autoHeight: true, cellStyle: { textAlign: 'center', lineHeight: '1.5', padding: '8px 6px', whiteSpace: 'normal' } };
    var left = { headerClass: 'tp-hl', wrapText: true, autoHeight: true, cellStyle: { textAlign: 'left', lineHeight: '1.5', padding: '8px 12px', whiteSpace: 'normal' } };
    gridApi = agGrid.createGrid($('#universeGrid'), {
      theme: theme(), rowHeight: 48, headerHeight: 38, rowData: rows, loading: st.loading, suppressCellFocus: true, animateRows: false, suppressRowTransform: true, /* 행을 transform 으로 옮기면 팝업·알림이 뜰 때 행이 뒤바뀌어 그려지는 깨짐이 생겨 top 으로 배치 */
      defaultColDef: { resizable: true, sortable: false },
      getRowId: function (p) { return String(p.data.id); },
      columnDefs: [
        Object.assign({ headerName: '제목', colId: 'title', flex: 3, minWidth: 160, cellRenderer: function (p) { return '<b style="font-weight:600">' + esc(p.data.title) + '</b>' + (p.data.description ? '<div class="tp-sub">' + esc(p.data.description) + '</div>' : ''); } }, left),
        Object.assign({ headerName: '작성자', colId: 'author', flex: 1, minWidth: 70, valueGetter: function (p) { return p.data.author || '-'; } }, ctr),
        Object.assign({ headerName: '작성일', colId: 'date', flex: 1, minWidth: 95, valueGetter: function (p) { return p.data.created_at || ''; } }, ctr),
        Object.assign({ headerName: '구분', colId: 'kind', width: 150, minWidth: 140, valueGetter: function (p) { return '포트폴리오 · 계좌 ' + (p.data.accounts || []).length + '개'; } }, ctr),
        Object.assign({ headerName: '계좌 유형', colId: 'type', flex: 1, minWidth: 90, valueGetter: function (p) { return types(p.data); } }, ctr),
        Object.assign({ headerName: '주요 조건', colId: 'cond', flex: 2, minWidth: 155, valueGetter: function (p) { return cond(p.data); } }, left),
        Object.assign({ headerName: '결과 요약', colId: 'res', flex: 3, minWidth: 180, valueGetter: function (p) { return result(p.data); } }, left),
        Object.assign({ headerName: '', colId: 'act', width: 215, minWidth: 215, cellRenderer: function (p) {
          return '<button class="tp-btn" data-act="open">종목 보기</button><button class="tp-btn on" data-act="imp">가져오기</button>' + (p.data.mine ? '<button class="tp-btn del" data-act="del">삭제</button>' : '');
        } }, ctr)
      ],
      onGridReady: function (p) { window.addEventListener('resize', function () { p.api.sizeColumnsToFit(); }); },
      onCellClicked: function (p) {
        var b = p.event && p.event.target && p.event.target.closest ? p.event.target.closest('[data-act]') : null;
        var act = b ? b.dataset.act : (p.colDef.colId === 'act' ? '' : 'open');
        if (act === 'imp') importDlg(p.data); else if (act === 'del') delDlg(p.data); else if (act === 'open') detailDlg(p.data);
      }
    });
  }

  function render() {
    var l = shown();
    var nh = st.list.reduce(function (n, t) { return n + hold(t).length; }, 0);
    $('#tpStatus').innerHTML = 'IFOnlyI · ' + (st.error ? '<b style="color:#b0473b">불러오기 실패</b>' : '<span class="ok">불러옴</span>') + ' · ' + (st.scope === 'mine' ? '내 템플릿 ' : '공개 템플릿 ') + '<b>' + st.list.length + '개</b> · 보유종목 <b>' + nh + '개</b>' + (st.error ? ' · ' + esc(st.error) : '');
    $('#tpCount').textContent = l.length + '건';
    $('#tpSort').textContent = '정렬: ' + SORTS[st.sort][1];
    if (!gridReady) return;
    if (gridApi) { try { gridApi.destroy(); } catch (e) { /* 이미 정리됨 */ } gridApi = null; }
    $('#universeGrid').textContent = '';
    initGrid(st.loading ? [] : l);
    if (!st.loading && !l.length) gridApi.showNoRowsOverlay(); else gridApi.hideOverlay();
  }

  function detailDlg(t) {
    var body = (t.accounts || []).map(function (a) {
      var hs = a.holdings || [];
      return '<div class="tp-acc"><h4>' + esc(a.name) + '<span>' + esc(a.account_type) + '</span></h4>' + (hs.length
        ? '<table class="tp-inner"><thead><tr><th class="l">종목명</th><th>티커</th><th class="r">현재가</th><th class="r">비중</th></tr></thead><tbody>' + hs.map(function (h) {
          var s = st.assets.get(Number(h.asset_id)), cur = s ? s.currency : 'KRW';
          return '<tr><td class="l">' + esc(s ? s.asset_name : '종목 ' + h.asset_id) + '</td><td>' + esc(s ? s.ticker : '-') + '</td><td class="r">' + (s ? price(s.current_price, cur) : '-') + '</td><td class="r">' + num(h.weight_pct).toFixed(1) + '%</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="tp-noh">이 계좌에는 종목 정보가 없습니다.</div>') + '</div>';
    }).join('');
    modal('<h3>' + esc(t.title) + '</h3><p>' + esc(t.description || '') + '</p><div class="tp-detail-body">' + body + '</div><div class="foot"><button class="tp-btn" id="tpNo">닫기</button></div>');
    $('#tpNo').onclick = closeModal; $('.tp-dialog').classList.add('wide');
  }
  function importDlg(t) {
    $('.tp-dialog').classList.remove('wide');
    api('/api/portfolios').then(function (d) { return d.portfolios || []; }).catch(function () { return []; }).then(function (pfs) {
      var opts = pfs.map(function (p, i) { return '<option value="' + p.id + '"' + (i === 0 ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '<option value="new"' + (pfs.length ? '' : ' selected') + '>+ 새 포트폴리오 만들기</option>';
      modal('<h3>어느 포트폴리오에 저장할까요?</h3><p>「' + esc(t.title) + '」의 계좌와 종목을 선택한 포트폴리오에 추가합니다. 기존 계좌는 바뀌지 않습니다.</p><select id="tpTarget">' + opts + '</select><input id="tpName" maxlength="30" placeholder="새 포트폴리오 이름" value="' + esc(String(t.title).slice(0, 30)) + '" style="margin-top:8px"><div class="err" id="tpErr"></div><div class="foot"><button class="tp-btn" id="tpNo">취소</button><button class="tp-btn on" id="tpGo">저장</button></div>');
      var sel = $('#tpTarget'), nm = $('#tpName'), sync = function () { nm.style.display = sel.value === 'new' ? '' : 'none'; };
      sel.onchange = sync; sync(); $('#tpNo').onclick = closeModal;
      $('#tpGo').onclick = function () {
        var isNew = sel.value === 'new', name = nm.value.trim();
        if (isNew && !name) { $('#tpErr').textContent = '새 포트폴리오 이름을 입력해 주세요.'; return; }
        $('#tpGo').disabled = true;
        var pname = isNew ? name : sel.options[sel.selectedIndex].text;
        api('/api/pf_templates/' + encodeURIComponent(t.id) + 'import.html', 'POST', { portfolio_id: isNew ? 0 : Number(sel.value), name: isNew ? name : '', accounts: (t.accounts || []).map(function (a, i) { return { index: i, amount_krw: a.amount_krw }; }) }).then(function () {
          closeModal(); toast('「' + pname + '」에 저장했습니다.', 'portfolio.html?v=pflist', '포트폴리오 보기 ›');
        }).catch(function (e) { $('#tpGo').disabled = false; $('#tpErr').textContent = e.message; });
      };
    });
  }
  function delDlg(t) {
    $('.tp-dialog').classList.remove('wide');
    modal('<h3>템플릿 삭제</h3><p>「' + esc(t.title) + '」을(를) 삭제할까요? 이미 가져간 포트폴리오에는 영향이 없습니다. 되돌릴 수 없습니다.</p><div class="err" id="tpErr"></div><div class="foot"><button class="tp-btn" id="tpNo">취소</button><button class="tp-btn del" id="tpGo">삭제</button></div>');
    $('#tpNo').onclick = closeModal;
    $('#tpGo').onclick = function () { api('/api/pf_templates/' + encodeURIComponent(t.id), 'DELETE').then(function () { closeModal(); toast('삭제했습니다.'); load(); }).catch(function (e) { $('#tpErr').textContent = e.message; }); };
  }

  function load() {
    st.loading = true; st.error = ''; render();
    return api('/api/pf_templates?scope=' + st.scope).then(function (l) { st.list = Array.isArray(l) ? l : []; st.list.forEach(function (t) { hold(t).forEach(function (h) { if (h.name) st.assets.set(Number(h.asset_id), { asset_name: h.name, ticker: h.ticker }); }); }); }).catch(function (e) { st.error = '템플릿을 불러오지 못했습니다: ' + e.message; st.list = []; }).then(function () { st.loading = false; render(); });
  }
  function loadAssets() {
    return api('/api/v1/assets').then(function (l) { (Array.isArray(l) ? l : []).forEach(function (a) { st.assets.set(Number(a.id), a); }); }).catch(function () { /* 이름을 못 받으면 종목 번호로 표시 */ });
  }

  function start() {
    document.body.classList.add('theme-beige'); // 금융상품 검색과 같은 밝은 베이지 색
    var ready = loadOriginalCss().then(function () { gridReady = true; $('#tpAsset').style.visibility = ''; render(); });
    $('#tpScope').onchange = function () { st.scope = this.value; load(); };
    $('#tpQ').oninput = function () { st.q = this.value; render(); };
    $('#tpSort').onclick = function () { st.sort = (st.sort + 1) % SORTS.length; render(); };
    $('#tpModal').onclick = function (e) { if (e.target === this) closeModal(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    fetch('/api/v1/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.ok; }, function () { return false; }).then(function (logged) {
      document.body.dataset.runMode = logged ? 'cloud' : 'local';
      return logged ? null : loadScript('local_api.js');
    }).then(function () { return Promise.all([ready, load()]); }).then(function () {
      /* 목록에 종목 이름이 들어 있으면 전체 종목 목록(/api/v1/assets)은 받지 않는다(이름이 없는 옛 데이터일 때만 받는다) */
      var miss = st.list.some(function (t) { return hold(t).some(function (h) { return !h.name; }); });
      return miss ? loadAssets() : null;
    }).then(render).catch(function (e) { st.loading = false; st.error = e.message || String(e); render(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
