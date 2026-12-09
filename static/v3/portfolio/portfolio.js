/* PROJECT-V29-V3-STATIC-REORG-20260723 */
/* ──────────────────────────────────────────────
   portfolio.js — 포트폴리오 페이지 전용 JS
   의존: shared.js (esc, fmtMoney, api, setTheme 등)
   ────────────────────────────────────────────── */

/* ── 상태 변수 ── */
let accountsOverview = [];
let currentAccountId = null; // null = 전체 계좌
let allTickers = [];
let holdings = [];
let cashKRW = 0, cashUSD = 0;
let comboChart = null;
let chartTab = 'dom-rate';
let chartPeriod = 'd30';
let chartInterval = 'i1';
let holdingsTab = 'domestic';
let chartData = null;
let soldPositions = [];
let sellTargetId = null;

/* ── 테마 변경 훅 ── */
function onThemeChange() { renderComboChart(); }

/* ── 색상 클래스 ── */
function retClass(v) { return v > 0 ? 'pos' : v < 0 ? 'neg' : 'st'; }

/* ── DOM 헬퍼 ── */
function setEl(id, text) { var el = document.getElementById(id); if (el) el.textContent = text; }

/* ── 포맷 헬퍼 ── */
function fmtW(n)  { return fmtMoney(Math.round(n)) + '원'; }
function fmtSign(n, isDom) {
  if (isDom) return (n >= 0 ? '+' : '-') + fmtMoney(Math.abs(Math.round(n))) + '원';
  return (n >= 0 ? '+$' : '-$') + Math.abs(n).toFixed(2);
}
function fmtRate(v) { return (v >= 0 ? '+' : '') + v.toFixed(2) + '%'; }
function fmtCashDisplay(v) {
  if (v === 0) return '0';
  return v < 0 ? '-' + fmtMoney(Math.abs(v)) : fmtMoney(v);
}

/* ── 전체 계좌 집계 ── */
function getActiveAccounts() {
  return accountsOverview.filter(function(a) { return a.active !== 0; });
}

function buildAllSummary() {
  var s = {
    domestic_value: 0, domestic_cost: 0,
    overseas_value: 0, overseas_cost: 0,
    cash_krw: 0, cash_usd: 0,
    invested_capital: 0, invested_capital_usd: 0
  };
  getActiveAccounts().forEach(function(a) {
    s.domestic_value        += a.domestic_value        || 0;
    s.domestic_cost         += a.domestic_cost         || 0;
    s.overseas_value        += a.overseas_value        || 0;
    s.overseas_cost         += a.overseas_cost         || 0;
    s.cash_krw              += a.cash_krw              || 0;
    s.cash_usd              += a.cash_usd              || 0;
    s.invested_capital      += a.invested_capital      || 0;
    s.invested_capital_usd  += a.invested_capital_usd  || 0;
  });
  return s;
}

/* ── 계좌 목록 로드 ── */
async function loadAccounts() {
  accountsOverview = await api('GET', '/api/accounts_overview');
  renderAccountGrid();
  syncSelectedAccount();
  await loadAccountData();
}

function renderAccountGrid() {
  var div    = document.getElementById('accGrid');
  var allBtn = document.getElementById('allAccBtn');
  allBtn.classList.toggle('active', currentAccountId === null);

  if (accountsOverview.length === 0) {
    div.innerHTML = '<span style="color:var(--text-secondary);font-size:12px">계좌가 없습니다. 아래에서 추가하세요.</span>';
    return;
  }

  div.innerHTML = accountsOverview.map(function(a) {
    // 총자산 = 보유종목 평가액 + 예수금 (오른쪽 요약과 동일 기준)
    var domTotal = (a.domestic_value || 0) + (a.cash_krw || 0);
    var ovsTotal = (a.overseas_value || 0) + (a.cash_usd || 0);
    var domPrincipal = a.invested_capital     || 0;
    var ovsPrincipal = a.invested_capital_usd || 0;
    var dr  = domPrincipal > 0 ? (domTotal - domPrincipal) / domPrincipal * 100 : (a.domestic_return || 0);
    var or_ = ovsPrincipal > 0 ? (ovsTotal - ovsPrincipal) / ovsPrincipal * 100 : (a.overseas_return || 0);
    var isActive   = a.active !== 0;
    var isTrading  = a.trading_started === 1;
    var isSel      = a.id === currentAccountId;

    // 투자시작 버튼 또는 배지+초기화 버튼
    var tradingBtn = isTrading
      ? '<span class="badge-trading">● 투자중</span>' +
        '<button class="btn-reset-trading" onclick="event.stopPropagation();resetTrading(' + a.id + ')">초기화</button>'
      : '<button class="btn-start-trading" onclick="event.stopPropagation();startTrading(' + a.id + ')">투자시작</button>';

    return '<div class="acc-card' + (isSel ? ' active' : '') + '" onclick="selectAccount(' + a.id + ')"' +
      ' style="opacity:' + (isActive ? '1' : '0.5') + '">' +
      '<button class="btn-del acc-card-del" onclick="event.stopPropagation();delAccountById(' + a.id + ')">삭제</button>' +
      '<div class="acc-card-name" id="acc-name-' + a.id + '">' + esc(a.name) + '</div>' +
      '<div class="acc-card-count">' + (a.holding_count || 0) + '개 종목</div>' +
      '<div class="acc-card-row"><span>국내</span><span class="' + retClass(dr) + '">' +
        fmtMoney(domTotal) + '원(' + (dr >= 0 ? '+' : '') + dr.toFixed(1) + '%)</span></div>' +
      '<div class="acc-card-row"><span>해외</span><span class="' + retClass(or_) + '">' +
        fmtMoney(ovsTotal) + '$(' + (or_ >= 0 ? '+' : '') + or_.toFixed(1) + '%)</span></div>' +
      '<div class="acc-card-btns">' +
        '<button class="btn-acc-active ' + (isActive ? 'on' : '') + '" ' +
          'onclick="event.stopPropagation();toggleAccountActive(' + a.id + ',' + (isActive ? 0 : 1) + ')">' +
          (isActive ? '✔ 활성' : '비활성') + '</button>' +
        '<button class="btn-acc-edit" onclick="event.stopPropagation();startEditAccName(' + a.id + ')">이름수정</button>' +
        tradingBtn +
      '</div>' +
      '</div>';
  }).join('');
}

