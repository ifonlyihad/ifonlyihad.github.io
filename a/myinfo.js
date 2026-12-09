window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
// 내 정보(새 화면) + Local DB 공통 처리. 로그인하지 않아도 모든 데이터는 이 브라우저(Local DB)에 저장되고,
// 로그인하면 사용자가 동의한 뒤에만 서버 계정으로 옮긴다(중복은 건너뛰고, 충돌은 덮어쓰지 않는다).
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const status = (t, bad) => { const e = $('status'); e.textContent = t || ''; e.className = 'status' + (bad ? ' sc-bad' : ''); };
const VIEW = (() => { const v = new URLSearchParams(location.search).get('v'); return ['profile', 'analyses', 'fav', 'data', 'account'].includes(v) ? v : 'profile'; })();
const TITLES = { profile: [(__T('myinfo.k001', '내 프로필')), (__T('myinfo.k002', '홈에서 입력한 정보와 같은 곳에 저장되며, 여기서 바꾸면 홈에도 반영됩니다.'))], analyses: [(__T('myinfo.k003', '저장한 분석')), (__T('myinfo.k004', '은퇴·ETF 세후·홈 조건 분석을 다시 불러와 조건을 바꿀 수 있습니다.'))], fav: [(__T('myinfo.k005', '관심 템플릿')), (__T('myinfo.k006', '나중에 내 조건으로 복사할 공개 템플릿입니다.'))], data: [(__T('myinfo.k007', '데이터 관리')), (__T('myinfo.k008', 'Local DB 확인, 백업·복원, 중복 확인, 서버 동기화 상태를 봅니다.'))], account: [(__T('myinfo.k009', '로그인 및 계정 관리')), (__T('myinfo.k010', '로그인은 선택입니다. 로그인하면 계정에 저장하고 다른 기기에서 쓸 수 있습니다.'))] };

// ---------- Local DB
const rd = k => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v; } catch (e) { return null; } };
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { status((__T('myinfo.k011', '이 브라우저에 저장하지 못했습니다(저장 공간 차단/부족).')), true); return false; } };
const SRC = [
  { kind: 'template', key: 'ifonlyi.scn.my.v1', label: (__T('myinfo.k012', '내 템플릿')) },
  { kind: 'analysis_plan', key: 'ifonlyi.plan.scenarios.v1', label: (__T('myinfo.k013', '은퇴 분석')), open: id => `/local/plan?load=${encodeURIComponent('p:' + id)}` },
  { kind: 'analysis_etf', key: 'ifonlyi.etf.templates.v1', label: (__T('myinfo.k014', 'ETF 세후 분석')), open: id => `/local/etf-tax?load=${encodeURIComponent(id)}` },
  { kind: 'analysis_home', key: 'ifonlyi.home.templates.v1', label: (__T('myinfo.k015', '홈 조건 분석')), open: id => `/local/plan?load=${encodeURIComponent('h:' + id)}` },
];
const DB_KEYS = ['ifonlyi.profile.v1', 'ifonlyi.myinfo.v1', 'ifonlyi.scn.my.v1', 'ifonlyi.scn.fav.v1', 'ifonlyi.scn.cmp.v1', 'ifonlyi.plan.scenarios.v1', 'ifonlyi.etf.templates.v1', 'ifonlyi.home.templates.v1', 'ifonlyi.owner.v1'];
const KEY_LABEL = { 'ifonlyi.profile.v1': (__T('myinfo.k016', '기본 프로필')), 'ifonlyi.myinfo.v1': (__T('myinfo.k017', '관심 분야')), 'ifonlyi.scn.my.v1': (__T('myinfo.k012', '내 템플릿')), 'ifonlyi.scn.fav.v1': (__T('myinfo.k005', '관심 템플릿')), 'ifonlyi.scn.cmp.v1': (__T('myinfo.k018', '임시 비교 목록')), 'ifonlyi.plan.scenarios.v1': (__T('myinfo.k013', '은퇴 분석')), 'ifonlyi.etf.templates.v1': (__T('myinfo.k014', 'ETF 세후 분석')), 'ifonlyi.home.templates.v1': (__T('myinfo.k015', '홈 조건 분석')), 'ifonlyi.owner.v1': (__T('myinfo.k019', '공개 확인용 식별값')) };
const nameOf = it => it.name || it.title || String(it.id);
function localItems() {
  const out = [];
  SRC.forEach(s => { const l = rd(s.key); (Array.isArray(l) ? l : []).forEach(it => { if (it && it.id != null) out.push({ kind: s.kind, id: String(it.id), name: nameOf(it), payload: JSON.stringify(it) }); }); });
  (Array.isArray(rd('ifonlyi.scn.fav.v1')) ? rd('ifonlyi.scn.fav.v1') : []).forEach(id => out.push({ kind: 'favorite', id: String(id), name: String(id), payload: JSON.stringify({ id }) }));
  const p = rd('ifonlyi.profile.v1'); if (p && typeof p === 'object') out.push({ kind: 'profile', id: 'profile', name: (__T('myinfo.k016', '기본 프로필')), payload: JSON.stringify(p) });
  return out;
}
function applyServerItem(it) {
  let obj; try { obj = JSON.parse(it.payload); } catch (e) { return false; }
  if (it.kind === 'profile') return wr('ifonlyi.profile.v1', obj);
  if (it.kind === 'favorite') { const f = rd('ifonlyi.scn.fav.v1'); const l = Array.isArray(f) ? f : []; if (!l.includes(it.id)) l.push(it.id); return wr('ifonlyi.scn.fav.v1', l); }
  const s = SRC.find(x => x.kind === it.kind); if (!s) return false;
  const l = Array.isArray(rd(s.key)) ? rd(s.key) : []; const i = l.findIndex(z => String(z.id) === it.id);
  if (i >= 0) l[i] = obj; else l.push(obj); return wr(s.key, l);
}

