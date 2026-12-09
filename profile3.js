/* 내 프로필: 홈·옛 내 정보 화면과 같은 저장 위치(localStorage ifonlyi.profile.v1 / ifonlyi.myinfo.v1)를 읽고 쓴다. */
(function () {
  'use strict';
  var V = window.V3, $ = V.$, esc = V.esc;
  var v = new URLSearchParams(location.search).get('v');
  if (['analyses', 'fav', 'data', 'account'].indexOf(v) >= 0) { location.replace(v === 'data' ? 'data.html' : v === 'account' ? 'account.html' : 'mypage.html?v=' + v); return; }
  var OPT = { age: ['40대 후반', '50대 초반', '50대 후반', '60대 초반', '60대 중반 이상'], status: ['직장인', '자영업', '은퇴'], health: ['직장가입자', '지역가입자', '피부양자', '잘 모르겠음'],
    assets: ['예금·적금', '국내 주식·ETF', '해외 주식·ETF', '국내상장 미국 ETF', '연금'], wealth: ['1억', '2억', '3억', '5억', '5억 이상'], expense: ['100만', '200만', '300만', '500만', '500만 이상'],
    income: ['200만', '300만', '500만', '700만'], property: ['1억', '3억', '5억', '10억'], interest: ['은퇴', 'ETF 세후 수익', '금융소득', '건강보험료', '세금 최적화'] };
  var SEL = [['age', 'p_age'], ['status', 'p_status'], ['health', 'p_health'], ['wealth', 'p_wealth'], ['expense', 'p_expense'], ['income', 'p_income'], ['property', 'p_property']];
  function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function wr(k, x) { try { localStorage.setItem(k, JSON.stringify(x)); return true; } catch (e) { return false; } }
  function chips(id, list, on) {
    $(id).innerHTML = list.map(function (o) { return '<button type="button" class="chip px-3 py-1.5 text-[12px]' + (on.indexOf(o) >= 0 ? ' chip-active' : '') + '" aria-pressed="' + (on.indexOf(o) >= 0) + '">' + esc(o) + '</button>'; }).join('');
    $(id).querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { var s = !b.classList.contains('chip-active'); b.classList.toggle('chip-active', s); b.setAttribute('aria-pressed', s); }); });
  }
  function picked(id) { return Array.prototype.map.call($(id).querySelectorAll('button.chip-active'), function (b) { return b.textContent; }); }
  var p = rd('ifonlyi.profile.v1') || {}, my = rd('ifonlyi.myinfo.v1') || {};
  SEL.forEach(function (s) { var el = $(s[1]); el.innerHTML = '<option value="">선택 안 함</option>' + OPT[s[0]].map(function (o) { return '<option>' + esc(o) + '</option>'; }).join(''); el.value = OPT[s[0]].indexOf(p[s[0]]) >= 0 ? p[s[0]] : ''; });
  chips('p_assets', OPT.assets, p.assets || []); chips('p_interest', OPT.interest, my.interest || []);
  $('pgStatus').textContent = (p.age || p.status) ? '저장된 프로필 있음' : '저장된 프로필 없음';
  $('pSave').addEventListener('click', function () {
    var q = rd('ifonlyi.profile.v1') || {};
    SEL.forEach(function (s) { q[s[0]] = $(s[1]).value; }); q.assets = picked('p_assets');
    var ok = wr('ifonlyi.profile.v1', q) && wr('ifonlyi.myinfo.v1', { interest: picked('p_interest') });
    $('pMsg').textContent = ok ? '프로필을 저장했습니다. 오늘의 요약에도 반영됩니다.' : '이 브라우저에 저장하지 못했습니다(저장 공간 차단/부족).'; $('pSaved').textContent = ok ? '저장됨' : '저장 실패';
  });
})();