/* ── 투자 초기화 ── */
async function resetTrading(id) {
  var acc = accountsOverview.find(function(a) { return a.id === id; });
  var name = acc ? acc.name : '이 계좌';
  if (!confirm('[' + name + '] 투자시작 초기화\n\n' +
    '· 예수금 0으로 초기화\n' +
    '· 매도이력 전체 삭제\n' +
    '· 거래내역 전체 삭제\n' +
    '· 수익 그래프 이력 삭제\n' +
    '· 보유종목 유지 (평단가 0으로 초기화)\n\n' +
    '계속하시겠습니까?')) return;
  await api('POST', '/api/accounts/' + id + '/reset_trading', {});
  await loadAccounts();
}

/* ── 투자시작 ── */
async function startTrading(id) {
  var acc = accountsOverview.find(function(a) { return a.id === id; });
  var name = acc ? acc.name : '이 계좌';
  if (!confirm('[' + name + ']\n투자시작 후에는 보유종목 추가/삭제 시 예수금이 자동으로 변동됩니다.\n계속하시겠습니까?')) return;
  await api('POST', '/api/accounts/' + id + '/start_trading', {});
  await loadAccounts();
}

/* ── 전체 계좌 선택 ── */
async function selectAllAccounts() {
  currentAccountId = null;
  var hs = document.getElementById('holdingsSearch');
  if (hs) hs.value = '';
  // 차트 즉시 초기화 (시각적 피드백 + 강제 재로딩)
  if (comboChart) { try { comboChart.destroy(); } catch(e) {} comboChart = null; }
  var chartEl = document.getElementById('comboChartBox');
  if (chartEl) chartEl.innerHTML = '';
  chartData = null;
  renderAccountGrid();
  syncSelectedAccount();
  await loadAccountData();
}

/* ── 계좌 활성화 토글 ── */
async function toggleAccountActive(id, newActive) {
  var acc = accountsOverview.find(function(a) { return a.id === id; });
  if (!acc) return;
  await api('PUT', '/api/accounts/' + id, {name: acc.name, sort_order: acc.sort_order, active: newActive, principal_krw: acc.invested_capital || 0, principal_usd: acc.invested_capital_usd || 0});
  await loadAccounts();
}

/* ── 계좌 이름 인라인 수정 ── */
function startEditAccName(id) {
  var acc    = accountsOverview.find(function(a) { return a.id === id; });
  var nameEl = document.getElementById('acc-name-' + id);
  if (!acc || !nameEl) return;
  var inp = document.createElement('input');
  inp.className = 'acc-name-input';
  inp.value = acc.name;
  inp.onclick = function(e) { e.stopPropagation(); };
  inp.onkeydown = function(e) {
    if (e.key === 'Enter') inp.blur();
    if (e.key === 'Escape') { nameEl.textContent = acc.name; }
  };
  inp.onblur = async function() {
    var newName = inp.value.trim();
    if (newName && newName !== acc.name) {
      await api('PUT', '/api/accounts/' + id, {name: newName, sort_order: acc.sort_order, active: acc.active, principal_krw: acc.invested_capital || 0, principal_usd: acc.invested_capital_usd || 0});
      await loadAccounts();
    } else {
      nameEl.textContent = acc.name;
    }
  };
  nameEl.textContent = '';
  nameEl.appendChild(inp);
  inp.focus();
  inp.select();
}

/* ── 요약 동기화 ── */
function syncSelectedAccount() {
  var nameEl     = document.getElementById('selectedAccName');
  var chartNameEl= document.getElementById('chartAccName');
  var isAll      = (currentAccountId === null);

  nameEl.textContent      = isAll ? '전체 계좌' : '';
  chartNameEl.textContent = isAll ? '전체 계좌' : '';

  if (!isAll) {
    var acc = accountsOverview.find(function(a) { return a.id === currentAccountId; });
    if (acc) {
      nameEl.textContent      = acc.name;
      chartNameEl.textContent = acc.name;
      cashKRW = acc.cash_krw || 0;
      cashUSD = acc.cash_usd || 0;
      document.getElementById('cashKRWInput').value = fmtCashDisplay(cashKRW);
      document.getElementById('cashUSDInput').value = fmtCashDisplay(cashUSD);
      updateCashNegStyle();
      renderSummary(acc, false);
    }
  } else {
    cashKRW = 0; cashUSD = 0;
    document.getElementById('cashKRWInput').value = '';
    document.getElementById('cashUSDInput').value = '';
    renderSummary(buildAllSummary(), true);
  }
}

/* ── 요약 렌더링 ── */
function renderSummary(s, isAll) {
  // 국내
  var domPrincipal = s.invested_capital || 0;
  var domCost      = s.domestic_cost    || 0;
  var domValue     = s.domestic_value   || 0;
  var domCash      = isAll ? (s.cash_krw || 0) : cashKRW;
  var domTotal     = domValue + domCash;
  var domProfitP   = domTotal - domPrincipal;
  var domRetP      = domPrincipal > 0 ? domProfitP / domPrincipal * 100 : 0;
  var domProfitC   = domValue - domCost;
  var domRetC      = domCost > 0 ? domProfitC / domCost * 100 : 0;

  setEl('domTotalEl',        fmtW(domTotal));
  setEl('domCostEl',         fmtW(domCost));
  setEl('domPrincipalEl',    fmtW(domPrincipal));
  setEl('domPrincipalRefEl', fmtW(domPrincipal));
  setEl('domCostRefEl',      fmtW(domCost));
  setProfit('domProfitPrincipalEl', 'domRetPrincipalEl', domProfitP, domRetP, true);
  setProfit('domProfitCostEl',      'domRetCostEl',      domProfitC, domRetC, true);

  // 해외
  var ovsPrincipal = s.invested_capital_usd || 0;
  var ovsCost  = s.overseas_cost  || 0;
  var ovsValue = s.overseas_value || 0;
  var ovsCash  = isAll ? (s.cash_usd || 0) : cashUSD;
  var ovsTotal = ovsValue + ovsCash;
  var ovsProfitP = ovsTotal - ovsPrincipal;
  var ovsRetP    = ovsPrincipal > 0 ? ovsProfitP / ovsPrincipal * 100 : 0;
  var ovsProfitC = ovsValue - ovsCost;
  var ovsRetC    = ovsCost > 0 ? ovsProfitC / ovsCost * 100 : 0;

  setEl('ovsTotalEl',        '$' + fmtMoney(ovsTotal.toFixed(2)));
  setEl('ovsCostEl',         '$' + fmtMoney(ovsCost.toFixed(2)));
  setEl('ovsPrincipalEl',    ovsPrincipal > 0 ? '$' + fmtMoney(ovsPrincipal.toFixed(2)) : '-');
  setEl('ovsPrincipalRefEl', ovsPrincipal > 0 ? '$' + fmtMoney(ovsPrincipal.toFixed(2)) : '-');
  setEl('ovsCostRefEl',      '$' + fmtMoney(ovsCost.toFixed(2)));
  setProfit('ovsProfitPrincipalEl', 'ovsRetPrincipalEl', ovsProfitP, ovsRetP, false);
  setProfit('ovsProfitCostEl',      'ovsRetCostEl',      ovsProfitC, ovsRetC, false);
}

