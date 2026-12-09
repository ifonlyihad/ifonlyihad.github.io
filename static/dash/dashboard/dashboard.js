/* DASH-V43-INSTANT-METADATA-RAM-REFRESH-SSE-20260806 */
/* ──────────────────────────────────────────────
   dash3.js — 유니버스 + 관심종목/관심그룹 비교 화면
   shared.js 이후 로드. dash.js의 AG Grid 테마/모달 위치 패턴을 재사용.
   ────────────────────────────────────────────── */

const uWorkspaceParams = new URLSearchParams(location.search);
const uWorkspaceMode = location.pathname === '/workspace/detail' ? 'detail' : String(uWorkspaceParams.get('workspace') || '');
const uWorkspaceEmbedded = Boolean(uWorkspaceMode);
const uWorkspaceDetailMode = uWorkspaceMode === 'detail' || uWorkspaceMode === 'detail-panel' || uWorkspaceMode === 'external';
let uWorkspaceSelectedKey = '';
let uPendingWorkspaceSelection = null;

let uGridApi = null;
let uFilterText = '';
let uUniverseFilter = 'all';
let uRows = [];
let uAllRows = [];
let uModalSymbol = null;
let uModalMarket = null;
let uModalTab = 'chart';
let uModalDays = 365;
let uModalDataSource = 'universe';
let uChart = null;
let uTechnicalCharts = [];
let uDetailAbort = null;
let uDetailTimer = null;
let uBootstrapAbort = null;
let uBootstrapRetryTimer = 0;
let uBootstrapReady = false;
// 관리자 화면은 이 스크립트를 화면에 들어올 때마다 다시 실행한다. 화면을 내릴 때 이 실행본의 이벤트·타이머를 모두 끈다.
const uLife = new AbortController();
let uQuoteFlushTimer = 0;
let uSortFlushTimer = 0;
const uAllRowByKey = new Map();
const uVisibleRowKeys = new Set();
const uPendingQuotes = new Map();
const U_QUOTE_BATCH_MS = 80;
const U_SORT_BATCH_MS = 650;

function dashboardRowKey(market, symbol) {
  return String(market || '').trim().toUpperCase() + ':' + String(symbol || '').trim().toUpperCase();
}

function normalizeStringArray(value, fallback = '') {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  return String(fallback || '').split(',').map(v => v.trim()).filter(Boolean);
}

function normalizeIDArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map(v => Number(v)).filter(v => Number.isInteger(v) && v > 0);
}

function normalizeDashboardRow(row) {
  return {
    ...row,
    market: String(row.market || '').trim().toUpperCase(),
    symbol: String(row.symbol || '').trim().toUpperCase(),
    universe_codes: normalizeStringArray(row.universe_codes, row.universes),
    group_ids: normalizeIDArray(row.group_ids),
    group_names: normalizeStringArray(row.group_names, row.groups),
    watchlist_markets: normalizeStringArray(row.watchlist_markets, row.watchlist_market),
    rate_7d: Number(row.rate_7d || 0),
    rate_30d: Number(row.rate_30d || 0),
    vol_7d_avg: Number(row.vol_7d_avg || 0),
    vol_30d_avg: Number(row.vol_30d_avg || 0),
    bars: Array.isArray(row.bars) ? row.bars : []
  };
}

function containsText(values, target) {
  const wanted = String(target || '').trim().toLowerCase();
  return (values || []).some(value => String(value || '').trim().toLowerCase() === wanted);
}

function rowMatchesDashboardScope(row, scope) {
  const value = String(scope || 'all').trim().toLowerCase();
  if (!value || value === 'all') return true;
  if (value === 'watchlist') return Boolean(row.watchlist || row.watchlist_markets.length);
  // 관심 시장 표시(국내/해외)가 있으면 그것만 따른다(시장 구분이 틀린 국내 ETF 코드가 해외 관심종목에 섞이지 않게).
  if (value === 'watchlist:kr') return row.watchlist_markets.length ? containsText(row.watchlist_markets, '국내') : (row.watchlist && row.market === 'KR');
  if (value === 'watchlist:us') return row.watchlist_markets.length ? containsText(row.watchlist_markets, '해외') : (row.watchlist && row.market === 'US');
  if (value.startsWith('universe:')) return containsText(row.universe_codes, value.slice('universe:'.length));
  if (value.startsWith('group:')) {
    const id = Number(value.slice('group:'.length));
    return Number.isInteger(id) && row.group_ids.includes(id);
  }
  return false;
}

// 목록은 전체를 한 번에 받아 두고, 화면에는 300건씩만 올린다. 스크롤이 끝에 가까워지면 300건씩 더 붙인다.
// 검색·정렬·범위 선택은 전체 행 기준으로 계산한다. (페이지 버튼 없음)
const U_PAGE = 300;
let uOrder = [];
let uShown = 0;
const uOrderIdx = new Map();
let uSearchTimer = 0;
// 검색은 띄어쓰기를 무시한다("고정 미국" 으로도 "고정미국" 을 찾는다).
const uSearchKey = v => String(v || '').toLowerCase().replace(/\s+/g, '');

function uSortSpec() {
  if (!uGridApi) return null;
  const s = (uGridApi.getColumnState() || []).filter(c => c.sort).sort((a, b) => (a.sortIndex || 0) - (b.sortIndex || 0))[0];
  return s ? {id: s.colId, dir: s.sort === 'desc' ? -1 : 1} : null;
}

function uComparator(spec) {
  const id = spec.id, d = spec.dir, nullsLast = id === 'expense_ratio' || id === 'dist_yield';
  return (a, b) => {
    const x = a[id], y = b[id];
    if (id === 'name') return d * String(x || '').localeCompare(String(y || ''), 'ko');
    const bx = ifoBlank(x), by = ifoBlank(y);
    if (bx || by) {
      if (bx && by) return 0;
      if (nullsLast) return bx ? 1 : -1;
      return d * (bx ? -1 : 1);
    }
    return d * (Number(x) - Number(y));
  };
}

function uComputeOrder() {
  const matched = uFilterText
    ? uAllRows.filter(d => uSearchKey(d.symbol).includes(uSearchKey(uFilterText)) || uSearchKey(d.name).includes(uSearchKey(uFilterText)))
    : uRows.slice();
  const spec = uSortSpec();
  if (spec) matched.sort(uComparator(spec));
  uOrder = matched;
  uOrderIdx.clear();
  matched.forEach((row, i) => uOrderIdx.set(dashboardRowKey(row.market, row.symbol), i));
}

function uSyncVisibleKeys() {
  uVisibleRowKeys.clear();
  for (let i = 0; i < uShown; i++) uVisibleRowKeys.add(dashboardRowKey(uOrder[i].market, uOrder[i].symbol));
}

function uRenderCount() {
  const cnt = document.getElementById('universeSearchCount');
  if (cnt) cnt.textContent = uOrder.length + '건';
}

// 순서·건수를 다시 계산해 처음 300건을 올린다. keepShown=true 이면 이미 보이는 건수를 유지한다.
function uRebuildList(keepShown) {
  uComputeOrder();
  uShown = Math.min(uOrder.length, keepShown ? Math.max(uShown, U_PAGE) : U_PAGE);
  uSyncVisibleKeys();
  // 검색어가 있으면 선택한 목록과 상관없이 전체 종목에서 찾는다.
  window.dash3Rows = uFilterText ? uAllRows : uRows;
  if (uGridApi) {
    uGridApi.setGridOption('rowData', uOrder.slice(0, uShown));
    if (!keepShown) { try { uGridApi.ensureIndexVisible(0, 'top'); } catch (_) {} }
  }
  uRenderCount();
}

function uAppendPage(minIndex) {
  if (!uGridApi || uShown >= uOrder.length) return false;
  let target = uShown + U_PAGE;
  if (minIndex !== undefined && minIndex >= target) target = Math.ceil((minIndex + 1) / U_PAGE) * U_PAGE;
  target = Math.min(uOrder.length, target);
  const add = uOrder.slice(uShown, target);
  uShown = target;
  uSyncVisibleKeys();
  uGridApi.applyTransaction({add});
  return true;
}

function uOnBodyScroll() {
  if (!uGridApi || uShown >= uOrder.length) return;
  const last = uGridApi.getLastDisplayedRowIndex();
  if (last >= 0 && last >= uShown - 40) uAppendPage();
}

function applyUniverseFilter() {
  uRows = uAllRows.filter(row => rowMatchesDashboardScope(row, uUniverseFilter));
  uRebuildList(false);
}

function applyDashboardRows(items) {
  uAllRows = (items || []).map(normalizeDashboardRow);
  uAllRowByKey.clear();
  for (const row of uAllRows) uAllRowByKey.set(dashboardRowKey(row.market, row.symbol), row);
  uBootstrapReady = true;
  applyUniverseFilter();
  if (window.MarketLive?.latest) {
    for (const quote of window.MarketLive.latest.values()) queuePushedDash3Quote(quote);
  }
  flushPushedDash3Quotes();
  if (uPendingWorkspaceSelection) applyDashboardWorkspaceSelection(uPendingWorkspaceSelection);
}


function normalizeDashboardMarket(value,symbol='') {
  const m=String(value||'').trim().toUpperCase();
  if (['KR','국내','KOSPI','KOSDAQ','KOSPI200'].includes(m)) return 'KR';
  if (['US','해외','NASDAQ','NYSE','AMEX'].includes(m)) return 'US';
  if (['JP','JPX','일본'].includes(m)) return 'JP';
  return /^\d{6}$/.test(String(symbol||'').trim()) ? 'KR' : 'US';
}

function fmtP(p) { return !p ? '-' : p.toLocaleString(undefined, {maximumFractionDigits: 2}); }
function jpyMark(market) { return market === 'JP' ? '¥' : ''; }
function fmtR(r) { return !r ? '0.00%' : (r >= 0 ? '+' : '') + r.toFixed(2) + '%'; }
function rateColor(rate) {
  if (rate > 0) return '#ef4444';
  if (rate < 0) return '#3b82f6';
  return 'var(--text-muted)';
}
function renderRate(r, bold) {
  return '<span class="dash3-rate' + (bold ? ' dash3-rate-today' : '') + '" style="color:' + rateColor(r) + '">' + fmtR(r) + '</span>';
}

function buildThemeObj() {
  const cs = getComputedStyle(document.body);
  const g = v => cs.getPropertyValue(v).trim();
  return agGrid.themeQuartz.withParams({
    backgroundColor:            g('--bg-secondary'),
    foregroundColor:            g('--text-primary'),
    headerBackgroundColor:      g('--bg-tertiary'),
    headerTextColor:            g('--text-muted'),
    borderColor:                g('--border-color'),
    oddRowBackgroundColor:      g('--table-alt'),
    accentColor:                g('--accent'),
    rowHoverColor:              g('--bg-tertiary'),
    selectedRowBackgroundColor: g('--bg-tertiary'),
  });
}
function applyGridTheme(api) {
  if (!api || typeof agGrid === 'undefined' || !agGrid.themeQuartz) return;
  api.setGridOption('theme', buildThemeObj());
}