// ---------- AG Grid
function showGrid(id, cols, rows, emptyMsg) {
  const el = $(id);
  if (!rows.length) { el.innerHTML = `<p class="muted-small">${emptyMsg}</p>`; return; }
  if (!(window.agGrid && agGrid.createGrid)) { el.innerHTML = ('<p class="muted-small sc-bad">' + __T('myinfo.k020', 'AG Grid를 불러오지 못했습니다. 페이지를 새로 고친 뒤 다시 시도하고 Ctrl+F5로 새로고침하세요.') + '</p>'); return; }
  el.innerHTML = ''; const box = document.createElement('div'); box.className = 'ag-theme-quartz'; box.style.width = '100%'; el.appendChild(box);
  const columnDefs = cols.map(c => c.act ? { headerName: c.headerName, field: c.field, sortable: false, filter: false, minWidth: c.minWidth || 220, flex: 2, cellRenderer: p => { const d = document.createElement('div'); d.className = 'sc-acts'; d.innerHTML = p.value; return d; } }
    : { headerName: c.headerName, field: c.field, minWidth: c.minWidth || 90, flex: c.flex || 1 });
  agGrid.createGrid(box, { columnDefs, rowData: rows, domLayout: 'autoHeight', defaultColDef: { sortable: true, filter: true, resizable: true, wrapText: true, autoHeight: true } });
}
const btn = (a, id, label, cls) => `<button class="${cls || 'secondary'}" data-a="${a}" data-id="${esc(id)}">${label}</button>`;