function setProfit(amountId, rateId, amount, rate, isDom) {
  var amountEl = document.getElementById(amountId);
  var rateEl   = document.getElementById(rateId);
  if (!amountEl || !rateEl) return;
  var cls = retClass(amount);
  amountEl.className   = 'sum-profit-amount ' + cls;
  rateEl.className     = 'sum-profit-rate '   + cls;
  amountEl.textContent = fmtSign(amount, isDom);
  rateEl.textContent   = '(' + fmtRate(rate) + ')';
}

function updateCashNegStyle() {
  document.getElementById('cashKRWInput').className = cashKRW < 0 ? 'cash-neg' : '';
  document.getElementById('cashUSDInput').className = cashUSD < 0 ? 'cash-neg' : '';
}

/* ── 계좌 선택/추가/삭제 ── */
async function selectAccount(id) {
  currentAccountId = id;
  var hs = document.getElementById('holdingsSearch');
  if (hs) hs.value = '';
  renderAccountGrid();
  syncSelectedAccount();
  await loadAccountData();
}

async function addAccount() {
  var name = document.getElementById('newAccName').value.trim();
  if (!name) return;
  await api('POST', '/api/accounts', {name: name, sort_order: 100});
  document.getElementById('newAccName').value = '';
  await loadAccounts();
}

async function delAccountById(id) {
  if (!confirm('이 계좌와 보유종목 전체를 삭제합니다. 계속?')) return;
  await api('DELETE', '/api/accounts/' + id);
  if (currentAccountId === id) currentAccountId = null;
  await loadAccounts();
}

/* ── 예수금 ── */
function onCashFocus(currency) {
  if (currentAccountId === null) return;
  var el = document.getElementById(currency === 'krw' ? 'cashKRWInput' : 'cashUSDInput');
  el.value = currency === 'krw' ? String(cashKRW) : String(cashUSD);
}

async function onCashBlur(currency) {
  if (currentAccountId === null) return;
  var el  = document.getElementById(currency === 'krw' ? 'cashKRWInput' : 'cashUSDInput');
  var val = parseFloat(String(el.value).replace(/,/g, '')) || 0;
  if (currency === 'krw') cashKRW = val; else cashUSD = val;
  el.value = fmtCashDisplay(val);
  updateCashNegStyle();
  await api('PUT', '/api/accounts/' + currentAccountId + '/cash', {cash_krw: cashKRW, cash_usd: cashUSD});
  await loadAccounts();
}

async function adjustCash(currency) {
  if (currentAccountId === null) {
    alert('전체 계좌 모드에서는 예수금 조정이 불가합니다.\n개별 계좌를 선택하세요.');
    return;
  }
  var inputId = currency === 'krw' ? 'adjKRWInput' : 'adjUSDInput';
  var delta   = parseFloat(document.getElementById(inputId).value) || 0;
  if (delta === 0) return;
  await api('POST', '/api/accounts/' + currentAccountId + '/cash/adjust', {currency: currency, delta: delta});
  document.getElementById(inputId).value = '';
  await loadAccounts();
}

/* ── 계좌 데이터 전체 로드 ── */
async function loadAccountData() {
  await Promise.allSettled([loadHoldings(), loadChartData(), loadSoldPositions()]);
}

/* ── 보유종목 로드 ── */
async function loadHoldings() {
  if (currentAccountId === null) {
    // 전체 계좌: 활성화된 모든 계좌의 holdings 병렬 로드
    var active = getActiveAccounts();
    if (!active.length) { holdings = []; renderHoldings(); return; }
    var results = await Promise.all(
      active.map(function(a) {
        return api('GET', '/api/holdings?account_id=' + a.id).then(function(data) {
          return data.map(function(h) {
            return Object.assign({}, h, {
              editBuyPrice: h.buy_price,
              editQty:      h.quantity,
              accountName:  a.name,
              accountId:    a.id
            });
          });
        });
      })
    );
    holdings = results.reduce(function(acc, arr) { return acc.concat(arr); }, []);
  } else {
    var data = await api('GET', '/api/holdings?account_id=' + currentAccountId);
    holdings = data.map(function(h) {
      return Object.assign({}, h, {editBuyPrice: h.buy_price, editQty: h.quantity});
    });
  }
  renderHoldings();
}

function holdingValue(h) { return h.price * (parseFloat(h.editQty) || 0); }
function holdingCost(h)  { return (parseFloat(h.editBuyPrice) || 0) * (parseFloat(h.editQty) || 0); }
function holdingReturn(h){ var c = holdingCost(h); return c > 0 ? (holdingValue(h) - c) / c * 100 : 0; }
function unit(h)         { return h.domestic ? '원' : '$'; }