function setTheme(theme) {
  ['theme-dark','theme-light','theme-beige','theme-darkgray'].forEach(name=>document.body.classList.remove(name));
  document.body.classList.add('theme-' + theme);
  localStorage.setItem('ifdash_theme', theme);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.textContent = '🎨 ' + (THEME_LABELS[theme] || theme.toUpperCase());
  applyGridTheme(uGridApi);
}

function startDashboard() {
  setTheme(localStorage.getItem('ifdash_theme') || 'beige');
  bindDashboardWorkspace();
  if (uWorkspaceDetailMode) {
    initializeWorkspaceDetailShell();
    if (uPendingWorkspaceSelection) applyDashboardWorkspaceSelection(uPendingWorkspaceSelection);
    return;
  }
  initGrid();
  applyDash3DefaultScope();
  setupDash3Hover();
  loadDashboardBootstrap();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startDashboard, {once:true});
} else {
  startDashboard();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && !uWorkspaceDetailMode) closeModal(); }, {signal: uLife.signal});

window.addEventListener('admin-screen-unmount', () => {
  uLife.abort();
  [uBootstrapRetryTimer, uSearchTimer, uQuoteFlushTimer, uSortFlushTimer, uScreenRefreshTimer, _sparkHideTimer].forEach(t => clearTimeout(t));
  clearInterval(uDetailTimer);
  if (uBootstrapAbort) uBootstrapAbort.abort();
  if (uDetailAbort) uDetailAbort.abort();
  if (uGridApi) { try { uGridApi.destroy(); } catch (_) {} uGridApi = null; }
}, {once: true});

function applyDash3DefaultScope() {
  const hour = new Date().getHours();
  const scope = (hour >= 8 && hour < 16) ? 'watchlist:kr' : 'watchlist:us';
  uUniverseFilter = scope;
  const select = document.getElementById('universeFilter');
  if (select) select.value = scope;
}


const uUniverseNames = new Map(); // 유니버스 코드 -> 이름

// "jp_n225,jp_prime" -> "일본 닛케이 225 (jp_n225), 일본 프라임 (jp_prime)". 이름을 모르는 코드는 코드만 보여 준다.
function uUniverseText(codes) {
  return String(codes || '').split(',').map(c => c.trim()).filter(Boolean).map(code => {
    const name = uUniverseNames.get(code.toLowerCase());
    return name && name !== code ? name + ' (' + code + ')' : code;
  }).join(', ');
}
window.dash3UniverseText = uUniverseText; // 마우스를 올리면 뜨는 작은 팝업(hover.js)에서도 쓴다.

function renderDash3Filters(data) {
  ((data && data.universes) || []).forEach(item => { if (item.code) uUniverseNames.set(String(item.code).toLowerCase(), item.name); });
  const universeBox = document.getElementById('dash3UniverseOptions');
  const groupBox = document.getElementById('dash3GroupOptions');
  if (universeBox) {
    universeBox.innerHTML = '';
    ((data && data.universes) || []).forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.name + ' (' + Number(item.symbol_count || 0).toLocaleString() + ')';
      universeBox.appendChild(opt);
    });
  }
  if (groupBox) {
    groupBox.innerHTML = '';
    ((data && data.groups) || []).forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.name + ' (' + Number(item.symbol_count || 0).toLocaleString() + ')';
      groupBox.appendChild(opt);
    });
  }
  const select = document.getElementById('universeFilter');
  if (select) select.value = uUniverseFilter;
}

function renderMiniBars(bars) {
  if (bars === null || bars === undefined) return '<span class="dash3-muted">…</span>';
  if (!Array.isArray(bars) || bars.length === 0) return '<span class="dash3-muted">-</span>';
  const values = bars.slice(-12).map(b => ({t:b.t, r:Number(b.r)||0}));
  const maxAbs = Math.max(...values.map(b => Math.abs(b.r)), 0.01);
  const bW = 8, gap = 2, maxH = 18, midY = 19;
  const svgW = values.length * (bW + gap) - gap, svgH = 40;
  let rects = '';
  values.forEach((b, i) => {
    const h = Math.max(2, (Math.abs(b.r) / maxAbs) * maxH);
    const color = b.r >= 0 ? '#ef4444' : '#3b82f6';
    const x = i * (bW + gap), y = b.r >= 0 ? midY - h : midY;
    rects += '<rect x="' + x + '" y="' + y + '" width="' + bW + '" height="' + h + '" fill="' + color + '" rx="1" opacity="0.9"><title>' + b.t + ' ' + (b.r >= 0 ? '+' : '') + b.r.toFixed(2) + '%</title></rect>';
  });
  const line = '<line x1="0" y1="' + midY + '" x2="' + svgW + '" y2="' + midY + '" stroke="var(--text-muted)" stroke-width="0.5" opacity="0.4"/>';
  return '<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" style="vertical-align:middle;display:block">' + line + rects + '</svg>';
}

function fmtV(v) { return Number(v) > 0 ? Math.round(Number(v)).toLocaleString() : '-'; }
function renderAsyncRate(v) { return v === null || v === undefined ? '<span class="dash3-muted">-</span>' : renderRate(Number(v)||0); }
function renderAsyncVolume(v) { return v === null || v === undefined ? '<span class="dash3-muted">-</span>' : '<span class="dash3-number">' + fmtV(v) + '</span>'; }

function ifoBlank(v) { return v === null || v === undefined || v === ''; }
// 값이 없는 줄은 오름차순·내림차순 모두 맨 뒤로 보낸다.
function ifoNullsLast(a, b, nodeA, nodeB, isDescending) {
  const x = ifoBlank(a), y = ifoBlank(b);
  if (x && y) return 0;
  if (x) return isDescending ? -1 : 1;
  if (y) return isDescending ? 1 : -1;
  return Number(a) - Number(b);
}
let ifoFitTimer = 0;
function ifoFitColumns() {
  clearTimeout(ifoFitTimer);
  ifoFitTimer = setTimeout(() => {
    const box = document.getElementById('universeGrid');
    if (!uGridApi || !box) return;
    const total = (uGridApi.getAllDisplayedColumns() || []).reduce((sum, c) => sum + c.getActualWidth(), 0);
    if (box.clientWidth > 0 && total > box.clientWidth - 4) uGridApi.sizeColumnsToFit();
  }, 60);
}

function initGrid() {
  const colDefs = [
    {
      headerName: '종목명', field: 'name', width: 330, minWidth: 330, sortable: true,
      cellRenderer: p => {
        const d = p.data;
        return '<span class="dash3-symbol-name" data-symbol="' + d.symbol + '" data-market="' + d.market + '">' + (d.watchlist ? '<span class="dash3-star">★</span>' : '') + d.name + '</span>';
      }
    },
    {
      headerName: '현재가', colId: 'price', width: 165, minWidth: 165, sortable: true,
      valueGetter: p => p.data.price,
      cellRenderer: p => {
        const d = p.data;
        const priceCls = d.change_val > 0 ? 'dash3-price-up' : (d.change_val < 0 ? 'dash3-price-down' : 'dash3-price-flat');
        return '<span class="dash3-number dash3-current-price ' + priceCls + '">' + (d.price ? jpyMark(d.market) : '') + fmtP(d.price) + '</span><span class="cell-sub ' + priceCls + '">(' + ((d.change_val >= 0 ? '+' : '') + fmtP(d.change_val)) + ')</span>';
      }
    },
    {
      headerName: '등락', marryChildren: true,
      children: [
        { headerName: '등락률', colId: 'change_rate', width: 112, minWidth: 112, sortable: true, valueGetter: p => p.data.change_rate, cellRenderer: p => renderRate(p.data.change_rate, true) },
        { headerName: '7일', colId: 'rate_7d', width: 104, minWidth: 104, sortable: true, valueGetter: p => p.data.rate_7d, cellRenderer: p => renderAsyncRate(p.data.rate_7d) },
        { headerName: '30일', colId: 'rate_30d', width: 104, minWidth: 104, sortable: true, valueGetter: p => p.data.rate_30d, cellRenderer: p => renderAsyncRate(p.data.rate_30d) },
      ]
    },
    {
      headerName: '가격범위', marryChildren: true,
      children: [
        { headerName: '최고가', colId: 'today_high', width: 130, minWidth: 130, sortable: true, valueGetter: p => p.data.today_high, cellRenderer: p => '<span class="dash3-high dash3-number">' + fmtP(p.data.today_high) + '</span>' },
        { headerName: '최저가', colId: 'today_low', width: 130, minWidth: 130, sortable: true, valueGetter: p => p.data.today_low, cellRenderer: p => '<span class="dash3-low dash3-number">' + fmtP(p.data.today_low) + '</span>' },
      ]
    },
    {
      headerName: '거래량', marryChildren: true,
      children: [
        { headerName: '오늘', colId: 'volume', width: 150, minWidth: 150, sortable: true, valueGetter: p => p.data.volume, cellRenderer: p => '<span class="dash3-number">' + fmtV(p.data.volume) + '</span>' },
        { headerName: '7일평균', colId: 'vol_7d_avg', width: 155, minWidth: 155, sortable: true, valueGetter: p => p.data.vol_7d_avg, cellRenderer: p => renderAsyncVolume(p.data.vol_7d_avg) },
        { headerName: '30일평균', colId: 'vol_30d_avg', width: 165, minWidth: 165, sortable: true, valueGetter: p => p.data.vol_30d_avg, cellRenderer: p => renderAsyncVolume(p.data.vol_30d_avg) },
      ]
    },
    // IFOnlyI 추가: 수수료(총보수 %), 분배금(최근 12개월 분배율 %, 괄호 안은 주당 금액)
    { headerName: '수수료', colId: 'expense_ratio', width: 110, minWidth: 110, sortable: true, valueGetter: p => p.data.expense_ratio, comparator: ifoNullsLast,
      cellRenderer: p => ifoBlank(p.data.expense_ratio) ? '<span class="dash3-muted">-</span>' : '<span class="dash3-number">' + Number(p.data.expense_ratio).toFixed(2) + '%</span>' },
    { headerName: '분배금', colId: 'dist_yield', width: 220, minWidth: 220, sortable: true, valueGetter: p => p.data.dist_yield, comparator: ifoNullsLast,
      cellRenderer: p => { const d = p.data; if (ifoBlank(d.dist_annual)) return '<span class="dash3-muted">-</span>';
        return (ifoBlank(d.dist_yield) ? '<span class="dash3-muted">-</span>' : '<span class="dash3-number">' + Number(d.dist_yield).toFixed(2) + '%</span>') + '<span class="cell-sub">(' + jpyMark(d.market) + fmtP(d.dist_annual) + ')' + (d.dist_manager ? ' (운용사)' : '') + '</span>'; } },
  ];
  // IFOnlyI: 화면이 좁으면 모든 컬럼이 한 화면에 들어오게 줄일 수 있도록 최소 너비를 낮춘다 (넓은 화면에서는 ai 와 같은 너비).
  (function relax(list){ list.forEach(c => { if (c.children) relax(c.children); else if (c.width) c.minWidth = c.colId === 'change_rate' ? 100 : Math.round(c.width * 0.6); }); })(colDefs);
  const options = {
    theme: buildThemeObj(), columnDefs: colDefs, rowData: [], rowHeight: 36,
    headerHeight: 34, groupHeaderHeight: 32,
    defaultColDef: {resizable:true, sortable:false},
    getRowId:p=>p.data.market+':'+p.data.symbol,
    suppressCellFocus:true, animateRows:false, asyncTransactionWaitMillis:80,
    postSortRows:p=>{ p.nodes.sort((a,b)=>(uOrderIdx.get(a.id)??1e9)-(uOrderIdx.get(b.id)??1e9)); },
    onSortChanged:()=>{ if (uBootstrapReady) uRebuildList(false); },
    onBodyScroll:uOnBodyScroll,
    onRowClicked:p=>{
      if (!p.data || p.event?.target?.closest?.('.dash3-symbol-name')) return;
      publishDashboardWorkspaceSelection(p.data);
      if (!uWorkspaceEmbedded) openUniverseModal(p.data.symbol,p.data.market,p.data.name);
    },
    onGridReady:p=>{p.api.applyColumnState({state:[{colId:'change_rate',sort:'asc'}],defaultState:{sort:null}});ifoFitColumns();window.addEventListener('resize',ifoFitColumns,{signal:uLife.signal});},
  };
  uGridApi = agGrid.createGrid(document.getElementById('universeGrid'), options);
}


