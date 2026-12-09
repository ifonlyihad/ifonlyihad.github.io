/* 데이터 업데이트 진행률: 어느 메뉴에서든 업데이트가 도는 동안 오른쪽 아래에 %를 보여 준다.
 * 업데이트는 브라우저가 IndexedDB 에 저장하므로 메뉴를 옮기면 중단되는데, 새 화면의 이 스크립트가 이어받아 계속한다.
 * (진행 상태는 localStorage ifo_sync_progress / ifo_sync_state, 한 번에 한 탭만 돌도록 data_sync.js 가 잠근다) */
function ifoT(k,ko,p){return window.I18N&&I18N.has('common.'+k)?I18N.t('common.'+k,p):ko};
(function () {
  'use strict';
  if (window.__ifoSyncPill) return; window.__ifoSyncPill = 1;
  if (__ifoPath() === 'update.html') return;
  var pill = null, timer = null, loading = null;
  function ls(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function el() {
    if (pill) return pill;
    pill = document.createElement('a'); pill.href = 'update.html'; pill.id = 'ifoSyncPill'; pill.hidden = true;
    pill.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:99999;background:#2b2f3a;color:#fff;border-radius:12px;padding:9px 14px;font:600 13px/1.3 system-ui,"Malgun Gothic",sans-serif;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.25);min-width:190px';
    pill.innerHTML = '<div id="ifoSyncTxt"></div><div style="height:6px;background:rgba(255,255,255,.25);border-radius:3px;margin-top:6px;overflow:hidden"><div id="ifoSyncBar" style="height:100%;width:0;background:#7fb0ff;transition:width .4s"></div></div>';
    document.body.appendChild(pill); return pill;
  }
  function loadSync() { // 필요할 때만 불러온다
    if (window.IfoSync) return Promise.resolve(window.IfoSync);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'data_sync.js?v=3';
      s.onload = function () { res(window.IfoSync); }; s.onerror = rej; document.head.appendChild(s);
    });
    return loading;
  }
  // 진행 중이 아닐 때도 마지막 업데이트 상태를 작게 보여 준다(누르면 /update).
  function idle() {
    var e = el(); e.style.opacity = '.85';
    var bar = document.getElementById('ifoSyncBar'); bar.parentNode.style.display = 'none';
    var show = function (ok) {
      var old = !ok || Date.now() - Date.parse(ok) > 3 * 86400000;
      if (!old) { e.hidden = true; return; } // (깜빡임 방지: 판단이 끝난 뒤에만 숨김/표시를 바꾼다) // 필요할 때만: 업데이트 중이거나, 데이터가 없거나 오래됐을 때
      document.getElementById('ifoSyncTxt').textContent = ok ? ifoT('sync_data', '데이터') + ' ' + (old ? ifoT('sync_old', '오래됨 · ') : '') + ok.slice(5, 16).replace('T', ' ') : ifoT('sync_need', '데이터 업데이트 필요');
      if (ok && navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (u) { var t = document.getElementById('ifoSyncTxt'); if (t && u && u.usage) t.textContent += ' · ' + (u.usage >= 1073741824 ? (u.usage / 1073741824).toFixed(1) + 'GB' : Math.round(u.usage / 1048576) + 'MB'); }).catch(function () { });
      e.hidden = false; e.style.background = '#b4540a';
    };
    if (window.PubData) PubData.state().then(function (st) { show(st.lastOk); }); else show('');
  }
  var resuming = false;
  function tick() {
    var p = ls('ifo_sync_progress');
    // 진행 중인데 6초 넘게 갱신이 없으면(하던 화면을 닫거나 옮김) 이 화면이 이어받는다
    if (p && p.running && Date.now() - p.ts > 6000 && ls('ifo_sync_state') && !resuming) {
      resuming = true;
      loadSync().then(function (S) { return S.resume(); }).catch(function () { }).then(function () { resuming = false; });
    }
    if (!p || !p.running || Date.now() - p.ts > 8000) { idle(); return; }
    var e = el(); e.hidden = false; e.style.opacity = '1'; e.style.background = '#2b2f3a'; document.getElementById('ifoSyncBar').parentNode.style.display = '';
    document.getElementById('ifoSyncTxt').textContent = ifoT('sync_pct', '데이터 업데이트 ' + p.pct + '%', { p: p.pct }) + (p.stage ? ' · ' + p.stage : '');
    document.getElementById('ifoSyncBar').style.width = p.pct + '%';
  }
  function start() {
    var p = ls('ifo_sync_progress');
    if (!(p && p.running)) { var c = ls('ifo_sync_cfg'); if (c && c.auto === 'on') loadSync().then(function (S) { return S.maybeAuto(); }).catch(function () { }); }
    tick(); timer = setInterval(tick, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