/* ── 드롭다운 검색 필터 (전역 — newRow에서 oninput 호출) ── */
function filterTickerDropdown() {
  var q   = (document.getElementById('newTickerSearch') || {value:''}).value.trim().toLowerCase();
  var sel = document.getElementById('newTickerSel');
  if (!sel) return;
  var isDom = (holdingsTab === 'domestic');
  var list  = allTickers.filter(function(t) {
    var match = isDom ? isDomesticTicker(t.code) : !isDomesticTicker(t.code);
    if (!match) return false;
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q);
  });
  list.sort(function(a, b) { return a.name.localeCompare(b.name, 'ko', {sensitivity:'base'}); });
  sel.innerHTML = '<option value="">종목 선택...</option>' +
    list.map(function(t) {
      return '<option value="' + t.id + '">' + esc(t.name) + ' (' + esc(t.code) + ')</option>';
    }).join('');
  // 검색어 있으면 size 확장으로 목록 자동 표시
  if (q && list.length > 0) {
    sel.size = Math.min(list.length + 1, 8);
  } else {
    sel.size = 1;
  }
}

/* ── 보유종목 렌더링 ── */
function renderHoldings() {
  var isAll  = (currentAccountId === null);
  var isDom  = (holdingsTab === 'domestic');
  var query  = ((document.getElementById('holdingsSearch') || {}).value || '').trim().toLowerCase();
  var thead  = document.getElementById('holdingsHead');
  var tbody  = document.getElementById('holdingsBody');

  // 현재 선택 계좌의 trading_started 확인 (신규 추가행 버튼 라벨용)
  var currentAcc = accountsOverview.find(function(a) { return a.id === currentAccountId; });
  var isTrading  = currentAcc ? currentAcc.trading_started === 1 : false;

  // 헤더: 전체 계좌 모드이면 "계좌" 컬럼 추가
  if (isAll) {
    thead.innerHTML = '<tr><th>계좌</th><th>종목명</th><th>코드</th><th>평단가</th><th>수량</th>' +
      '<th>현재가</th><th>평가금액</th><th>수익률</th><th>작업</th></tr>';
  } else {
    thead.innerHTML = '<tr><th>종목명</th><th>코드</th><th>평단가</th><th>수량</th>' +
      '<th>현재가</th><th>평가금액</th><th>수익률</th><th>작업</th></tr>';
  }

  var filtered = holdings.filter(function(h) {
    return isDomesticTicker(h.code) === isDom;
  });
  if (query) {
    filtered = filtered.filter(function(h) {
      return h.name.toLowerCase().includes(query) || h.code.toLowerCase().includes(query);
    });
  }

  // 정렬: 개별 계좌 → 종목명순, 전체 계좌 → 계좌명 → 종목명순
  if (isAll) {
    filtered.sort(function(a, b) {
      var ac = (a.accountName || '').localeCompare(b.accountName || '', 'ko', {sensitivity: 'base'});
      if (ac !== 0) return ac;
      return a.name.localeCompare(b.name, 'ko', {sensitivity: 'base'});
    });
  } else {
    filtered.sort(function(a, b) {
      return a.name.localeCompare(b.name, 'ko', {sensitivity: 'base'});
    });
  }

  // 삭제 버튼 라벨: 투자시작 전 → "삭제", 투자시작 후 → "전체매도"
  var rows = filtered.map(function(h) {
    var ret   = holdingReturn(h);
    var hAcc  = accountsOverview.find(function(a) { return a.id === (h.accountId || currentAccountId); });
    var hIsTrading = hAcc ? hAcc.trading_started === 1 : false;
    var delBtnLabel = hIsTrading ? '전체매도' : '삭제';
    var accTd = isAll ? '<td style="font-size:11px;color:var(--text-muted)">' + esc(h.accountName || '') + '</td>' : '';
    return '<tr data-id="' + h.id + '">' +
      accTd +
      '<td>' + esc(h.name) + '</td>' +
      '<td class="cd">' + esc(h.code) + '</td>' +
      '<td><input type="number" class="inp-bp" value="' + h.editBuyPrice + '" min="0" style="width:85px" ' +
        'oninput="onHoldingInput(' + h.id + ')" onblur="saveHoldingOnBlur(' + h.id + ')" ' +
        'onkeydown="if(event.key===\'Enter\')this.blur()"></td>' +
      '<td><input type="number" class="inp-qty" value="' + h.editQty + '" min="0" style="width:70px" ' +
        'oninput="onHoldingInput(' + h.id + ')" onblur="saveHoldingOnBlur(' + h.id + ')" ' +
        'onkeydown="if(event.key===\'Enter\')this.blur()"></td>' +
      '<td>' + h.price.toLocaleString(undefined, {maximumFractionDigits: 2}) + '</td>' +
      '<td class="val-cell">' + fmtMoney(holdingValue(h)) + unit(h) + '</td>' +
      '<td class="ret-cell ' + retClass(ret) + '">' + (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%</td>' +
      '<td><button class="btn-del" onclick="sellHolding(' + h.id + ',' + hIsTrading + ')">' + delBtnLabel + '</button></td>' +
      '</tr>';
  }).join('');

  // 신규 추가행: 개별 계좌 모드에서만 표시
  var newRow = '';
  if (!isAll) {
    var tickerList = allTickers.filter(function(t) {
      return isDom ? isDomesticTicker(t.code) : !isDomesticTicker(t.code);
    });
    tickerList.sort(function(a, b) { return a.name.localeCompare(b.name, 'ko', {sensitivity:'base'}); });
    var opts = '<option value="">종목 선택...</option>' +
      tickerList.map(function(t) {
        return '<option value="' + t.id + '">' + esc(t.name) + ' (' + esc(t.code) + ')</option>';
      }).join('');
    newRow = '<tr style="background:rgba(255,255,255,0.04)">' +
      '<td colspan="2">' +
        '<input type="text" id="newTickerSearch" class="new-ticker-search" placeholder="종목 검색..." oninput="filterTickerDropdown()">' +
        '<select id="newTickerSel" style="width:100%" onchange="this.size=1;document.getElementById(\'newTickerSearch\').value=\'\'">' + opts + '</select>' +
      '</td>' +
      '<td><input type="number" id="newBuyPriceInp" placeholder="평단가" min="0" style="width:85px"></td>' +
      '<td><input type="number" id="newQtyInp" placeholder="수량" min="0" style="width:70px" ' +
        'onkeydown="if(event.key===\'Enter\')addHoldingInline()"></td>' +
      '<td colspan="4" style="color:var(--text-muted);font-size:11px;vertical-align:middle">&#8629; Enter로 추가' +
        (!isTrading ? ' <span style="color:#f59e0b;font-size:10px">(투자시작 전 — 예수금 미반영)</span>' : '') +
      '</td>' +
      '</tr>';
  }

  if (!rows && !isAll) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px">' +
      (query ? '검색 결과 없음' : '보유 종목 없음') + '</td></tr>' + newRow;
  } else if (!rows && isAll) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:20px">' +
      (query ? '검색 결과 없음' : '활성화된 계좌에 보유 종목이 없습니다') + '</td></tr>';
  } else {
    tbody.innerHTML = rows + newRow;
  }
}

