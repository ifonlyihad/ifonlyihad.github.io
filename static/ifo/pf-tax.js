/* 포트폴리오 세금·건보료 숫자 표시 (A=오늘 전량 매도 가정, B=올해 확정, C=연말 예상)
   홈 / 대시보드 / 포트폴리오 리스트 / 계좌 리스트 / 포트폴리오 요약에서 같은 숫자를 씁니다.
   user.html 과 home.html 어디서든 단독으로 동작합니다. 모든 값은 추정치입니다. */
(function () {
  'use strict';
  const PFT = (window.PFT = {});
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => (n == null ? '—' : Math.round(n || 0).toLocaleString('ko-KR') + '원'); // null = 계산하지 않은 값
  const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n || 0)).toLocaleString('ko-KR') + '원';
  const get = async p => {
    const r = await fetch(p, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('불러오지 못했습니다 (' + r.status + ')');
    return r.json();
  };

  // 선택한 포트폴리오(브라우저에 기억). 없으면 서버가 첫 번째 활성 포트폴리오를 골라 줍니다.
  PFT.selected = function () { try { return Number(localStorage.getItem('pft.pid')) || 0; } catch (e) { return 0; } };
  PFT.setSelected = function (id) { try { localStorage.setItem('pft.pid', String(id)); } catch (e) { /* 저장 불가여도 동작 */ } };
  const cache = new Map();
  PFT.bust = function () { cache.clear(); };
  PFT.data = function (pid) {
    pid = Number(pid) || 0;
    const c = cache.get(pid);
    if (c && Date.now() - c.at < 30000) return c.p;
    const p = get('/api/pf_tax/summary' + (pid ? '?portfolio_id=' + pid : '')).catch(e => { cache.delete(pid); throw e; });
    cache.set(pid, { at: Date.now(), p });
    return p;
  };
  let plist = null;
  async function portfolios() {
    if (!plist) plist = get('/api/portfolios').then(r => (r.portfolios || []).filter(p => p.active)).catch(() => { plist = null; return []; });
    return plist;
  }
  PFT.changed = function () { plist = null; };

  const zero = { tax_a: 0, tax_b: 0, tax_c: 0, health_a: 0, health_b: 0, health_c: 0 };
  const TIP = '추정치입니다. 포트폴리오·계좌·종목별 숫자는 그 항목을 뺐을 때 줄어드는 금액(참고값)이라 합계와 다를 수 있습니다.';

  function blockHTML(d) {
    const a = d.all || zero, p = d.prev || {};
    const dl = (now, was) => (p.date ? `<div class="pft-s">어제보다 ${sgn(now - was)}</div>` : '');
    const box = (t, em, tax, health, extra) => `<div class="pft-box"><div class="pft-t">${t}<em>${em}</em></div>
      <div class="pft-v">${won(tax)}</div><div class="pft-s">건보료 추가 연 ${won(health)}</div>${extra || ''}</div>`;
    return `<div class="pft-grid">
      ${box('오늘 전량 매도 가정', 'A', a.tax_a, a.health_a, dl(a.tax_a, p.tax_a))}
      ${box('올해 확정', 'B', a.tax_b, a.health_b)}
      ${box('연말 예상', 'C', a.tax_c, a.health_c, dl(a.tax_c, p.tax_c))}
      <div class="pft-box"><div class="pft-t">금융소득(이자·배당) 기준</div>
        <div class="pft-s">올해 확정 ${won(d.fin_b)} · 연말 예상 ${won(d.fin_c)}</div>
        <div class="pft-s">종합과세(${won(d.comp_threshold)})까지 ${won(d.comp_left_c)} 남음</div>
        <div class="pft-s">건보 반영(${won(d.health_threshold)})까지 ${won(d.health_left_c)} 남음</div></div></div>
      ${(d.top || []).length ? `<p class="pft-note">금액이 큰 항목: ${d.top.map(t => esc(t.label) + ' ' + won(t.amount)).join(' · ')}</p>` : ''}
      <p class="pft-note">${esc(d.portfolio_name || '')} 포트폴리오만 따로 계산 · ${esc(d.as_of)} 기준 · 추정치 · 적용 기준 ${esc((d.rule_version && d.rule_version.tax) || '')}<br>
      A는 가진 종목을 오늘 종가로 전부 판다고 가정한 세금, B는 올해 이미 발생한 세금, C는 B에 앞으로 받을 배당·분배금 예상을 더한 연말 세금입니다. 세율·기준은 기존 세금·건보료 계산기와 같은 규칙을 씁니다.</p>
      ${(d.warnings || []).length ? `<p class="pft-note">참고: ${esc(d.warnings.slice(0, 3).join(' / '))}${d.warnings.length > 3 ? ' 외 ' + (d.warnings.length - 3) + '건' : ''}</p>` : ''}`;
  }

  function lines(n) {
    n = n || zero;
    const hasC = n.tax_c != null; // 연말 예상은 계산할 수 있을 때만 보여 줍니다(로컬 화면은 배당·분배금 일정이 없어 계산하지 못함).
    return `<div class="ln pft-ln" title="${esc(TIP)}"><span>세금 오늘 매도</span><b>${won(n.tax_a)}</b></div>${hasC ? `
      <div class="ln pft-ln" title="${esc(TIP)}"><span>세금 연말 예상</span><b>${won(n.tax_c)}</b></div>` : ''}
      <div class="ln pft-ln" title="${esc(TIP)}"><span>건보료 추가</span><b>${hasC ? `${won(n.health_a)} / ${won(n.health_c)}` : won(n.health_a)}</b></div>`;
  }

  // root 안의 표시 칸을 채웁니다. ctxPid 가 없으면 선택한 포트폴리오(없으면 서버가 고른 첫 활성 포트폴리오) 하나만 계산합니다.
  PFT.fill = async function (root, ctxPid) {
    root = root || document;
    const q = s => root.querySelectorAll(s);
    const targets = [...q('[data-pft-block]'), ...q('[data-pft-acct]'), ...q('[data-pft-hold]'), ...q('.pft-dash'), ...q('[data-pft-line]'), ...q('[data-pft-chart]'), ...q('[data-pft-select]')];
    // 포트폴리오 카드: 카드마다 자기 포트폴리오만 따로 계산
    q('[data-pft-pf]').forEach(async el => {
      try { const d = await PFT.data(el.dataset.pftPf); el.innerHTML = d.ok && d.accounts && Object.keys(d.accounts).length ? lines(d.all) : ''; } catch (e) { el.innerHTML = ''; }
    });
    if (!targets.length) return;
    let d;
    const want = Number(ctxPid) || PFT.selected();
    try { d = await PFT.data(want); }
    catch (e) { targets.forEach(el => { if (el.matches('[data-pft-block],[data-pft-line]')) el.innerHTML = `<div class="pft-note">세금 숫자를 불러오지 못했습니다. ${esc(e.message)}</div>`; }); return; }
    const pid = d.portfolio_id || want;
    if (!ctxPid && pid) PFT.setSelected(pid);
    // 포트폴리오 선택 칸
    const plist = await portfolios();
    q('[data-pft-select]').forEach(el => {
      el.innerHTML = plist.map(p => `<option value="${p.id}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
      if (!el.dataset.pftBound) {
        el.dataset.pftBound = '1';
        el.addEventListener('change', () => { PFT.setSelected(Number(el.value)); window.dispatchEvent(new CustomEvent('pft-select', { detail: Number(el.value) })); });
      }
    });
    if (!d.ok) {
      const msg = `<div class="pft-note">세금·건보료 숫자를 계산하지 못했습니다: ${esc(d.error || '')}</div>`;
      targets.forEach(el => { if (el.matches('[data-pft-block],[data-pft-line]')) el.innerHTML = msg; else if (el.matches('[data-pft-acct]')) el.innerHTML = ''; else if (el.matches('[data-pft-hold]')) el.textContent = '—'; else if (el.matches('[data-pft-chart]')) el.innerHTML = msg; });
      return;
    }
    q('[data-pft-block]').forEach(el => { el.innerHTML = blockHTML(d); });
    q('[data-pft-acct]').forEach(el => { const n = d.accounts[el.dataset.pftAcct]; el.innerHTML = n ? lines(n) : ''; }); // 종목·매도 기록이 없어 계산할 것이 없는 계좌는 표시하지 않음
    q('[data-pft-hold]').forEach(el => {
      const n = d.holdings[el.dataset.pftHold];
      el.textContent = n ? won(n.tax_a) : '0원';
      el.title = n ? `오늘 전량 매도 가정 ${won(n.tax_a)} · 연말 예상 ${won(n.tax_c)} · 건보료 추가(연) ${won(n.health_a)}\n${TIP}` : TIP;
    });
    q('.pft-dash').forEach(el => {
      const a = d.all || zero;
      el.innerHTML = `<div><span>오늘 전량 매도 가정 세금</span><b>${won(a.tax_a)}</b></div><div><span>오늘 전량 매도 가정 건강보험료 추가(연)</span><b>${won(a.health_a)}</b></div>
        <div><span>연말 예상 세금</span><b>${won(a.tax_c)}</b></div><div><span>연말 예상 건강보험료 추가(연)</span><b>${won(a.health_c)}</b></div>`;
      const note = el.parentNode.querySelector('.pft-dash-note');
      if (note) note.textContent = `${d.portfolio_name || ''} 포트폴리오 기준 ${d.as_of} 추정치 (계산기에서 직접 계산한 결과는 위 “최근 계산” 입니다)`;
    });
    q('[data-pft-line]').forEach(el => {
      const a = d.all || zero;
      el.innerHTML = `<span class="pft-linei"><b>${esc(d.portfolio_name || '')} 세금·건보료(추정)</b> 오늘 전량 매도 가정 <b>${won(a.tax_a)}</b> · 연말 예상 <b>${won(a.tax_c)}</b> · 건보료 추가(연) <b>${won(a.health_a)}</b> / <b>${won(a.health_c)}</b></span>`;
    });
    q('[data-pft-chart]').forEach(el => { if (!el.dataset.id) el.dataset.id = pid; drawChart(el); });
  };

  // 일별 추이 (세금 / 건보료)
  async function drawChart(el) {
    if (el.dataset.pftInit) { return; }
    el.dataset.pftInit = '1';
    let kind = 'tax', days = 30;
    el.innerHTML = `<div class="pft-tabs"><button type="button" class="tab on" data-k="tax">세금</button><button type="button" class="tab" data-k="health">건보료 추가</button>
      <span class="pft-gap"></span><button type="button" class="tab" data-d="7">7일</button><button type="button" class="tab on" data-d="30">30일</button><button type="button" class="tab" data-d="90">90일</button></div>
      <div class="pft-chart"></div><div class="pft-legend"><span><i style="background:#22a06b"></i>오늘 전량 매도 가정(A)</span><span><i style="background:#78716c"></i>올해 확정(B)</span><span><i style="background:#3b6ad6"></i>연말 예상(C)</span></div>
      <p class="pft-note">점선 구간은 과거 값을 현재 보유 종목으로 역산한 추정치입니다. 이후부터는 매일 기록된 값이 쌓입니다.</p>`;
    const box = el.querySelector('.pft-chart');
    let seq = 0;
    const load = async () => {
      const my = ++seq;
      box.innerHTML = '<div class="pft-note">불러오는 중…</div>';
      try {
        const r = await get(`/api/pf_tax/series?days=${days}&scope=${el.dataset.pftChart === 'acct' ? 'acct' : 'pf'}&id=${el.dataset.id || 0}`);
        if (my !== seq) return;
        box.innerHTML = svg(r.points || [], kind);
      } catch (e) { if (my === seq) box.innerHTML = `<div class="pft-note">${esc(e.message)}</div>`; }
    };
    el.querySelector('.pft-tabs').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { kind = b.dataset.k; el.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); load(); }
      if (b.dataset.d) { days = Number(b.dataset.d); el.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); load(); }
    });
    load();
  }

  function svg(points, kind) {
    if (!points.length) return '<div class="pft-note">아직 기록이 없습니다. 보유 종목이 있으면 매일 기록이 쌓입니다.</div>';
    const keys = [['a', '#22a06b'], ['b', '#78716c'], ['c', '#3b6ad6']];
    const val = (p, k) => p[kind + '_' + k];
    const W = 900, H = 240, L = 78, R = 16, T = 14, B = 28, pw = W - L - R, ph = H - T - B;
    const all = points.flatMap(p => keys.map(([k]) => val(p, k)));
    let mn = Math.min(0, ...all), mx = Math.max(0, ...all);
    const pad = (mx - mn) * 0.12 || 1; mx += pad; if (mn < 0) mn -= pad;
    const X = i => L + (points.length === 1 ? pw / 2 : pw * i / (points.length - 1));
    const Y = v => T + ph * (1 - (v - mn) / (mx - mn));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="일별 ${kind === 'tax' ? '세금' : '건강보험료 추가'} 추이">`;
    for (let g = 0; g <= 4; g++) {
      const v = mn + (mx - mn) * g / 4, y = Y(v);
      s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e3e1df"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="#78716c">${Math.round(v).toLocaleString('ko-KR')}</text>`;
    }
    const step = Math.max(1, Math.ceil(points.length / 6));
    points.forEach((p, i) => {
      if (i % step === 0 || i === points.length - 1) s += `<text x="${X(i)}" y="${H - 8}" text-anchor="${i === points.length - 1 && i > 0 ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="11" fill="#78716c">${esc(p.date.slice(5))}</text>`;
    });
    keys.forEach(([k, color]) => {
      let solid = '', dash = '';
      points.forEach((p, i) => {
        if (i === 0) return;
        const seg = `M${X(i - 1).toFixed(1)} ${Y(val(points[i - 1], k)).toFixed(1)} L${X(i).toFixed(1)} ${Y(val(p, k)).toFixed(1)} `;
        if (p.estimated) dash += seg; else solid += seg;
      });
      if (dash) s += `<path d="${dash}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="5 4"/>`;
      if (solid) s += `<path d="${solid}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>`;
      points.forEach((p, i) => { s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(val(p, k)).toFixed(1)}" r="2.6" fill="${color}"><title>${esc(p.date)} ${k.toUpperCase()} ${won(val(p, k))}${p.estimated ? ' (추정)' : ''}</title></circle>`; });
    });
    return s + '</svg>';
  }

  // 홈 화면: 로그인한 경우에만 맨 위에 카드를 끼워 넣습니다. (home.html 이 호출)
  PFT.mountHome = async function (main) {
    if (!main || main.querySelector('[data-pft-home]')) return;
    try { const d = await PFT.data(PFT.selected()); if (!d.ok) return; } catch (e) { return; }
    const sec = document.createElement('section');
    sec.className = 'card pft-home';
    sec.setAttribute('data-pft-home', '1');
    sec.innerHTML = `<div class="card-head"><div><h2>내 포트폴리오 세금·건보료</h2><small>선택한 포트폴리오 하나만 따로 계산한 매일 바뀌는 추정치입니다.</small></div><div><select data-pft-select style="padding:4px 8px;font-size:12px;border-radius:8px"></select> <a class="muted" href="/app">앱에서 자세히 ›</a></div></div><div data-pft-block="home"></div>`;
    main.insertBefore(sec, main.firstChild);
    PFT.fill(sec);
    window.addEventListener('pft-select', () => PFT.fill(sec));
  };
})();