const DASH3_MARKETS = [
  {key:'nas',label:'NAS선물',code:'NAS@NQF',market:'해외'},
  {key:'wti',label:'WTI',code:'CRUDE@WTI',market:'해외'},
  {key:'usdkrw',label:'USD/KRW',code:'FX_USD_KRW',market:'해외'},
  {key:'fut',label:'KOSPI200선물',code:'FUT',market:'해외'}
];

function formatDash3Version(v) {
  const text = String(v || '').trim();
  return text || '260723_001';
}

function formatDash3UpdatedAt(value) {
  const text = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  return m ? (m[2] + m[3] + '-' + m[4] + m[5]) : (text || '-');
}

// 관심종목(실시간 우선 수집 대상) 개수를 필터 이름에 붙인다.
function renderWatchCounts(data) {
  const kr = Number(data?.watch_kr) || 0, us = Number(data?.watch_us) || 0;
  const set = (value, label) => { const o = document.querySelector('option[value="' + value + '"]'); if (o) o.textContent = label; };
  set('watchlist', '관심종목 전체 (' + (kr + us).toLocaleString() + ')');
  set('watchlist:kr', '국내 관심종목 (' + kr.toLocaleString() + ')');
  set('watchlist:us', '해외 관심종목 (' + us.toLocaleString() + ')');
}

function renderDash3Status(data) {
  const sb = document.getElementById('sb');
  if (!sb || !data) return;
  renderWatchCounts(data);
  const updated = formatDash3UpdatedAt(data.updated_at);
  const fail = Number(data.fail) || 0;
  sb.innerHTML =
    '<span class="dash3-version">' + formatDash3Version(data.version) + '</span>' +
    '<span>업데이트: <b class="s-ok">' + updated + '</b></span>' +
    '<span>성공 <b class="s-ok">' + (Number(data.success_rate) || 0).toFixed(1) + '%</b></span>' +
    '<span>실패 <b class="' + (fail > 0 ? 's-err' : 's-ok') + '">' + fail.toLocaleString() + '</b></span>' +
    '<span>업데이트 소요 <b>' + (data.duration == null ? '-' : (Number(data.duration) || 0).toFixed(1) + '초') + '</b></span>' +
    '<span title="실제 collect 수집 대상">활성종목 <b>' + (Number(data.active_tickers) || 0).toLocaleString() + '개</b>' +
      ((Number(data.kr_active_tickers)||0) || (Number(data.us_active_tickers)||0) ?
        ' <small>(KR ' + (Number(data.kr_active_tickers)||0).toLocaleString() + ' / US ' + (Number(data.us_active_tickers)||0).toLocaleString() + ')</small>' : '') + '</span>' +
    '<span title="실시간 우선 수집 대상(보유·직접 추가 종목)">관심종목 <b>국내 ' + (Number(data.watch_kr) || 0).toLocaleString() + ' · 해외 ' + (Number(data.watch_us) || 0).toLocaleString() + '</b></span>';
}

function renderDash3Markets(markets) {
  const box = document.getElementById('dash3MarketStrip');
  if (!box) return;
  const byCode = new Map((markets || []).map(x => [x.code, x]));
  box.innerHTML = DASH3_MARKETS.map(def => {
    const row = byCode.get(def.code) || def;
    const price = Number(row.price) || 0;
    const rate = Number(row.change_rate) || 0;
    const cls = rate > 0 ? 'dash3-market-up' : rate < 0 ? 'dash3-market-down' : 'dash3-market-flat';
    const priceText = price > 0 ? price.toLocaleString(undefined,{maximumFractionDigits:2}) : '-';
    const rateText = price > 0 ? ((rate > 0 ? '+' : '') + rate.toFixed(2) + '%') : '';
    return '<button class="dash3-market-card market-idx" data-idx-code="'+def.code+'" data-idx-label="'+def.label+'" data-idx-market="'+def.market+'" data-rate="'+rate+'">' +
      '<span>'+def.label+':</span><b>'+priceText+'</b><em class="'+cls+'">'+rateText+'</em></button>';
  }).join('');
}

function renderDash3TopError(message) {
  const box = document.getElementById('sb');
  if (box) box.innerHTML = '<span class="dash3-status-error">상단 데이터 조회 실패' + (message ? ': ' + String(message) : '') + '</span>';
}

function applyPushedDash3Market(item) {
  if (!item) return;
  // 이 프로그램 수집기의 선물·환율 코드를 카드 코드로 바꾼다.
  const CARD_CODE = {NQ_FUT: 'NAS@NQF', WTI: 'CRUDE@WTI', USDKRW: 'FX_USD_KRW', KOSPI200_FUT: 'FUT'};
  const rawCode = String(item.symbol || '').toUpperCase();
  const code = CARD_CODE[rawCode] || rawCode;
  const card = [...document.querySelectorAll('.market-idx')].find(node => String(node.dataset.idxCode || '').toUpperCase() === code);
  if (!card) return;
  const price = Number(item.price || 0);
  const rate = Number(item.change_rate || 0);
  const priceNode = card.querySelector('b');
  const rateNode = card.querySelector('em');
  if (priceNode) priceNode.textContent = price > 0 ? price.toLocaleString(undefined,{maximumFractionDigits:2}) : '-';
  if (rateNode) {
    rateNode.textContent = price > 0 ? ((rate > 0 ? '+' : '') + rate.toFixed(2) + '%') : '';
    rateNode.className = rate > 0 ? 'dash3-market-up' : rate < 0 ? 'dash3-market-down' : 'dash3-market-flat';
  }
  card.dataset.rate = String(rate);
}

/* 서버가 같은 키의 값끼리 모아 보내는 열 단위 본문(cols)을 예전의 항목 배열(items)로 되돌린다. 일부 항목에만 있는 키는 {i:[위치], v:[값]} 이다. */
function expandBootstrapColumns(data) {
  const cols = data && data.cols;
  if (!cols || data.items) return;
  const n = Number(data.count) || 0;
  const items = new Array(n);
  for (let i = 0; i < n; i++) items[i] = {};
  for (const key of Object.keys(cols)) {
    const c = cols[key];
    if (Array.isArray(c)) {
      for (let i = 0; i < n; i++) items[i][key] = c[i];
    } else if (c && Array.isArray(c.i)) {
      for (let j = 0; j < c.i.length; j++) items[c.i[j]][key] = c.v[j];
    }
  }
  data.items = items;
  delete data.cols;
}

async function loadDashboardBootstrap() {
  clearTimeout(uBootstrapRetryTimer);
  if (uBootstrapAbort) uBootstrapAbort.abort();
  const controller = new AbortController();
  uBootstrapAbort = controller;
  const started = performance.now();
  try {
    const response = await fetch('/api/dashboard/bootstrap?fmt=col', {cache:'no-store', signal:controller.signal});
    if (response.status === 503) {
      uBootstrapRetryTimer = window.setTimeout(loadDashboardBootstrap, 250);
      return;
    }
    if (!response.ok) throw new Error('RAM bootstrap ' + response.status);
    const data = await response.json();
    expandBootstrapColumns(data);
    renderDash3Filters(data.filters || {});
    const status = {...(data.status || {})};
    status.version = data.version || status.version;
    renderDash3Status(status);
    renderDash3Markets(status.markets || []);
    applyDashboardRows(data.items || []);
    console.info('[DASHBOARD RAM LOAD]', 'rows=' + uAllRows.length, 'ms=' + Math.round(performance.now() - started), 'source=' + String(data.source || 'ram'));
  } catch (error) {
    if (error?.name === 'AbortError') return;
    console.error('dashboard RAM bootstrap:', error);
    renderDash3TopError(error && error.message ? error.message : error);
    uBootstrapRetryTimer = window.setTimeout(loadDashboardBootstrap, 1000);
  } finally {
    if (uBootstrapAbort === controller) uBootstrapAbort = null;
  }
}

function loadDash3Markets() {
  // /dashboard receives status and market cards in the one-time RAM bootstrap.
}

let dash3SortMode = 0;
function cycleDash3Sort() {
  if (!uGridApi) return;
  dash3SortMode = (dash3SortMode + 1) % 5;
  const states = [
    {label:'정렬: 등락률↑', state:[{colId:'change_rate',sort:'asc'}]},
    {label:'정렬: 등락률↓', state:[{colId:'change_rate',sort:'desc'}]},
    {label:'정렬: 종목명', state:[{colId:'name',sort:'asc'}]},
    {label:'정렬: 수수료순', state:[{colId:'expense_ratio',sort:'asc'}]},
    {label:'정렬: 분배금순', state:[{colId:'dist_yield',sort:'desc'}]}
  ];
  const current = states[dash3SortMode];
  uGridApi.applyColumnState({state:current.state,defaultState:{sort:null}});
  const btn = document.getElementById('dash3SortBtn');
  if (btn) btn.textContent = current.label;
}

let _sparkCode      = null;
let _sparkPeriod    = '1d';
let _sparkMarket    = null;
let _sparkChart     = null;
let _sparkDebounce  = null;
let _sparkHideTimer = null;
let _sparkOverTT    = false;
let _sparkSetup     = false;

function initSparkTT() {
  const tt = document.getElementById('sparkTT');
  if (!tt) return;
  tt.addEventListener('mouseenter', () => {
    _sparkOverTT = true;
    clearTimeout(_sparkHideTimer);
  });
  tt.addEventListener('mouseleave', () => {
    _sparkOverTT = false;
    _startHideSpark();
  });
}

function _startHideSpark() {
  clearTimeout(_sparkHideTimer);
  _sparkHideTimer = setTimeout(_hideSpark, 180);
}

function _hideSpark() {
  const tt = document.getElementById('sparkTT');
  if (tt) tt.style.display = 'none';
  if (_sparkChart) { try { _sparkChart.remove(); } catch(e) {} _sparkChart = null; }
  _sparkCode = null;
}

function setSparkPeriod(p) {
  _sparkPeriod = p;
  const base = 'font-size:10px;padding:2px 7px;border-radius:4px;border:1px solid var(--border-color);cursor:pointer;';
  document.getElementById('sparkBtn1d').style.cssText = base + (p === '1d'
    ? 'background:var(--accent);color:#fff'
    : 'background:var(--bg-tertiary);color:var(--text-muted)');
  document.getElementById('sparkBtn7d').style.cssText = base + (p === '7d'
    ? 'background:var(--accent);color:#fff'
    : 'background:var(--bg-tertiary);color:var(--text-muted)');
  if (_sparkCode) _loadSparkChart(_sparkCode);
}