// ---------- 1. 내 프로필 (홈과 같은 키: ifonlyi.profile.v1)
const OPT = {
  age: [(__T('myinfo.k021', '40대 후반')), (__T('myinfo.k022', '50대 초반')), (__T('myinfo.k023', '50대 후반')), (__T('myinfo.k024', '60대 초반')), (__T('myinfo.k025', '60대 중반 이상'))], status: [(__T('myinfo.k026', '직장인')), (__T('myinfo.k027', '자영업')), (__T('myinfo.k028', '은퇴'))], health: [(__T('myinfo.k029', '직장가입자')), (__T('myinfo.k030', '지역가입자')), (__T('myinfo.k031', '피부양자')), (__T('myinfo.k032', '잘 모르겠음'))],
  assets: [(__T('myinfo.k033', '예금·적금')), (__T('myinfo.k034', '국내 주식·ETF')), (__T('myinfo.k035', '해외 주식·ETF')), (__T('myinfo.k036', '국내상장 미국 ETF')), (__T('myinfo.k037', '연금'))], wealth: [(__T('myinfo.k038', '1억')), (__T('myinfo.k039', '2억')), (__T('myinfo.k040', '3억')), (__T('myinfo.k041', '5억')), (__T('myinfo.k042', '5억 이상'))], expense: [(__T('myinfo.k043', '100만')), (__T('myinfo.k044', '200만')), (__T('myinfo.k045', '300만')), (__T('myinfo.k046', '500만')), (__T('myinfo.k047', '500만 이상'))],
  income: [(__T('myinfo.k044', '200만')), (__T('myinfo.k045', '300만')), (__T('myinfo.k046', '500만')), (__T('myinfo.k048', '700만'))], property: [(__T('myinfo.k038', '1억')), (__T('myinfo.k040', '3억')), (__T('myinfo.k041', '5억')), (__T('myinfo.k049', '10억'))], interest: [(__T('myinfo.k028', '은퇴')), (__T('myinfo.k050', 'ETF 세후 수익')), (__T('myinfo.k051', '금융소득')), (__T('myinfo.k052', '건강보험료')), (__T('myinfo.k053', '세금 최적화'))],
};
function fillProfile() {
  const p = rd('ifonlyi.profile.v1') || {}, my = rd('ifonlyi.myinfo.v1') || {};
  [['age', 'p_age'], ['status', 'p_status'], ['health', 'p_health'], ['wealth', 'p_wealth'], ['expense', 'p_expense'], ['income', 'p_income'], ['property', 'p_property']].forEach(([k, id]) => {
    $(id).innerHTML = ('<option value="">' + __T('myinfo.k054', '선택 안 함') + '</option>') + OPT[k].map(o => `<option>${esc(o)}</option>`).join(''); $(id).value = OPT[k].includes(p[k]) ? p[k] : '';
  });
  $('p_assets').innerHTML = OPT.assets.map(o => `<option${(p.assets || []).includes(o) ? ' selected' : ''}>${esc(o)}</option>`).join('');
  $('p_interest').innerHTML = OPT.interest.map(o => `<option${(my.interest || []).includes(o) ? ' selected' : ''}>${esc(o)}</option>`).join('');
}
$('profSave').onclick = () => {
  const p = rd('ifonlyi.profile.v1') || {};
  [['age', 'p_age'], ['status', 'p_status'], ['health', 'p_health'], ['wealth', 'p_wealth'], ['expense', 'p_expense'], ['income', 'p_income'], ['property', 'p_property']].forEach(([k, id]) => { p[k] = $(id).value; });
  p.assets = Array.from($('p_assets').selectedOptions).map(o => o.value);
  const ok1 = wr('ifonlyi.profile.v1', p), ok2 = wr('ifonlyi.myinfo.v1', { interest: Array.from($('p_interest').selectedOptions).map(o => o.value) });
  if (ok1 && ok2) status((__T('myinfo.k055', '프로필을 저장했습니다. 홈 화면에도 반영됩니다.')));
};

// ---------- 2. 저장한 분석
function renderAnalyses() {
  const rows = [];
  SRC.filter(s => s.open).forEach(s => (Array.isArray(rd(s.key)) ? rd(s.key) : []).forEach(it => rows.push({ k: s.label, n: nameOf(it), d: it.savedAt || (it.at ? new Date(it.at).toLocaleString('ko-KR') : '-'), b: btn('open', s.open(String(it.id)), (__T('myinfo.k056', '불러오기')), '') + btn('delan', s.key + '|' + it.id, (__T('myinfo.k057', '삭제'))) })));
  showGrid('anList', [{ headerName: (__T('myinfo.k058', '종류')), field: 'k' }, { headerName: (__T('myinfo.k059', '이름')), field: 'n', flex: 3 }, { headerName: (__T('myinfo.k060', '저장일')), field: 'd', flex: 2 }, { headerName: '', field: 'b', act: true }], rows, (__T('myinfo.k061', '저장한 분석이 없습니다. 은퇴 생활비 계획·ETF 세후 비교 화면에서 “템플릿 저장”을 누르면 여기에 나옵니다. (세금·건보료 계산 화면은 아직 저장 기능이 없습니다.)')));
}

