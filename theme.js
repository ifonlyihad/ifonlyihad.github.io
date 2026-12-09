/* IFOnlyI 테마 7종: 베이지(기본) · 퍼플 · 그레이 · 네이비 · 옐로우 · 블랙 · 다크
   CSS 파일을 고치지 않고, 불러온 스타일시트와 인라인 style 의 색을 테마에 맞게 바꿔 적용한다.
   - 베이지는 원래 색 그대로(변환 없음). 다른 테마는 원래 값을 보관했다가 변환하므로 언제든 되돌릴 수 있다.
   - 선택은 이 브라우저(localStorage)에만 저장된다. */
(function () {
  'use strict';
  var KEY = 'ifo_theme';
  var THEMES = [
    { id: 'beige', name: '베이지', sw: '#f3eee5', ac: '#526d91' },
    { id: 'purple', name: '퍼플', sw: '#efeaf8', ac: '#6e5a9c', nh: 268, nsm: .75, ah: 266, ah2: 285, asm: 1, adl: -.02 },
    { id: 'gray', name: '그레이', sw: '#eceef0', ac: '#4b5563', nh: 215, nsm: .08, ah: 215, ah2: 215, asm: .22, adl: -.06 },
    { id: 'navy', name: '네이비', sw: '#e8eef8', ac: '#1f3a68', nh: 216, nsm: .6, ah: 220, ah2: 228, asm: 1.15, adl: -.1 },
    { id: 'yellow', name: '옐로우', sw: '#f8efc8', ac: '#a8740f', nh: 47, nsm: 1.5, ah: 40, ah2: 40, asm: 1.5, adl: -.02 },
    { id: 'black', name: '블랙', sw: '#f1f1f1', ac: '#111111', nh: 0, nsm: 0, ah: 0, ah2: 0, asm: 0, adl: -.32, ink: .5 },
    { id: 'dark', name: '다크', sw: '#1b1d22', ac: '#8fb0e0', dark: true, nh: 222, nsm: .4, ah: 214, ah2: 262, asm: 1, adl: 0 }
  ];
  var byId = {};
  THEMES.forEach(function (t) { byId[t.id] = t; });

  function load() { try { var v = localStorage.getItem(KEY); return byId[v] ? v : 'beige'; } catch (e) { return 'beige'; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) { } }
  var cur = load();

  /* ---------- 색 계산 ---------- */
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, c = mx - mn;
    if (c) {
      s = l > .5 ? c / (2 - mx - mn) : c / (mx + mn);
      if (mx === r) h = ((g - b) / c) % 6; else if (mx === g) h = (b - r) / c + 2; else h = (r - g) / c + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, s, l, c];
  }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function conv(r, g, b, a, kind, t) {
    var hsl = rgb2hsl(r, g, b), h = hsl[0], s = hsl[1], l = hsl[2], C = hsl[3];
    if (C <= 0.16) { /* 무채색·베이지 계열 */
      var ns = t.nsm === 0 ? 0 : clamp(s * t.nsm, 0, 1);
      if (t.dark) {
        ns = Math.min(.16, s * .4);
        if (kind === 'text') l = l >= .9 ? l : Math.min(.94, 1 - l * .45);
        else if (kind === 'border') l = l >= .55 ? .14 + .12 * (l - .55) / .45 : .14 * (l / .55);
        else l = l >= .55 ? .07 + .13 * (l - .55) / .45 : l * .127;
      } else if (t.ink && kind === 'text' && l < .6) l = l * t.ink;
      var o = hsl2rgb(t.nh == null ? h : t.nh, ns, l);
      return [o[0], o[1], o[2], a];
    }
    if (h >= 190 && h <= 300) { /* 파랑·보라 포인트 색 */
      var nh = h < 240 ? t.ah : t.ah2, as = clamp(s * t.asm, 0, 1), al = clamp(l + t.adl, .08, .95);
      if (t.dark && kind === 'text') al = Math.max(al, .7);
      var q = hsl2rgb(nh, as, al);
      return [q[0], q[1], q[2], a];
    }
    if (t.dark && kind === 'text' && l < .62) { /* 빨강·초록·금색 글자는 어두운 바탕에서 밝게 */
      var w = hsl2rgb(h, s, .66);
      return [w[0], w[1], w[2], a];
    }
    return [r, g, b, a];
  }
  function fmt(c) {
    var a = Math.round(c[3] * 1000) / 1000;
    return a >= 1 ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  var RE = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])|rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)|(?<![\w-])(white|black)(?![\w-])/g;
  function recolor(val, kind, t) {
    if (val.indexOf('url(') >= 0) return val;
    return val.replace(RE, function (m, hex, r, g, b, a, nm) {
      var R, G, B, A = 1;
      if (hex) {
        if (hex.length <= 4) hex = hex.split('').map(function (x) { return x + x; }).join('');
        R = parseInt(hex.slice(0, 2), 16); G = parseInt(hex.slice(2, 4), 16); B = parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) A = parseInt(hex.slice(6, 8), 16) / 255;
      } else if (nm) { R = G = B = nm === 'white' ? 255 : 0; }
      else {
        R = +r; G = +g; B = +b;
        if (a != null) A = a.slice(-1) === '%' ? parseFloat(a) / 100 : +a;
      }
      return fmt(conv(R, G, B, A, kind, t));
    });
  }
  var SKIP = /^(box-shadow|text-shadow|filter|backdrop-filter|font-family|content|src|-webkit-text-stroke)$/;
  function kindOf(prop) {
    if (prop.slice(0, 2) === '--') {
      if (/ink|text|fg|font|muted|txt|color|label/i.test(prop) && !/bg|back|paper|panel|surface/i.test(prop)) return 'text';
      if (/line|border|stroke|rule|sep/i.test(prop)) return 'border';
      return 'bg';
    }
    if (/^(color|fill|stroke|caret-color|text-decoration|text-decoration-color|-webkit-text-fill-color|accent-color)$/.test(prop)) return 'text';
    if (/^(border|outline|column-rule)/.test(prop)) return 'border';
    return 'bg';
  }

  /* ---------- 글자 크기 통일: 11 · 12 · 13 · 15 · 17 · 22 · 30 (px) 로만 쓰이게 가장 가까운 값으로 맞춘다 ---------- */
  function snap(px) {
    if (px <= 11.4) return 11;
    if (px <= 12.9) return 12;
    if (px <= 14.4) return 13;
    if (px <= 16.4) return 15;
    if (px <= 19.4) return 17;
    if (px <= 26) return 22;
    return 30;
  }
  function snapFont(prop, v) {
    if (prop === 'font-size') {
      var m = /^\s*(\d*\.?\d+)px\s*(!important)?\s*$/.exec(v);
      return m ? snap(parseFloat(m[1])) + 'px' : v;
    }
    if (prop === 'font') return v.replace(/(^|\s)(\d*\.?\d+)px(?=\s*\/|\s|$)/, function (a, b, n) { return b + snap(parseFloat(n)) + 'px'; });
    return v;
  }

  /* ---------- 스타일시트 변환 ---------- */
  var origRules = new WeakMap();   /* rule → [[prop, value, priority], ...] */
  var seenSheets = [];
  function eachStyleRule(rules, fn) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.style) fn(r);
      if (r.cssRules) eachStyleRule(r.cssRules, fn);
    }
  }
  function remember(rule) {
    var o = origRules.get(rule);
    if (o) return o;
    o = [];
    var st = rule.style;
    for (var i = 0; i < st.length; i++) {
      var p = st[i];
      o.push([p, st.getPropertyValue(p), st.getPropertyPriority(p)]);
    }
    origRules.set(rule, o);
    return o;
  }
  function applySheet(sheet) {
    var rules;
    try { rules = sheet.cssRules; } catch (e) { return; }
    if (!rules || (sheet.ownerNode && sheet.ownerNode.id === 'ifo-theme-css')) return;
    if (seenSheets.indexOf(sheet) < 0) seenSheets.push(sheet);
    var t = byId[cur], isH4 = !!(sheet.href && /h4\.css/.test(sheet.href));
    eachStyleRule(rules, function (rule) {
      var o = remember(rule), st = rule.style;
      for (var i = 0; i < o.length; i++) {
        var p = o[i][0], v = o[i][1], pr = o[i][2];
        if (isH4 && (p === 'font-size' || p === 'font')) continue;
        if (p === 'font-size' || p === 'font') { var fv = snapFont(p, v); if (fv !== v) { if (st.getPropertyValue(p) !== fv) st.setProperty(p, fv, pr); continue; } }
        if (SKIP.test(p)) continue;
        if (!/#|rgb|white|black/.test(v)) continue;
        var nv = cur === 'beige' ? v : recolor(v, kindOf(p), t);
        if (st.getPropertyValue(p) !== nv) st.setProperty(p, nv, pr);
      }
    });
  }
  function applyAllSheets() {
    for (var i = 0; i < document.styleSheets.length; i++) applySheet(document.styleSheets[i]);
  }

  /* ---------- 인라인 style 변환 ---------- */
  function inlineOne(el) {
    if (!el || el.nodeType !== 1 || !el.getAttribute) return;
    if (el.closest && el.closest('[data-ifo-fixed]')) return;
    var cs = el.getAttribute('style');
    if (!cs && el.__ifoOut == null) return;
    if (el.__ifoOut != null && cs === el.__ifoOut) { /* 우리가 쓴 값 → 원본 유지 */ }
    else { el.__ifoOrig = cs; }
    var orig = el.__ifoOrig;
    if (orig == null) return;
    var out = orig;
    var hasFont = /font(-size)?\s*:/.test(orig);
    if ((cur !== 'beige' && /#|rgb|white|black/.test(orig)) || hasFont) {
      var tmp = document.createElement('span').style;
      tmp.cssText = orig;
      for (var i = 0; i < tmp.length; i++) {
        var p = tmp[i], v = tmp.getPropertyValue(p);
        if (p === 'font-size' || p === 'font') { tmp.setProperty(p, snapFont(p, v), tmp.getPropertyPriority(p)); continue; }
        if (cur === 'beige' || SKIP.test(p) || !/#|rgb|white|black/.test(v)) continue;
        tmp.setProperty(p, recolor(v, kindOf(p), byId[cur]), tmp.getPropertyPriority(p));
      }
      out = tmp.cssText;
    }
    if (out !== cs) { el.__ifoOut = out; el.setAttribute('style', out); }
    else el.__ifoOut = out;
  }
  function inlineAll(root) {
    var list = (root || document).querySelectorAll('[style]');
    for (var i = 0; i < list.length; i++) inlineOne(list[i]);
    if (root && root.nodeType === 1) inlineOne(root);
  }

  /* ---------- 적용 ---------- */
  var tcss;
  function popVars() {
    var t = byId[cur], d = !!t.dark;
    var r = document.documentElement.style;
    r.setProperty('--ifo-pop-bg', d ? '#23262d' : '#ffffff');
    r.setProperty('--ifo-pop-fg', d ? '#e8eaee' : '#292d35');
    r.setProperty('--ifo-pop-line', d ? '#3a3e47' : '#e0d9cc');
    r.setProperty('--ifo-pop-hover', d ? '#2d313a' : '#f4f0e8');
  }
  function apply(id) {
    cur = byId[id] ? id : 'beige';
    document.documentElement.setAttribute('data-ifo-theme', cur);
    popVars();
    applyAllSheets();
    inlineAll(document);
    markButton();
  }
  function ensureCss() {
    if (tcss) return;
    tcss = document.createElement('style');
    tcss.id = 'ifo-theme-css';
    tcss.textContent =
      'td:not(.h4 *),th:not(.h4 *),label:not(.h4 *),input:not(.h4 *),select:not(.h4 *),textarea:not(.h4 *),button:not(.h4 *){font-size:12px}' +
      'h1:not(.h4 *){font-size:22px!important;font-weight:800}h2:not(.h4 *){font-size:15px!important}h3:not(.h4 *){font-size:13px!important}' +
      'html[data-ifo-theme="dark"]{color-scheme:dark}' +
      'html[data-ifo-theme="dark"] canvas{filter:invert(1) hue-rotate(180deg)}' +
      '.ifo-theme-wrap{position:relative;display:inline-flex;align-items:center}' +
      '.ifo-theme-btn{font:inherit;font-size:12px;font-weight:700;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--ifo-pop-line,#e0d9cc);background:var(--ifo-pop-bg,#fff);color:var(--ifo-pop-fg,#292d35);cursor:pointer;display:inline-flex;align-items:center;gap:6px;line-height:1}' +
      '.ifo-theme-btn i{width:12px;height:12px;border-radius:50%;display:inline-block;border:1px solid rgba(0,0,0,.25)}' +
      '.ifo-theme-pop{position:absolute;right:0;top:38px;z-index:99999;min-width:150px;padding:6px;border-radius:12px;background:var(--ifo-pop-bg,#fff);color:var(--ifo-pop-fg,#292d35);border:1px solid var(--ifo-pop-line,#e0d9cc);box-shadow:0 12px 30px rgba(0,0,0,.22);display:none}' +
      '.ifo-theme-pop.on{display:block}' +
      '.ifo-theme-pop button{font:inherit;font-size:12px;width:100%;display:flex;align-items:center;gap:8px;padding:7px 9px;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer;text-align:left}' +
      '.ifo-theme-pop button:hover{background:var(--ifo-pop-hover,#f4f0e8)}' +
      '.ifo-theme-pop button.sel{font-weight:800}' +
      '.ifo-theme-pop button i{width:16px;height:16px;border-radius:50%;border:1px solid rgba(0,0,0,.25);flex:none}' +
      '.ifo-theme-pop button b{margin-left:auto;font-size:11px}';
    (document.head || document.documentElement).appendChild(tcss);
  }

  /* ---------- 버튼(MY 왼쪽) ---------- */
  var btn, pop;
  function markButton() {
    if (!btn) return;
    var t = byId[cur];
    btn.querySelector('i').style.background = t.sw;
    btn.querySelector('span').textContent = (window.I18N && I18N.has('common.theme')) ? I18N.t('common.theme') : '테마';
    if (pop) [].forEach.call(pop.querySelectorAll('button'), function (b) { b.classList.toggle('sel', b.dataset.id === cur); var c = b.querySelector('b'); if (c) c.textContent = b.dataset.id === cur ? '✓' : ''; });
  }
  function build(avatar) {
    ensureCss();
    var wrap = document.createElement('div');
    wrap.className = 'ifo-theme-wrap';
    wrap.setAttribute('data-ifo-fixed', '');
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ifo-theme-btn'; btn.title = '화면 색상 테마'; btn.setAttribute('data-i18n-attr', 'title:common.theme_tip');
    btn.innerHTML = '<i></i><span data-i18n="common.theme">테마</span>';
    pop = document.createElement('div');
    pop.className = 'ifo-theme-pop';
    THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.id = t.id;
      b.innerHTML = '<i style="background:' + t.sw + '"></i><span data-i18n="common.theme_' + t.id + '">' + t.name + '</span><b></b>';
      b.addEventListener('click', function () { save(t.id); apply(t.id); pop.classList.remove('on'); });
      pop.appendChild(b);
    });
    btn.addEventListener('click', function (e) { e.stopPropagation(); pop.classList.toggle('on'); });
    document.addEventListener('click', function () { pop.classList.remove('on'); });
    wrap.appendChild(btn); wrap.appendChild(pop);
    avatar.parentNode.insertBefore(wrap, avatar);
    markButton();
  }
  function findAvatar() { return document.querySelector('.ifo-avatar, .topright .avatar, .topbar .avatar'); }
  function tryButton() {
    if (document.querySelector('.ifo-theme-wrap')) return true;
    var a = findAvatar();
    if (!a) return false;
    build(a);
    return true;
  }

  /* ---------- 감시: 늦게 붙는 스타일시트·요소 ---------- */
  function start() {
    ensureCss();
    apply(cur);
    tryButton();
    var pend = false, added = [];
    var mo = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.type === 'attributes') { if (m.attributeName === 'style' && m.target.__ifoOut !== m.target.getAttribute('style')) added.push(m.target); return; }
        [].forEach.call(m.addedNodes, function (n) {
          if (n.nodeType !== 1) return;
          if (n.tagName === 'STYLE' || n.tagName === 'LINK') { setTimeout(applyAllSheets, 0); return; }
          added.push(n);
        });
      });
      if (pend) return;
      pend = true;
      setTimeout(function () {
        pend = false;
        var l = added; added = [];
        tryButton();
        l.forEach(function (n) { if (n.isConnected) inlineAll(n); });
      }, 30);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  }
  /* 스타일시트 파일이 도착할 때마다 바로 변환(깜빡임 줄이기) */
  document.addEventListener('load', function (e) {
    var n = e.target;
    if (n && n.tagName === 'LINK' && n.sheet) applySheet(n.sheet);
  }, true);

  if (cur !== 'beige') document.documentElement.setAttribute('data-ifo-theme', cur);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.IFOTheme = { set: function (id) { save(id); apply(id); }, get: function () { return cur; }, list: THEMES };
})();