function _isSparkIndexCode(code) {
  return DASH3_MARKETS.some(d => d.code === code);
}

function _sparkSessionStart(market, code) {
  const now = new Date();
  if (_isSparkIndexCode(code)) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  }
  if (market === '국내') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0);
  }
  if (market === '해외') {
    // 해외 정규 세션: 22:30 ~ 익일 06:00.
    // 새벽/오전에는 전날 22:30 세션으로 본다.
    const dayOffset = now.getHours() < 12 ? -1 : 0;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 22, 30, 0);
  }
  return now;
}

function _sparkSessionEnd(market, code) {
  const s = _sparkSessionStart(market, code);
  if (_isSparkIndexCode(code)) return new Date(s.getFullYear(), s.getMonth(), s.getDate(), 23, 59, 59);
  if (market === '국내') return new Date(s.getFullYear(), s.getMonth(), s.getDate(), 16, 0, 0);
  if (market === '해외') return new Date(s.getTime() + (7 * 60 + 30) * 60 * 1000);
  return s;
}

function _parseSparkFullDate(t) {
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(t || '');
  if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), 0);
  m = /^(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(t || '');
  if (m) return new Date(new Date().getFullYear(), parseInt(m[1], 10) - 1, parseInt(m[2], 10), parseInt(m[3], 10), parseInt(m[4], 10), 0);
  return null;
}

function _parseSparkTime(t, isWeek, market, code) {
  const full = _parseSparkFullDate(t);
  if (full) return full;

  const m = /^(\d{2}):(\d{2})$/.exec(t || '');
  if (!m) return null;
  const hh = parseInt(m[1], 10), mm = parseInt(m[2], 10);

  if (_isSparkIndexCode(code)) {
    // 선물/지수의 HH:MM 데이터는 현재 시각 기준 최근 24시간 rolling window에 맞춘다.
    const now = new Date();
    let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (d > now) d = new Date(d.getTime() - 24 * 60 * 60 * 1000);
    return d;
  }

  const base = _sparkSessionStart(market, code);
  if (market === '국내') {
    return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hh, mm, 0);
  }
  if (market === '해외') {
    // 해외 일반종목은 22:30~06:00 세션으로 취급.
    const dayOffset = hh < 12 ? 1 : 0;
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, hh, mm, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
}

function _getSparkDomain(period, market, chartData, code) {
  const now = new Date();
  if (period === '7d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0);
    const end   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    return [start, end];
  }
  if (_isSparkIndexCode(code)) {
    return [new Date(now.getTime() - 24 * 60 * 60 * 1000), now];
  }
  if (market === '국내' || market === '해외') {
    return [_sparkSessionStart(market, code), _sparkSessionEnd(market, code)];
  }
  if (!chartData.length) return [now, now];
  return [chartData[0].x, chartData[chartData.length - 1].x];
}

function _buildSparkTickValues(period, market, chartData, code) {
  const now = new Date();
  const ticks = [];
  if (period === '7d') {
    for (let i = 6; i >= 0; i--) {
      ticks.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0));
    }
    return ticks;
  }

  if (_isSparkIndexCode(code)) {
    const endHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0);
    const startHour = new Date(endHour.getTime() - 23 * 60 * 60 * 1000);
    for (let i = 0; i < 24; i++) {
      ticks.push(new Date(startHour.getTime() + i * 60 * 60 * 1000));
    }
    return ticks;
  }

  if (market === '국내') {
    const s = _sparkSessionStart(market, code);
    for (let h = 9; h <= 16; h++) {
      ticks.push(new Date(s.getFullYear(), s.getMonth(), s.getDate(), h, 0, 0));
    }
    return ticks;
  }

  if (market === '해외') {
    const s = _sparkSessionStart(market, code);
    ticks.push(new Date(s)); // 22:30
    for (let h = 23; h <= 29; h++) { // 23:00 ~ 익일 05:00
      ticks.push(new Date(s.getFullYear(), s.getMonth(), s.getDate() + (h >= 24 ? 1 : 0), h % 24, 0, 0));
    }
    ticks.push(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1, 6, 0, 0));
    return ticks;
  }

  if (!chartData.length) return [];
  const first = chartData[0].x, last = chartData[chartData.length - 1].x;
  const startHour = first.getMinutes() > 0 ? first.getHours() + 1 : first.getHours();
  let d = new Date(first.getFullYear(), first.getMonth(), first.getDate(), startHour, 0, 0);
  while (d <= last) {
    ticks.push(new Date(d));
    d = new Date(d.getTime() + 60 * 60 * 1000);
  }
  return ticks;
}

function _formatSparkHour(d, code) {
  const h = d.getHours();
  const m = d.getMinutes();
  if (_isSparkIndexCode(code)) return String(h);
  if (m === 30) return h + ':30';
  return String(h);
}

function _makeSparkAxisLabelFormatter(isWeek, code) {
  return params => {
    const d = params.value instanceof Date ? params.value : new Date(params.value);
    if (isNaN(d.getTime())) return '';
    if (isWeek) return String(d.getDate());
    return _formatSparkHour(d, code);
  };
}

function _setSparkBoxWidth(tickCount, code, period) {
  const tt = document.getElementById('sparkTT');
  const box = document.getElementById('sparkBox');
  if (!tt || !box) return;
  let w = 296;
  if (period === '1d' && _isSparkIndexCode(code)) w = 560;
  else if (period === '1d' && tickCount >= 9) w = 380;
  else if (period === '1d' && tickCount >= 8) w = 340;
  box.style.width = w + 'px';
  tt.style.minWidth = (w + 24) + 'px';
}

let _sparkReqId = 0;

async function _loadSparkChart(code) {
  const box = document.getElementById('sparkBox');
  if (!box) return;
  const reqId = ++_sparkReqId;
  box.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:120px;color:var(--text-muted);font-size:11px">로딩중...</div>';
  try {
    const fetchPeriod = (_sparkPeriod === '1d' && _isSparkIndexCode(code)) ? '7d' : _sparkPeriod;
    const sparkEndpoint = _isSparkIndexCode(code)
      ? '/api/dash3/market-series?code=' + encodeURIComponent(code) + '&period=' + encodeURIComponent(fetchPeriod)
      : '/api/sparkline?code=' + encodeURIComponent(code) + '&period=' + encodeURIComponent(fetchPeriod);
    let data = await fetch(sparkEndpoint,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('그래프 조회 실패: '+r.status);return r.json();});
    if(reqId!==_sparkReqId)return;
    if(!data||data.length<2){box.innerHTML='<div style="display:flex;align-items:center;justify-content:center;height:120px;color:var(--text-muted);font-size:11px">데이터 없음</div>';return;}
    const L=window.LightweightCharts;
    if(!L?.createChart){box.innerHTML='<div style="display:flex;align-items:center;justify-content:center;height:120px;color:var(--text-muted);font-size:11px">TradingView Lightweight Charts 필요</div>';return;}
    const firstP=data[0].p,lastP=data[data.length-1].p; const lineColor=lastP>=firstP?'#ef4444':'#3b82f6';
    const bgColor=getComputedStyle(document.body).getPropertyValue('--bg-secondary').trim()||'#18181b';
    const mutedColor=getComputedStyle(document.body).getPropertyValue('--text-muted').trim()||'#888';
    const border=getComputedStyle(document.body).getPropertyValue('--border-color').trim()||'#2b394b';
    const isWeek=_sparkPeriod==='7d'; const parseAsWeek=isWeek||(_sparkPeriod==='1d'&&_isSparkIndexCode(code)&&fetchPeriod==='7d');
    let chartData=data.map(d=>({x:_parseSparkTime(d.t,parseAsWeek,_sparkMarket,code),p:Number(d.p),r:d.r,t:d.t})).filter(d=>d.x!=null&&Number.isFinite(d.p));
    chartData.sort((a,b)=>a.x-b.x); chartData=chartData.filter((d,i)=>i===chartData.length-1||d.x.getTime()!==chartData[i+1].x.getTime());
    const [domainMin,domainMax]=_getSparkDomain(_sparkPeriod,_sparkMarket,chartData,code);
    if(_sparkPeriod==='1d'&&_isSparkIndexCode(code))chartData=chartData.filter(d=>d.x>=domainMin&&d.x<=domainMax);
    const tickValues=_buildSparkTickValues(_sparkPeriod,_sparkMarket,chartData,code); _setSparkBoxWidth(tickValues.length,code,_sparkPeriod);
    if(_sparkChart){try{_sparkChart.remove();}catch(e){}_sparkChart=null;} box.replaceChildren();
    _sparkChart=L.createChart(box,{autoSize:true,height:120,layout:{background:{type:L.ColorType?.Solid??'solid',color:bgColor},textColor:mutedColor,attributionLogo:false},grid:{vertLines:{color:border},horzLines:{color:border}},rightPriceScale:{borderVisible:false,minimumWidth:45},leftPriceScale:{visible:false},timeScale:{borderVisible:false,timeVisible:!isWeek,secondsVisible:false,rightOffset:1,barSpacing:isWeek?22:8,minBarSpacing:3,tickMarkFormatter:time=>{const d=new Date(Number(time)*1000);if(Number.isNaN(d.getTime()))return'';return isWeek?String(d.getDate()):_formatSparkHour(d,code);}},crosshair:{mode:L.CrosshairMode?.Normal??0},handleScroll:false,handleScale:false});
    const series=_sparkChart.addSeries(L.LineSeries,{lineColor,lineWidth:2,priceLineVisible:false,lastValueVisible:true});
    const bars=_sparkChart.addSeries(L.HistogramSeries,{priceScaleId:'spark-bars',priceLineVisible:false,lastValueVisible:false});
    _sparkChart.priceScale('spark-bars').applyOptions({scaleMargins:{top:.78,bottom:0},borderVisible:false});
    series.setData(chartData.map(d=>({time:Math.floor(d.x.getTime()/1000),value:d.p})));
    bars.setData(chartData.map((d,i)=>({time:Math.floor(d.x.getTime()/1000),value:Number.isFinite(Number(d.r))?Number(d.r):(i?d.p-chartData[i-1].p:0),color:(Number.isFinite(Number(d.r))?Number(d.r):(i?d.p-chartData[i-1].p:0))>=0?'rgba(239,68,68,.30)':'rgba(59,130,246,.30)'})));
    _sparkChart.timeScale().fitContent();
  } catch(e) { if(reqId===_sparkReqId)box.innerHTML='<div style="display:flex;align-items:center;justify-content:center;height:120px;color:var(--text-muted);font-size:11px">그래프 오류</div>'; }
}
function _positionSparkTT(x, y) {
  const tt = document.getElementById('sparkTT');
  if (!tt) return;
  const margin = 14, ttW = (tt.offsetWidth || 328), ttH = (tt.offsetHeight || 172);
  let left = x + margin, top = y + margin;
  if (left + ttW > window.innerWidth - margin) left = x - ttW - margin;
  if (top + ttH > window.innerHeight - margin) top = y - ttH - margin;
  if (left < margin) left = margin;
  if (top < margin) top = margin;
  tt.style.left = left + 'px';
  tt.style.top  = top + 'px';
}

