/* 정적 호스팅용: 서버 공개 API 를 같은 폴더의 data/*.json 으로 대신 답한다. 모르는 주소는 그대로 둔다(브라우저 안 저장소가 처리). */
(function () {
  'use strict';
  var s = document.currentScript.src, B = s.slice(0, s.lastIndexOf('/') + 1), KNOWN = ["account-types","house-pension","onboarding-template","fx_usd_krw","broker_fees","taxcalc-templates","pf_templates","sync-assets","sync-distributions","sync-fx","sync-etf_cost","sync-etf_holdings","sync-broker_fees","sync-house_pension","sync-retirement","sync-rules","sync-templates","taxcalc-rules-2026","taxcalc-rules-2027","taxcalc-rules-2028","assets","assets-dashboard","asset_bars","asset_distributions","etf_fees","auth-me"];
  function file(u) {
    var x; try { x = new URL(u, location.href); } catch (e) { return null; }
    if (x.origin !== location.origin || x.pathname.indexOf('/api/v1/') !== 0) return null;
    var n = x.pathname.slice(8).replace(/^public\//, '').replace(/\//g, '-');
    if (n === 'taxcalc-rules') n += '-' + (x.searchParams.get('year') || '');
    return KNOWN.indexOf(n) >= 0 ? B + 'data/' + n + '.json' : null;
  }
  window.__ifoPath = function () { var p = location.pathname.replace(/\/+$/, ''), m = p.match(/([^\/]+)\.html$/); return m ? (m[1] === 'index' ? '/' : m[1] + '.html') : (p || '/'); };
  var rf = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var m = ((o && o.method) || (u && u.method) || 'GET').toUpperCase();
    var url = typeof u === 'string' ? u : (u && u.url);
    if (/\/api\/v1\/auth\/me$/.test(String(url).split('?')[0])) return Promise.resolve(new Response('{"error":"not logged in"}', { status: 401, headers: { 'Content-Type': 'application/json' } }));
    if (m === 'GET') { var f = file(url); if (f) return rf(f, o); }
    return rf(u, o);
  };
  var xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { var a = [].slice.call(arguments); if (String(m).toUpperCase() === 'GET') { var f = file(u); if (f) a[1] = f; } return xo.apply(this, a); };
})();
