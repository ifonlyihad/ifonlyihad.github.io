window.__T = window.__T || function (k, ko, p) { var s = (window.I18N && I18N.has(k)) ? I18N.t(k) : ko; return p ? String(s).replace(/\{(\w+)\}/g, function (m, a) { return p[a] != null ? p[a] : m; }) : s; };
// 거래내역 가져오기: CSV/PDF 를 브라우저에서 읽어 종목을 찾고, 사용자가 확인한 뒤 기존 POST/PUT /api/holdings 와 분배금 기록 API 로 저장한다.
// 매수·매도·분배금을 날짜와 함께 전부 보여 주고, 선택한 거래로 "현재 보유 수량·평단"을 계산해 보유종목으로 저장한다(매도는 이력으로 저장하지 않고 수량 계산에만 쓴다).
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const J = async (u, o) => { const r = await fetch(u, Object.assign({ credentials: 'same-origin' }, o || {})); const p = await r.json().catch(() => ({})); if (!r.ok) throw new Error(p.error || p.message || (u + ' ' + r.status)); return p; };
  function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error(src)); document.body.appendChild(s); }); }
  const r2 = v => Math.round(v * 100) / 100;
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s원$]/g, '')); return isNaN(n) ? NaN : n; };
  const won = n => Math.round(n).toLocaleString('ko-KR');

  const FIELDS = [
    ['name', (__T('import.k001', '종목명')), [(__T('import.k001', '종목명')), (__T('import.k002', '상품명')), (__T('import.k003', '종목')), (__T('import.k004', '이름')), (__T('import.k005', '종목명(코드)')), 'name']],
    ['code', (__T('import.k006', '종목코드/티커')), [(__T('import.k007', '종목코드')), (__T('import.k008', '단축코드')), (__T('import.k009', '티커')), (__T('import.k010', '심볼')), (__T('import.k011', '종목번호')), 'symbol', 'ticker', 'code']],
    ['qty', (__T('import.k012', '수량')), [(__T('import.k012', '수량')), (__T('import.k013', '체결수량')), (__T('import.k014', '거래수량')), (__T('import.k015', '보유수량')), (__T('import.k016', '잔고수량')), (__T('import.k017', '주수')), 'quantity', 'qty']],
    ['price', (__T('import.k018', '단가')), [(__T('import.k019', '평균단가')), (__T('import.k020', '매입단가')), (__T('import.k021', '매입가')), (__T('import.k022', '평단가')), (__T('import.k023', '체결단가')), (__T('import.k024', '거래단가')), (__T('import.k018', '단가')), (__T('import.k025', '체결가')), 'price', 'avg']],
    ['side', (__T('import.k026', '구분(매수/매도/분배금)')), [(__T('import.k027', '구분')), (__T('import.k028', '거래구분')), (__T('import.k029', '매매구분')), (__T('import.k030', '거래유형')), (__T('import.k031', '거래종류')), (__T('import.k032', '적요명')), (__T('import.k033', '적요')), 'side', 'type']],
    ['date', (__T('import.k034', '거래일')), [(__T('import.k035', '거래일자')), (__T('import.k034', '거래일')), (__T('import.k036', '체결일')), (__T('import.k037', '일자')), (__T('import.k038', '날짜')), 'date']],
    ['amt', (__T('import.k039', '금액(분배금)')), [(__T('import.k040', '금액')), (__T('import.k041', '분배금')), (__T('import.k042', '입출금액')), 'amount']]
  ];
  let rows = [], head = [], items = [], evs = [], boot = null, accounts = [], haveMap = new Map();
  const itemState = new Map(); // 보유종목 행별로 사용자가 바꾼 선택·평단(거래 선택을 바꿔 다시 계산해도 유지)

  function parseCSV(text) {
    const first = text.split(/\r?\n/).find(l => l.trim()) || '';
    const d = [',', '\t', ';'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const out = []; let cur = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === d) { cur.push(f); f = ''; }
      else if (c === '\n') { cur.push(f); out.push(cur); cur = []; f = ''; }
      else if (c !== '\r') f += c;
    }
    if (f || cur.length) { cur.push(f); out.push(cur); }
    return out.filter(r => r.some(x => String(x).trim()));
  }
  // ---- 엑셀(.xls/.xlsx): 브라우저에서 SheetJS 로 첫 시트를 읽어 CSV 글자로 바꾼 뒤 같은 방식으로 처리한다. 서버로 보내지 않는다.
  const SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  async function parseXLS(buf) {
    if (!window.XLSX) await loadScript(SHEETJS);
    const wb = window.XLSX.read(new Uint8Array(buf), { type: 'array' });
    if (!wb.SheetNames.length) throw new Error((__T('import.k043', '엑셀 파일에 시트가 없습니다.')));
    return parseCSV(window.XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: ',', RS: '\n' }));
  }
  function decode(buf) {
    let t = new TextDecoder('utf-8').decode(buf);
    if (t.includes('�')) { try { t = new TextDecoder('euc-kr').decode(buf); } catch (_) { /* 미지원 */ } }
    return t.replace(/^﻿/, '');
  }
  // ---- PDF: 브라우저에서 pdf.js 로 글자 위치를 읽어 표(행/열)로 만든다. 서버로 보내지 않는다. 암호가 걸린 PDF는 암호를 물어본다.
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  async function loadPdfJs() {
    if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return window.pdfjsLib;
  }
  async function parsePDF(buf) {
    const lib = await loadPdfJs();
    const task = lib.getDocument({ data: new Uint8Array(buf) });
    let tries = 0;
    task.onPassword = (cb, reason) => {
      const msg = reason === lib.PasswordResponses.INCORRECT_PASSWORD ? (__T('import.k044', '암호가 맞지 않습니다. 다시 입력하세요.')) : (__T('import.k045', '암호가 걸린 PDF입니다. 암호를 입력하세요. (이 브라우저에서만 사용하며 저장하지 않습니다)'));
      const pw = ++tries > 5 ? null : prompt(msg);
      if (pw == null) { task.destroy(); return; }
      cb(pw);
    };
    let doc;
    try { doc = await task.promise; } catch (e) { throw new Error(e && e.name === 'PasswordException' ? (__T('import.k046', '암호를 입력하지 않았거나 맞지 않아 PDF를 열지 못했습니다.')) : (__T('import.k047', 'PDF를 읽지 못했습니다:') + ' ') + (e && e.message || e)); }
    const out = [];
    for (let pn = 1; pn <= doc.numPages; pn++) {
      const pg = await doc.getPage(pn), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      // 쪽이 가로로 돌아가 있는 PDF가 있어, 글자 좌표를 화면에 보이는 좌표(왼쪽 위 기준)로 바꿔 읽는다.
      const its = tc.items.filter(t => String(t.str).trim()).map(t => { const m = lib.Util.transform(vp.transform, t.transform); return { s: String(t.str).trim(), x: m[4], y: m[5], w: t.width || 0, h: Math.hypot(m[2], m[3]) || 10 }; });
      const lines = [];
      its.forEach(t => { const l = lines.find(L => Math.abs(L.y - t.y) <= Math.max(2, t.h * 0.3)); if (l) l.it.push(t); else lines.push({ y: t.y, it: [t] }); });
      lines.sort((a, b) => a.y - b.y).forEach(L => {
        L.it.sort((a, b) => a.x - b.x);
        const cells = [];
        L.it.forEach(t => { const last = cells[cells.length - 1]; if (last && t.x - last.end < t.h * 0.35) { last.s += (t.x - last.end > 1 ? ' ' : '') + t.s; last.end = t.x + t.w; } else cells.push({ s: t.s, end: t.x + t.w }); });
        out.push(cells.map(c => c.s));
      });
    }
    return pdfRecords(out) || out.filter(r => r.length > 1);
  }
  // 미래에셋 거래내역증명서: 한 거래가 여러 줄(날짜 줄 → 종목명 → 거래번호·수량·단가 줄)이고, 매수/매도마다 입고/출고 줄(수량·단가)과 입금/출금 줄(현금)이 따로 있다.
  // 수량·단가가 있는 '입고/출고' 줄과 분배금 입금 줄만 뽑아 표(거래일자·거래종류·종목코드·종목명·수량·단가·금액)로 만든다. 다른 양식이면 null 을 돌려 일반 표 방식으로 처리한다.
  function pdfRecords(lines) {
    const isDate = l => l.length && /^\d{4}\/\d{2}\/\d{2}$/.test(l[0]);
    if (!lines.some(l => l.join(' ').includes('거래종류')) || !lines.some(isDate)) return null;
    const out = [[(__T('import.k035', '거래일자')), (__T('import.k031', '거래종류')), (__T('import.k007', '종목코드')), (__T('import.k001', '종목명')), (__T('import.k012', '수량')), (__T('import.k018', '단가')), (__T('import.k040', '금액'))]];
    for (let i = 0; i < lines.length; i++) {
      if (!isDate(lines[i])) continue;
      const d = lines[i], typ = d[1] || '';
      const isDiv = /분배금|배당/.test(typ);
      if (!isDiv && !/(입고|출고)$/.test(typ)) continue;
      const code = (d.find(c => /^[A-Z][0-9A-Z]{6}$/.test(c)) || '');
      let name = '', qty = '', price = '', amt = '';
      for (let j = i + 1; j < Math.min(i + 5, lines.length) && !isDate(lines[j]); j++) {
        const c = lines[j];
        if (c.length >= 4 && /^\d+$/.test(c[0]) && /^\d+$/.test(c[1]) && /^[\d,]+$/.test(c[2]) && /^[\d,.]+$/.test(c[3])) { qty = c[2]; price = c[3]; amt = amt || d[4] || ''; }
        else if (isDiv && c.length === 3 && /^\d+$/.test(c[0]) && /^\d+$/.test(c[1]) && /^[\d,.]+$/.test(c[2])) amt = c[2];
        else if (!name && c.length === 1 && !/^(고객님|페이지)/.test(c[0])) name = c[0];
      }
      if (isDiv ? amt : (qty && price)) out.push([d[0], typ, code, name, qty, price, amt]);
    }
    return out.length > 1 ? out : null;
  }
  function findHeader(all) { // 키워드가 가장 많이 들어 있는 앞쪽 행을 머리글로
    let best = 0, bi = 0;
    all.slice(0, 15).forEach((r, i) => { const sc = r.filter(c => FIELDS.some(f => f[2].some(k => String(c).trim().toLowerCase() === k.toLowerCase()))).length; if (sc > best) { best = sc; bi = i; } });
    return bi;
  }
  function drawMap() {
    $('imMap').innerHTML = FIELDS.map(([k, label, keys]) => {
      let sel = head.findIndex(h => keys.some(x => String(h).trim().toLowerCase() === x.toLowerCase()));
      if (sel < 0) sel = head.findIndex(h => keys.some(x => String(h).toLowerCase().includes(x.toLowerCase())));
      return `<label>${label}<select data-f="${k}"><option value="-1">${__T('import.k048', '(없음)')}</option>${head.map((h, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`;
    }).join('') + ('<button id="imBuild" type="button">' + __T('import.k049', '미리보기 만들기') + '</button>');
    $('imMapPanel').hidden = false;
    $('imBuild').onclick = build;
    if (rows.length && head.length) build(); // 열 연결이 맞게 잡히면 바로 미리보기까지 만든다(틀리면 위에서 고쳐 다시 누른다)
  }
  const col = k => Number(document.querySelector('#imMap [data-f="' + k + '"]').value);
  async function getBoot() { // 실시간 대상만 담긴 대시보드 목록이 아니라 활성 종목 전체(/api/tickers_all)에서 찾는다
    if (boot) return boot;
    const list = (await J('/api/tickers_all')).map(x => ({ id: Number(x.id), sym: String(x.code || '').toUpperCase().replace(/\.(KS|KQ)$/, ''), name: String(x.name || '') })).filter(x => x.id > 0);
    boot = { bySym: new Map(), byName: new Map(), list };
    list.forEach(r => { if (!boot.bySym.has(r.sym)) boot.bySym.set(r.sym, r); const n = r.name.replace(/\s/g, '').toLowerCase(); if (n && !boot.byName.has(n)) boot.byName.set(n, r); });
    return boot;
  }
  function match(b, name, code) {
    const c = String(code || '').trim().toUpperCase().replace(/\.(KS|KQ)$/, '');
    const cands = [c]; if (/^A[0-9A-Z]{6}$/.test(c)) cands.push(c.slice(1));
    for (const k of cands) if (k && b.bySym.has(k)) return b.bySym.get(k);
    const n = String(name || '').replace(/\s/g, '').toLowerCase();
    if (n && b.byName.has(n)) return b.byName.get(n);
    return null;
  }
  const ymd = v => { const t = String(v || '').trim(); const m = t.match(/^(\d{4})[\/.\-]?(\d{2})[\/.\-]?(\d{2})/); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; };
  const KIND = { buy: (__T('import.k050', '매수')), sell: (__T('import.k051', '매도')), div: (__T('import.k041', '분배금')) };
  let skippedN = 0;

  async function build() {
    $('imMsg').textContent = '';
    const cN = col('name'), cC = col('code'), cQ = col('qty'), cP = col('price'), cS = col('side'), cD = col('date'), cA = col('amt'), mode = $('imMode').value;
    if ((cQ < 0 && !(mode === 'trade' && cA >= 0)) || (cN < 0 && cC < 0)) { alert((__T('import.k052', '수량과 종목명(또는 종목코드) 열은 꼭 필요합니다.'))); return; }
    const b = await getBoot();
    evs = []; skippedN = 0; itemState.clear();
    rows.forEach((r, li) => {
      const name = String(cN >= 0 ? r[cN] : '').trim(), code = String(cC >= 0 ? r[cC] : '').trim().toUpperCase(), q = cQ >= 0 ? num(r[cQ]) : NaN, p = cP >= 0 ? num(r[cP]) : NaN;
      const s = cS >= 0 ? String(r[cS]) : '', d = cD >= 0 ? ymd(r[cD]) : '', a = match(b, name, code);
      let kind = 'buy';
      if (mode === 'trade') {
        if (/분배금|배당/.test(s)) kind = 'div';
        else if (/매도|sell|출고/i.test(s)) kind = 'sell';
        else if (/매수|buy|입고/i.test(s)) kind = 'buy';
        else { skippedN++; return; }
      }
      if (kind === 'div') {
        const amt = cA >= 0 ? num(r[cA]) : NaN;
        if (!(amt > 0)) { skippedN++; return; }
        evs.push({ kind, date: d, asset: a, name: name || code, code, qty: NaN, price: NaN, amt, li, use: true });
        return;
      }
      if (!(q > 0)) return;
      evs.push({ kind, date: d, asset: a, name: name || code, code, qty: q, price: p, amt: p > 0 ? q * p : NaN, li, use: !!a });
    });
    if (mode === 'trade') evs.sort((x, y) => (x.date > y.date ? 1 : x.date < y.date ? -1 : x.li - y.li)); // 날짜순(평단 계산 순서)
    haveMap = new Map();
    const accId = Number($('imAcc').value);
    try { const pid = ($('imAcc').selectedOptions[0] || {}).dataset.pid; if (pid) (await J('/api/portfolios/' + pid + '/holdings')).forEach(h => { if (h.account_id === accId) haveMap.set(Number(h.asset_id), Number(h.id)); }); } catch (_) { /* 확인 불가 */ }
    $('imPrevPanel').hidden = false; $('imHoldPanel').hidden = false;
    recalc(); drawEvents();
  }

  // 선택된 매수·매도로 종목별 현재 보유 수량·평단을 날짜순으로 다시 계산한다.
  function recalc() {
    const agg = new Map();
    evs.forEach(e => {
      if (e.kind === 'div') return;
      const key = e.asset ? 'a' + e.asset.id : 'n' + (e.code || e.name);
      const o = agg.get(key) || { key, asset: e.asset, name: e.name, code: e.code, run: 0, cost: 0, buys: 0, sells: 0 };
      agg.set(key, o);
      if (!e.use) return;
      if (e.kind === 'buy') { o.run += e.qty; o.cost += e.qty * (e.price > 0 ? e.price : 0); o.buys++; }
      else { const avg = o.run > 0 ? o.cost / o.run : 0, sq = Math.min(e.qty, o.run); e.avgAt = avg > 0 ? r2(avg) : (e.price > 0 ? e.price : 0); e.known = avg > 0; o.run -= sq; o.cost -= avg * sq; o.sells++; }
    });
    items = [...agg.values()].map(o => {
      const qty = Math.max(0, r2(o.run)), avg = o.run > 0 ? r2(o.cost / o.run) : 0;
      const hid = o.asset ? haveMap.get(o.asset.id) : 0;
      const st = !o.asset ? 'nomatch' : !(qty > 0) ? 'zero' : hid ? 'dup' : 'ok';
      const sv = itemState.get(o.key) || {};
      return Object.assign(o, { qty, avg: sv.avg != null ? sv.avg : avg, hid, st, use: sv.use != null ? sv.use : st === 'ok' });
    });
    drawHold();
  }

  const ST = { ok: (__T('import.k053', '새로 추가')), dup: (__T('import.k054', '이미 보유 — 체크하면 수량·평단을 이 값으로 바꿈')), nomatch: (__T('import.k055', '종목을 못 찾음')), zero: (__T('import.k056', '현재 보유 없음(전량 매도)')), done: (__T('import.k057', '저장함')) };
  function drawEvents() {
    const n = k => evs.filter(e => e.kind === k).length;
    const dsum = evs.filter(e => e.kind === 'div').reduce((t, e) => t + e.amt, 0);
    $('imSum').textContent = (__T('import.k050', '매수') + ' ') + n('buy') + (__T('import.k058', '건 · 매도') + ' ') + n('sell') + (__T('import.k059', '건 · 분배금') + ' ') + n('div') + (__T('import.k060', '건(합계') + ' ') + won(dsum) + (__T('import.k061', '원)')) + (skippedN ? (' ' + __T('import.k062', '· 읽지 못한 줄') + ' ') + skippedN + (__T('import.k063', '개')) : '');
    $('imEv').innerHTML = ('<thead><tr><th><input type="checkbox" id="imAll" title="' + __T('import.k064', '전체 선택/해제') + '"></th><th>' + __T('import.k037', '일자') + '</th><th>' + __T('import.k027', '구분') + '</th><th>' + __T('import.k003', '종목') + '</th><th>' + __T('import.k012', '수량') + '</th><th>' + __T('import.k018', '단가') + '</th><th>' + __T('import.k040', '금액') + '</th><th>' + __T('import.k065', '상태') + '</th></tr></thead><tbody>') + evs.map((e, i) =>
      `<tr class="im-${e.kind}"><td><input type="checkbox" data-e="${i}"${e.use ? ' checked' : ''}${e.done || (!e.asset && e.kind !== 'div') ? ' disabled' : ''}></td><td>${e.date || '—'}</td><td><span class="im-tag im-tag-${e.kind}">${KIND[e.kind]}</span></td><td>${esc(e.asset ? e.asset.name : e.name)} <small>${esc(e.code)}</small></td><td>${e.qty > 0 ? e.qty.toLocaleString('ko-KR') : ''}</td><td>${e.price > 0 ? e.price.toLocaleString('ko-KR') : ''}</td><td>${e.amt > 0 ? won(e.amt) : ''}</td><td>${e.done ? '저장함' : (!e.asset && e.kind !== 'div') ? '종목을 못 찾음' : e.kind === 'sell' ? '매도 내역으로 저장 + 보유 수량에서 차감' + (e.use && e.avgAt != null ? (e.known ? ' (평단 ' + e.avgAt.toLocaleString('ko-KR') + ', 손익 ' + won((e.price - e.avgAt) * e.qty) + ')' : ' (기간 이전 보유분: 평단 모름, 손익 0)') : '') : e.kind === 'div' ? '분배금 기록' : '보유 수량에 더함'}</td></tr>`).join('') + '</tbody>';
    syncAll();
  }
  function syncAll() { const el = $('imAll'); if (!el) return; const c = evs.filter(e => !e.done && (e.asset || e.kind === 'div')); el.checked = c.length > 0 && c.every(e => e.use); el.indeterminate = !el.checked && c.some(e => e.use); }
  function drawHold() {
    $('imPrev').innerHTML = ('<thead><tr><th>' + __T('import.k066', '저장') + '</th><th>' + __T('import.k067', '파일의 종목') + '</th><th>' + __T('import.k068', '찾은 종목') + '</th><th>' + __T('import.k069', '현재 보유 수량') + '</th><th>' + __T('import.k070', '평단가(수정 가능)') + '</th><th>' + __T('import.k071', '매수·매도') + '</th><th>' + __T('import.k065', '상태') + '</th></tr></thead><tbody>') + items.map((o, i) =>
      `<tr><td><input type="checkbox" data-i="${i}"${o.use ? ' checked' : ''}${o.st === 'ok' || o.st === 'dup' ? '' : ' disabled'}></td><td>${esc(o.name)} <small>${esc(o.code || '')}</small></td><td>${o.asset ? esc(o.asset.name) + ' <small>' + esc(o.asset.sym) + '</small>' : '—'}</td><td>${o.qty}</td><td><input type="number" step="any" min="0" value="${o.avg}" data-p="${i}" style="width:100px"></td><td>${__T('import.k072', '매수 {p0} · 매도 {p1}', {p0: (o.buys), p1: (o.sells)})}</td><td>${ST[o.st]}</td></tr>`).join('') + '</tbody>';
  }

  function bulk(kind) { // 한 번에 선택·해제
    const ok = e => !e.done && (e.asset || e.kind === 'div');
    evs.forEach(e => { if (!ok(e)) return; e.use = kind === 'all' ? true : kind === 'none' ? false : e.kind === kind; });
    drawEvents(); recalc();
  }
  function bulkHold(on) { // 새로 추가할 종목만 한 번에 선택·해제(이미 보유 종목은 덮어쓰기라서 직접 체크)
    items.forEach(o => { if (o.st === 'ok' || o.st === 'dup') { o.use = on && o.st === 'ok'; itemState.set(o.key, Object.assign(itemState.get(o.key) || {}, { use: o.use })); } });
    drawHold();
  }

  async function go() {
    const accId = Number($('imAcc').value);
    const sel = items.filter(o => o.use && (o.st === 'ok' || o.st === 'dup')), dd = evs.filter(e => e.kind === 'div' && e.use && !e.done);
    const ss = evs.filter(e => e.kind === 'sell' && e.use && !e.done && e.asset && e.price > 0 && e.date), nb = evs.filter(e => e.kind === 'buy' && e.use).length;
    if (!accId || !(sel.length || dd.length || ss.length)) { $('imMsg').textContent = (__T('import.k073', '저장할 행이 없습니다.')); return; }
    const upd = sel.filter(o => o.st === 'dup').length;
    if (!confirm('[' + $('imAcc').selectedOptions[0].textContent + (__T('import.k074', '] 계좌에 저장합니다.\n- 매수') + ' ') + nb + (__T('import.k075', '건 → 보유종목') + ' ') + (sel.length - upd) + (__T('import.k076', '개 추가')) + (upd ? ', ' + upd + (__T('import.k077', '개 수량·평단 변경')) : '') + (__T('import.k078', '\n- 매도') + ' ') + ss.length + (__T('import.k079', '건 → 매도 내역\n- 분배금') + ' ') + dd.length + (__T('import.k080', '건\n(예수금 잔액은 바꾸지 않습니다) 계속할까요?')))) return;
    $('imGo').disabled = true; let okN = 0, updN = 0, dN = 0, sN = 0, dup = 0; const bad = [];
    const send = (u, m, body) => J(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    for (const o of sel) {
      try {
        if (o.st === 'dup') { await send('/api/holdings/' + o.hid, 'PUT', { buy_price: r2(o.avg), quantity: o.qty }); updN++; }
        else { await send('/api/holdings', 'POST', { account_id: accId, ticker_id: o.asset.id, buy_price: r2(o.avg), quantity: o.qty }); okN++; }
        o.st = 'done'; o.use = false;
      } catch (e) { bad.push(o.name + ': ' + e.message); }
    }
    const cnt = new Map(); // 같은 행이 여러 번 있으면 순번(n)을 붙여 다시 가져와도 중복 저장되지 않게 한다
    for (const x of ss) {
      const k = 's|' + x.asset.id + '|' + x.date + '|' + x.qty + '|' + x.price, n = (cnt.get(k) || 0) + 1; cnt.set(k, n);
      try { const r = await send('/api/accounts/' + accId + '/sold', 'POST', { ticker_id: x.asset.id, quantity: x.qty, avg_price: x.avgAt != null ? x.avgAt : x.price, sell_price: x.price, sell_date: x.date, n }); if (r.duplicate) dup++; else sN++; x.done = true; x.use = false; }
      catch (e) { bad.push((__T('import.k051', '매도') + ' ') + x.name + ': ' + e.message); }
    }
    for (const x of dd) {
      const k = x.code + '|' + x.date + '|' + x.amt, n = (cnt.get(k) || 0) + 1; cnt.set(k, n);
      try { const r = await send('/api/accounts/' + accId + '/dividends', 'POST', { code: x.code, name: x.asset ? x.asset.name : x.name, amount: x.amt, currency: 'KRW', date: x.date, n }); if (r.duplicate) dup++; else dN++; x.done = true; x.use = false; }
      catch (e) { bad.push((__T('import.k041', '분배금') + ' ') + x.name + ': ' + e.message); }
    }
    $('imGo').disabled = false;
    let tot = ''; try { const l = await J('/api/accounts/' + accId + '/dividends'); tot = (' ' + __T('import.k081', '이 계좌에 기록된 분배금') + ' ') + l.length + (__T('import.k082', '건·합계') + ' ') + won(l.reduce((n, x) => n + x.amount, 0)) + (__T('import.k083', '원.')); } catch (_) { /* 합계 못 읽음 */ }
    $('imMsg').innerHTML = (__T('import.k084', '보유') + ' ') + okN + (__T('import.k076', '개 추가')) + (updN ? ', ' + updN + (__T('import.k085', '개 변경')) : '') + (__T('import.k086', ', 매도') + ' ') + sN + (__T('import.k087', '건, 분배금') + ' ') + dN + (__T('import.k088', '건 저장')) + (dup ? (__T('import.k089', ', 이미 있어 건너뜀') + ' ') + dup + (__T('import.k090', '건')) : '') + (bad.length ? (__T('import.k091', ', 실패') + ' ') + bad.length + (__T('import.k092', '개 (')) + esc(bad.slice(0, 3).join(' / ')) + ')' : '') + '.' + esc(tot) + (' <a href="/local">' + __T('import.k093', '홈에서 확인') + '</a> · <a href="/local/portfolio?v=pflist">' + __T('import.k094', '포트폴리오에서 확인') + '</a>');
    drawEvents(); drawHold();
    // 저장이 끝났음을 눈에 띄게 알린다(맨 아래 작은 글씨만으로는 못 알아보는 문제)
    const m = $('imMsg'); m.style.cssText = 'display:block;margin-top:8px;padding:10px 12px;border-radius:8px;font-size:14px;font-weight:600;background:' + (bad.length ? '#fdecec;color:#a33' : '#e6f6ee;color:#1d6b46');
    m.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alert((bad.length ? (__T('import.k095', '저장 중 일부 실패했습니다.\n')) : (__T('import.k096', '저장이 완료되었습니다.\n'))) + (__T('import.k097', '- 보유종목') + ' ') + okN + (__T('import.k076', '개 추가')) + (updN ? ', ' + updN + (__T('import.k085', '개 변경')) : '') + (__T('import.k098', '\n- 매도 내역') + ' ') + sN + (__T('import.k099', '건\n- 분배금') + ' ') + dN + (__T('import.k090', '건')) + (dup ? (__T('import.k100', '\n- 이미 있어 건너뜀') + ' ') + dup + (__T('import.k090', '건')) : '') + (bad.length ? (__T('import.k101', '\n- 실패') + ' ') + bad.length + (__T('import.k102', '건:') + ' ') + bad.slice(0, 3).join(' / ') : ''));
  }

  async function init() {
    const logged = await fetch('/api/v1/auth/me', { credentials: 'same-origin' }).then(r => r.ok, () => false);
    document.body.dataset.runMode = logged ? 'cloud' : 'local';
    if (!logged && !window.IFOnlyILocalAPI) await loadScript('/a/local_api.js');
    $('imBadge').textContent = logged ? (__T('import.k103', '내 계정에 저장')) : (__T('import.k104', 'Local(이 브라우저)에 저장'));
    const pfs = (await J('/api/portfolios')).portfolios || [];
    for (const p of pfs) (await J('/api/portfolios/' + p.id + '/accounts').catch(() => [])).forEach(a => accounts.push({ id: a.id, name: a.name, pf: p.name, pid: p.id }));
    $('imAcc').innerHTML = accounts.length ? accounts.map(a => `<option value="${a.id}" data-pid="${a.pid}">${esc(a.pf)} · ${esc(a.name)}</option>`).join('') : ('<option value="">' + __T('import.k105', '계좌가 없습니다(포트폴리오에서 계좌를 먼저 추가)') + '</option>');
    if (window.__imAccount && [...$('imAcc').options].some(o => o.value === window.__imAccount)) $('imAcc').value = window.__imAccount; // 계좌 관리에서 연 경우 그 계좌를 미리 고른다
    $('imFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      const isXls = /\.(xlsx?|xlsm)$/i.test(f.name);
      let all;
      try { all = isPdf ? await parsePDF(await f.arrayBuffer()) : isXls ? await parseXLS(await f.arrayBuffer()) : parseCSV(decode(await f.arrayBuffer())); } catch (err) { alert(err.message); e.target.value = ''; return; }
      if (all.length < 2) { alert((__T('import.k106', '읽을 수 있는 행이 없습니다.')) + (isPdf ? (' ' + __T('import.k107', '(스캔 이미지 PDF는 글자를 읽을 수 없습니다.)')) : '')); return; }
      if (isPdf) $('imMode').value = 'trade';
      const hi = findHeader(all); head = all[hi].map(x => String(x).trim());
      rows = all.slice(hi + 1).filter(r => r.map(x => String(x).trim()).join('|') !== head.join('|')); // PDF 는 쪽마다 머리글이 반복된다
      $('imPrevPanel').hidden = true; $('imHoldPanel').hidden = true; drawMap();
    };
    $('imEv').onchange = e => { const t = e.target;
      if (t.id === 'imAll') { bulk(t.checked ? 'all' : 'none'); return; }
      if (t.dataset.e != null) { evs[t.dataset.e].use = t.checked; syncAll(); recalc(); } };
    $('imPrev').onchange = e => { const t = e.target, i = t.dataset.i != null ? t.dataset.i : t.dataset.p; if (i == null) return;
      const o = items[i], sv = itemState.get(o.key) || {};
      if (t.dataset.i != null) { o.use = t.checked; sv.use = t.checked; } else { o.avg = r2(num(t.value) || 0); sv.avg = o.avg; }
      itemState.set(o.key, sv); };
    document.querySelectorAll('[data-bulk]').forEach(b => { b.onclick = () => bulk(b.dataset.bulk); });
    document.querySelectorAll('[data-bulkhold]').forEach(b => { b.onclick = () => bulkHold(b.dataset.bulkhold === 'on'); });
    $('imGo').onclick = go;
  }
  init().catch(e => { $('imBadge').textContent = (__T('import.k108', '불러오지 못함')); alert(e.message); });
})();