async function _showSpark(code, x, y, labelText, market) {
  if (_sparkCode === code) {
    _positionSparkTT(x, y);
    return;
  }
  _sparkCode = code;
  _sparkMarket = market || null;
  const tt    = document.getElementById('sparkTT');
  const label = document.getElementById('sparkLabel');
  if (!tt || !label) return;
  label.textContent = labelText || code;
  tt.style.display = 'block';
  _positionSparkTT(x, y);
  await _loadSparkChart(code);
  _positionSparkTT(x, y);
}



function publishDashboardWorkspaceSelection(row) {
  if (!row || !window.DashboardWorkspace) return;
  uWorkspaceSelectedKey = dashboardRowKey(row.market, row.symbol);
  window.DashboardWorkspace.setSelected({symbol:row.symbol,market:normalizeDashboardMarket(row.market,row.symbol),name:row.name,price:row.price,change_rate:row.change_rate}, 'dashboard');
  if (uGridApi) uGridApi.redrawRows();
}

function applyDashboardWorkspaceSelection(selected) {
  if (!selected?.symbol) return;
  uPendingWorkspaceSelection = selected;
  const market = normalizeDashboardMarket(selected.market, selected.symbol);
  const symbol = String(selected.symbol || '').toUpperCase();
  uWorkspaceSelectedKey = dashboardRowKey(market, symbol);
  if (uGridApi) {
    const idx = uOrderIdx.get(uWorkspaceSelectedKey);
    if (idx !== undefined && idx >= uShown) uAppendPage(idx);
    uGridApi.redrawRows();
    const node = uGridApi.getRowNode(uWorkspaceSelectedKey) || [...uAllRowByKey.keys()].filter(key=>key.endsWith(':'+symbol)).map(key=>uGridApi.getRowNode(key)).find(Boolean);
    if (node) { try { uGridApi.ensureNodeVisible(node, 'middle'); } catch (_) {} }
  }
  if (uWorkspaceDetailMode && (uModalSymbol !== symbol || normalizeDashboardMarket(uModalMarket, uModalSymbol) !== market)) {
    openUniverseModal(symbol, market, selected.name || '');
  }
}

function initializeWorkspaceDetailShell() {
  if (!uWorkspaceDetailMode) return;
  const overlay=document.getElementById('modalOverlay');
  if (overlay) overlay.classList.add('show');
  const title=document.getElementById('modalTitle'); if(title) title.textContent='선택 종목 상세';
  const sub=document.getElementById('modalSub'); if(sub) sub.textContent='메인·AI검색·대시보드에서 종목을 선택하세요.';
  const body=document.getElementById('modalBody'); if(body) body.innerHTML='<div class="modal-empty">선택한 종목의 상세 정보가 이 화면에 표시됩니다.</div>';
}

function bindDashboardWorkspace() {
  if (window.DashboardWorkspace) {
    const initial=window.DashboardWorkspace.load();
    uWorkspaceSelectedKey=window.DashboardWorkspace.selectedKey(initial.selected);
    uPendingWorkspaceSelection=initial.selected;
  }
  window.addEventListener('dashboard-workspace-change', event=>applyDashboardWorkspaceSelection(event.detail?.selected), {signal: uLife.signal});
}

function setupDash3Hover(){
  document.body.addEventListener('mouseover', function(e) {
    const el = e.target.closest('.market-idx[data-idx-code]');
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    // hover.js 가 같은 칩에 팝업을 띄우는 화면에서는 작은 그래프 상자를 겹쳐 띄우지 않는다.
    if (document.querySelector('script[src*="/shared/js/hover.js"]')) return;
    clearTimeout(_sparkHideTimer);
    _showSpark(el.dataset.idxCode, e.clientX, e.clientY, el.dataset.idxLabel, el.dataset.idxMarket);
  }, {signal: uLife.signal});
  document.body.addEventListener('mousemove', function(e) {
    const el = e.target.closest('.market-idx[data-idx-code]');
    if (el && _sparkCode === el.dataset.idxCode) _positionSparkTT(e.clientX, e.clientY);
  }, {signal: uLife.signal});
  document.body.addEventListener('mouseout', function(e) {
    const el = e.target.closest('.market-idx[data-idx-code]');
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    _startHideSpark();
  }, {signal: uLife.signal});

  document.body.addEventListener('click', function(e) {
    const name=e.target.closest('.dash3-symbol-name');
    if(name){
      const row=uAllRowByKey.get(dashboardRowKey(normalizeDashboardMarket(name.dataset.market,name.dataset.symbol),name.dataset.symbol)) || uRows.find(item=>item.symbol===name.dataset.symbol);
      if(row) publishDashboardWorkspaceSelection(row);
      if (!window.DashboardWorkspace && typeof window.marketMainSelectSymbol === 'function') window.marketMainSelectSymbol(name.dataset.symbol, normalizeDashboardMarket(name.dataset.market, name.dataset.symbol));
      if (!uWorkspaceEmbedded || uWorkspaceDetailMode) openUniverseModal(name.dataset.symbol,name.dataset.market,row?.name||'');return;
    }
    const el=e.target.closest('.market-idx[data-idx-code]');
    if(el) openMarketDetail(el,el.dataset.idxCode,el.dataset.idxLabel,el.dataset.idxMarket);
  }, {signal: uLife.signal});
}

let _marketModalChart = null;
async function openMarketDetail(anchor, code, label, market) {
  _hideSpark();
  const detailMarket = market === '국내' ? 'KR' : 'US';
  const row = uAllRows.find(r => r.symbol === code && r.market === detailMarket);

  uModalSymbol = code;
  uModalMarket = detailMarket;
  uModalDataSource = 'market';
  uModalTab = 'chart';
  uModalDays = 7;

  const overlay = document.getElementById('modalOverlay');
  document.getElementById('modalTitle').textContent = (row ? row.name : label) + ' (' + code + ')';
  uSyncWatchButton(row);
  document.getElementById('modalSub').textContent = detailMarket + ' · ' + (row ? uUniverseText(row.universes) : '시장지표');
  document.getElementById('modalBody').innerHTML = '<div class="modal-empty">시장 그래프를 불러오는 중입니다.</div>';
  document.querySelector('.universe-modal-tabs').style.display = 'flex';
  ['uTabChart', 'uTabIntraday', 'uTabDaily'].forEach(id => document.getElementById(id).classList.remove('active'));
  document.getElementById('uTabChart').classList.add('active');
  document.querySelectorAll('.u-period-btn').forEach(b => b.classList.toggle('active', b.dataset.days === '7'));
  document.getElementById('uPeriodRow').classList.add('show');
  overlay.classList.add('show');
  positionModal(anchor);

  const data = await fetchUniverseDetail();
  if (!data) {
    document.getElementById('modalBody').innerHTML = '<div class="modal-empty">시장 데이터를 불러오지 못했습니다.</div>';
    return;
  }
  uLastDetail = data;
  renderUniverseDetail(data);
  updateUniverseDetailStatus(data);
  startUniverseDetailAutoRefresh();
  positionModal(anchor);
}

function liveBarLabel(capturedAt) {
  const raw = String(capturedAt || '');
  if (raw.length >= 16) return raw.slice(11, 16);
  return new Date().toLocaleTimeString('ko-KR', {hour:'2-digit', minute:'2-digit', hour12:false});
}

function updateLiveBars(row, item, previousPrice) {
  const price = Number(item?.price) || 0;
  if (!row || price <= 0) return false;
  const label = liveBarLabel(item?.captured_at || item?.received_at);
  const bars = Array.isArray(row.bars) ? row.bars.slice(-12) : [];
  const sameMinute = row.__liveBarMinute === label && bars.length > 0;
  let changed = false;
  if (!sameMinute) {
    row.__liveBarMinute = label;
    row.__liveBarBasePrice = Number(previousPrice) > 0 ? Number(previousPrice) : price;
    let rate = row.__liveBarBasePrice > 0 ? (price - row.__liveBarBasePrice) / row.__liveBarBasePrice * 100 : 0;
    if (bars.length === 0 && Math.abs(rate) < 1e-12) rate = Number(item?.change_rate) || 0;
    bars.push({t: label, r: rate});
    changed = true;
  } else {
    const base = Number(row.__liveBarBasePrice) > 0 ? Number(row.__liveBarBasePrice) : (Number(previousPrice) || price);
    const rate = base > 0 ? (price - base) / base * 100 : 0;
    const last = bars[bars.length - 1] || {};
    if (last.t !== label || Math.abs((Number(last.r) || 0) - rate) > 1e-10) {
      bars[bars.length - 1] = {t: label, r: rate};
      changed = true;
    }
  }
  row.bars = bars.slice(-12);
  return changed;
}

function applyLiveQuoteToRow(row, item) {
  const capturedAt = String(item.captured_at || '');
  if (capturedAt && String(row.captured_at || '') && capturedAt < String(row.captured_at || '')) return false;
  const previousPrice = Number(row.price || 0);
  const price = Number(item.price || 0);
  const changeVal = Number(item.change_val || 0);
  const changeRate = Number(item.change_rate || 0);
  const volume = Number(item.volume || 0);
  const high = Number(item.high || row.today_high || 0);
  const low = Number(item.low || row.today_low || 0);
  const provider = String(item.provider || row.provider || '');
  const scalarChanged = row.price !== price || row.change_val !== changeVal || row.change_rate !== changeRate ||
    row.volume !== volume || row.today_high !== high || row.today_low !== low ||
    row.captured_at !== capturedAt || row.provider !== provider;
  row.price = price;
  row.change_val = changeVal;
  row.change_rate = changeRate;
  if (volume > 0 || Number(row.volume || 0) <= 0) row.volume = volume;
  row.today_high = high;
  row.today_low = low;
  row.captured_at = capturedAt;
  row.provider = provider;
  const barsChanged = updateLiveBars(row, item, previousPrice);
  return scalarChanged || barsChanged;
}

// 실시간 시세로 순서가 바뀌면 전체 순서를 다시 계산하고, 보이는 건수만큼의 맨 앞 행을 맞춘다.
function uSyncVisibleKeysAfterResort() {
  uShown = Math.min(uOrder.length, Math.max(uShown, U_PAGE));
  uSyncVisibleKeys();
  uGridApi.setGridOption('rowData', uOrder.slice(0, uShown));
  uRenderCount();
}

function scheduleDashboardSort() {
  if (uSortFlushTimer) return;
  uSortFlushTimer = window.setTimeout(() => {
    uSortFlushTimer = 0;
    if (uGridApi && uBootstrapReady) { uComputeOrder(); uSyncVisibleKeysAfterResort(); }
  }, U_SORT_BATCH_MS);
}