// ---------- 3. 관심 템플릿
async function renderFav() {
  const f = Array.isArray(rd('ifonlyi.scn.fav.v1')) ? rd('ifonlyi.scn.fav.v1') : [];
  let names = {};
  try { const l = await (await fetch('/api/v1/public/taxcalc/templates', { cache: 'no-store' })).json(); (Array.isArray(l) ? l : []).forEach(t => { names['lib:' + t.id] = t; }); } catch (e) { }
  showGrid('favList', [{ headerName: (__T('myinfo.k062', '템플릿')), field: 'n', flex: 3 }, { headerName: (__T('myinfo.k063', '작성일')), field: 'd' }, { headerName: '', field: 'b', act: true }],
    f.map(id => ({ n: names[id] ? names[id].name : id + (Object.keys(names).length ? (' ' + __T('myinfo.k064', '(공개가 취소되었거나 없는 템플릿)')) : ''), d: names[id] ? String(names[id].created_at || '').slice(0, 10) : '-', b: (names[id] ? btn('copyfav', id, (__T('myinfo.k065', '복사하기')), '') : '') + btn('unfav', id, (__T('myinfo.k066', '관심 해제'))) })), (__T('myinfo.k067', '관심 등록한 템플릿이 없습니다. “템플릿 도서관”에서 관심 등록을 누르세요.')));
}