function onHoldingInput(id) {
  var tr = document.querySelector('tr[data-id="' + id + '"]');
  var h  = holdings.find(function(x) { return x.id === id; });
  if (!h || !tr) return;
  h.editBuyPrice = tr.querySelector('.inp-bp').value;
  h.editQty      = tr.querySelector('.inp-qty').value;
  var ret = holdingReturn(h);
  tr.querySelector('.val-cell').textContent = fmtMoney(holdingValue(h)) + unit(h);
  var retCell = tr.querySelector('.ret-cell');
  retCell.textContent = (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%';
  retCell.className   = 'ret-cell ' + retClass(ret);
}

async function saveHoldingOnBlur(id) {
  var tr = document.querySelector('tr[data-id="' + id + '"]');
  if (!tr) return;
  var bp  = parseFloat(tr.querySelector('.inp-bp').value);
  var qty = parseFloat(tr.querySelector('.inp-qty').value);
  var h   = holdings.find(function(x) { return x.id === id; });
  if (!h) return;
  if (isNaN(bp) || bp < 0) {
    alert('평단가는 0 이상이어야 합니다.');
    tr.querySelector('.inp-bp').value = h.editBuyPrice;
    return;
  }
  if (isNaN(qty) || qty <= 0) {
    alert('수량은 0보다 커야 합니다.');
    tr.querySelector('.inp-qty').value = h.editQty;
    return;
  }
  if (parseFloat(h.buy_price) === bp && parseFloat(h.quantity) === qty) return;
  try {
    await api('PUT', '/api/holdings/' + id, {buy_price: bp, quantity: qty, memo: ''});
    await loadAccountData();
    await loadAccounts();
  } catch (e) { /* api()가 alert 표시 */ }
}

async function addHoldingInline() {
  if (!currentAccountId) { alert('계좌를 먼저 선택하세요'); return; }
  var sel = document.getElementById('newTickerSel');
  if (!sel || !sel.value) { alert('종목을 선택해주세요'); return; }
  var tickerId = parseInt(sel.value);
  var bp  = parseFloat(document.getElementById('newBuyPriceInp').value);
  var qty = parseFloat(document.getElementById('newQtyInp').value);
  if (isNaN(bp) || bp < 0) { alert('평단가는 0 이상이어야 합니다.'); return; }
  if (isNaN(qty) || qty <= 0) { alert('수량은 0보다 커야 합니다.'); return; }
  try {
    await api('POST', '/api/holdings', {account_id: currentAccountId, ticker_id: tickerId, buy_price: bp, quantity: qty, memo: ''});
    await loadAccountData();
    await loadAccounts();
  } catch (e) { /* api()가 alert 표시 */ }
}

/* ── 전체 매도 / 삭제 ── */
// isTrading=true → 전체매도 모달, false → 바로 삭제
function sellHolding(id, isTrading) {
  var h = holdings.find(function(x) { return x.id === id; });
  if (!h) return;

  if (!isTrading) {
    // 투자시작 전: 확인 후 바로 삭제
    if (!confirm('[' + h.name + '] 보유종목을 삭제합니다.\n투자시작 전이므로 예수금은 변동되지 않습니다.')) return;
    api('DELETE', '/api/holdings/' + id, {}).then(function() {
      loadAccountData();
      loadAccounts();
    }).catch(function() {});
    return;
  }

  // 투자시작 후: 전체매도 모달
  sellTargetId = id;
  document.getElementById('sellModalDesc').textContent =
    h.name + ' (' + h.code + ') · 수량 ' + h.editQty + ' · 현재가 ' + h.price.toLocaleString(undefined, {maximumFractionDigits: 2});
  document.getElementById('sellPriceInput').value = h.price > 0 ? h.price : '';
  document.getElementById('sellModal').style.display = 'flex';
}

function closeSellModal() {
  document.getElementById('sellModal').style.display = 'none';
  sellTargetId = null;
}

async function confirmSell() {
  if (!sellTargetId) return;
  var sp = parseFloat(document.getElementById('sellPriceInput').value) || 0;
  try {
    await api('DELETE', '/api/holdings/' + sellTargetId, {sell_price: sp});
    closeSellModal();
    await loadAccountData();
    await loadAccounts();
  } catch (e) { /* alert shown by api() */ }
}

/* ── 국내/해외 탭 ── */
function setHoldingsTab(tab) {
  holdingsTab = tab;
  document.getElementById('htab-dom').classList.toggle('active', tab === 'domestic');
  document.getElementById('htab-ovs').classList.toggle('active', tab === 'overseas');
  renderHoldings();
  renderSold();
}

/* ── 매도 이력 ── */
async function loadSoldPositions() {
  if (currentAccountId === null) { soldPositions = []; renderSold(); return; }
  try {
    soldPositions = await api('GET', '/api/accounts/' + currentAccountId + '/sold');
    renderSold();
  } catch (e) { /* 마이그레이션 전이면 조용히 무시 */ }
}

function renderSold() {
  var panel    = document.getElementById('soldPanel');
  var tbody    = document.getElementById('soldBody');
  var isDom    = (holdingsTab === 'domestic');
  var filtered = (soldPositions || []).filter(function(s) {
    return isDomesticTicker(s.ticker_code) === isDom;
  });
  if (!filtered.length) { panel.style.display = 'none'; return; }
  panel.style.display = 'block';
  tbody.innerHTML = filtered.map(function(s) {
    var u    = s.currency === 'USD' ? '$' : '원';
    var pcls = retClass(s.profit_amount);
    return '<tr>' +
      '<td class="cd">' + esc(s.sell_date) + '</td>' +
      '<td>' + esc(s.ticker_name) + '</td>' +
      '<td class="cd">' + esc(s.ticker_code) + '</td>' +
      '<td>' + s.quantity + '</td>' +
      '<td>' + fmtMoney(s.avg_price) + u + '</td>' +
      '<td>' + fmtMoney(s.sell_price) + u + '</td>' +
      '<td class="' + pcls + '">' + (s.profit_amount >= 0 ? '+' : '') + fmtMoney(s.profit_amount) + u + '</td>' +
      '<td><button class="btn-del" onclick="delSold(' + s.id + ')">삭제</button></td>' +
      '</tr>';
  }).join('');
}

async function delSold(id) {
  if (!confirm('매도 이력을 삭제합니다. 계속?')) return;
  await api('DELETE', '/api/sold/' + id, {});
  await loadSoldPositions();
}

/* ── 차트 탭/기간/간격 ── */
function setChartTab(tab) {
  chartTab = tab;
  ['dom-rate','ovs-rate','dom-trend','ovs-trend','dom-ticker','ovs-ticker'].forEach(function(id) {
    document.getElementById('tab-' + id).classList.toggle('active', tab === id);
  });
  var isRate  = (tab === 'dom-rate'  || tab === 'ovs-rate');
  var isTrend = (tab === 'dom-trend' || tab === 'ovs-trend');
  document.getElementById('periodBtnRow').style.display   = isRate  ? '' : 'none';
  document.getElementById('intervalBtnRow').style.display = isTrend ? '' : 'none';
  renderComboChart();
}

function setPeriod(p) {
  chartPeriod = p;
  ['d7','d30','d90','d365'].forEach(function(id) {
    document.getElementById('pbtn-' + id).classList.toggle('active', p === id);
  });
  renderComboChart();
}

function setChartInterval(iv) {
  chartInterval = iv;
  ['i1','i7','i30'].forEach(function(id) {
    document.getElementById('ibtn-' + id).classList.toggle('active', iv === id);
  });
  renderComboChart();
}

/* ── 차트 데이터 로드 ── */
async function loadChartData() {
  var aidParam = (currentAccountId === null) ? 0 : currentAccountId;
  try {
    chartData = await api('GET', '/api/portfolio/chart_data?account_id=' + aidParam);
    renderSidePeriodReturns();
    renderComboChart();
  } catch (e) { /* 조용히 무시 */ }
}

/* ── 기간 수익률 (국내/해외 분리) ── */
function calcSidePeriodReturn(byDate, days, side) {
  // side: 'dom' | 'ovs'
  // byDate: chartData.by_date (배열, 날짜순 ASC)
  if (!byDate || byDate.length < 2) return null;
  var now  = byDate[byDate.length - 1];
  var past = null;
  var cutTs = new Date(now.date).getTime() - days * 86400000;
  for (var i = byDate.length - 2; i >= 0; i--) {
    if (new Date(byDate[i].date).getTime() <= cutTs) { past = byDate[i]; break; }
  }
  if (!past) past = byDate[0];
  var vKey = side + '_value';
  var cKey = side + '_cost';
  var nowVal  = now[vKey]  || 0;
  var nowCost = now[cKey]  || 0;
  var pstVal  = past[vKey] || 0;
  var pstCost = past[cKey] || 0;
  if (pstCost <= 0 && nowCost <= 0) return null;
  // (현재평가액-과거평가액) / 과거매입금액
  var denom = pstCost > 0 ? pstCost : nowCost;
  return (nowVal - pstVal) / denom * 100;
}

function renderSidePeriodReturns() {
  var periods  = [{days:7,label:'7일'},{days:30,label:'30일'},{days:90,label:'90일'},{days:365,label:'1년'}];
  var byDate   = (chartData && chartData.by_date) || [];
  var sides    = [{id:'periodRetDomRow',side:'dom'},{id:'periodRetOvsRow',side:'ovs'}];
  sides.forEach(function(s) {
    var el = document.getElementById(s.id);
    if (!el) return;
    el.innerHTML = periods.map(function(p) {
      var v   = calcSidePeriodReturn(byDate, p.days, s.side);
      var cls = v == null ? 'st' : retClass(v);
      var txt = v == null ? '-' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
      return '<div class="sum-period-item">' +
        '<div style="font-size:10px;color:var(--text-muted)">' + p.label + '</div>' +
        '<div class="' + cls + '" style="font-size:13px;font-weight:bold">' + txt + '</div>' +
        '</div>';
    }).join('');
  });
}

/* ── 차트 렌더링 ── */
function renderComboChart() {
  var el = document.getElementById('comboChartBox');
  if (!el) return;
  if (comboChart) { try { comboChart.destroy(); } catch (e) {} comboChart = null; }
  el.innerHTML = '';
  if (!chartData) return;

  var AC = (typeof agCharts !== 'undefined') ? agCharts.AgCharts : null;
  if (!AC) {
    el.innerHTML = '<div style="text-align:center;padding:60px;color:#ef4444;font-size:12px">ag-charts-community.js 로드 실패</div>';
    return;
  }

  var bgC     = cssVar('--bg-secondary')   || '#18181b';
  var textC   = cssVar('--text-secondary') || '#a1a1aa';
  var mutedC  = cssVar('--text-muted')     || '#71717a';
  var borderC = cssVar('--border-color')   || '#27272a';

  var chartTheme = {
    overrides: {
      common: {
        background: { fill: bgC },
        axes: {
          number:   { label: { color: textC }, title: { color: mutedC },
                      gridLine: { style: [{ stroke: borderC, lineDash: [3,3] }] } },
          category: { label: { color: textC } }
        }
      }
    }
  };

  /* ── 추이 탭 ── */
  if (chartTab === 'dom-trend' || chartTab === 'ovs-trend') {
    var isDom1 = (chartTab === 'dom-trend');
    var raw1   = chartData.by_date || [];
    if (!raw1.length) {
      el.innerHTML = '<div style="text-align:center;padding:80px;color:var(--text-muted);font-size:12px">이력 없음 — 크롤러가 1시간마다 스냅샷 저장</div>';
      return;
    }
    var step1    = {i1:1, i7:7, i30:30}[chartInterval] || 1;
    var sampled1 = [];
    for (var i1 = 0; i1 < raw1.length; i1++) {
      if (i1 % step1 === 0 || i1 === raw1.length - 1) sampled1.push(raw1[i1]);
    }
    var data1 = sampled1.map(function(d) {
      var cost1   = isDom1 ? d.dom_cost  : d.ovs_cost;
      var value1  = isDom1 ? d.dom_value : d.ovs_value;
      var rate1   = cost1 > 0 ? (value1 - cost1) / cost1 * 100 : 0;
      var profit1 = value1 - cost1;
      var ps1 = isDom1
        ? (profit1 >= 0 ? '+' : '') + fmtMoney(Math.round(profit1)) + '원'
        : (profit1 >= 0 ? '+$' : '-$') + Math.abs(profit1).toFixed(0);
      return {date: d.date.slice(0,10), rate: Math.round(rate1*100)/100, profitStr: ps1};
    });
    try {
      comboChart = AC.create({
        theme: chartTheme, container: el, height: 330, data: data1,
        series: [{
          type: 'line', xKey: 'date', yKey: 'rate',
          yName: (isDom1 ? '국내' : '해외') + ' 수익률(%)',
          stroke: '#10b981', strokeWidth: 2,
          marker: {enabled: true, size: 4, fill:'#10b981', strokeWidth:0},
          tooltip: {renderer: function(params) {
            var d = params.datum || {};
            var r = (d.rate||0); var rs = (r>=0?'+':'') + r.toFixed(2) + '%';
            return '<div style="padding:5px 10px;min-width:130px"><b style="font-size:11px">' + d.date + '</b>' +
              '<br><span style="font-size:13px">' + rs + '</span>' +
              (d.profitStr ? '<br><span style="font-size:11px;opacity:0.75">(' + d.profitStr + ')</span>' : '') + '</div>';
          }}
        }],
        axes: [
          {type:'category', position:'bottom', label:{color:textC, fontSize:10, rotation: data1.length > 15 ? -45 : 0}},
          {type:'number',   position:'left',
           title:{text:'수익률 (%)', color:mutedC, fontSize:10},
           label:{formatter:function(p){return p.value.toFixed(1)+'%';}, color:textC, fontSize:10},
           gridLine:{style:[{stroke:borderC}]}}
        ],
        legend: {enabled: false}
      });
    } catch(e) { el.innerHTML = '<div style="padding:20px;color:#ef4444;font-size:11px">차트 오류: ' + e.message + '</div>'; }

  /* ── 수익률 탭 ── */
  } else if (chartTab === 'dom-rate' || chartTab === 'ovs-rate') {
    var isDom2    = (chartTab === 'dom-rate');
    var raw2      = chartData.by_date || [];
    var pdays     = {d7:7, d30:30, d90:90, d365:365}[chartPeriod] || 30;
    var cutoff2   = new Date(); cutoff2.setDate(cutoff2.getDate() - pdays);
    var filtered2 = raw2.filter(function(d) { return new Date(d.date.slice(0,10)) >= cutoff2; });
    if (!filtered2.length) {
      el.innerHTML = '<div style="text-align:center;padding:80px;color:var(--text-muted);font-size:12px">이력 없음 — 크롤러가 1시간마다 스냅샷 저장</div>';
      return;
    }
    var data2 = filtered2.map(function(d) {
      var cost2   = isDom2 ? d.dom_cost  : d.ovs_cost;
      var value2  = isDom2 ? d.dom_value : d.ovs_value;
      var rate2   = cost2 > 0 ? (value2 - cost2) / cost2 * 100 : 0;
      var profit2 = value2 - cost2;
      var ps2 = isDom2
        ? (profit2 >= 0 ? '+' : '') + fmtMoney(Math.round(profit2)) + '원'
        : (profit2 >= 0 ? '+$' : '-$') + Math.abs(profit2).toFixed(0);
      return {date: d.date.slice(0,10), rate: Math.round(rate2*100)/100, profitStr: ps2};
    }).valueOf();
    try {
      comboChart = AC.create({
        theme: chartTheme, container: el, height: 330, data: data2,
        series: [{
          type: 'line', xKey: 'date', yKey: 'rate',
          yName: (isDom2 ? '국내' : '해외') + ' 수익률(%)',
          stroke: '#3b82f6', strokeWidth: 2,
          marker: {enabled: data2.length <= 60, size: 4, fill:'#3b82f6', strokeWidth:0},
          tooltip: {renderer: function(params) {
            var d = params.datum || {};
            var r = (d.rate||0); var rs = (r>=0?'+':'') + r.toFixed(2) + '%';
            return '<div style="padding:5px 10px;min-width:130px"><b style="font-size:11px">' + d.date + '</b>' +
              '<br><span style="font-size:13px">' + rs + '</span>' +
              (d.profitStr ? '<br><span style="font-size:11px;opacity:0.75">(' + d.profitStr + ')</span>' : '') + '</div>';
          }}
        }],
        axes: [
          {type:'category', position:'bottom', label:{color:textC, fontSize:10, rotation: data2.length > 20 ? -45 : 0}},
          {type:'number',   position:'left',
           title:{text:'수익률 (%)', color:mutedC, fontSize:10},
           label:{formatter:function(p){return p.value.toFixed(1)+'%';}, color:textC, fontSize:10},
           gridLine:{style:[{stroke:borderC}]}}
        ],
        legend: {enabled: false}
      });
    } catch(e) { el.innerHTML = '<div style="padding:20px;color:#ef4444;font-size:11px">차트 오류: ' + e.message + '</div>'; }

  /* ── 종목 탭 ── */
  } else {
    var isDom3 = (chartTab === 'dom-ticker');
    var raw3   = (chartData.by_ticker || []).filter(function(d) { return d.domestic === isDom3; });
    if (!raw3.length) {
      el.innerHTML = '<div style="text-align:center;padding:80px;color:var(--text-muted);font-size:12px">보유 종목 없음</div>';
      return;
    }
    raw3.sort(function(a, b) { return b.rate - a.rate; });
    var data3 = raw3.map(function(d) {
      var profit3   = (d.value||0) - (d.cost||0);
      var u3        = isDom3 ? '원' : '$';
      var shortName = d.ticker.length > 10 ? d.ticker.slice(0, 10) + '…' : d.ticker;
      return {
        lbl: shortName, fullName: d.ticker,
        rate: Math.round(d.rate * 100) / 100,
        profitStr: (profit3 >= 0 ? '+' : '-') + fmtMoney(Math.abs(Math.round(profit3))) + u3
      };
    });
    try {
      comboChart = AC.create({
        theme: chartTheme, container: el, height: 420, data: data3,
        padding: {top: 20, right: 20, bottom: 90, left: 20},
        series: [{
          type: 'bar', xKey: 'lbl', yKey: 'rate', yName: '수익률(%)',
          strokeWidth: 0,
          itemStyler: function(params) { return {fill: (params.yValue >= 0) ? '#ef4444' : '#3b82f6'}; },
          tooltip: {renderer: function(params) {
            var d = params.datum || {};
            var r = (d.rate||0); var rs = (r>=0?'+':'') + r.toFixed(2) + '%';
            return '<div style="padding:5px 10px;min-width:120px"><b style="font-size:11px">' + (d.fullName||d.lbl) + '</b>' +
              '<br><span style="font-size:13px">' + rs + '</span>' +
              (d.profitStr ? '<br><span style="font-size:11px;opacity:0.75">(' + d.profitStr + ')</span>' : '') + '</div>';
          }}
        }],
        axes: [
          {type:'category', position:'bottom',
           label:{rotation:-45, color:textC, fontSize:9, avoidCollisions: false}},
          {type:'number',   position:'left',
           title:{text:'수익률 (%)', color:mutedC, fontSize:10},
           label:{formatter:function(p){return p.value.toFixed(1)+'%';}, color:textC, fontSize:10},
           gridLine:{style:[{stroke:borderC}]}}
        ],
        legend: {enabled: false}
      });
    } catch(e) { el.innerHTML = '<div style="padding:20px;color:#ef4444;font-size:11px">차트 오류: ' + e.message + '</div>'; }
  }
}

/* ── 초기화 ── */
window.onload = async function() {
  setTheme(localStorage.getItem('ifpf_theme') || 'warmwhite');
  allTickers = await api('GET', '/api/tickers_all');
  await loadAccounts();
};


/* ── 실시간 시세 (SSE) ───────────────────────────────────────────────
 * live-quotes.js 가 /api/live/events(SSE)를 열어 바뀐 시세만 'market-live-batch' 로 보내 준다.
 * 보유종목의 현재가·평가금액·수익률과, 계좌 요약(국내/해외 평가금액)을 화면을 다시 그리지 않고 그 자리에서 고친다.
 * 입력 중인 평단가·수량 칸은 건드리지 않는다. */
(function () {
  var style = document.createElement('style');
  style.textContent = '.px-up{animation:pxup 1.2s ease-out}.px-down{animation:pxdown 1.2s ease-out}' +
    '@keyframes pxup{0%{background:rgba(239,68,68,.35)}100%{background:transparent}}@keyframes pxdown{0%{background:rgba(59,130,246,.35)}100%{background:transparent}}';
  document.head.appendChild(style);
  var dirty = {}, timer = 0;

  function marketOf(h) { return isDomesticTicker(h.code) ? 'KR' : 'US'; }

  function accountOf(h) {
    var id = h.accountId || currentAccountId;
    return accountsOverview.find(function (a) { return a.id === id; });
  }

  function applyQuote(q) {
    if (!q || !(q.price > 0)) return false;
    var changed = false;
    holdings.forEach(function (h) {
      if (String(h.code).toUpperCase() !== q.symbol || marketOf(h) !== q.market) return;
      if (h.price === q.price && h.change_rate === q.change_rate) return;
      var acc = accountOf(h), qty = parseFloat(h.quantity) || 0;
      if (acc && qty) { // 계좌 요약의 평가금액을 가격 변화분만큼 고친다
        var key = h.domestic ? 'domestic_value' : 'overseas_value';
        acc[key] = (acc[key] || 0) + (q.price - (h.price || 0)) * qty;
      }
      h._dir = q.price > (h.price || 0) ? 'px-up' : q.price < (h.price || 0) ? 'px-down' : '';
      h.price = q.price;
      h.change_rate = q.change_rate;
      dirty[h.id] = true;
      changed = true;
    });
    return changed;
  }

  function patch() {
    timer = 0;
    var ids = Object.keys(dirty);
    dirty = {};
    var body = document.getElementById('holdingsBody');
    if (body) {
      ids.forEach(function (id) {
        var h = holdings.find(function (x) { return String(x.id) === id; });
        var tr = body.querySelector('tr[data-id="' + id + '"]');
        if (!h || !tr) return;
        var val = tr.querySelector('.val-cell'), ret = tr.querySelector('.ret-cell');
        var px = val && val.previousElementSibling;
        if (px) {
          px.textContent = h.price.toLocaleString(undefined, {maximumFractionDigits: 2});
          if (h._dir) { px.classList.remove('px-up', 'px-down'); void px.offsetWidth; px.classList.add(h._dir); }
        }
        if (val) val.textContent = fmtMoney(holdingValue(h)) + unit(h);
        if (ret) {
          var r = holdingReturn(h);
          ret.className = 'ret-cell ' + retClass(r);
          ret.textContent = (r >= 0 ? '+' : '') + r.toFixed(2) + '%';
        }
      });
    }
    try {
      if (currentAccountId === null) renderSummary(buildAllSummary(), true);
      else { var acc = accountsOverview.find(function (a) { return a.id === currentAccountId; }); if (acc) renderSummary(acc, false); }
    } catch (e) { /* 요약 영역이 아직 없으면 다음 시세에서 다시 시도 */ }
  }

  function schedule() { if (!timer) timer = setTimeout(patch, 400); }

  window.addEventListener('market-live-batch', function (ev) {
    var any = false;
    (ev.detail || []).forEach(function (q) { if (applyQuote(q)) any = true; });
    if (any) schedule();
  });
  // 화면을 연 직후에는 스트림이 보낸 전체 시세(snapshot)로 한 번 맞춘다
  window.addEventListener('market-live-snapshot', function () {
    var any = false;
    if (window.MarketLive && window.MarketLive.latest) window.MarketLive.latest.forEach(function (q) { if (applyQuote(q)) any = true; });
    if (any) schedule();
  });
})();
