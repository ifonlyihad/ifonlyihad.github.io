/* 아파트 이름 → 재산세 과세표준. window.AptPicker
   - saved(): 내 설정(/settings, localStorage ifonlyi.profile.v1)에 저장된 재산 과세표준(원). 저장한 값이 없으면 null.
   - open(onPick): 검색 팝업. 면적을 고르면 onPick({ base(원), name, size }) 를 부른다.
   환산: 공시가격 중간값 × 공정시장가액비율(기준표). 계산은 scenario_std.js 의 propertyTaxBase 를 그대로 쓴다.
   고른 아파트는 저장하지 않는다. */
(function () {
  'use strict';
  if (window.AptPicker) return;
  var T = function (k, ko, p) { return window.__T ? window.__T(k, ko, p) : String(ko).replace(/\{(\w+)\}/g, function (m, a) { return p && p[a] != null ? p[a] : m; }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  // "5억", "1.9억", "3억~5억 원" → 원(범위는 가운데 값)
  function krw(t) {
    t = String(t == null ? '' : t).replace(/[,\s원이상이하]/g, '');
    if (!t) return 0;
    var one = function (u) { var m = /^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만)?$/.exec(u); if (!m || (!m[1] && !m[2])) { var d = parseFloat(u); return isNaN(d) ? 0 : d; } return parseFloat(m[1] || 0) * 1e8 + parseFloat(m[2] || 0) * 1e4; };
    var a = t.split('~').map(one).filter(function (v) { return v > 0; });
    return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0;
  }
  function saved() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem('ifonlyi.profile.v1') || 'null'); } catch (e) { p = null; }
    if (!p || typeof p !== 'object') return null;
    if (p.propertyEok != null && isFinite(p.propertyEok)) return Math.round(Number(p.propertyEok) * 1e4) * 1e4;
    var v = krw(p.property);
    return v > 0 ? Math.round(v) : null;
  }

  // 만원 → "2억 8,100만원"
  function man(v) {
    var n = Math.round(Number(v) || 0), e = Math.floor(n / 10000), r = n % 10000;
    if (!e) return r.toLocaleString('ko-KR') + T('apt.man', '만원');
    return e.toLocaleString('ko-KR') + T('apt.eok', '억') + (r ? ' ' + r.toLocaleString('ko-KR') + T('apt.man', '만원') : T('apt.won', '원'));
  }

  var stdLoad = null, rulesLoad = null;
  function std() {
    if (window.IfoScenario) return Promise.resolve();
    if (!stdLoad) stdLoad = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = '/a/scenario_std.js'; s.onload = ok; s.onerror = function () { stdLoad = null; no(new Error('scenario_std.js')); }; document.head.appendChild(s); });
    return stdLoad;
  }
  function rules() {
    var y = new Date().getFullYear();
    if (!rulesLoad) rulesLoad = fetch('/api/v1/public/taxcalc/rules?year=' + y, { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.values) throw new Error(); return d.values; }); }).catch(function () { rulesLoad = null; throw new Error(T('apt.norules', '기준표를 불러오지 못해 과세표준을 계산할 수 없습니다.')); });
    return rulesLoad;
  }
  function getJSON(url) {
    return fetch(url).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error((d.error && d.error.message) || d.message || (typeof d.error === 'string' ? d.error : '') || T('apt.fail', '아파트 자료를 불러오지 못했습니다({p0}).', { p0: r.status }));
        return d;
      });
    });
  }

  function style() {
    if (document.getElementById('aptPickerStyle')) return;
    var s = document.createElement('style'); s.id = 'aptPickerStyle';
    s.textContent = '.apt-dlg{width:min(680px,calc(100vw - 24px));max-height:min(86vh,760px);padding:0;border:1px solid var(--line,#ddd);border-radius:14px;overflow:hidden;background:var(--surface,#fff);color:var(--ink,#222);box-shadow:0 20px 60px rgba(0,0,0,.25)}'
      + '.apt-dlg::backdrop{background:rgba(0,0,0,.4)}.apt-in{display:flex;flex-direction:column;max-height:min(86vh,760px)}'
      + '.apt-head{padding:14px 16px 10px;border-bottom:1px solid var(--line,#ddd)}.apt-head div{display:flex;justify-content:space-between;align-items:center;gap:8px}.apt-head h3{margin:0;font-size:14px;font-weight:700}'
      + '.apt-q{width:100%;margin-top:10px;padding:9px 11px;border:1px solid var(--line,#ddd);border-radius:9px;background:transparent;color:inherit;font-size:13px}'
      + '.apt-body{overflow:auto;padding:10px 16px 16px;font-size:12px}.apt-msg{margin:4px 0;color:var(--quiet,#777);font-size:11px;line-height:1.6}'
      + '.apt-btn{border:1px solid var(--line,#ddd);border-radius:8px;background:transparent;color:inherit;padding:5px 11px;font-size:11px;cursor:pointer;white-space:nowrap}'
      + '.apt-item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line,#eee);background:transparent;color:inherit;padding:9px 4px;cursor:pointer}.apt-item:hover{background:var(--surface-2,rgba(0,0,0,.04))}.apt-item b{display:block;font-size:12.5px}.apt-item small{color:var(--quiet,#777);font-size:10.5px}'
      + '.apt-size{border:1px solid var(--line,#ddd);border-radius:11px;padding:10px 12px;margin-top:8px}.apt-top{display:flex;justify-content:space-between;align-items:center;gap:8px}.apt-size b{font-size:12.5px}'
      + '.apt-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px}.apt-grid span{display:block;color:var(--quiet,#777);font-size:10px}.apt-grid strong{display:block;font-size:13px;margin-top:2px}.apt-grid small{display:block;color:var(--quiet,#777);font-size:9.5px;margin-top:2px}'
      + '.apt-pick{background:var(--forest,#3f6656);border-color:var(--forest,#3f6656);color:#fff}.apt-pick:disabled{opacity:.5;cursor:default}.apt-dlg .apt-one{display:flex;flex-direction:row;justify-content:flex-start;align-items:center;gap:6px;margin:8px 0 0;font-size:11.5px}.apt-dlg .apt-one input{width:14px;height:14px;min-height:0;margin:0;padding:0;flex:none}'
      + '@media(max-width:520px){.apt-grid{grid-template-columns:1fr}}';
    document.head.appendChild(s);
  }

  function open(onPick) {
    style();
    var dlg = document.createElement('dialog');
    dlg.className = 'apt-dlg';
    dlg.setAttribute('data-i18n-done', '1');
    dlg.innerHTML = '<div class="apt-in"><div class="apt-head"><div><h3>' + esc(T('apt.title', '아파트 이름으로 재산 과세표준 입력')) + '</h3><button type="button" class="apt-btn" data-apt="close">' + esc(T('apt.close', '닫기')) + '</button></div>'
      + '<input class="apt-q" type="search" maxlength="40" autocomplete="off" aria-label="' + esc(T('apt.search', '아파트 이름 검색')) + '" placeholder="' + esc(T('apt.ph', '아파트 이름 (동네 이름을 띄어 써서 함께 찾을 수 있어요)')) + '"></div><div class="apt-body" aria-live="polite"></div></div>';
    document.body.appendChild(dlg);
    var q = dlg.querySelector('.apt-q'), body = dlg.querySelector('.apt-body'), seq = 0, timer = 0, list = null, single = false;
    var note = function (t) { body.innerHTML = '<p class="apt-msg">' + esc(t) + '</p>'; };
    var help = T('apt.help', '공시가격은 서울·경기·인천 아파트만 있습니다. 목록에 없으면 과세표준을 직접 입력하세요.');
    note(help);

    function showList() {
      if (!list) { note(help); return; }
      if (!list.items.length) { note(T('apt.none', '찾는 아파트가 없습니다.') + ' ' + help); return; }
      body.innerHTML = list.items.map(function (a, i) {
        return '<button type="button" class="apt-item" data-i="' + i + '"><b>' + esc(a.name) + '</b><small>' + esc(a.area) + ' · ' + esc(T('apt.hh', '{p0}세대', { p0: Number(a.households).toLocaleString('ko-KR') })) + (a.approved ? ' · ' + esc(String(a.approved).slice(0, 4)) + esc(T('apt.built', '년 사용승인')) : '') + '</small></button>';
      }).join('') + (list.more ? '<p class="apt-msg">' + esc(T('apt.more', '30곳까지만 보여 줍니다. 동네 이름을 함께 입력해 좁혀 주세요.')) + '</p>' : '');
    }
    function search() {
      var text = q.value.trim(), my = ++seq;
      if (text.replace(/\s/g, '').length < 2) { list = null; note(help); return; }
      note(T('apt.searching', '찾는 중…'));
      getJSON('/api/v1/public/apt/search?q=' + encodeURIComponent(text)).then(function (d) { if (my !== seq) return; list = d; showList(); }).catch(function (e) { if (my === seq) note(e.message); });
    }

    function showComplex(a) {
      var my = ++seq;
      note(T('apt.loading', '불러오는 중…'));
      Promise.all([getJSON('/api/v1/public/apt/complex?code=' + encodeURIComponent(a.code)), std().then(rules)]).then(function (res) {
        if (my !== seq) return;
        var d = res[0], values = res[1];
        var asof = String(d.asof).slice(0, 4) + '.' + String(d.asof).slice(4);
        var draw = function () {
          var cards = d.sizes.map(function (s, i) {
            // 공시가격은 만원 → 원
            var r = window.IfoScenario.propertyTaxBase([{ kind: 'house', name: a.name, publicPrice: s.mid * 10000, share: 1, singleHome: single }], values);
            var ok = !r.missing.length, m = s.market;
            return '<div class="apt-size"><div class="apt-top"><b>' + esc(T('apt.size', '전용 {p0}㎡', { p0: s.size })) + ' <small style="font-weight:400;color:var(--quiet,#777)">' + esc(T('apt.hh', '{p0}세대', { p0: s.units.toLocaleString('ko-KR') })) + '</small></b><button type="button" class="apt-btn apt-pick" data-s="' + i + '"' + (ok ? '' : ' disabled') + '>' + esc(T('apt.pick', '선택')) + '</button></div><div class="apt-grid">'
              + '<div><span>' + esc(T('apt.mid', '공시가격 중간값')) + '</span><strong>' + esc(man(s.mid)) + '</strong><small>' + esc(man(s.low)) + ' ~ ' + esc(man(s.high)) + '</small></div>'
              + '<div><span>' + esc(T('apt.market', '현재 시세(매매)')) + '</span><strong>' + (m ? esc(man(m.price)) : esc(T('apt.nodeal', '거래 없음'))) + '</strong><small>' + esc(m ? T('apt.basis', '최근 {p0}개월 {p1}건 중간값', { p0: m.months, p1: m.count }) : T('apt.nodeal12', '최근 12개월')) + '</small></div>'
              + '<div><span>' + esc(T('apt.base', '입력할 재산 과세표준')) + '</span><strong data-base="' + (ok ? r.base : '') + '">' + (ok ? esc(man(r.base / 10000)) : '-') + '</strong><small>' + (ok ? esc(T('apt.ratio', '공시 중간값 × {p0}%', { p0: Math.round(r.detail[0].ratio * 100) })) : esc(T('apt.noratio', '기준표에 비율이 없습니다'))) + '</small></div></div></div>';
          }).join('');
          body.innerHTML = '<button type="button" class="apt-btn" data-apt="back">' + esc(T('apt.back', '← 검색 결과')) + '</button><p style="margin:10px 0 0;font-weight:700;font-size:13px">' + esc(a.name) + '</p><p class="apt-msg">' + esc(a.area) + ' · ' + esc(T('apt.asof', '{p0}년 공시가격 · 실거래 {p1}까지 · 현재 시세는 참고용', { p0: d.year, p1: asof })) + '</p>'
            + '<label class="apt-one"><input type="checkbox" data-apt="single"' + (single ? ' checked' : '') + '> ' + esc(T('apt.single', '1세대 1주택 (낮은 공정시장가액비율 적용)')) + '</label>' + cards;
          body.querySelector('[data-apt="single"]').addEventListener('change', function (e) { single = e.target.checked; draw(); });
          body.querySelectorAll('[data-s]').forEach(function (b) {
            b.addEventListener('click', function () {
              var card = b.closest('.apt-size'), s = d.sizes[Number(b.getAttribute('data-s'))];
              var base = Number(card.querySelector('[data-base]').getAttribute('data-base'));
              dlg.close();
              onPick({ base: base, name: a.name, size: s.size });
            });
          });
        };
        draw();
      }).catch(function (e) { if (my === seq) note(e.message); });
    }

    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(search, 300); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-apt="close"]')) { dlg.close(); return; }
      if (e.target.closest('[data-apt="back"]')) { seq++; showList(); return; }
      var it = e.target.closest('[data-i]');
      if (it && list) showComplex(list.items[Number(it.getAttribute('data-i'))]);
    });
    dlg.addEventListener('close', function () { seq++; dlg.remove(); });
    dlg.showModal();
    q.focus();
  }

  window.AptPicker = { open: open, saved: saved, man: man };
})();