// ---------- 4. 데이터 관리
function renderDb() {
  const rows = DB_KEYS.map(k => { const raw = localStorage.getItem(k); const v = rd(k); return { n: KEY_LABEL[k], k, c: raw == null ? (__T('myinfo.k068', '없음')) : Array.isArray(v) ? v.length + (__T('myinfo.k069', '개')) : (__T('myinfo.k070', '있음')), s: raw == null ? '0' : new Blob([raw]).size.toLocaleString('ko-KR') + (' ' + __T('myinfo.k071', '바이트')) }; });
  showGrid('dbList', [{ headerName: (__T('myinfo.k072', '데이터')), field: 'n', flex: 2 }, { headerName: (__T('myinfo.k073', '저장 위치(키)')), field: 'k', flex: 3 }, { headerName: (__T('myinfo.k074', '항목')), field: 'c' }, { headerName: (__T('myinfo.k075', '크기')), field: 's' }], rows, '');
}
$('bkDown').onclick = () => {
  const data = { app: 'ifonlyi', version: 1, exportedAt: new Date().toISOString(), data: {} };
  DB_KEYS.filter(k => k !== 'ifonlyi.owner.v1').forEach(k => { const v = rd(k); if (v != null) data.data[k] = v; });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = `ifonlyi-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove(); status((__T('myinfo.k076', '백업 파일을 만들었습니다.')));
};
$('bkFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!d || d.app !== 'ifonlyi' || !d.data) throw Error((__T('myinfo.k077', 'IFOnlyI 백업 파일이 아닙니다.')));
    let added = 0, same = 0; const conflicts = [];
    Object.keys(d.data).filter(k => DB_KEYS.includes(k) && k !== 'ifonlyi.owner.v1').forEach(k => {
      const inc = d.data[k], cur = rd(k);
      if (Array.isArray(inc)) {
        const base = Array.isArray(cur) ? cur : [];
        inc.forEach(it => {
          if (it && typeof it === 'object' && it.id != null) {
            const ex = base.find(z => z && String(z.id) === String(it.id));
            if (!ex) { base.push(it); added++; } else if (JSON.stringify(ex) === JSON.stringify(it)) same++; else conflicts.push(`${KEY_LABEL[k]}: ${nameOf(it)}`);
          } else if (!base.includes(it)) { base.push(it); added++; } else same++;
        });
        wr(k, base);
      } else if (cur == null) { wr(k, inc); added++; } else if (JSON.stringify(cur) === JSON.stringify(inc)) same++; else conflicts.push(KEY_LABEL[k] + (__T('myinfo.k078', '(현재 값 유지)')));
    });
    status(`${__T('myinfo.k079', '복원했습니다. 새로 추가 {p0}개, 이미 같음 {p1}개, 충돌 {p2}개(덮어쓰지 않고 현재 값을 유지)', {p0: (added), p1: (same), p2: (conflicts.length)})}`);
    $('dataOut').innerHTML = conflicts.length ? `<h3>${__T('myinfo.k080', '충돌 항목(현재 값 유지)')}</h3><ul class="warnings">${conflicts.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : '';
    renderDb();
  } catch (err) { status((__T('myinfo.k081', '복원하지 못했습니다:') + ' ') + err.message, true); }
  e.target.value = '';
};
$('dupCheck').onclick = () => {
  const rows = [];
  SRC.forEach(s => {
    const l = Array.isArray(rd(s.key)) ? rd(s.key) : [], seen = {};
    l.forEach(it => { const c = Object.assign({}, it); delete c.id; delete c.name; delete c.createdAt; delete c.at; delete c.savedAt; delete c.date; const sig = JSON.stringify(c); (seen[sig] = seen[sig] || []).push(it); });
    Object.values(seen).filter(g => g.length > 1).forEach(g => g.slice(1).forEach(it => rows.push({ k: s.label, n: nameOf(it), o: nameOf(g[0]), b: btn('deldup', s.key + '|' + it.id, (__T('myinfo.k082', '이 중복 삭제'))) })));
  });
  showGrid('dataOut', [{ headerName: (__T('myinfo.k058', '종류')), field: 'k' }, { headerName: (__T('myinfo.k083', '중복된 항목')), field: 'n', flex: 2 }, { headerName: (__T('myinfo.k084', '같은 내용의 먼저 저장된 항목')), field: 'o', flex: 2 }, { headerName: '', field: 'b', act: true }], rows, (__T('myinfo.k085', '중복 데이터가 없습니다.')));
};
$('syncCheck').onclick = async () => {
  try {
    const me = await loginState(); if (!me) { $('dataOut').innerHTML = ('<p class="muted-small">' + __T('myinfo.k086', '로그인하지 않았습니다. 지금은 이 브라우저(Local DB)에만 저장됩니다. 로그인하면 “로그인 및 계정 관리”에서 계정으로 옮길 수 있습니다.') + '</p>'); return; }
    const r = await syncCall(false, {}); $('dataOut').innerHTML = `<p>${__T('myinfo.k087', '서버 동기화 상태: 이 브라우저 항목 중 이미 같은 것 {p0}개, 서버에 없어 옮길 것 {p1}개, 충돌 {p2}개', {p0: (r.same.length), p1: (r.added.length), p2: (r.conflicts.length)})}</p>`;
  } catch (e) { status(e.message, true); }
};

