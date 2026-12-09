/* 오늘의 요약(/): 시안(h4) 마크업의 값을 v3data.js 로 읽은 실제 데이터로 채운다. 없으면 –/안내(가짜 값 없음). 모든 세금·건보료는 추정치. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, won = V.won, n = V.n, T = function (k, p) { return window.I18N ? I18N.t('home.' + k, p) : k; };
  var UP = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline><polyline points="16 7 22 7 22 13"></polyline></svg>';
  var DOWN = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 17 13.5 8.5 8.5 13.5 2 7"></polyline><polyline points="16 17 22 17 22 11"></polyline></svg>';
  var SIGN = function (v) { return (v >= 0 ? '+' : '-') + won(Math.abs(v)); };
  var man1 = function (v) { return window.I18N ? I18N.fmt.manDec(v) : (Math.round(Math.abs(v) / 1000) / 10).toLocaleString('ko-KR') + '만원'; };
  function set(id, t) { var e = $(id); if (e) e.textContent = t; }
  function tone(id, cls) { var e = $(id); if (!e) return; e.classList.remove('text-good', 'text-bad', 'text-quiet'); e.classList.add(cls); }
  function ym(d) { return String(d || '').slice(0, 7); }
  function prevYm(y) { var p = y.split('-').map(Number), m = p[1] - 1, yy = p[0]; if (m < 1) { m = 12; yy--; } return yy + '-' + (m < 10 ? '0' + m : m); }
  function isSample() { var b = document.getElementById('ifoSampleBar'); return !!b && /샘플입니다|This is a sample|サンプルです/.test(b.textContent); }
  function badge() { set('h4Badge', T(isSample() ? 'badge_sample' : 'badge_mine')); set('h4Foot', T(isSample() ? 'foot_sample' : 'foot_est')); }
  function date() { var d = new Date(), w = T('wd' + d.getDay()), p = function (x) { return (x < 10 ? '0' : '') + x; }, L = window.I18N ? I18N.locale : 'ko-KR'; set('h4Date', T('asof_line', { date: d.toLocaleDateString(L, { year: 'numeric', month: 'long', day: 'numeric' }), wd: w, time: p(d.getHours()) + ':' + p(d.getMinutes()) })); }

  function empty(msg) {
    set('h4Total', '–'); set('h4TotalSub', msg); $('h4RetBadge').hidden = true; $('h4SparkSvg').style.display = 'none'; set('h4SparkLbl', '');
    ['h4Div', 'h4Tax', 'h4Fin', 'h4Fee'].forEach(function (i) { set(i, '–'); }); ['h4DivSub', 'h4TaxSub', 'h4FinSub', 'h4FeeSub'].forEach(function (i) { set(i, ''); });
    set('h4Check', msg); set('h4L1t', msg); set('h4L1d', T('fill_valuation')); set('h4L2t', T('div_after_input')); set('h4L2d', ''); set('h4L3t', T('tax_after_input')); set('h4L3d', '');
    set('h4Lv', T('lv_n', { n: 0 })); set('h4LvSub', T('lv_fill'));
  }

  function spark() {
    return V.J('/api/portfolios/chart_data?days=365').then(function (d) {
      var s = (d && d.series || []).filter(function (x) { return x.name === '실제투자'; })[0] || (d && d.series || [])[0];
      var p = ((s && s.points) || []).filter(function (x) { return x.total_value != null && n(x.total_value) > 0; });
      var cut = new Date(); cut.setMonth(cut.getMonth() - 6); var cs = cut.toISOString().slice(0, 10);
      p = p.filter(function (x) { return x.date >= cs; });
      if (p.length < 2) { $('h4SparkSvg').style.display = 'none'; set('h4SparkLbl', ''); return; }
      var pts = []; for (var i = 0; i < 6; i++) pts.push(n(p[Math.round(i * (p.length - 1) / 5)].total_value));
      var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), W = 148, xs = pts.map(function (v, i) { return 3 + i * (W - 6) / 5; }), ys = pts.map(function (v) { return mx === mn ? 20 : 5 + (mx - v) / (mx - mn) * 30; });
      $('h4Spark').innerHTML = '<line x1="0" y1="35" x2="148" y2="35" stroke="var(--line)" stroke-dasharray="2 4"></line><path d="' + xs.map(function (x, i) { return (i ? 'L' : 'M') + x.toFixed(1) + ',' + ys[i].toFixed(1); }).join(' ') + '" fill="none" stroke="var(--forest)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="' + xs[5].toFixed(1) + '" cy="' + ys[5].toFixed(1) + '" r="2.4" fill="var(--forest)" stroke="var(--surface)" stroke-width="1.5"></circle>';
    }).catch(function () { $('h4SparkSvg').style.display = 'none'; });
  }

  function fees(d, total) {
    return V.J('/api/portfolios/' + d.real.id + '/holdings').then(function (hs) {
      var by = {}; (hs || []).forEach(function (h) { var v = n(h.current_price) * n(h.quantity) * (String(h.currency).toUpperCase() === 'USD' ? d.fx : 1); by[h.asset_id] = (by[h.asset_id] || 0) + v; });
      var ids = Object.keys(by); if (!ids.length) { set('h4Fee', '–'); set('h4FeeSub', T('no_holdings')); return; }
      return V.J('/api/v1/public/etf_fees?asset_ids=' + ids.join(',')).then(function (f) {
        var ann = 0, known = 0; (f || []).forEach(function (x) { if (by[x.asset_id] != null) { ann += by[x.asset_id] * n(x.fee_pct) / 100; known += by[x.asset_id]; } });
        if (!known) { set('h4Fee', '–'); set('h4FeeSub', T('no_fee')); return; }
        set('h4Fee', won(ann / 12)); set('h4FeeSub', T('fee_sub', { a: won(ann), p: (ann / total * 100).toFixed(3) }));
      });
    }).catch(function () { set('h4Fee', '–'); set('h4FeeSub', T('load_fail')); });
  }

  function steps(d) {
    var A = d.accounts, H = d.holdings;
    return Promise.all(A.map(function (a) { return Promise.all([V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }), V.J('/api/accounts/' + a.id + '/sold').catch(function () { return []; })]); })).then(function (rs) {
      var divs = rs.reduce(function (s, r) { return s + (r[0] || []).length; }, 0), sold = rs.reduce(function (s, r) { return s + (r[1] || []).length; }, 0);
      var ok = [A.some(function (a) { return a.total > 0; }), A.some(function (a) { return a.principal > 0; }), divs > 0, H.length > 0, H.some(function (h) { return h.buy > 0; }) || sold > 0];
      var done = ok.filter(Boolean).length;
      set('h4Lv', T('lv_n', { n: done })); set('h4LvSub', T(done === 5 ? 'lv_all' : 'lv_fill'));
      document.querySelectorAll('[data-lv]').forEach(function (e) { var i = Number(e.dataset.lv) - 1; e.parentNode.style.opacity = ok[i] ? '1' : '.45'; e.parentNode.title = T(ok[i] ? 'lv_in' : 'lv_out'); });
    });
  }

  function run() {
    date(); badge(); setTimeout(badge, 1500); setTimeout(badge, 4000);
    V.load().then(function (d) {
      if (!d.real) return empty(T('no_portfolio'));
      var A = d.accounts, total = A.reduce(function (s, a) { return s + a.total; }, 0), needFx = A.some(function (a) { return a.needFx; });
      if (!(total > 0)) return empty(T('no_amount'));
      set('h4Total', needFx ? T('excl_overseas', { v: won(total) }) : won(total));
      var val = A.reduce(function (s, a) { return s + a.val; }, 0), cost = A.reduce(function (s, a) { return s + a.cost; }, 0), ret = (!needFx && cost > 0) ? (val - cost) / cost * 100 : null;
      var rb = $('h4RetBadge');
      if (ret == null) { rb.hidden = true; set('h4TotalSub', needFx ? T('no_fx') : T('acct_cnt', { a: A.length, h: d.holdings.length })); }
      else {
        rb.hidden = false; var up = ret >= 0; rb.classList.toggle('bg-sageSoft', up); rb.classList.toggle('text-good', up); rb.classList.toggle('bg-claySoft', !up); rb.classList.toggle('text-bad', !up);
        $('h4RetIcon').innerHTML = up ? UP : DOWN; set('h4RetTxt', V.pct(ret));
        set('h4TotalSub', T('hold_vs_cost', { v: won(val), d: SIGN(val - cost) }));
      }
      var ovs = A.reduce(function (s, a) { return s + a.ovs; }, 0), tail = ovs / total >= 0.5 ? T('overseas_half') : '';
      set('h4L1t', T('l1t', { v: V.man(total) })); set('h4L1d', (ret == null ? T('l1d_sum', { a: A.length }) : T(ret >= 0 ? 'l1d_up' : 'l1d_down', { p: Math.abs(ret).toFixed(1) })) + tail);
      spark(); fees(d, total); steps(d);
      var now = new Date(), cur = now.getFullYear() + '-' + (now.getMonth() + 1 < 10 ? '0' : '') + (now.getMonth() + 1), prv = prevYm(cur);
      Promise.all(A.map(function (a) { return V.J('/api/accounts/' + a.id + '/dividends').catch(function () { return []; }); })).then(function (rs) {
        var c = 0, p = 0; rs.forEach(function (l) { (l || []).forEach(function (x) { var k = String(x.currency || 'KRW').toUpperCase() === 'USD' ? d.fx : 1, v = n(x.amount) * k; if (ym(x.date) === cur) c += v; else if (ym(x.date) === prv) p += v; }); });
        var pc = p > 0 ? (c - p) / p * 100 : null;
        set('h4Div', won(c)); set('h4DivSub', pc != null ? SIGN(c - p) + ' (' + (pc >= 0 ? '+' : '') + pc.toFixed(1) + '%)' : T('prev_vs', { p: won(p), d: SIGN(c - p) })); tone('h4DivSub', c >= p ? 'text-good' : 'text-bad');
        set('h4L2t', T('l2t', { v: man1(c) })); set('h4L2d', T(c >= p ? 'l2d_more' : 'l2d_less', { v: man1(c - p) }));
      });
      V.taxSummary().then(function (s) {
        if (!s || s.ok === false || !isFinite(Number(s.fin_b))) { set('h4Tax', '–'); set('h4TaxSub', T('no_tax_data')); set('h4Fin', '–'); set('h4FinSub', ''); set('h4Check', T('no_tax_data2')); set('h4L3t', T('tax_after_data')); set('h4L3d', ''); return; }
        var all = s.all || {}, c = s.fin_c != null, tx = n(c ? all.tax_c : all.tax_b), hl = n(c ? all.health_c : all.health_b), fin = n(c ? s.fin_c : s.fin_b), thr = n(s.comp_threshold) || 20000000;
        set('h4Tax', won(tx + hl)); set('h4TaxSub', fin > 0 ? T('tax_sub_fin', { p: ((tx + hl) / fin * 100).toFixed(1) }) : T('tax_sub_each', { t: won(tx), h: won(hl) }));
        set('h4Fin', won(fin)); set('h4FinSub', T('fin_sub', { p: (fin / thr * 100).toFixed(1) }));
        set('h4Check', fin >= thr ? T('check_over', { t: V.man(thr) }) : T('check_under', { t: V.man(thr), p: (fin / thr * 100).toFixed(1), r: won(thr - fin) }));
        set('h4L3t', T('l3t', { v: man1((tx + hl) / 12) })); set('h4L3d', T('l3d', { v: won(fin) }));
      });
    }).catch(function (e) { empty(T('load_fail_e', { e: e.message })); });
  }
  var start = function () { if (window.I18N) I18N.ready.then(run); else run(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
