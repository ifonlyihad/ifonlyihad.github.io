window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
/* 12 템플릿 관리 — 시안 원본 마크업. 목록·가져오기·삭제는 기존 API(/api/pf_templates). */
(function () {
  'use strict';
  var V = window.V3, X = window.HX; if (!V || !X) return;
  var sec = document.getElementById('templates'), n = V.n, st = { scope: 'public', q: '', list: [] };
  function req(method, url, body) {
    return V.authed().then(function (a) {
      if (!a) return fetch(url, { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || j.message || 'HTTP ' + r.status); return j; }); });
      return new Promise(function (res, rej) { var x = new XMLHttpRequest(); x.open(method, url, true); x.withCredentials = true; if (body) x.setRequestHeader('Content-Type', 'application/json'); x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) { } if (x.status < 200 || x.status >= 300) return rej(new Error(j.error || j.message || 'HTTP ' + x.status)); res(j); }; x.onerror = function () { rej(new Error('network')); }; x.send(body ? JSON.stringify(body) : null); });
    });
  }
  X.goBtns(sec, { '내 포트폴리오': 'portfolio.html' });
  var lib = sec.querySelector('.card-ledger'), grid = lib.querySelector('.xl\\:grid-cols-4'), tpl = grid.children[0].cloneNode(true), chips = lib.querySelectorAll('.chip'), q = lib.querySelector('input'), cnt = lib.querySelector('.eyebrow + p');
  var SC = ['public', 'mine']; chips[0].textContent = (__T('s12.k001', '공개 템플릿')); chips[1].textContent = (__T('s12.k002', '내 템플릿')); for (var i = chips.length - 1; i >= 2; i--) chips[i].remove(); chips = lib.querySelectorAll('.chip');
  X.set(lib.querySelector('.eyebrow'), (__T('s12.k003', 'IFonly · 템플릿 라이브러리')));
  function hold(t) { var o = []; (t.accounts || []).forEach(function (a) { (a.holdings || []).forEach(function (h) { o.push(h); }); }); return o; }
  function hay(t) { return [t.title, t.description, t.author, hold(t).map(function (h) { return h.name; }).join(' ')].join(' ').toLowerCase(); }
  var ov = document.createElement('div'); ov.className = 'fixed inset-0 z-[2147483100] hidden items-center justify-center bg-black/40 p-4'; ov.innerHTML = '<div class="card-ledger max-h-[85vh] w-full max-w-[460px] overflow-y-auto p-5" role="dialog" aria-modal="true"><div id="tpBody"></div></div>'; sec.appendChild(ov);
  var body = ov.querySelector('#tpBody'); function open(h) { body.innerHTML = h; ov.classList.remove('hidden'); ov.classList.add('flex'); } function close() { ov.classList.add('hidden'); ov.classList.remove('flex'); }
  ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
  var toast = document.createElement('p'); toast.className = 'mt-3 rounded-xl border border-line bg-sageSoft/40 px-4 py-2.5 text-[10px] text-forest'; toast.hidden = true; sec.appendChild(toast);
  function say(m) { toast.textContent = m; toast.hidden = false; setTimeout(function () { toast.hidden = true; }, 5000); }
  function draw() {
    var l = st.list.filter(function (t) { return !st.q || hay(t).indexOf(st.q) >= 0; });
    X.set(cnt, (st.scope === 'mine' ? (__T('s12.k002', '내 템플릿') + ' ') : (__T('s12.k001', '공개 템플릿') + ' ')) + st.list.length + (__T('s12.k004', '개 · 내 포트폴리오로 가져올 수 있어요')));
    if (!l.length) { grid.innerHTML = ''; var e = X.empty(sec, (__T('s12.k005', '조건에 맞는 템플릿이 없어요.'))); e.className += ' sm:col-span-2 xl:col-span-4'; grid.appendChild(e); return; }
    X.fill(grid, tpl, l, function (a, t) {
      var hs = hold(t), tot = (t.accounts || []).reduce(function (s, x) { return s + n(x.amount_krw); }, 0), sp = a.querySelectorAll('.justify-between > span');
      X.set(sp[0], st.scope === 'mine' ? (__T('s12.k002', '내 템플릿')) : (t.author || (__T('s12.k006', '공개')))); X.set(sp[1], (__T('s12.k007', '종목') + ' ') + hs.length + (__T('s12.k008', '개'))); X.set(a.querySelector('h3'), t.title || (__T('s12.k009', '이름 없음'))); X.set(a.querySelector('h3 + p'), t.description || (__T('s12.k010', '설명이 없어요.')));
      X.set(a.querySelector('.border-t p'), (__T('s12.k011', '계좌') + ' ') + (t.accounts || []).length + (__T('s12.k008', '개')) + (tot > 0 ? (' ' + __T('s12.k012', '· 작성 시점 금액') + ' ') + V.man(tot) : ''));
      var b = a.querySelectorAll('button'); X.set(b[0], (__T('s12.k013', '구성 미리보기'))); X.set(b[1], (__T('s12.k014', '가져오기')));
      b[0].addEventListener('click', function () { preview(t, hs); }); b[1].addEventListener('click', function () { imp(t); });
    });
  }
  function preview(t, hs) {
    open('<h3 class="text-[13px] font-semibold text-ink"></h3><ul class="mt-3 space-y-1 text-[10px] text-ink2" id="tpUl"></ul><div class="mt-4 flex justify-end gap-2" id="tpAct"></div>');
    body.querySelector('h3').textContent = t.title || (__T('s12.k013', '구성 미리보기'));
    var ul = body.querySelector('#tpUl'); (hs.length ? hs : [{ name: (__T('s12.k015', '등록된 종목이 없어요.')) }]).slice(0, 30).forEach(function (h) { var li = document.createElement('li'); li.className = 'flex justify-between gap-3 border-b border-line pb-1'; li.innerHTML = '<span></span><span class="num text-quiet"></span>'; li.children[0].textContent = h.name || h.code || ''; li.children[1].textContent = h.weight != null ? h.weight + '%' : h.quantity != null ? h.quantity + (__T('s12.k016', '주')) : ''; ul.appendChild(li); });
    var act = body.querySelector('#tpAct'); if (st.scope === 'mine') { var d = document.createElement('button'); d.type = 'button'; d.className = 'btn-quiet px-3 py-2 text-[10px]'; d.textContent = (__T('s12.k017', '삭제')); d.onclick = function () { del(t); }; act.appendChild(d); }
    var c = document.createElement('button'); c.type = 'button'; c.className = 'btn-quiet px-3 py-2 text-[10px]'; c.textContent = (__T('s12.k018', '닫기')); c.onclick = close; act.appendChild(c);
  }
  function imp(t) {
    req('GET', '/api/portfolios').then(function (d) { return d.portfolios || []; }).catch(function () { return []; }).then(function (pfs) {
      open(('<h3 class="text-[13px] font-semibold text-ink">' + __T('s12.k019', '어느 포트폴리오에 저장할까요?') + '</h3><p class="mt-1 text-[10px] text-quiet" id="tpDesc"></p><label class="mt-3 block text-[9px] text-quiet">' + __T('s12.k020', '저장할 포트폴리오') + '<select id="tpTarget" class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink"></select></label><label class="mt-3 block text-[9px] text-quiet" id="tpNameL">' + __T('s12.k021', '새 포트폴리오 이름') + '<input id="tpName" class="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink"></label><p class="mt-2 text-[10px] text-bad" id="tpErr"></p><div class="mt-4 flex justify-end gap-2"><button type="button" class="btn-quiet px-3 py-2 text-[10px]" id="tpNo">' + __T('s12.k022', '취소') + '</button><button type="button" class="btn-primary px-3 py-2 text-[10px]" id="tpGo">' + __T('s12.k023', '저장') + '</button></div>'));
      body.querySelector('#tpDesc').textContent = '「' + (t.title || '') + (__T('s12.k024', '」의 계좌와 종목을 선택한 포트폴리오에 추가해요. 기존 계좌는 바뀌지 않아요.'));
      var sel = body.querySelector('#tpTarget'); pfs.forEach(function (p, i) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; if (!i) o.selected = true; sel.appendChild(o); }); var no = document.createElement('option'); no.value = 'new'; no.textContent = (__T('s12.k025', '새 포트폴리오 만들기')); if (!pfs.length) no.selected = true; sel.appendChild(no);
      var nm = body.querySelector('#tpName'), nl = body.querySelector('#tpNameL'), sync = function () { nl.style.display = sel.value === 'new' ? '' : 'none'; }; sel.onchange = sync; sync(); body.querySelector('#tpNo').onclick = close;
      body.querySelector('#tpGo').onclick = function () {
        var isNew = sel.value === 'new', name = nm.value.trim(), go = body.querySelector('#tpGo'); if (isNew && !name) { body.querySelector('#tpErr').textContent = (__T('s12.k026', '새 포트폴리오 이름을 입력해 주세요.')); return; }
        go.disabled = true; var pname = isNew ? name : sel.options[sel.selectedIndex].text;
        req('POST', '/api/pf_templates/' + encodeURIComponent(t.id) + 'import.html', { portfolio_id: isNew ? 0 : Number(sel.value), name: isNew ? name : '', accounts: (t.accounts || []).map(function (a, i) { return { index: i, amount_krw: a.amount_krw }; }) })
          .then(function () { close(); say('「' + pname + (__T('s12.k027', '」에 저장했어요.'))); }).catch(function (e) { go.disabled = false; body.querySelector('#tpErr').textContent = e.message; });
      };
    });
  }
  function del(t) {
    open(('<h3 class="text-[13px] font-semibold text-ink">' + __T('s12.k028', '템플릿 삭제') + '</h3><p class="mt-1 text-[10px] text-quiet" id="tpDesc"></p><p class="mt-2 text-[10px] text-bad" id="tpErr"></p><div class="mt-4 flex justify-end gap-2"><button type="button" class="btn-quiet px-3 py-2 text-[10px]" id="tpNo">' + __T('s12.k022', '취소') + '</button><button type="button" class="btn-primary px-3 py-2 text-[10px]" id="tpGo">' + __T('s12.k017', '삭제') + '</button></div>'));
    body.querySelector('#tpDesc').textContent = '「' + (t.title || '') + (__T('s12.k029', '」을(를) 삭제할까요? 이미 가져간 포트폴리오에는 영향이 없고, 되돌릴 수 없어요.'));
    body.querySelector('#tpNo').onclick = close; body.querySelector('#tpGo').onclick = function () { req('DELETE', '/api/pf_templates/' + encodeURIComponent(t.id)).then(function () { close(); say((__T('s12.k030', '삭제했어요.'))); load(); }).catch(function (e) { body.querySelector('#tpErr').textContent = e.message; }); };
  }
  function load() { return req('GET', '/api/pf_templates?scope=' + st.scope).then(function (l) { st.list = Array.isArray(l) ? l : []; draw(); }).catch(function (e) { st.list = []; draw(); X.fail(sec, e); }); }
  q.addEventListener('input', function () { st.q = q.value.trim().toLowerCase(); draw(); });
  chips.forEach(function (c, i) { c.addEventListener('click', function () { st.scope = SC[i]; chips.forEach(function (x, j) { x.classList.toggle('chip-active', j === i); x.setAttribute('aria-pressed', j === i); }); load(); }); });
  load();
})();