// ---------- 5. 로그인/계정 + 서버 동기화
async function loginState() { try { const r = await fetch('/api/v1/auth/me', { credentials: 'same-origin', cache: 'no-store' }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; } }
async function syncCall(apply, resolve) {
  const r = await fetch('/api/v1/taxcalc/mydata/sync', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: localItems(), apply, resolve }) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Error((typeof d.error === 'string' && d.error) || `${__T('myinfo.k088', '서버 동기화 실패 ({p0})', {p0: (r.status)})}`); return d;
}
let lastPreview = null;
async function renderAccount() {
  const me = await loginState();
  $('loginBadge').textContent = me ? (__T('myinfo.k089', '로그인됨')) : (__T('myinfo.k090', '로그인하지 않음(Local DB)'));
  const providerLabel = me && ({naver:(__T('myinfo.k091', '네이버')),google:'Google',password:(__T('myinfo.k092', '이메일·비밀번호'))}[me.login_provider] || (__T('myinfo.k093', '계정')));
  const loginEmailRow = me && me.login_provider === 'naver' ? '' : (me && me.email && !String(me.email).endsWith('.ifonlyi.invalid') ? `<p>${__T('myinfo.k094', '로그인 이메일:')} <b>${esc(me.email)}</b></p>` : '');
  const naverIdNote = me && me.login_provider === 'naver' ? ('<p class="muted-small">' + __T('myinfo.k095', '네이버 로그인은 네이버가 발급한 고유 식별자로 확인합니다. 네이버는 실제 네이버 ID 문자열을 서비스에 제공하지 않습니다.') + '</p>') : '';
  $('acctInfo').innerHTML = me ? `<p><b>${__T('myinfo.k096', '로그인 상태')}</b>${providerLabel ? ` ${__T('myinfo.k099', '· {p0} 로그인', {p0: (esc(providerLabel))})}` : ''}</p><p>${__T('myinfo.k097', 'IFONLYI 사용자:')} <b>${esc(me.display_name || (__T('myinfo.k100', '이름 없음')))}</b></p>${loginEmailRow}${naverIdNote}<p class="muted-small">${__T('myinfo.k098', '로그인 사용자: 서버 DB에 저장하고 다른 기기에서도 씁니다. 템플릿 공개·공유도 계정과 함께 관리할 수 있습니다.')}</p>` : ('<p><b>' + __T('myinfo.k101', '로그인하지 않음') + '</b></p><p class="muted-small">' + __T('myinfo.k102', '비로그인 사용자: 프로필·입력 조건·계산 결과·내 템플릿·임시 비교 목록이 모두 이 브라우저(Local DB)에 저장됩니다. 로그인 없이 핵심 기능을 그대로 쓸 수 있습니다.') + '</p>');
  $('goLogin').hidden = !!me; $('doLogout').hidden = !me; $('doWithdraw').hidden = !me; $('withdrawNote').hidden = !me; $('syncBox').hidden = !me; $('socialLinks').hidden = !me;
  if (me) {
    try {
      const ir = await fetch('/api/v1/auth/identities', { credentials: 'same-origin', cache: 'no-store' });
      const idata = await ir.json(); if (!ir.ok) throw Error(idata.error || (__T('myinfo.k103', '연결 계정 조회 실패')));
      const linked = idata.identities || {};
      $('unlinkGoogle').hidden = !linked.google; $('unlinkNaver').hidden = !linked.naver;
      $('socialStatus').textContent = (__T('myinfo.k104', '현재 계정에 남아 있는 소셜 연결:') + ' ') + (Object.keys(linked).length ? Object.keys(linked).map(k => k === 'google' ? 'Google' : (__T('myinfo.k091', '네이버'))).join(', ') : (__T('myinfo.k068', '없음')));
      $('socialIdentityDetails').innerHTML = Object.entries(linked).map(([k,v]) => { const label = k === 'naver' ? (__T('myinfo.k091', '네이버')) : 'Google'; const subject = v && v.provider_subject ? esc(v.provider_subject) : (__T('myinfo.k105', '확인 불가')); if (k === 'naver') return `<p><b>${__T('myinfo.k106', '네이버 고유 식별자(response.id):')}</b> <code>${subject}</code><br><span>${__T('myinfo.k107', '※ 네이버는 실제 로그인 아이디(네이버 ID 문자열)나 별도의 로그인 이메일을 제공하지 않습니다. Gmail 등 프로필 이메일은 로그인 아이디가 아닙니다.')}</span></p>`; const email = v && v.email ? esc(v.email) : (__T('myinfo.k108', '제공되지 않음')); return `<p><b>${__T('myinfo.k109', '{p0} 로그인 이메일:', {p0: (label)})}</b> ${email}<br><b>${__T('myinfo.k110', '{p0} 고유 식별자:', {p0: (label)})}</b> <code>${subject}</code></p>`; }).join('');
    } catch (e) { $('socialStatus').textContent = e.message; }
  }
}
$('goLogin').onclick = () => { location.href = '/#login'; };
async function disconnectProvider(provider) { const label = provider === 'google' ? 'Google' : (__T('myinfo.k091', '네이버')); if (!confirm(`${__T('myinfo.k111', '{p0} 로그인 연결을 이 IFONLYI 계정에서 완전히 삭제할까요? 삭제 후 로그아웃하고 다시 {p1} 로그인하면 기존 계정과 별도의 새 IFONLYI 계정으로 로그인됩니다. 기존 계정 데이터는 삭제되지 않습니다.', {p0: (label), p1: (label)})}`)) return; try { const r = await fetch(`/api/v1/auth/identities/${provider}`, {method:'DELETE', credentials:'same-origin'}); const d = await r.json().catch(()=>({})); if (!r.ok) throw Error(d.error || (__T('myinfo.k112', '연결 해제 실패'))); status(`${__T('myinfo.k113', '{p0} 연결을 삭제했습니다. 로그아웃 후 다시 {p1} 로그인하면 별도 계정으로 시작합니다.', {p0: (label), p1: (label)})}`); await renderAccount(); } catch(e) { status(e.message, true); } }
$('unlinkGoogle').onclick = () => disconnectProvider('google');
$('unlinkNaver').onclick = () => disconnectProvider('naver');
$('doLogout').onclick = async () => { try { await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) { } renderAccount(); };
$('doWithdraw').onclick = async () => { const word = prompt((__T('myinfo.k114', '회원 탈퇴를 진행하려면 탈퇴라고 입력하세요. 계정의 서버 데이터는 복구할 수 없습니다.'))); if (word !== '탈퇴') return; try { const r = await fetch('/api/v1/auth/withdraw', { method:'DELETE', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({confirm:word}) }); const d = await r.json().catch(()=>({})); if (!r.ok) throw Error(d.error || (__T('myinfo.k115', '회원 탈퇴 실패'))); alert((__T('myinfo.k116', 'IFONLYI 회원 탈퇴가 완료되었습니다.\n\n')) + (d.provider_token_note || '')); location.href = '/local'; } catch(e) { status(e.message, true); } };
$('syncPreview').onclick = async () => {
  try {
    const r = await syncCall(false, {}); lastPreview = r;
    const rows = []; r.added.forEach(k => rows.push({ s: (__T('myinfo.k117', '옮길 것')), k: k.split('|')[0], i: k.split('|')[1], c: '' }));
    r.same.forEach(k => rows.push({ s: (__T('myinfo.k118', '이미 같음(건너뜀)')), k: k.split('|')[0], i: k.split('|')[1], c: '' }));
    r.conflicts.forEach(c => rows.push({ s: (__T('myinfo.k119', '충돌')), k: c.kind, i: c.id, c: `<select data-conf="${esc(c.kind + '|' + c.id)}"><option value="skip">${__T('myinfo.k120', '건너뜀(아무것도 바꾸지 않음)')}</option><option value="local">${__T('myinfo.k121', '이 브라우저 내용으로 서버를 바꿈')}</option><option value="server">${__T('myinfo.k122', '서버 내용으로 이 브라우저를 바꿈')}</option></select>` }));
    showGrid('syncOut', [{ headerName: (__T('myinfo.k123', '상태')), field: 's' }, { headerName: (__T('myinfo.k058', '종류')), field: 'k' }, { headerName: (__T('myinfo.k124', '항목 ID')), field: 'i', flex: 2 }, { headerName: (__T('myinfo.k125', '충돌 처리')), field: 'c', act: true }], rows, (__T('myinfo.k126', '옮길 데이터가 없습니다.')));
    $('syncApply').disabled = !(r.added.length || r.conflicts.length);
    status(`${__T('myinfo.k127', '미리보기: 옮길 것 {p0}개, 이미 같음 {p1}개, 충돌 {p2}개. 아직 서버에 아무것도 저장하지 않았습니다.', {p0: (r.added.length), p1: (r.same.length), p2: (r.conflicts.length)})}`);
  } catch (e) { status(e.message, true); }
};
$('syncApply').onclick = async () => {
  if (!lastPreview) return;
  if (!confirm(`${__T('myinfo.k128', '내 브라우저 데이터 {p0}개를 내 계정(서버)으로 옮깁니다.\n같은 데이터는 건너뛰고, 충돌 항목은 선택한 대로만 처리합니다.\n동의하시면 확인을 누르세요.', {p0: (lastPreview.added.length)})}`)) return;
  try {
    const resolve = {}; document.querySelectorAll('select[data-conf]').forEach(s => { resolve[s.dataset.conf] = s.value; });
    const r = await syncCall(true, resolve);
    (lastPreview.conflicts || []).forEach(c => { if (resolve[c.kind + '|' + c.id] === 'server') applyServerItem(c); });
    status(`${__T('myinfo.k129', '옮겼습니다. 새로 저장 {p0}개, 서버 내용 변경 {p1}개, 이미 같음 {p2}개, 처리하지 않은 충돌 {p3}개', {p0: (r.added.length), p1: (r.updated.length), p2: (r.same.length), p3: (r.conflicts.length)})}`);
    $('syncApply').disabled = true; $('syncPreview').click();
  } catch (e) { status(e.message, true); }
};
$('syncPull').onclick = async () => {
  try {
    const r = await fetch('/api/v1/taxcalc/mydata', { credentials: 'same-origin', cache: 'no-store' }); const d = await r.json(); if (!r.ok) throw Error(d.error || (__T('myinfo.k130', '서버 데이터를 불러오지 못했습니다.')));
    const local = localItems(); let n = 0, skip = 0;
    (d.items || []).forEach(it => { const ex = local.find(l => l.kind === it.kind && l.id === it.id); if (!ex) { if (applyServerItem(it)) n++; } else skip++; });
    status(`${__T('myinfo.k131', '가져왔습니다. 새로 {p0}개, 이미 있어서 건너뜀 {p1}개(이 브라우저의 내용은 덮어쓰지 않았습니다)', {p0: (n), p1: (skip)})}`);
  } catch (e) { status(e.message, true); }
};