async function flushPushedDash3Quotes() {
  if (uQuoteFlushTimer) {
    clearTimeout(uQuoteFlushTimer);
    uQuoteFlushTimer = 0;
  }
  if (!uBootstrapReady || !uGridApi || !uPendingQuotes.size) return;
  const changed = [];
  for (const [key, item] of uPendingQuotes) {
    const row = uAllRowByKey.get(key);
    if (row && applyLiveQuoteToRow(row, item) && uVisibleRowKeys.has(key)) changed.push(row);
  }
  uPendingQuotes.clear();
  if (!changed.length) return;
  await new Promise(resolve => uGridApi.applyTransactionAsync({update:changed}, resolve));
  const nodes = changed.map(row => uGridApi.getRowNode(dashboardRowKey(row.market, row.symbol))).filter(Boolean);
  uGridApi.refreshCells({
    rowNodes:nodes,
    columns:['price','change_rate','today_high','today_low','volume'],
    force:false,
    flash:true
  });
  scheduleDashboardSort();
}

function queuePushedDash3Quote(item) {
  if (!item) return;
  applyPushedDash3Market(item);
  const key = dashboardRowKey(item.market, item.symbol);
  uPendingQuotes.set(key, item);
  if (!uQuoteFlushTimer) uQuoteFlushTimer = window.setTimeout(flushPushedDash3Quotes, U_QUOTE_BATCH_MS);
}

let uScreenRefreshTimer = 0;
window.addEventListener('market-screen-refresh', event => {
  clearTimeout(uScreenRefreshTimer);
  uScreenRefreshTimer = window.setTimeout(() => {
    console.info('[DASHBOARD SCREEN REFRESH]', event.detail?.reason || 'metadata', event.detail?.generated_at || '');
    loadDashboardBootstrap();
  }, 40);
}, {signal: uLife.signal});

window.addEventListener('market-live-quote', event => queuePushedDash3Quote(event.detail), {signal: uLife.signal});

function setUniverseFilter(v) {
  uUniverseFilter = String(v || 'all').trim().toLowerCase();
  applyUniverseFilter();
}
function setUniverseSearch(v) {
  uFilterText = v.trim().toLowerCase();
  clearTimeout(uSearchTimer);
  uSearchTimer = window.setTimeout(() => uRebuildList(false), 120);
}

/* ── 모달 ── */
function closeModal() {
  if (uWorkspaceDetailMode) return;
  uTechnicalCharts.forEach(c=>{try{c.remove()}catch(e){}}); uTechnicalCharts=[];
  if (_marketModalChart) { try { _marketModalChart.remove?.(); } catch (e) {} _marketModalChart = null; }
  if (uDetailAbort) { uDetailAbort.abort(); uDetailAbort = null; }
  if (uDetailTimer) { clearInterval(uDetailTimer); uDetailTimer = null; }
  document.getElementById('modalOverlay').classList.remove('show');
  if (uChart) { try { uChart.remove(); } catch (e) {} uChart = null; }
}

function positionModal() {
  const box = document.querySelector('.modal-box');
  box.style.left = 'calc(50% - ' + (box.offsetWidth / 2) + 'px)';
  box.style.top = 'calc(50% - ' + (box.offsetHeight / 2) + 'px)';
}

// 상세 팝업 제목 옆 관심종목 버튼
let uWatchRow = null;
function uSyncWatchButton(row) {
  uWatchRow = row || null;
  const btn = document.getElementById('modalWatchBtn');
  if (!btn) return;
  btn.hidden = !uWatchRow;
  if (!uWatchRow) return;
  btn.disabled = false;
  btn.classList.toggle('on', Boolean(uWatchRow.watchlist));
  btn.textContent = uWatchRow.watchlist ? '★ 관심종목' : '☆ 관심종목 추가';
}

async function toggleModalWatch() {
  const row = uWatchRow;
  const btn = document.getElementById('modalWatchBtn');
  if (!row || !btn) return;
  const on = !row.watchlist;
  btn.disabled = true;
  try {
    const res = await fetch('/api/dashboard/watch', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({symbol: row.symbol, market: normalizeDashboardMarket(row.market, row.symbol), on})});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || ('HTTP ' + res.status));
    row.watchlist = Boolean(data.watch);
    row.watchlist_markets = row.watchlist ? [{KR: '국내', JP: '일본'}[normalizeDashboardMarket(row.market, row.symbol)] || '해외'] : [];
    if (!on && data.watch) alert('보유 종목은 관심종목에서 뺄 수 없습니다.');
    loadDashboardBootstrap();
  } catch (e) {
    alert(e.message);
  }
  if (uWatchRow === row) uSyncWatchButton(row);
}

async function openUniverseModal(symbol, market, preferredName = '') {
  const normalizedMarket = normalizeDashboardMarket(market, symbol);
  const row = uAllRows.find(r => r.symbol === symbol && normalizeDashboardMarket(r.market, r.symbol) === normalizedMarket) || uAllRows.find(r => r.symbol === symbol);
  uModalSymbol = symbol; uModalMarket = normalizedMarket;
  uModalDataSource = 'universe';
  uEtfInfo = null;
  uDetailFull = null;
  uModalTab = 'chart'; uModalDays = 7;
  const overlay = document.getElementById('modalOverlay');
  const detailName = row?.name || preferredName || '';
  document.getElementById('modalTitle').textContent = (detailName ? detailName + ' ' : '') + '(' + symbol + ')';
  uSyncWatchButton(row);
  document.getElementById('modalSub').textContent = normalizedMarket + ' · ' + (row ? (row.groups || uUniverseText(row.universes)) : '');
  document.getElementById('modalBody').innerHTML = '<div class="modal-empty">상세 데이터를 불러오는 중입니다.</div>';
  overlay.classList.add('show');
  positionModal();
  const data = await fetchUniverseDetail();
  if (!data) return;
  document.querySelector('.universe-modal-tabs').style.display = 'flex';
  ['uTabChart', 'uTabIntraday', 'uTabDaily'].forEach(id => document.getElementById(id).classList.remove('active'));
  document.getElementById('uTabChart').classList.add('active');
  const tabFull = document.getElementById('uTabFull'); if (tabFull) tabFull.classList.remove('active');
  const fullBox0 = document.getElementById('modalFull'), bodyBox0 = document.getElementById('modalBody');
  if (fullBox0) fullBox0.style.display = 'none';
  if (bodyBox0) bodyBox0.style.display = '';
  document.querySelectorAll('.u-period-btn').forEach(b => b.classList.toggle('active', b.dataset.days === '7'));
  document.getElementById('uPeriodRow').classList.add('show');
  uLastDetail = data;
  renderUniverseDetail(data);
  updateUniverseDetailStatus(data);
  startUniverseDetailAutoRefresh();
  positionModal();
  // ETF 이면 곧바로 "전체 상세"를 보여 준다(ETF 가 아니면 기존 팝업 그대로).
  try {
    const sym = symbol;
    const res = await fetch('/api/etf-view/extra?code=' + encodeURIComponent(String(sym).replace(/\.K[SQ]$/i, '')), { credentials: 'same-origin' });
    if (res.ok && uModalSymbol === sym) switchUniverseTab('full');
  } catch (e) { /* ETF 확인 실패: 기존 팝업 유지 */ }
}

// ETF 종목의 "전체 상세": ETF 상세 화면과 같은 내용(가격·기술지표, 수익률, 분배금·비용, 보유종목, 자금 흐름, 변화, 원천 비교)을 팝업 안에 보여 준다.
async function mountFullDetail() {
  const host = document.getElementById('modalFull');
  if (!host || !window.EtfDetailView) { if (host) host.innerHTML = '<div class="modal-empty">상세 보기를 불러오지 못했습니다.</div>'; return; }
  const sym = uModalSymbol, code = String(sym || '').replace(/\.K[SQ]$/i, ''), market = uModalMarket === 'KR' || uModalMarket === 'JP' ? uModalMarket : 'US';
  // 개별주는 ETF 상세가 아니라 개별주 상세(가격·분봉)로 보여 준다("ETF 종목을 찾을 수 없습니다" 방지).
  let row = null;
  try {
    const j = await (await fetch('/api/etf-view/list?q=' + encodeURIComponent(code) + '&market=' + market + '&limit=5', { credentials: 'same-origin' })).json();
    row = (j.items || []).find(x => String(x.ticker).toUpperCase() === code.toUpperCase()) || null;
  } catch (e) { /* 목록 조회 실패: ETF 상세로 시도 */ }
  if (uModalSymbol !== sym) return;
  if (row && row.kind === 'STOCK') { window.EtfDetailView.mountStock(host, { code, market, row }); return; }
  window.EtfDetailView.mount(host, { code, market });
}
function switchUniverseTab(tab) {
  uModalTab = tab;
  ['chart', 'intraday', 'daily', 'full'].forEach(t => {
    const el = document.getElementById('uTab' + t.charAt(0).toUpperCase() + t.slice(1));
    if (el) el.classList.toggle('active', t === tab);
  });
  const fullBox = document.getElementById('modalFull'), bodyBox = document.getElementById('modalBody');
  if (tab === 'full') {
    if (bodyBox) bodyBox.style.display = 'none';
    if (fullBox) fullBox.style.display = 'block';
    document.getElementById('uPeriodRow').classList.remove('show');
    mountFullDetail();
    return;
  }
  if (fullBox) fullBox.style.display = 'none';
  if (bodyBox) bodyBox.style.display = '';
  document.getElementById('uPeriodRow').classList.toggle('show', tab !== 'intraday');
  loadUniverseDetail();
}

function setUniverseDays(days) {
  uModalDays = days;
  document.querySelectorAll('.u-period-btn').forEach(b => b.classList.toggle('active', parseInt(b.dataset.days, 10) === days));
  loadUniverseDetail();
}

function refreshUniverseDetail() {
  uDetailFull = null;
  loadUniverseDetail(true);
}

function startUniverseDetailAutoRefresh() {
  if (uDetailTimer) clearInterval(uDetailTimer);
  uDetailTimer = setInterval(() => {
    const overlay = document.getElementById('modalOverlay');
    if (!overlay || !overlay.classList.contains('show') || document.visibilityState !== 'visible') return;
    if (uModalDataSource === 'market') { loadUniverseDetail(false); return; }
    // 종목 팝업: 전체는 처음 한 번만 받는다. 5초 갱신은 시간별 탭일 때 시간별 값만 가볍게 받는다.
    if (uModalTab === 'intraday') loadUniverseIntradayOnly();
  }, 5000);
}

function updateUniverseDetailStatus(data) {
  const el = document.getElementById('modalDataStatus');
  if (!el || !data) return;
  const daily = data.latest_daily || '-';
  const intraday = data.latest_intraday || '-';
  const provisional = data.daily_provisional ? ' · <b>오늘 일봉은 장중 실시간 집계</b>' : '';
  el.innerHTML = '최근 시간별 <b>' + intraday + '</b> · 최근 일별 <b>' + daily + '</b>' + provisional + ' · 5초 자동갱신';
}

let uLastDetail = null;
let uDetailFull = null; // {key, data}: 팝업을 열 때 한 번에 받은 전체 (일봉 5년·시간별·기술지표·ETF정보)

function uDetailKey() { return dashboardRowKey(normalizeDashboardMarket(uModalMarket, uModalSymbol), uModalSymbol); }

// 받아 둔 전체에서 현재 기간만큼 잘라 낸다 (서버를 다시 부르지 않는다).
function uSliceDetail(d) {
  const n = Math.max(1, Number(uModalDays) || 7);
  return {...d, daily: (d.daily || []).slice(-n)};
}

