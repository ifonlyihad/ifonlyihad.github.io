window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
if (window.I18N) I18N.load(["onb"]);
/* 2026-11-22 최초 접속 사용자 초기 셋업 (비로그인 Local 모드 전용).
   관리자가 만든 템플릿(/api/v1/public/onboarding-template)을 이 브라우저에 한 번 채운다.
   - 로컬 모드(window.IFOnlyILocalAPI)에서만 동작한다. 로그인 상태에서는 아무것도 하지 않는다.
   - 포트폴리오가 하나도 없을 때만 채우고, 채운 뒤 표시(ifo_onboard_v1_done)를 남겨 다시 채우지 않는다.
   - 실패하면 표시를 남기지 않아 다음 접속 때 다시 시도한다(이미 일부 채워졌으면 그 때는 건너뛴다). */
(function () {
  'use strict';
  if (window.__ifoOnboard) return;
  window.__ifoOnboard = 1;
  var FLAG = 'ifo_onboard_v1_done', PROFILE_KEY = 'ifonlyi.profile.v1';
  // 처음 방문자에게 채우는 포트폴리오 수(템플릿 앞에서부터). 시험 중에는 8 = 앞 4개 + 샘플 4개. 정식 런칭 때 4 로 바꾼다.
  var ONBOARD_LIMIT = 8;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* 저장 불가 */ } }
  // 공개 템플릿은 로컬 API 가 가로채지 않도록 XHR 로 읽는다(홈 화면과 같은 방식).
  function getPublic(url) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.setRequestHeader('Accept', 'application/json');
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(e); } }
        else { reject(new Error('HTTP ' + x.status)); }
      };
      x.onerror = function () { reject(new Error('network')); };
      x.send(null);
    });
  }
  // 로컬 API 로 보내는 요청(IndexedDB 에 쓴다).
  function call(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) { throw new Error(method + ' ' + url + ' HTTP ' + r.status); }
      return r.json().catch(function () { return {}; });
    });
  }
  function seq(items, fn) {
    return items.reduce(function (p, it, i) { return p.then(function () { return fn(it, i); }); }, Promise.resolve());
  }
  function resolveTicker(code) {
    return call('GET', '/api/pf_assets/search?q=' + encodeURIComponent(code)).then(function (rows) {
      if (!Array.isArray(rows)) { return 0; }
      var hit = rows.filter(function (r) { return String(r.code).toUpperCase() === String(code).toUpperCase(); })[0] || rows[0];
      return hit ? Number(hit.id) : 0;
    });
  }

  function applyTemplate(t, skipProfile) {
    var prof = t.profile || {};
    var hasProfile = Object.keys(prof).some(function (k) { var v = prof[k]; return Array.isArray(v) ? v.length > 0 : !!v; });
    var cur = lsGet(PROFILE_KEY);
    if (!skipProfile && hasProfile && !cur) {
      lsSet(PROFILE_KEY, JSON.stringify({
        age: prof.age || '', status: prof.status || '', health: prof.health || '', assets: prof.assets || [],
        wealth: prof.wealth || '', expense: prof.expense || '', income: prof.income || '', property: prof.property || ''
      }));
    }
    return seq(t.portfolios || [], function (p) {
      return call('POST', '/api/portfolios', { name: p.name, kind: p.kind }).then(function (made) {
        var pid = Number(made.id);
        return seq(p.accounts || [], function (a, ai) {
          return call('POST', '/api/portfolios/' + pid + '/accounts', { name: a.name, account_type: a.account_type }).then(function (ac) {
            var aid = Number(ac.id);
            // 간단(simple) 포트폴리오는 예산을 첫 계좌의 투자금액으로 쓴다.
            var cash = (p.kind === 'simple' && ai === 0 && p.budget_krw > 0) ? p.budget_krw : (a.cash_krw || 0);
            return call('PUT', '/api/accounts/' + aid + '/cash', { cash_krw: cash, cash_usd: 0 }).then(function () {
              return seq(a.holdings || [], function (h) {
                return resolveTicker(h.kind).then(function (tid) {
                  if (!tid) { return; } // 자산 종류를 찾지 못하면 그 자산만 건너뛴다
                  var v = Number(h.value) || 0, buy = h.buy == null ? v : Number(h.buy);
                  // 자산 종류 한 행(시세 1)을 가리키고, 수량=평가금액, 평균 매입가=매입금액÷평가금액, 이름·받는 돈은 memo
                  return call('POST', '/api/holdings', { account_id: aid, ticker_id: tid, quantity: v, buy_price: v > 0 ? buy / v : 0, memo: JSON.stringify({ name: h.name || '', income: Number(h.income) || 0 }) });
                });
              }).then(function () {
                // 1년 받는 돈이 있는 자산은 최근 12개월 동안 받은 것으로 분배금 내역을 남긴다(월별 분배금 그래프용)
                return seq(dividendRows(a.holdings || []), function (r) { return call('POST', '/api/accounts/' + aid + '/dividends', r); });
              }).then(function () {
                // 원금 = 매입금액 + 현금(해외 자산은 달러). '원금·입출금' 단계가 채워진 것으로 보이게 한다.
                var dom = 0, ovs = 0; (a.holdings || []).forEach(function (h) { var b = h.buy == null ? Number(h.value) || 0 : Number(h.buy) || 0; if (/^US_/.test(h.kind || '')) ovs += b; else dom += b; });
                return call('PUT', '/api/accounts/' + aid, { name: a.name, sort_order: ai, active: 1, principal_krw: Math.round(dom + (Number(cash) || 0)), principal_usd: Math.round(ovs * 100) / 100 });
              });
            });
          });
        }).then(function () {
          if (p.is_real) { return call('PUT', '/api/portfolios/' + pid, { is_real: 1 }); }
        });
      });
    });
  }

  // 자산 종류별 분배금 지급 달(국내주식 연 2회, 파생투자 ETF 매월, 나머지 분기). 1년 받는 돈을 지급 횟수로 나눠 지난 12개월 중 오늘까지 지난 달에 기록한다.
  var PAY_MONTHS = { KR_STOCK: [4, 10], KR_DERIV_ETF: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], KR_FOREIGN_ETF: [2, 5, 8, 11] };
  function dividendRows(holdings) {
    var out = [], now = new Date(), pad = function (x) { return (x < 10 ? '0' : '') + x; };
    holdings.forEach(function (h) {
      var inc = Number(h.income) || 0; if (!(inc > 0)) return;
      var ms = PAY_MONTHS[h.kind] || [3, 6, 9, 12], usd = /^US_/.test(h.kind || '');
      for (var i = 11; i >= 0; i--) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1), mm = d.getMonth() + 1;
        if (d > now || ms.indexOf(mm) < 0) continue;
        out.push({ date: d.getFullYear() + '-' + pad(mm) + '-01', amount: Math.round(inc / ms.length * 100) / 100, currency: usd ? 'USD' : 'KRW', code: h.kind || '', name: h.name || '' });
      }
    });
    return out;
  }

  // 관리자 화면이 같은 적용 함수를 쓸 수 있게 공개한다(초기 셋업 탭에서 템플릿을 포트폴리오 화면에 넣을 때)
  window.ifoOnboardApply = function (t, skipProfile) { return applyTemplate(t, !!skipProfile); };

  var KEY_APPLIED = 'ifo_onboard_applied_v2';
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // 이 브라우저의 포트폴리오 이름 목록
  function localNames() {
    return call('GET', '/api/portfolios').then(function (list) {
      return ((list && list.portfolios) || []).map(function (p) { return p.name; });
    });
  }
  // 이 브라우저의 포트폴리오·계좌·종목을 모두 지운다(교체할 때만 쓴다)
  function clearLocal() {
    return call('GET', '/api/portfolios').then(function (list) {
      var pfs = (list && list.portfolios) || [];
      return seq(pfs, function (p) {
        return call('GET', '/api/portfolios/' + p.id + '/accounts').then(function (accs) {
          return seq(Array.isArray(accs) ? accs : [], function (a) { return call('DELETE', '/api/accounts/' + a.id); });
        }).then(function () { return call('DELETE', '/api/portfolios/' + p.id); });
      });
    }).then(function () {
      return call('GET', '/api/portfolio_accounts/unassigned').then(function (un) {
        return seq(Array.isArray(un) ? un : [], function (a) { return call('DELETE', '/api/accounts/' + a.id); });
      });
    });
  }
  function btnStyle(primary) {
    return 'padding:8px 14px;border-radius:14px;border:1px solid #e6dac4;cursor:pointer;font-weight:650;' +
      (primary ? 'background:#52657b;color:#fff' : 'background:#faf6ee;color:#52657b');
  }
  // 새 버전이 나왔을 때 알리는 팝업. 추가·교체 중 하나를 고른 뒤에만 바뀐다.
  function showPopup(t, key, names) {
    var ov = document.createElement('div');
    ov.id = 'ifoOnbPop';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(31,36,48,.45);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px';
    var box = document.createElement('div');
    box.style.cssText = 'background:#fffdf8;color:#1f2430;border:1px solid #e6dac4;border-radius:14px;max-width:480px;width:100%;padding:20px 22px;font:14px/1.6 system-ui,-apple-system,"Malgun Gothic",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.2)';
    box.innerHTML =
      ('<div style="font-size:17px;font-weight:700;margin-bottom:8px">' + __T('onb.k001', '새 초기 셋업 버전이 나왔습니다') + '</div>') +
      '<div style="margin-bottom:12px">"' + esc(t.name || '') + (__T('onb.k002', '" 버전의 포트폴리오를 받을 수 있습니다. 어떻게 할까요?') + '</div>') +
      ('<ul style="margin:0 0 14px 18px;padding:0"><li><b>' + __T('onb.k003', '추가') + '</b>' + __T('onb.k004', ': 이름이 같지 않은 새 포트폴리오만 추가합니다. 지금 있는 포트폴리오는 그대로 둡니다.') + '</li>') +
      ('<li><b>' + __T('onb.k005', '교체') + '</b>' + __T('onb.k006', ': 지금 포트폴리오·계좌·종목을 모두 지우고 새 버전으로 바꿉니다.') + '</li></ul>') +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">' +
      '<button type="button" data-a="later" style="' + btnStyle(false) + ('">' + __T('onb.k007', '나중에') + '</button>') +
      '<button type="button" data-a="replace" style="' + btnStyle(false) + ('">' + __T('onb.k005', '교체') + '</button>') +
      '<button type="button" data-a="add" style="' + btnStyle(true) + ('">' + __T('onb.k003', '추가') + '</button></div>');
    ov.appendChild(box);
    document.body.appendChild(ov);
    function close() { ov.remove(); }
    function done() { lsSet(KEY_APPLIED, key); location.reload(); }
    box.addEventListener('click', function (e) {
      var act = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
      if (!act) return;
      if (act === 'later') { close(); return; } // 기록하지 않는다: 다음 접속 때 다시 묻는다
      if (act === 'add') {
        var subset = (t.portfolios || []).filter(function (p) { return names.indexOf(p.name) < 0; });
        if (!subset.length) { lsSet(KEY_APPLIED, key); close(); window.alert((__T('onb.k008', '추가할 새 포트폴리오가 없습니다.'))); return; }
        applyTemplate({ profile: t.profile, portfolios: subset }, false).then(done).catch(function (err) { close(); window.alert((__T('onb.k009', '추가하지 못했습니다:') + ' ') + (err && err.message ? err.message : err)); });
        return;
      }
      if (act === 'replace') {
        if (!window.confirm((__T('onb.k010', '지금 포트폴리오·계좌·종목이 모두 지워집니다. 되돌릴 수 없습니다. 계속할까요?')))) return;
        clearLocal().then(function () { return applyTemplate(t, false); }).then(done).catch(function (err) { close(); window.alert((__T('onb.k011', '교체하지 못했습니다:') + ' ') + (err && err.message ? err.message : err)); });
      }
    });
  }

  function run() {
    if (!window.IFOnlyILocalAPI) { return; }           // 로그인 상태(서버 데이터)에서는 하지 않는다
    getPublic('/api/v1/public/onboarding-template').then(function (t) {
      if (!t || !t.enabled) { return; }                  // 꺼져 있으면 아무것도 하지 않는다
      t.portfolios = (t.portfolios || []).slice(0, ONBOARD_LIMIT);
      var key = String(t.id || '') + '|' + String(t.rev || '') + '|' + ONBOARD_LIMIT;
      var applied = lsGet(KEY_APPLIED);
      if (applied === key) { return; }                   // 이미 이 버전을 받았거나 알렸다
      return localNames().then(function (names) {
        if (names.length === 0) {                        // 빈 브라우저: 바로 채운다
          return applyTemplate(t, false).then(function () { lsSet(KEY_APPLIED, key); location.reload(); });
        }
        if (applied === null && lsGet(FLAG) === '1') {   // 예전 방식으로 이미 받은 사람: 기록만 남기고 알리지 않는다
          lsSet(KEY_APPLIED, key); return;
        }
        // 팝업은 띄우지 않는다. 이 브라우저에 샘플 포트폴리오만 있으면 새 버전으로 바꾸고, 직접 넣은 데이터가 있으면 건드리지 않는다.
        var tplNames = (t.portfolios || []).map(function (p) { return p.name; });
        var onlySample = names.every(function (n) { return tplNames.indexOf(n) >= 0; });
        if (!onlySample) { lsSet(KEY_APPLIED, key); return; }
        return clearLocal().then(function () { return applyTemplate(t, false); }).then(function () { lsSet(KEY_APPLIED, key); location.reload(); });
      });
    }).catch(function (e) { /* 실패하면 다음 접속 때 다시 시도 */ if (window.console) { console.warn((__T('onb.k012', '[초기 셋업]')), e && e.message ? e.message : e); } });
  }
  // local_api.js 는 이 스크립트보다 뒤에 로드될 수 있으므로, 페이지가 다 열린 뒤에 로컬 모드 여부를 확인한다.
  function start() { setTimeout(run, 0); }
  if (document.readyState === 'complete') { start(); } else { window.addEventListener('load', start); }
})();