// ---------- 동작 위임
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a, id = b.dataset.id;
  if (a === 'open') location.href = id;
  else if (a === 'delan' || a === 'deldup') { if (!confirm((__T('myinfo.k132', '삭제할까요? (이 브라우저에서만 삭제됩니다)')))) return; const [k, i] = [id.slice(0, id.indexOf('|')), id.slice(id.indexOf('|') + 1)]; wr(k, (Array.isArray(rd(k)) ? rd(k) : []).filter(z => String(z.id) !== i)); a === 'delan' ? renderAnalyses() : $('dupCheck').click(); renderDb(); }
  else if (a === 'copyfav') location.href = '/local/scenarios?v=new&src=' + encodeURIComponent(id);
  else if (a === 'unfav') { wr('ifonlyi.scn.fav.v1', (Array.isArray(rd('ifonlyi.scn.fav.v1')) ? rd('ifonlyi.scn.fav.v1') : []).filter(z => z !== id)); renderFav(); }
});

(async () => {
  $('pageTitle').textContent = TITLES[VIEW][0]; $('pageDesc').textContent = TITLES[VIEW][1];
  ['profile', 'analyses', 'fav', 'data', 'account'].forEach(v => { $('v-' + v).hidden = v !== VIEW; });
  loginState().then(me => { $('loginBadge').textContent = me ? (__T('myinfo.k089', '로그인됨')) : (__T('myinfo.k090', '로그인하지 않음(Local DB)')); });
  if (VIEW === 'profile') fillProfile(); else if (VIEW === 'analyses') renderAnalyses(); else if (VIEW === 'fav') renderFav(); else if (VIEW === 'data') renderDb(); else renderAccount();
})();