async function loadUniverseIntradayOnly() {
  if (!uDetailFull || uDetailFull.key !== uDetailKey()) return;
  const key = uDetailFull.key;
  try {
    const url = '/api/universe/detail?symbol=' + encodeURIComponent(uModalSymbol) + '&market=' + encodeURIComponent(normalizeDashboardMarket(uModalMarket, uModalSymbol)) + '&light=1';
    const response = await fetch(url, {cache:'no-store'});
    if (!response.ok) return;
    const d = await response.json();
    if (!uDetailFull || uDetailFull.key !== key || uModalTab !== 'intraday' || !Array.isArray(d.intraday)) return;
    uDetailFull.data.intraday = d.intraday;
    uDetailFull.data.latest_intraday = d.latest_intraday;
    const view = uSliceDetail(uDetailFull.data);
    uLastDetail = view;
    renderUniverseDetail(view);
    updateUniverseDetailStatus(view);
  } catch (_) {}
}

async function fetchUniverseDetail() {
  if (uModalDataSource !== 'market') {
    const key = uDetailKey();
    if (uDetailFull && uDetailFull.key === key) return uSliceDetail(uDetailFull.data);
  }
  try {
    if (uDetailAbort) uDetailAbort.abort();
    uDetailAbort = new AbortController();
    const endpoint = uModalDataSource === 'market' ? '/api/dash3/market-detail?code=' : '/api/universe/detail?symbol=';
    const suffix = uModalDataSource === 'market'
      ? '&days=' + uModalDays
      : '&market=' + encodeURIComponent(normalizeDashboardMarket(uModalMarket, uModalSymbol)) + '&days=1825&info=1';
    const response = await fetch(endpoint + encodeURIComponent(uModalSymbol) + suffix, {cache:'no-store', signal:uDetailAbort.signal});
    if (!response.ok) throw new Error('상세 조회 실패: ' + response.status);
    const full = await response.json();
    if (uModalDataSource === 'market') return full;
    const key = uDetailKey();
    uDetailFull = {key, data: full};
    if (full && full.etf_info) uEtfInfo = {key, data: full.etf_info};
    return uSliceDetail(full);
  } catch (e) {
    if (e?.name === 'AbortError') return null;
    console.error('상세 조회 실패:', e);
    window.alert('상세 데이터를 불러오지 못했습니다.');
    return null;
  }
}

async function loadUniverseDetail(showLoading=false) {
  if (showLoading) document.getElementById('modalBody').innerHTML = '<div class="modal-empty">새 데이터 확인 중...</div>';
  const data = await fetchUniverseDetail();
  if (!data) return;
  uLastDetail = data;
  renderUniverseDetail(data);
  updateUniverseDetailStatus(data);
}

function renderUniverseDetail(data) {
  if (!data) return;
  const body = document.getElementById('modalBody');
  if (uModalTab === 'intraday') {
    const rows = (data.intraday || []).slice().reverse();
    if (rows.length === 0) {
      body.innerHTML = '<div class="modal-empty">저장된 시간별 데이터가 없습니다.</div>';
      return;
    }
    const firstDay = String(rows[0]?.time || '').slice(0, 10);
    const lastDay = String(rows[rows.length - 1]?.time || '').slice(0, 10);
    const spansDays = firstDay && lastDay && firstDay !== lastDay;
    let html = '<table class="modal-table"><thead><tr><th>' + (spansDays ? '일시' : '시간') + '</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th><th>거래량</th></tr></thead><tbody>';
    rows.forEach(p => {
      const rawTime = String(p.time || '');
      const shownTime = rawTime.length > 10 ? (spansDays ? rawTime.slice(5, 16) : rawTime.slice(11, 16)) : rawTime;
      html += '<tr><td>' + shownTime + '</td><td>' + fmtP(p.open) + '</td><td>' + fmtP(p.high) + '</td><td>' + fmtP(p.low) + '</td><td>' + fmtP(p.close) + '</td><td>' + (p.volume ? Math.round(p.volume).toLocaleString() : '-') + '</td></tr>';
    });
    html += '</tbody></table>';
    body.innerHTML = html;
    positionModal();
  } else if (uModalTab === 'daily') {
    const rows = (data.daily || []).slice().reverse();
    if (rows.length === 0) {
      body.innerHTML = '<div class="modal-empty">저장된 일별 데이터가 없습니다.</div>';
      return;
    }
    let html = '<table class="modal-table"><thead><tr><th>일자</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th><th>거래량</th></tr></thead><tbody>';
    rows.forEach(p => {
      html += '<tr><td>' + p.date + (p.provisional ? ' <b>(장중)</b>' : '') + '</td><td>' + fmtP(p.open) + '</td><td>' + fmtP(p.high) + '</td><td>' + fmtP(p.low) + '</td><td>' + fmtP(p.close) + '</td><td>' + (p.volume ? Math.round(p.volume).toLocaleString() : '-') + '</td></tr>';
    });
    html += '</tbody></table>';
    body.innerHTML = html;
    positionModal();
  } else {
    body.innerHTML = '<div id="universeChartBox"></div>' + (uModalDataSource === 'market' ? '' : '<div id="etfInfoBox"></div>')
      + (uModalDataSource === 'market' ? '' : '<section class="dash3-tech-section"><h3>기술지표</h3><div class="dash3-tech-grid"><div><h4>MA5 · MA20 · MA60</h4><div class="dash3-tech-chart" data-d3tech="ma"></div></div><div><h4>RSI14</h4><div class="dash3-tech-chart" data-d3tech="rsi"></div></div><div><h4>MACD</h4><div class="dash3-tech-chart" data-d3tech="macd"></div></div></div></section>');
    positionModal();
    if (uModalDataSource === 'market') {
      renderMarketDetailChart(data);
    } else {
      renderUniverseChart(data.daily || []);
      renderEtfInfo();
      loadUniverseTechnicals();
    }
  }
}

/* ── ETF 정보 (그래프와 기술지표 사이): 기간 최고~거래정보. /api/dash/etf-info (IFOnlyI DB, 읽기 전용) ──
   ETF 종목일 때만 표시. 값이 없는 항목은 빈칸. 팝업은 5초마다 다시 그려지므로 조회 결과를 기억해 두고 다시 그린다. */
let uEtfInfo = null;        // {key, data}
let uEtfInfoPending = '';   // 조회 중인 종목 key

function etfEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
function etfHas(v) { return v !== null && v !== undefined && v !== '' && !(typeof v === 'number' && !Number.isFinite(v)); }
function etfNum(v, digits = 2) {
  return etfHas(v) ? Number(v).toLocaleString(undefined, {maximumFractionDigits: digits}) : '';
}
function etfMoney(v, cur) {
  if (!etfHas(v)) return '';
  if (cur === 'KRW') return Math.round(Number(v)).toLocaleString() + '원';
  if (cur === 'USD') return '$' + Number(v).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
  return etfNum(v) + (cur ? ' ' + cur : '');
}
function etfBig(v, cur) {
  if (!etfHas(v)) return '';
  const n = Math.round(Number(v)).toLocaleString();
  return cur === 'KRW' ? n + '원' : cur === 'USD' ? '$' + n : n + (cur ? ' ' + cur : '');
}
function etfPct(v) { return etfHas(v) ? (Number(v) >= 0 ? '+' : '') + Number(v).toFixed(2) + '%' : ''; }
function etfPlainPct(v) { return etfHas(v) ? Number(v).toFixed(2) + '%' : ''; }
function etfSign(v) { return !etfHas(v) ? '' : Number(v) > 0 ? 'up' : Number(v) < 0 ? 'dn' : ''; }

function ensureEtfInfoStyle() {
  if (document.getElementById('etfInfoStyle')) return;
  const st = document.createElement('style');
  st.id = 'etfInfoStyle';
  st.textContent = '.etf-info{margin-top:12px;border-top:1px solid var(--border-color);padding-top:10px}'
    + '.etf-kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:10px}'
    + '.etf-kpi{border:1px solid var(--border-color);border-radius:7px;padding:8px 10px;min-width:0}'
    + '.etf-kpi small{display:block;color:var(--text-muted);font-size:11px;margin-bottom:3px}'
    + '.etf-kpi strong{display:block;font-size:14px;color:var(--text-primary);min-height:18px}'
    + '.etf-info-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}'
    + '.etf-card{border:1px solid var(--border-color);border-radius:7px;padding:10px;min-width:0}'
    + '.etf-card h4{margin:0 0 6px;font-size:13px}'
    + '.etf-row{display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-bottom:1px solid var(--border-color);font-size:12px}'
    + '.etf-row:last-child{border-bottom:0}'
    + '.etf-row span{color:var(--text-secondary);flex:0 0 auto}'
    + '.etf-row strong{color:var(--text-primary);text-align:right;word-break:break-all;min-height:16px}'
    + '@media(max-width:900px){.etf-kpis{grid-template-columns:repeat(2,1fr)}.etf-info-grid{grid-template-columns:1fr}}';
  document.head.appendChild(st);
}

function etfInfoHTML(x) {
  const cur = x.currency || '';
  const kpi = (label, text, sign) => '<div class="etf-kpi"><small>' + etfEsc(label) + '</small><strong class="' + (sign || '') + '">' + etfEsc(text) + '</strong></div>';
  const rows = list => list.map(([k, v]) => '<div class="etf-row"><span>' + etfEsc(k) + '</span><strong>' + etfEsc(v) + '</strong></div>').join('');
  const card = (title, list) => '<div class="etf-card"><h4>' + etfEsc(title) + '</h4>' + rows(list) + '</div>';
  const count = x.distribution_count_this_year ? x.distribution_count_this_year + '회' : '';
  return '<section class="etf-info">'
    + '<div class="etf-kpis">'
    + kpi('기간 최고', etfMoney(x.high, cur)) + kpi('기간 최저', etfMoney(x.low, cur))
    + kpi('1개월 수익률', etfPct(x.return_1m), etfSign(x.return_1m)) + kpi('3개월 수익률', etfPct(x.return_3m), etfSign(x.return_3m))
    + kpi('1년 수익률', etfPct(x.return_1y), etfSign(x.return_1y))
    + '</div><div class="etf-info-grid">'
    + card('기본 정보', [
      ['운용사', x.issuer], ['유형', x.category], ['기초지수', x.benchmark], ['상장일', x.listing_date],
      ['순자산(AUM)', etfBig(x.aum, cur)], ['AUM 출처', x.aum_source], ['시가총액', etfBig(x.market_cap, cur)],
      ['총보수', etfPlainPct(x.total_fee)], ['총보수 출처', x.total_fee_source],
      ['실부담비용', etfPlainPct(x.actual_cost)], ['실부담비용 출처', x.actual_cost_source]])
    + card('수익률 요약', [
      ['수익률 기준', x.return_source], ['1개월', etfPct(x.return_1m)], ['3개월', etfPct(x.return_3m)], ['6개월', etfPct(x.return_6m)],
      ['1년', etfPct(x.return_1y)], ['분배 포함 1년', etfPct(x.return_1y_total)],
      ['최근 분배일', x.latest_distribution_date], ['최근 주당 분배금', etfMoney(x.latest_distribution, cur) + (/\(운용사\)$/.test(x.distribution_source || '') ? ' (운용사)' : '')],
      ['최근 분배율', etfPlainPct(x.recent_distribution_yield)], ['TTM 분배율', etfPlainPct(x.distribution_yield_ttm)],
      ['올해 지급횟수', count], ['올해 지급월', x.distribution_months_this_year],
      ['최근 12개월 주당 분배금', etfMoney(x.annual_distribution, cur)], ['월 평균 분배금', etfMoney(x.monthly_distribution, cur)]])
    + card('거래 정보', [
      ['거래량', etfNum(x.volume, 0)], ['비교 거래대금(가격×거래량)', etfNum(x.trading_value, 0)],
      ['네이버 거래대금 원천값', etfNum(x.naver_trading_value, 0)], ['NAV', etfNum(x.nav)],
      ['통화', cur], ['분배주기', x.distribution_frequency], ['분배금 출처', x.distribution_source]])
    + '</div></section>';
}

