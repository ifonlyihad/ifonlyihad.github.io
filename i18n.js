/* 화면 번역 틀. 글자는 /a/i18n/<언어>/<영역>.json 에 두고, 화면(HTML)은 키만 가진다.
 *   HTML : data-i18n="home.title"  /  data-i18n-html="home.h1"(안에 <br> 등)  /  data-i18n-attr="title:home.tip;aria-label:home.aria"
 *   JS   : I18N.t('home.sent', {n: 3})  — 키는 '영역.이름', 값의 {n} 은 params 로 채운다.
 * 언어 선택: 주소 ?lang=en > 브라우저 저장소(ifo_lang) > 브라우저 언어 > ko.   번역이 없으면 ko 로, 그것도 없으면 키를 보여 준다.
 * 새 언어: /a/i18n/_meta.json 의 langs 에 추가하고 /a/i18n/<언어>/ 폴더에 같은 파일명으로 둔다. */
(function () {
  'use strict';
  var DEF = 'ko', LANGS = ['ko', 'en', 'ja'], NAMES = { ko: '한국어', en: 'English', ja: '日本語' };
  var LOCALE = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function pick() {
    var q = null; try { q = new URLSearchParams(location.search).get('lang'); } catch (e) {}
    if (q && LANGS.indexOf(q) >= 0) { store('ifo_lang', q); return q; }
    var s = store('ifo_lang'); if (s && LANGS.indexOf(s) >= 0) return s;
    var n = String((navigator.language || '')).slice(0, 2).toLowerCase(); if (LANGS.indexOf(n) >= 0) return n;
    return DEF;
  }
  var lang = pick(), dict = {}, fb = {}, loaded = {};
  var cs = document.currentScript, page = (cs && cs.getAttribute('data-page')) || (document.body && document.body.getAttribute('data-page')) || '';
  var NS = ['common']; if (page) NS.push(page.replace(/[^a-z0-9_]/gi, ''));
  ((cs && cs.getAttribute('data-ns')) || '').split(',').forEach(function (n) { n = n.trim().replace(/[^a-z0-9_]/gi, ''); if (n && NS.indexOf(n) < 0) NS.push(n); });
  /* 번역 파일은 동기로 읽는다: 이 스크립트 뒤에 오는 화면 스크립트가 처음부터 번역된 글자와 t() 를 쓸 수 있고, 글자가 바뀌며 화면이 흔들리지도 않는다. */
  function get(l, ns) {
    try { var x = new XMLHttpRequest(); x.open('GET', 'i18n/' + l + '/' + ns + '.json', false); x.send(null); return x.status === 200 ? JSON.parse(x.responseText) : {}; } catch (e) { return {}; }
  }
  function load(extra) {
    var list = NS.concat(extra || []).filter(function (n, i, a) { return a.indexOf(n) === i && !loaded[n]; });
    list.forEach(function (n) { loaded[n] = 1; var a = get(lang, n); dict[n] = a; fb[n] = lang === DEF ? a : get(DEF, n); });
  }
  function t(key, p) {
    var i = String(key).indexOf('.'), ns = key.slice(0, i), k = key.slice(i + 1);
    var s = dict[ns] && dict[ns][k]; if (s == null) s = fb[ns] && fb[ns][k]; if (s == null) s = key;
    return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s;
  }
  function has(key) { var i = key.indexOf('.'); return !!(dict[key.slice(0, i)] && dict[key.slice(0, i)][key.slice(i + 1)] != null); }
  function apply(root, once) {
    root = root || document;
    var els = root.querySelectorAll ? root.querySelectorAll('[data-i18n],[data-i18n-html],[data-i18n-attr]') : [];
    if (root.nodeType === 1 && root.matches && root.matches('[data-i18n],[data-i18n-html],[data-i18n-attr]')) els = [root].concat([].slice.call(els));
    [].forEach.call(els, function (e) {
      if (once && e.hasAttribute('data-i18n-done')) return;
      e.setAttribute('data-i18n-done', '1');
      var k = e.getAttribute('data-i18n'); if (k) e.textContent = t(k);
      k = e.getAttribute('data-i18n-html'); if (k) e.innerHTML = t(k);
      k = e.getAttribute('data-i18n-attr');
      if (k) k.split(';').forEach(function (pair) { var j = pair.indexOf(':'); if (j > 0) e.setAttribute(pair.slice(0, j).trim(), t(pair.slice(j + 1).trim())); });
    });
  }
  /* 금액 서식: 원화 기준. ko=원/만원, en=₩ + 천 단위, ja=ウォン/万ウォン. */
  function enShort(v) { var a = Math.abs(v); return '₩' + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e8 ? (a / 1e6).toLocaleString('en-US', { maximumFractionDigits: 0 }) + 'M' : a >= 1e6 ? (Math.round(a / 1e5) / 10).toLocaleString('en-US') + 'M' : (Math.round(a / 100) / 10).toLocaleString('en-US') + 'K'); }
  var fmt = {
    num: function (v) { return Number(v).toLocaleString(LOCALE[lang]); },
    won: function (v) { var s = Math.round(Number(v) || 0).toLocaleString(LOCALE[lang]); return lang === 'ko' ? s + '원' : '₩' + s; },
    man: function (v) {
      v = Number(v) || 0;
      if (lang === 'en') return enShort(v);
      var s = Math.round(v / 10000).toLocaleString(LOCALE[lang]); return lang === 'ja' ? s + '万ウォン' : s + '만원';
    },
    eok: function (v) { v = Number(v) || 0; if (lang === 'en') return enShort(v); var a = v / 1e8, s = (Math.abs(a) >= 10 ? a.toFixed(1) : a.toFixed(2)); return lang === 'ja' ? s + '億ウォン' : s + '억원'; },
    axisMan: function (v) { v = Number(v) || 0; if (lang === 'en') return enShort(v); var s = Math.round(v / 1e4).toLocaleString(LOCALE[lang]); return lang === 'ja' ? s + '万' : s + '만'; },
    axis: function (v) { v = Number(v) || 0; if (lang === 'en') return enShort(v); return v >= 1e8 ? (v / 1e8).toFixed(1) + (lang === 'ja' ? '億' : '억') : Math.round(v / 1e4) + (lang === 'ja' ? '万' : '만'); },
    manDec: function (v) { /* 소수 한 자리(절댓값) */
      v = Math.abs(Number(v) || 0);
      if (lang === 'en') return enShort(v);
      var s = (Math.round(v / 1000) / 10).toLocaleString(LOCALE[lang]); return lang === 'ja' ? s + '万ウォン' : s + '만원';
    }
  };
  /* 데이터(종목명 등) 사전: /a/i18n/<언어>/data_assets.json  { "시장:티커": "이름" }. 한국어이거나 사전/항목이 없으면 원래 이름을 그대로 쓴다. */
  var dataDict = null;
  function dataName(market, ticker, ko) {
    if (lang === DEF) return ko;
    if (dataDict === null) { dataDict = get(lang, 'data_assets') || {}; if (lang !== 'en') { var en = get('en', 'data_assets') || {}; for (var k in en) if (dataDict[k] == null) dataDict[k] = en[k]; } } /* 영어 사전을 바탕으로, 그 언어 사전이 있으면 덮어쓴다(일본어는 영어 이름을 그대로 씀) */
    var v = dataDict[String(market || '') + ':' + String(ticker || '')];
    return v != null && v !== '' ? v : ko;
  }
  function setLang(l) { if (LANGS.indexOf(l) < 0 || l === lang) return; store('ifo_lang', l); var u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString(); }
  /* 언어 전환 버튼(오른쪽 위). 상단 바가 있으면 거기에, 없으면 화면 모서리에 둔다. */
  function mountSwitch() {
    if (!document.body) return;
    var old = document.getElementById('ifoLang');
    if (old) { var bar = document.querySelector('.ifo-topright'); if (bar && old.parentNode === document.body) { old.style.cssText = ''; bar.insertBefore(old, bar.firstChild); } return; } /* 상단 바가 늦게 생기면 모서리의 선택 상자를 옮긴다 */
    var sel = document.createElement('select'); sel.id = 'ifoLang'; sel.setAttribute('aria-label', 'Language'); sel.className = 'ifo-lang';
    LANGS.forEach(function (l) { var o = document.createElement('option'); o.value = l; o.textContent = NAMES[l]; if (l === lang) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { setLang(sel.value); });
    var host = document.querySelector('.ifo-topright');
    if (host) host.insertBefore(sel, host.firstChild);
    else { sel.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999'; document.body.appendChild(sel); }
  }
  load();
  document.documentElement.setAttribute('lang', lang);
  var tk = page + '.title'; if (page && has(tk)) document.title = t(tk);
  apply(document);
  var ready = Promise.resolve();
  if (window.MutationObserver) new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) apply(n, true); }); }); mountSwitch(); }).observe(document.documentElement, { childList: true, subtree: true });
  mountSwitch();
  window.I18N = { lang: lang, langs: LANGS, names: NAMES, locale: LOCALE[lang], ready: ready, t: t, has: has, apply: apply, load: load, setLang: setLang, fmt: fmt, dataName: dataName };
})();
