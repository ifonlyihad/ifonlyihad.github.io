window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 포트폴리오 관리 / 계좌 관리 / 거래내역 / 배당내역: 템플릿 관리와 같은 ag-grid 화면(상단 드롭다운 필터 + 검색 + 추가 팝업).
   로그인했으면 서버 API, 아니면 브라우저 Local DB(local_api.js)를 쓴다. 주소(/pf-list, /pf-accounts, /pf-trades, /pf-divs)로 화면을 정한다. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  function won(n) { return Math.round(num(n)).toLocaleString('ko-KR') + (__T('pfmgr.k001', '원')); }
  function usd(n) { return '$' + num(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function amt(v, cur) { return String(cur).toUpperCase() === 'USD' ? usd(v) : won(v); }
  function qty(n) { return num(n).toLocaleString('ko-KR', { maximumFractionDigits: 6 }); }
  var ACC_TYPES = [(__T('pfmgr.k002', '일반')), (__T('pfmgr.k003', '종합')), 'ISA', (__T('pfmgr.k004', '개인연금')), (__T('pfmgr.k005', '퇴직연금')), 'IRP', '정기예금'];
  var MODE = { '/pf-list': 'pf', '/pf-accounts': 'acc', '/pf-trades': 'trd', '/pf-divs': 'div' }[location.pathname.replace(/\/+$/, '')] || 'pf';
  var META = {
    pf: { title: (__T('pfmgr.k006', '포트폴리오 관리')), desc: (__T('pfmgr.k007', '포트폴리오를 만들고 이름을 바꾸거나 삭제합니다. 포트폴리오는 최대 12개까지 만들 수 있습니다.')), all: (__T('pfmgr.k008', '전체 구분')), ph: (__T('pfmgr.k009', '포트폴리오명 검색...')), add: (__T('pfmgr.k010', '+ 포트폴리오 추가')), unit: (__T('pfmgr.k011', '개')) },
    acc: { title: (__T('pfmgr.k012', '계좌 관리')), desc: (__T('pfmgr.k013', '포트폴리오별 계좌를 만들고, 계좌에 증권사 거래내역(CSV·엑셀·PDF)을 올립니다.')), all: (__T('pfmgr.k014', '전체 포트폴리오')), ph: (__T('pfmgr.k015', '계좌명 / 포트폴리오 검색...')), add: (__T('pfmgr.k016', '+ 계좌 추가')), unit: (__T('pfmgr.k011', '개')) },
    trd: { title: (__T('pfmgr.k017', '거래내역')), desc: (__T('pfmgr.k018', '계좌별 매수(보유 평균)·매도 내역입니다. 직접 추가하거나 계좌 관리에서 파일로 올릴 수 있습니다.')), all: (__T('pfmgr.k019', '전체 계좌')), ph: (__T('pfmgr.k020', '종목 / 계좌 검색...')), add: (__T('pfmgr.k021', '+ 거래 추가')), unit: (__T('pfmgr.k022', '건')) },
    div: { title: (__T('pfmgr.k023', '배당내역')), desc: (__T('pfmgr.k024', '계좌별 배당·분배금 받은 내역입니다.')), all: (__T('pfmgr.k019', '전체 계좌')), ph: (__T('pfmgr.k020', '종목 / 계좌 검색...')), add: (__T('pfmgr.k025', '+ 배당 추가')), unit: (__T('pfmgr.k022', '건')) }
  }[MODE];
  var st = { q: '', scope: '', rows: [], pfs: [], accs: [], loading: true, error: '', tickers: null }, gridApi = null, gridReady = false;

  /* 금융상품 검색(/asset-dashboard)의 CSS 를 .pfn-asset 안에서만 적용 (템플릿 관리와 같은 방식) */
  function splitTop(t) { var out = [], d = 0, cur = ''; for (var i = 0; i < t.length; i++) { var c = t.charAt(i); if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ',' && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
  function scopeSel(sel) { return splitTop(sel).map(function (x) { x = x.trim(); if (/^:root/.test(x)) return x.replace(/^:root/, 'body'); if (/^body\.theme-/.test(x)) return x; if (/^(html|body)(?![\w-])/.test(x)) return x.replace(/^(html|body)/, '.pfn-asset'); return '.pfn-asset ' + x; }).join(','); }
  function rulesText(rules) { var out = ''; Array.prototype.forEach.call(rules, function (r) { if (r.type === 1) out += scopeSel(r.selectorText) + '{' + r.style.cssText + '}'; else if (r.type === 4) out += '@media ' + r.conditionText + '{' + rulesText(r.cssRules) + '}'; else if (r.type === 12) out += '@supports ' + r.conditionText + '{' + rulesText(r.cssRules) + '}'; else out += r.cssText; }); return out; }
  function scopeCss(t) { try { var sh = new CSSStyleSheet(); sh.replaceSync(String(t)); return rulesText(sh.cssRules); } catch (e) { return ''; } }
  function loadOriginalCss() {
    return fetch('/asset-dashboard', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var hrefs = Array.prototype.map.call(doc.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.getAttribute('href'); });
      return Promise.all(hrefs.map(function (u) { return fetch(u, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }); }));
    }).then(function (css) { css.forEach(function (t) { var el = document.createElement('style'); el.textContent = scopeCss(t); document.head.appendChild(el); }); }).catch(function () { /* 못 받아도 templates.css 만으로 표시 */ });
  }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error((__T('pfmgr.k026', '스크립트를 불러오지 못했습니다')))); }; document.head.appendChild(s); }); }
  function api(url, method, body) {
    return fetch(url, { method: method || 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status)); return j; });
    });
  }
  function toast(msg) { var t = $('#tpToast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 5000); }
  function modal(html, cls) { var d = $('.tp-dialog'); d.className = 'tp-dialog' + (cls ? ' ' + cls : ''); $('#tpModalBody').innerHTML = html; $('#tpModal').hidden = false; }
  var onClose = null;
  function closeModal() {
    $('#tpModal').hidden = true; $('#tpModalBody').innerHTML = '';
    var f = onClose; onClose = null; if (f) f();
  }

  /* ---------- 데이터 ---------- */
  function loadPfs() { return api('/api/portfolios').then(function (d) { st.pfs = d.portfolios || []; }); }
  function loadAccs() {
    var seen = {};
    return Promise.all(st.pfs.map(function (p) {
      return api('/api/portfolios/' + p.id + '/accounts').catch(function () { return []; }).then(function (l) { return (Array.isArray(l) ? l : []).map(function (a) { seen[a.id] = 1; return Object.assign({}, a, { pf: p.name, pf_id: p.id }); }); });
    })).then(function (parts) {
      var all = [].concat.apply([], parts);
      return api('/api/accounts').catch(function () { return []; }).then(function (l) {
        (Array.isArray(l) ? l : []).forEach(function (a) { if (!seen[a.id]) all.push(Object.assign({}, a, { pf: (__T('pfmgr.k027', '미지정')), pf_id: 0 })); });
        st.accs = all;
      });
    });
  }
  function perAccount(fn) { return Promise.all(st.accs.map(function (a) { return fn(a).catch(function () { return []; }); })).then(function (p) { return [].concat.apply([], p); }); }
  function fetchRows() {
    if (MODE === 'pf') return loadPfs().then(function () { return st.pfs.map(function (p) { return Object.assign({}, p, { _id: 'p' + p.id }); }); });
    if (MODE === 'acc') return loadPfs().then(loadAccs).then(function () { return st.accs.map(function (a) { return Object.assign({}, a, { _id: 'a' + a.id }); }); });
    return loadPfs().then(loadAccs).then(function () {
      if (MODE === 'div') return perAccount(function (a) { return api('/api/accounts/' + a.id + '/dividends').then(function (l) { return l.map(function (d) { return { _id: 'd' + a.id + '-' + d.id, id: d.id, acc: a.name, acc_id: a.id, pf: a.pf, date: d.date, name: String(d.note || '').replace(/^분배금\s*/, '') || '-', amount: d.amount, currency: d.currency }; }); }); });
      return Promise.all([
        perAccount(function (a) { return api('/api/accounts/' + a.id + '/sold').then(function (l) { return l.map(function (s) { /* 서버·Local 모두 sell_price = 평단, avg_price = 매도가 로 내려온다 */ return { _id: 's' + s.id, kind: (__T('pfmgr.k028', '매도')), id: s.id, acc: a.name, acc_id: a.id, pf: a.pf, date: s.sell_date, name: s.ticker_name || s.ticker_code, code: s.ticker_code, quantity: s.quantity, avg: s.sell_price, sell: s.avg_price, currency: s.currency, profit: s.profit_amount }; }); }); }),
        perAccount(function (a) { return api('/api/holdings?account_id=' + a.id).then(function (l) { return l.map(function (h) { return { _id: 'h' + h.id, kind: (__T('pfmgr.k029', '매수')), id: h.id, acc: a.name, acc_id: a.id, pf: a.pf, date: '', name: h.name, code: h.code, quantity: h.quantity, avg: h.buy_price, sell: null, currency: h.domestic === false ? 'USD' : 'KRW', profit: null }; }); }); })
      ]).then(function (p) { return [].concat.apply([], p).sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); }); });
    });
  }

  /* ---------- 표 ---------- */
  function scopeOptions() {
    if (MODE === 'pf') return [['', META.all], ['real', (__T('pfmgr.k030', '실제투자'))], ['norm', (__T('pfmgr.k002', '일반'))]];
    if (MODE === 'acc') return [['', META.all]].concat(st.pfs.map(function (p) { return ['p' + p.id, p.name]; })).concat([['p0', (__T('pfmgr.k027', '미지정'))]]);
    return [['', META.all]].concat(st.accs.map(function (a) { return ['a' + a.id, a.pf + ' · ' + a.name]; }));
  }
  function fillScope() {
    var s = $('#tpScope'), cur = st.scope;
    s.innerHTML = scopeOptions().map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    s.value = scopeOptions().some(function (o) { return o[0] === cur; }) ? cur : ''; st.scope = s.value;
  }
  function passScope(r) {
    var s = st.scope; if (!s) return true;
    if (MODE === 'pf') return s === 'real' ? num(r.is_real) === 1 : num(r.is_real) !== 1;
    if (MODE === 'acc') return String(r.pf_id) === s.slice(1);
    return String(r.acc_id) === s.slice(1);
  }
  function hay(r) { return [r.name, r.pf, r.acc, r.code, r.kind, r.account_type].join(' ').toLowerCase(); }
  function shown() { var q = st.q.trim().toLowerCase(); return st.rows.filter(function (r) { return passScope(r) && (!q || hay(r).indexOf(q) >= 0); }); }

  function theme() { return agGrid.themeQuartz.withParams({ backgroundColor: '#f4f1ed', foregroundColor: '#1c1917', headerBackgroundColor: '#e7e5e4', headerTextColor: '#a8a29e', borderColor: '#e7e5e4', oddRowBackgroundColor: '#eae6e1', accentColor: '#d97706', rowHoverColor: '#e7e5e4', selectedRowBackgroundColor: '#e7e5e4' }); }
  var ctr = { wrapText: true, autoHeight: true, cellStyle: { textAlign: 'center', lineHeight: '1.5', padding: '8px 6px', whiteSpace: 'normal' } };
  var left = { headerClass: 'tp-hl', wrapText: true, autoHeight: true, cellStyle: { textAlign: 'left', lineHeight: '1.5', padding: '8px 12px', whiteSpace: 'normal' } };
  function col(name, id, flex, min, get, opt) { return Object.assign({ headerName: name, colId: id, flex: flex, minWidth: min, valueGetter: get }, opt || left); }
  function actCol(w, render) { return Object.assign({ headerName: '', colId: 'act', width: w, minWidth: w, cellRenderer: render }, ctr); }
  function columns() {
    if (MODE === 'pf') return [
      col((__T('pfmgr.k031', '포트폴리오')), 'name', 3, 160, function (p) { return p.data.name; }),
      col((__T('pfmgr.k032', '구분')), 'kind', 1, 90, function (p) { return num(p.data.is_real) === 1 ? (__T('pfmgr.k030', '실제투자')) : (__T('pfmgr.k002', '일반')); }, ctr),
      col((__T('pfmgr.k033', '계좌 수')), 'ac', 1, 80, function (p) { return num(p.data.account_count) + (__T('pfmgr.k011', '개')); }, ctr),
      col((__T('pfmgr.k034', '보유종목')), 'hc', 1, 90, function (p) { return num(p.data.holding_count) + (__T('pfmgr.k011', '개')); }, ctr),
      col((__T('pfmgr.k035', '평가금액')), 'tot', 2, 150, function (p) { var a = [won(p.data.total_krw)]; if (num(p.data.total_usd) > 0) a.push(usd(p.data.total_usd)); return a.join(' + '); }, ctr),
      col((__T('pfmgr.k036', '생성일')), 'cd', 1, 95, function (p) { return p.data.created_at || '-'; }, ctr),
      actCol(150, function () { return ('<button class="tp-btn" data-act="ren">' + __T('pfmgr.k037', '이름 변경') + '</button><button class="tp-btn del" data-act="del">' + __T('pfmgr.k038', '삭제') + '</button>'); })];
    if (MODE === 'acc') return [
      col((__T('pfmgr.k039', '계좌')), 'name', 3, 150, function (p) { return p.data.name; }),
      col((__T('pfmgr.k031', '포트폴리오')), 'pf', 2, 120, function (p) { return p.data.pf; }),
      col((__T('pfmgr.k040', '계좌 유형')), 'type', 1, 90, function (p) { return p.data.account_type || '-'; }, ctr),
      col((__T('pfmgr.k034', '보유종목')), 'hc', 1, 90, function (p) { return num(p.data.holding_count) + (__T('pfmgr.k011', '개')); }, ctr),
      col((__T('pfmgr.k035', '평가금액')), 'val', 2, 150, function (p) { var d = p.data, a = [won(num(d.domestic_value))]; if (num(d.overseas_value) > 0) a.push(usd(d.overseas_value)); return a.join(' + '); }, ctr),
      col((__T('pfmgr.k041', '예수금')), 'cash', 2, 130, function (p) { var d = p.data, a = [won(d.cash_krw)]; if (num(d.cash_usd) > 0) a.push(usd(d.cash_usd)); return a.join(' + '); }, ctr),
      actCol(230, function () { return ('<button class="tp-btn on" data-act="up">' + __T('pfmgr.k042', '거래내역 업로드') + '</button><button class="tp-btn del" data-act="del">' + __T('pfmgr.k038', '삭제') + '</button>'); })];
    if (MODE === 'trd') return [
      col((__T('pfmgr.k043', '거래일')), 'date', 1, 95, function (p) { return p.data.date || '-'; }, ctr),
      col((__T('pfmgr.k032', '구분')), 'kind', 1, 70, function (p) { return p.data.kind === '매수' ? (__T('pfmgr.k044', '매수(보유)')) : (__T('pfmgr.k028', '매도')); }, ctr),
      col((__T('pfmgr.k045', '종목')), 'name', 3, 160, function (p) { return p.data.name + (p.data.code ? ' (' + p.data.code + ')' : ''); }),
      col((__T('pfmgr.k046', '포트폴리오 · 계좌')), 'acc', 2, 140, function (p) { return p.data.pf + ' · ' + p.data.acc; }),
      col((__T('pfmgr.k047', '수량')), 'q', 1, 80, function (p) { return qty(p.data.quantity); }, ctr),
      col((__T('pfmgr.k048', '평단가')), 'avg', 1, 100, function (p) { return amt(p.data.avg, p.data.currency); }, ctr),
      col((__T('pfmgr.k049', '매도가')), 'sell', 1, 100, function (p) { return p.data.sell == null ? '-' : amt(p.data.sell, p.data.currency); }, ctr),
      col((__T('pfmgr.k050', '실현손익')), 'pl', 1, 110, function (p) { return p.data.profit == null ? '-' : amt(p.data.profit, p.data.currency); }, ctr),
      actCol(80, function () { return ('<button class="tp-btn del" data-act="del">' + __T('pfmgr.k038', '삭제') + '</button>'); })];
    return [
      col((__T('pfmgr.k051', '지급일')), 'date', 1, 95, function (p) { return p.data.date || '-'; }, ctr),
      col((__T('pfmgr.k045', '종목')), 'name', 3, 160, function (p) { return p.data.name; }),
      col((__T('pfmgr.k046', '포트폴리오 · 계좌')), 'acc', 2, 150, function (p) { return p.data.pf + ' · ' + p.data.acc; }),
      col((__T('pfmgr.k052', '금액')), 'amt', 1, 110, function (p) { return amt(p.data.amount, p.data.currency); }, ctr),
      col((__T('pfmgr.k053', '통화')), 'cur', 1, 70, function (p) { return p.data.currency || 'KRW'; }, ctr)];
  }
  function initGrid(rows) {
    gridApi = agGrid.createGrid($('#universeGrid'), {
      theme: theme(), rowHeight: 48, headerHeight: 38, rowData: rows, loading: st.loading, suppressCellFocus: true, animateRows: false, suppressRowTransform: true, /* 행을 transform 으로 옮기면 팝업·알림이 뜰 때 행이 뒤바뀌어 그려지는 깨짐이 생겨 top 으로 배치 */
      defaultColDef: { resizable: true, sortable: false }, getRowId: function (p) { return p.data._id; }, columnDefs: columns(),
      localeText: { noRowsToShow: (__T('pfmgr.k054', '등록된 데이터가 없습니다.')) },
      onGridReady: function (p) { window.addEventListener('resize', function () { p.api.sizeColumnsToFit(); }); },
      onCellClicked: function (p) {
        var b = p.event && p.event.target && p.event.target.closest ? p.event.target.closest('[data-act]') : null; if (!b) return;
        var a = b.dataset.act;
        if (a === 'del') delDlg(p.data); else if (a === 'ren') renDlg(p.data); else if (a === 'up') uploadDlg(p.data.id);
      }
    });
  }
  function render() {
    var l = shown();
    $('#tpStatus').innerHTML = 'IFOnlyI · ' + (st.error ? ('<b style="color:#b0473b">' + __T('pfmgr.k055', '불러오기 실패') + '</b>') : ('<span class="ok">' + __T('pfmgr.k056', '불러옴') + '</span>')) + ' · ' + META.title + ' <b>' + st.rows.length + META.unit + '</b>' + (st.error ? ' · ' + esc(st.error) : '');
    $('#tpCount').textContent = l.length + (__T('pfmgr.k022', '건'));
    if (!gridReady) return;
    if (gridApi) { try { gridApi.destroy(); } catch (e) { /* 이미 정리됨 */ } gridApi = null; }
    $('#universeGrid').textContent = '';
    initGrid(st.loading ? [] : l);
    if (!st.loading && !l.length) gridApi.showNoRowsOverlay(); else gridApi.hideOverlay();
  }
  function load() {
    st.loading = true; st.error = ''; render();
    return fetchRows().then(function (r) { st.rows = r; }).catch(function (e) { st.error = (__T('pfmgr.k057', '불러오지 못했습니다:') + ' ') + e.message; st.rows = []; }).then(function () { st.loading = false; fillScope(); render(); });
  }

  /* ---------- 팝업 ---------- */
  function field(label, html) { return '<label class="pm-f"><span>' + label + '</span>' + html + '</label>'; }
  function foot(go) { return ('<div class="err" id="tpErr"></div><div class="foot"><button class="tp-btn" id="tpNo">' + __T('pfmgr.k058', '취소') + '</button><button class="tp-btn on" id="tpGo">') + (go || (__T('pfmgr.k059', '저장'))) + '</button></div>'; }
  function wire(save) {
    $('#tpNo').onclick = closeModal;
    $('#tpGo').onclick = function () {
      var b = $('#tpGo'); b.disabled = true; $('#tpErr').textContent = '';
      Promise.resolve().then(save).then(function (msg) { closeModal(); toast(msg || (__T('pfmgr.k060', '저장했습니다.'))); load(); }).catch(function (e) { b.disabled = false; $('#tpErr').textContent = e.message; });
    };
  }
  function accOptions(sel) { return st.accs.map(function (a) { return '<option value="' + a.id + '"' + (Number(sel) === a.id ? ' selected' : '') + '>' + esc(a.pf + ' · ' + a.name) + '</option>'; }).join(''); }
  function tickers() {
    if (st.tickers) return Promise.resolve(st.tickers);
    return api('/api/tickers_all').then(function (l) { st.tickers = (Array.isArray(l) ? l : []).map(function (x) { return { id: Number(x.id), code: String(x.code || ''), name: String(x.name || '') }; }); return st.tickers; }).catch(function () { st.tickers = []; return st.tickers; });
  }
  function ensureAccs() { return st.accs.length || MODE === 'pf' ? Promise.resolve() : loadPfs().then(loadAccs); }

  function addDlg() {
    if (MODE === 'pf') {
      modal(('<h3>' + __T('pfmgr.k061', '포트폴리오 추가') + '</h3>') + field((__T('pfmgr.k062', '이름')), ('<input id="pmName" maxlength="30" placeholder="' + __T('pfmgr.k063', '예: 은퇴 준비') + '">')) + foot());
      wire(function () { var n = $('#pmName').value.trim(); if (!n) throw new Error((__T('pfmgr.k064', '이름을 입력해 주세요.'))); return api('/api/portfolios', 'POST', { name: n }).then(function () { return (__T('pfmgr.k065', '포트폴리오를 추가했습니다.')); }); });
      return;
    }
    if (MODE === 'acc') {
      if (!st.pfs.length) { toast((__T('pfmgr.k066', '먼저 포트폴리오 관리에서 포트폴리오를 만들어 주세요.'))); return; }
      modal(('<h3>' + __T('pfmgr.k067', '계좌 추가') + '</h3>') + field((__T('pfmgr.k031', '포트폴리오')), '<select id="pmPf">' + st.pfs.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '</select>') + field((__T('pfmgr.k068', '계좌 이름')), ('<input id="pmName" maxlength="40" placeholder="' + __T('pfmgr.k069', '예: 국내 위탁계좌') + '">')) + field((__T('pfmgr.k040', '계좌 유형')), '<select id="pmType">' + ACC_TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select>') + foot());
      wire(function () { var n = $('#pmName').value.trim(); if (!n) throw new Error((__T('pfmgr.k070', '계좌 이름을 입력해 주세요.'))); return api('/api/portfolios/' + $('#pmPf').value + '/accounts', 'POST', { name: n, account_type: $('#pmType').value }).then(function () { return (__T('pfmgr.k071', '계좌를 추가했습니다.')); }); });
      return;
    }
    ensureAccs().then(tickers).then(function (tk) {
      if (!st.accs.length) { toast((__T('pfmgr.k072', '먼저 계좌 관리에서 계좌를 만들어 주세요.'))); return; }
      var today = new Date().toISOString().slice(0, 10), dl = '<datalist id="pmTk">' + tk.slice(0, 5000).map(function (t) { return '<option value="' + esc(t.name + ' (' + t.code + ')') + '">'; }).join('') + '</datalist>';
      if (MODE === 'trd') {
        modal(('<h3>' + __T('pfmgr.k073', '거래 추가') + '</h3>') + field((__T('pfmgr.k039', '계좌')), '<select id="pmAcc">' + accOptions($('#tpScope').value.slice(1)) + '</select>') + field((__T('pfmgr.k032', '구분')), ('<select id="pmSide"><option value="buy">' + __T('pfmgr.k074', '매수(보유 종목으로 추가)') + '</option><option value="sell">' + __T('pfmgr.k075', '매도(매도 내역으로 기록)') + '</option></select>')) + field((__T('pfmgr.k045', '종목')), ('<input id="pmTk1" list="pmTk" placeholder="' + __T('pfmgr.k076', '종목명 또는 코드 입력') + '">') + dl) + field((__T('pfmgr.k047', '수량')), '<input id="pmQty" type="number" min="0" step="any">') + field((__T('pfmgr.k048', '평단가')), '<input id="pmAvg" type="number" min="0" step="any">') + '<div id="pmSellBox">' + field((__T('pfmgr.k049', '매도가')), '<input id="pmSell" type="number" min="0" step="any">') + field((__T('pfmgr.k077', '매도일')), '<input id="pmDate" type="date" value="' + today + '">') + '</div>' + foot());
        var sync = function () { $('#pmSellBox').style.display = $('#pmSide').value === 'sell' ? '' : 'none'; }; $('#pmSide').onchange = sync; sync();
        wire(function () {
          var t = findTicker(tk, $('#pmTk1').value); if (!t) throw new Error((__T('pfmgr.k078', '목록에 있는 종목을 선택해 주세요.')));
          var q = num($('#pmQty').value), ap = num($('#pmAvg').value); if (!(q > 0)) throw new Error((__T('pfmgr.k079', '수량을 입력해 주세요.')));
          if ($('#pmSide').value === 'buy') return api('/api/holdings', 'POST', { account_id: Number($('#pmAcc').value), ticker_id: t.id, buy_price: ap, quantity: q }).then(function () { return (__T('pfmgr.k080', '매수(보유 종목)로 저장했습니다.')); });
          var sp = num($('#pmSell').value); if (!(sp > 0)) throw new Error((__T('pfmgr.k081', '매도가를 입력해 주세요.')));
          return api('/api/accounts/' + $('#pmAcc').value + '/sold', 'POST', { ticker_id: t.id, quantity: q, avg_price: ap, sell_price: sp, sell_date: $('#pmDate').value }).then(function () { return (__T('pfmgr.k082', '매도 내역을 저장했습니다.')); });
        });
      } else {
        modal(('<h3>' + __T('pfmgr.k083', '배당 추가') + '</h3>') + field((__T('pfmgr.k039', '계좌')), '<select id="pmAcc">' + accOptions($('#tpScope').value.slice(1)) + '</select>') + field((__T('pfmgr.k045', '종목')), ('<input id="pmTk1" list="pmTk" placeholder="' + __T('pfmgr.k076', '종목명 또는 코드 입력') + '">') + dl) + field((__T('pfmgr.k052', '금액')), '<input id="pmAmt" type="number" min="0" step="any">') + field((__T('pfmgr.k053', '통화')), '<select id="pmCur"><option>KRW</option><option>USD</option></select>') + field((__T('pfmgr.k051', '지급일')), '<input id="pmDate" type="date" value="' + today + '">') + foot());
        wire(function () {
          var raw = $('#pmTk1').value.trim(), t = findTicker(tk, raw), a = num($('#pmAmt').value);
          if (!raw) throw new Error((__T('pfmgr.k084', '종목을 입력해 주세요.'))); if (!(a > 0)) throw new Error((__T('pfmgr.k085', '금액을 입력해 주세요.')));
          return api('/api/accounts/' + $('#pmAcc').value + '/dividends', 'POST', { code: t ? t.code : '', name: t ? t.name : raw, amount: a, currency: $('#pmCur').value, date: $('#pmDate').value }).then(function () { return (__T('pfmgr.k086', '배당 내역을 저장했습니다.')); });
        });
      }
    });
  }
  function findTicker(tk, v) {
    v = String(v || '').trim().toLowerCase(); if (!v) return null;
    var m = v.match(/\(([^)]+)\)\s*$/), code = m ? m[1].toLowerCase() : v;
    return tk.filter(function (t) { return t.code.toLowerCase() === code || (t.name + ' (' + t.code + ')').toLowerCase() === v || t.name.toLowerCase() === v; })[0] || null;
  }
  function renDlg(r) {
    modal(('<h3>' + __T('pfmgr.k037', '이름 변경') + '</h3>') + field((__T('pfmgr.k087', '포트폴리오 이름')), '<input id="pmName" maxlength="30" value="' + esc(r.name) + '">') + foot());
    wire(function () { var n = $('#pmName').value.trim(); if (!n) throw new Error((__T('pfmgr.k064', '이름을 입력해 주세요.'))); return api('/api/portfolios/' + r.id, 'PUT', { name: n }).then(function () { return (__T('pfmgr.k088', '이름을 바꿨습니다.')); }); });
  }
  function delDlg(r) {
    var what = MODE === 'pf' ? (__T('pfmgr.k089', '포트폴리오 「')) + r.name + '」' : MODE === 'acc' ? (__T('pfmgr.k090', '계좌 「')) + r.name + '」' : (__T('pfmgr.k091', '이 내역(')) + r.name + ')';
    var extra = MODE === 'pf' ? (' ' + __T('pfmgr.k092', '안의 계좌는 삭제되지 않고 "미지정"이 됩니다.')) : MODE === 'acc' ? (__T('pfmgr.k093', '와(과) 그 계좌의 보유종목·거래 기록이 모두 삭제됩니다.')) : (__T('pfmgr.k094', '을(를) 삭제합니다.'));
    modal(('<h3>' + __T('pfmgr.k038', '삭제') + '</h3><p>') + esc(what) + esc(extra) + (' ' + __T('pfmgr.k095', '되돌릴 수 없습니다. 삭제할까요?') + '</p>') + foot((__T('pfmgr.k038', '삭제'))));
    $('#tpGo').classList.add('del'); $('#tpGo').classList.remove('on');
    wire(function () {
      var u = MODE === 'pf' ? '/api/portfolios/' + r.id : MODE === 'acc' ? '/api/accounts/' + r.id : r.kind === '매수' ? '/api/holdings/' + r.id : '/api/sold/' + r.id;
      return api(u, 'DELETE').then(function () { return (__T('pfmgr.k096', '삭제했습니다.')); });
    });
  }

  /* ---------- 거래내역 업로드: 기존 가져오기 화면(import.html + import.js)을 팝업 안에 붙인다 ---------- */
  function uploadDlg(accId) {
    ensureAccs().then(function () {
      modal(('<h3>' + __T('pfmgr.k042', '거래내역 업로드') + '</h3><p>' + __T('pfmgr.k097', '증권사에서 내려받은 CSV·엑셀(xls/xlsx)·PDF 파일을 올립니다. 파일은 서버로 보내지 않고 이 브라우저에서만 읽으며, 원하는 거래를 고른 뒤 [가져오기]를 눌러야 저장됩니다.') + '</p><div id="imHost">' + __T('pfmgr.k098', '불러오는 중…') + '</div><div class="foot"><button class="tp-btn" id="tpNo">' + __T('pfmgr.k099', '닫기') + '</button></div>'), 'xl');
      $('#tpNo').onclick = closeModal; onClose = load;
      return fetch('/import', { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html'), host = $('#imHost'); host.textContent = '';
        Array.prototype.forEach.call(doc.querySelectorAll('head style'), function (s) { var e = document.createElement('style'); e.textContent = s.textContent.replace(/(^|\})\s*([^{}@]+)\{/g, function (m, a, sel) { return a + sel.split(',').map(function (x) { return '#imHost ' + x.trim(); }).join(',') + '{'; }); document.head.appendChild(e); });
        var main = doc.querySelector('main'); var span = document.createElement('span'); span.id = 'imBadge'; span.className = 'muted-small'; host.appendChild(span);
        Array.prototype.slice.call(main.children).forEach(function (n) { host.appendChild(document.importNode(n, true)); });
        window.__imAccount = accId ? String(accId) : '';
        var old = document.getElementById('imScript'); if (old) old.remove();
        var s = document.createElement('script'); s.id = 'imScript'; s.src = '/a/import.js?v=' + Date.now(); document.body.appendChild(s);
      });
    }).catch(function (e) { toast((__T('pfmgr.k100', '업로드 화면을 불러오지 못했습니다:') + ' ') + e.message); });
  }

  function start() {
    document.body.classList.add('theme-beige');
    var t = $('.ifo-page-intro h1'), p = $('.ifo-page-intro p'), cr = $('.ifo-crumb');
    if (t) t.textContent = META.title; if (p) p.textContent = META.desc; if (cr) cr.textContent = (__T('pfmgr.k101', '홈 / 포트폴리오 /') + ' ') + META.title; document.title = META.title + ' · IFOnlyI';
    $('#tpQ').placeholder = META.ph; $('#tpAdd').textContent = META.add; if (MODE === 'acc') $('#tpUpload').hidden = false;
    fillScope();
    var ready = loadOriginalCss().then(function () { gridReady = true; $('#tpAsset').style.visibility = ''; render(); });
    $('#tpScope').onchange = function () { st.scope = this.value; render(); };
    $('#tpQ').oninput = function () { st.q = this.value; render(); };
    $('#tpAdd').onclick = addDlg;
    $('#tpUpload').onclick = function () { uploadDlg(0); };
    $('#tpModal').onclick = function (e) { if (e.target === this) closeModal(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    fetch('/api/v1/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.ok; }, function () { return false; }).then(function (logged) {
      document.body.dataset.runMode = logged ? 'cloud' : 'local';
      return logged ? null : loadScript('/a/local_api.js');
    }).then(function () { return ready; }).then(load).catch(function (e) { st.loading = false; st.error = e.message || String(e); render(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