function renderEtfInfo() {
  const box = document.getElementById('etfInfoBox');
  if (!box || uModalDataSource === 'market') return;
  const key = dashboardRowKey(uModalMarket, uModalSymbol);
  if (uEtfInfo && uEtfInfo.key === key) {
    const d = uEtfInfo.data;
    if (d && d.is_etf) { ensureEtfInfoStyle(); box.innerHTML = etfInfoHTML(d); } else { box.innerHTML = ''; }
    positionModal();
    return;
  }
  if (uEtfInfoPending === key) return;
  uEtfInfoPending = key;
  const url = '/api/dash/etf-info?symbol=' + encodeURIComponent(uModalSymbol) + '&market=' + encodeURIComponent(normalizeDashboardMarket(uModalMarket, uModalSymbol));
  fetch(url, {cache: 'no-store'})
    .then(r => r.ok ? r.json() : null)
    .catch(() => null)
    .then(d => {
      uEtfInfoPending = '';
      if (key !== dashboardRowKey(uModalMarket, uModalSymbol)) return;
      uEtfInfo = {key, data: d};
      if (uModalTab === 'chart') renderEtfInfo();
    });
}

function formatDash3Date(value, mode='daily') {
  const d=value instanceof Date?value:new Date(value);
  if(Number.isNaN(d.getTime()))return String(value||'');
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',...(mode==='daily'?{}:{hour:'2-digit',minute:'2-digit',hour12:false})}).formatToParts(d);
  const get=t=>parts.find(x=>x.type===t)?.value||'';
  return mode==='daily'?`${get('month')}-${get('day')}`:`${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

function renderMarketDetailChart(data) {
  renderUniverseChart((data && data.daily) || []);
}

function lwcUniqueByTime(rows) {
  const byTime = new Map();
  (Array.isArray(rows) ? rows : []).forEach(row => {
    if (!row || row.time == null || row.time === '') return;
    byTime.set(row.time, row);
  });
  return [...byTime.values()].sort((a,b)=>String(a.time).localeCompare(String(b.time)));
}

function renderUniverseChart(rows) {
  const box=document.getElementById('universeChartBox'); if(!box)return;
  const L=window.LightweightCharts;
  if(!L?.createChart){box.innerHTML='<div style="display:flex;align-items:center;justify-content:center;height:320px;color:var(--text-muted);font-size:11px">TradingView Lightweight Charts 필요</div>';return;}
  const data=lwcUniqueByTime((Array.isArray(rows)?rows:[]).map(d=>({time:String(d.date||'').slice(0,10),value:Number(d.close),open:Number(d.open??d.close),volume:Number(d.volume||0)})).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d.time)&&Number.isFinite(d.value)&&d.value>0));
  if(data.length<2){box.innerHTML='<div style="display:flex;align-items:center;justify-content:center;height:320px;color:var(--text-muted);font-size:11px">일별 데이터가 부족합니다.</div>';return;}
  const bgColor=getComputedStyle(document.body).getPropertyValue('--bg-secondary').trim()||'#18181b';const text=getComputedStyle(document.body).getPropertyValue('--text-muted').trim()||'#888';const border=getComputedStyle(document.body).getPropertyValue('--border-color').trim()||'#2b394b';
  if(uChart){try{uChart.remove();}catch(e){}uChart=null;} box.replaceChildren();
  uChart=L.createChart(box,{autoSize:true,height:320,layout:{background:{type:L.ColorType?.Solid??'solid',color:bgColor},textColor:text,attributionLogo:false},grid:{vertLines:{color:border},horzLines:{color:border}},rightPriceScale:{borderColor:border},timeScale:{borderColor:border,rightOffset:2,barSpacing:8,minBarSpacing:2},crosshair:{mode:L.CrosshairMode?.Normal??0}});
  const series=uChart.addSeries(L.LineSeries,{color:'#3b82f6',lineWidth:2});series.setData(data.map(x=>({time:x.time,value:x.value})));const bars=uChart.addSeries(L.HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'},priceLineVisible:false,lastValueVisible:false});bars.setData(data.map(x=>({time:x.time,value:Math.max(0,x.volume),color:x.value>=x.open?'rgba(239,68,68,.32)':'rgba(59,130,246,.32)'})));uChart.priceScale('volume').applyOptions({scaleMargins:{top:.78,bottom:0},borderVisible:false});uChart.timeScale().fitContent();
}


async function loadUniverseTechnicals() {
  const hosts=document.querySelectorAll('[data-d3tech]');if(!hosts.length)return;
  uTechnicalCharts.forEach(c=>{try{c.remove()}catch(e){}});uTechnicalCharts=[];
  try{
    const days=Math.max(90,Number(uModalDays)||90);const techMarket=normalizeDashboardMarket(uModalMarket,uModalSymbol);
    let rows;
    if(uModalDataSource!=='market'&&uDetailFull&&uDetailFull.key===uDetailKey()&&Array.isArray(uDetailFull.data.technicals)){rows=uDetailFull.data.technicals.slice(-days);}
    else{const response=await fetch('/api/technicals?code='+encodeURIComponent(uModalSymbol)+'&market='+encodeURIComponent(techMarket)+'&days='+days,{cache:'no-store'});if(!response.ok)throw new Error('기술지표 조회 실패: '+response.status);rows=await response.json();}if(!Array.isArray(rows)||rows.length<2){hosts.forEach(h=>h.innerHTML='<div class="modal-empty">기술지표 데이터가 없습니다.</div>');return;}
    const L=window.LightweightCharts;if(!L?.createChart)return;
    const data=lwcUniqueByTime(rows.map(d=>({time:String(d.log_date||'').slice(0,10),ma5:d.ma5==null?null:Number(d.ma5),ma20:d.ma20==null?null:Number(d.ma20),ma60:d.ma60==null?null:Number(d.ma60),rsi14:d.rsi14==null?null:Number(d.rsi14),macd:d.macd==null?null:Number(d.macd),signal:d.macd_signal==null?null:Number(d.macd_signal),hist:d.macd_hist==null?null:Number(d.macd_hist)})).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d.time)));
    const bg=getComputedStyle(document.body).getPropertyValue('--bg-secondary').trim()||'#18181b',text=getComputedStyle(document.body).getPropertyValue('--text-muted').trim()||'#888',border=getComputedStyle(document.body).getPropertyValue('--border-color').trim()||'#2b394b';
    const make=(host)=>{host.replaceChildren();const chart=L.createChart(host,{autoSize:true,layout:{background:{type:L.ColorType?.Solid??'solid',color:bg},textColor:text,attributionLogo:false},grid:{vertLines:{color:border},horzLines:{color:border}},rightPriceScale:{borderColor:border},timeScale:{borderColor:border,rightOffset:2,barSpacing:7,minBarSpacing:2}});uTechnicalCharts.push(chart);return chart;};
    const ma=document.querySelector('[data-d3tech="ma"]');if(ma){const c=make(ma),a=c.addSeries(L.LineSeries,{color:'#3b82f6',lineWidth:2,priceLineVisible:false}),b=c.addSeries(L.LineSeries,{color:'#f59e0b',lineWidth:2,priceLineVisible:false}),d=c.addSeries(L.LineSeries,{color:'#16a34a',lineWidth:2,priceLineVisible:false}),h=c.addSeries(L.HistogramSeries,{priceScaleId:'ma-bars',priceLineVisible:false,lastValueVisible:false});a.setData(data.filter(x=>Number.isFinite(x.ma5)).map(x=>({time:x.time,value:x.ma5})));b.setData(data.filter(x=>Number.isFinite(x.ma20)).map(x=>({time:x.time,value:x.ma20})));d.setData(data.filter(x=>Number.isFinite(x.ma60)).map(x=>({time:x.time,value:x.ma60})));h.setData(data.filter(x=>Number.isFinite(x.ma5)&&Number.isFinite(x.ma20)).map(x=>({time:x.time,value:x.ma5-x.ma20,color:x.ma5>=x.ma20?'rgba(239,68,68,.30)':'rgba(59,130,246,.30)'})));c.priceScale('ma-bars').applyOptions({scaleMargins:{top:.78,bottom:0},borderVisible:false});c.timeScale().fitContent();}
    const rsi=document.querySelector('[data-d3tech="rsi"]');if(rsi){const c=make(rsi),a=c.addSeries(L.LineSeries,{color:'#8b5cf6',lineWidth:2,priceLineVisible:false,autoscaleInfoProvider:()=>({priceRange:{minValue:0,maxValue:100},margins:{above:0,below:0}})}),h=c.addSeries(L.HistogramSeries,{priceScaleId:'rsi-bars',priceLineVisible:false,lastValueVisible:false});a.setData(data.filter(x=>Number.isFinite(x.rsi14)).map(x=>({time:x.time,value:x.rsi14})));h.setData(data.filter(x=>Number.isFinite(x.rsi14)).map(x=>({time:x.time,value:x.rsi14-50,color:x.rsi14>=50?'rgba(239,68,68,.28)':'rgba(59,130,246,.28)'})));c.priceScale('rsi-bars').applyOptions({scaleMargins:{top:.78,bottom:0},borderVisible:false});try{a.createPriceLine({price:30,color:'#94a3b8',lineStyle:L.LineStyle?.Dashed??2,axisLabelVisible:true,title:'30'});a.createPriceLine({price:70,color:'#94a3b8',lineStyle:L.LineStyle?.Dashed??2,axisLabelVisible:true,title:'70'});}catch(_){}c.timeScale().fitContent();}
    const macd=document.querySelector('[data-d3tech="macd"]');if(macd){const c=make(macd),h=c.addSeries(L.HistogramSeries,{priceLineVisible:false,lastValueVisible:false}),a=c.addSeries(L.LineSeries,{color:'#3b82f6',lineWidth:2,priceLineVisible:false}),b=c.addSeries(L.LineSeries,{color:'#f59e0b',lineWidth:2,priceLineVisible:false});h.setData(data.filter(x=>Number.isFinite(x.hist)).map(x=>({time:x.time,value:x.hist,color:x.hist>=0?'rgba(239,68,68,.45)':'rgba(59,130,246,.45)'})));a.setData(data.filter(x=>Number.isFinite(x.macd)).map(x=>({time:x.time,value:x.macd})));b.setData(data.filter(x=>Number.isFinite(x.signal)).map(x=>({time:x.time,value:x.signal})));c.timeScale().fitContent();}
    positionModal();
  }catch(e){hosts.forEach(h=>h.innerHTML='<div class="modal-empty">기술지표를 불러오지 못했습니다.</div>');}
}
