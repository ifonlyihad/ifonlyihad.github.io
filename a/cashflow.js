// 배당·비용 리포트. 읽기 전용: 보유종목(/api/portfolios/*/holdings) + 공개 분배금·보수·수수료 API.
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => Math.round(n || 0).toLocaleString('ko-KR') + '원';
  const pct = n => (Number(n) || 0).toFixed(2) + '%';
  const J = async u => { const r = await fetch(u, { credentials: 'same-origin' }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
  function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error(src)); document.body.appendChild(s); }); }

  async function init() {
    const logged = await fetch('/api/v1/auth/me', { credentials: 'same-origin' }).then(r => r.ok, () => false);
    document.body.dataset.runMode = logged ? 'cloud' : 'local';
    if (!logged) await loadScript('/a/local_api.js');
    $('cfBadge').textContent = logged ? '내 계정 데이터' : 'Local(이 브라우저) 데이터';
    const all = (await J('/api/portfolios')).portfolios || [];
    const real = all.find(p => p.is_real); // 실제투자로 지정한 포트폴리오만으로 계산(없으면 전체)
    const pfs = real ? [real] : all;
    $('cfBadge').textContent += real ? ' · 실제투자: ' + real.name : ' · 실제투자 미지정(전체 기준)';
    let hold = [], accs = [];
    for (const p of pfs) {
      const [a, h] = await Promise.all([J('/api/portfolios/' + p.id + '/accounts').catch(() => []), J('/api/portfolios/' + p.id + '/holdings').catch(() => [])]);
      a.forEach(x => accs.push(Object.assign({ pf_name: p.name }, x)));
      h.forEach(x => hold.push(x));
    }
    // 같은 계좌가 여러 포트폴리오에 걸리면 한 번만
    const seen = new Set(); hold = hold.filter(h => (seen.has(h.id) ? false : (seen.add(h.id), true)));
    const seenA = new Set(); accs = accs.filter(a => (seenA.has(a.id) ? false : (seenA.add(a.id), true)));
    let fx = 0;
    try { fx = Number(((await J('/api/v1/public/pf_templates')).find(t => Number(t.usd_krw) > 0) || {}).usd_krw) || 0; } catch (_) { /* 환율 없음 */ }
    render(hold, accs, fx);
  }

  async function render(hold, accs, fx) {
    if (!hold.length) { $('cfTiles').innerHTML = '<div class="cf-empty">보유 종목이 없습니다. 포트폴리오에서 종목을 추가하거나 <a href="/local/import">거래내역 가져오기</a>를 이용하세요.</div>'; return; }
    const toKrw = (v, cur) => (String(cur).toUpperCase() === 'USD' ? (fx > 0 ? v * fx : 0) : v);
    const ids = [...new Set(hold.map(h => Number(h.asset_id)).filter(Boolean))];
    const now = new Date(), from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1);
    const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    let dists = [], fees = [], distOk = true;
    try { dists = await J('/api/v1/public/asset_distributions?asset_ids=' + ids.join(',') + '&from=' + ymd(from) + '&to=' + ymd(now)); } catch (_) { distOk = false; }
    try { fees = await J('/api/v1/public/etf_fees?asset_ids=' + ids.join(',')); } catch (_) { /* 보수 없음 */ }
    const fm = new Map(fees.map(f => [Number(f.asset_id), f]));
    // 종목별(자산 기준 합산: 같은 종목이 여러 계좌에 있으면 수량 합)
    const byAsset = new Map();
    hold.forEach(h => {
      const k = Number(h.asset_id), v = toKrw((Number(h.current_price) || 0) * (Number(h.quantity) || 0), h.currency);
      const o = byAsset.get(k) || { id: k, name: h.name, ticker: h.ticker, currency: h.currency, qty: 0, value: 0 };
      o.qty += Number(h.quantity) || 0; o.value += v; byAsset.set(k, o);
    });
    const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + 1 + i, 1); return { key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: (d.getMonth() + 1) + '월', total: 0, items: [] }; });
    const mIdx = new Map(months.map((m, i) => [m.key.slice(5), i]));
    let divTotal = 0, mgrUsed = false;
    dists.forEach(d => {
      const a = byAsset.get(Number(d.asset_id)); if (!a) return;
      if (!(d.amount_per_share > 0 && d.amount_per_share < 1e7)) return; // 비정상 값 제외
      const day = d.pay_date || d.ex_date, mi = mIdx.get(String(day).slice(5, 7)); if (mi == null) return;
      const amt = toKrw(d.amount_per_share * a.qty, d.currency || a.currency); if (!amt) return;
      a.div = (a.div || 0) + amt; a.n = (a.n || 0) + 1; months[mi].total += amt; if (d.from_manager) mgrUsed = true; months[mi].items.push({ name: a.name, amt, day }); divTotal += amt;
    });
    let feeTotal = 0, feeKnown = 0, valTotal = 0;
    byAsset.forEach(a => { valTotal += a.value; const f = fm.get(a.id); if (f) { a.fee = f.fee_pct; a.ann = a.value * f.fee_pct / 100; feeTotal += a.ann; feeKnown += a.value; } });

    // 거래수수료(계좌별)
    let rates = [];
    try { rates = await J('/api/v1/public/broker_fees'); } catch (_) { /* 표 없음 */ }
    let map = {}; try { map = JSON.parse(localStorage.getItem('ifo_acct_broker_v1') || '{}') || {}; } catch (_) { /* 저장 없음 */ }
    const rate = (b, cls) => (rates.find(x => x.broker === b && x.product_class === cls && x.channel === 'ONLINE') || {}).rate_pct;
    let tradeTotal = 0;
    const acctRows = accs.map(a => {
      const hs = hold.filter(h => h.account_id === a.id), b = map[String(a.id)] || '';
      let kr = 0, us = 0; hs.forEach(h => { const v = toKrw((Number(h.current_price) || 0) * (Number(h.quantity) || 0), h.currency); if (String(h.currency).toUpperCase() === 'USD') us += v; else kr += v; });
      const rk = b ? rate(b, 'KR_STOCK_ETF') : null, ru = b ? rate(b, 'US_STOCK_ETF') : null;
      const fee = ((rk ? kr * rk / 100 : 0) + (ru ? us * ru / 100 : 0)) * 2; tradeTotal += fee;
      return `<tr><td>${esc(a.name)} <small>${esc(a.pf_name || '')}</small></td><td>${b ? esc(b) : '<small>미선택</small>'}</td><td>${won(kr)}</td><td>${won(us)}</td><td>${rk != null ? pct(rk) : '—'}</td><td>${ru != null ? pct(ru) : '—'}</td><td>${b ? won(fee) : '—'}</td></tr>`;
    }).join('');
    $('cfAcct').innerHTML = '<thead><tr><th>계좌</th><th>증권사</th><th>국내 평가</th><th>해외 평가</th><th>국내 요율</th><th>미국 요율</th><th>왕복 추정</th></tr></thead><tbody>' + (acctRows || '<tr><td colspan="7" class="cf-empty">계좌 없음</td></tr>') + '</tbody>';

    const net = divTotal - feeTotal - tradeTotal;
    $('cfTiles').innerHTML = [['예상 연 분배금(세전)' + (mgrUsed ? ' (운용사)' : ''), won(divTotal)], ['연 보수 합계', won(feeTotal)], ['거래수수료(왕복 추정)', won(tradeTotal)], ['분배금 − 보수 − 수수료', won(net)], ['평가금액 대비 총비용', valTotal > 0 ? pct((feeTotal + tradeTotal) / valTotal * 100) : '—']]
      .map(([k, v]) => `<div class="cf-tile"><span>${k}</span><b>${v}</b></div>`).join('');
    window.__cfSummary = { 예상연분배금_세전: Math.round(divTotal), 연보수합계: Math.round(feeTotal), 거래수수료_왕복추정: Math.round(tradeTotal), 평가금액: Math.round(valTotal), 월별예상분배금: months.map(m => ({ 월: m.label, 금액: Math.round(m.total), 종목수: m.items.length })), 종목: [...byAsset.values()].sort((a, b) => b.value - a.value).slice(0, 12).map(a => ({ 이름: a.name, 평가금액: Math.round(a.value), 총보수율: a.fee != null ? a.fee : null, 연보수: a.ann != null ? Math.round(a.ann) : null, 예상연분배금: a.div ? Math.round(a.div) : null })) };
    aiInit();
    $('cfNote').textContent = (distOk ? '' : '분배금 자료를 불러오지 못했습니다. ') + '분배금은 지난 12개월 실제 지급 이력(지급일, 없으면 권리락일)에 현재 보유 수량을 곱한 추정이며 미래 지급을 보장하지 않습니다. 이력(건)이 적은 종목(특히 매월 지급 ETF)은 수집된 지급 이력이 짧아 실제보다 적게 나올 수 있습니다. 보수 정보가 없는 종목(개별주 등)은 보수 합계에서 빠집니다.' + (fx > 0 ? '' : ' 환율을 가져오지 못해 해외 종목은 원화 환산에서 빠졌습니다.');

    // 월별 막대
    const mx = Math.max(1, ...months.map(m => m.total)), W = 760, H = 200, L = 20, B = 30, T = 20, bw = (W - L * 2) / 12;
    let g = ''; months.forEach((m, i) => {
      const h = (H - B - T) * m.total / mx, x = L + bw * i + 6;
      g += `<g><title>${m.label} ${won(m.total)}</title><rect x="${x}" y="${H - B - h}" width="${bw - 12}" height="${Math.max(h, 1)}" rx="4" fill="#b9d3c2"/><text x="${x + (bw - 12) / 2}" y="${H - B + 16}" text-anchor="middle" font-size="12" fill="#4a4132">${m.label}</text>` + (m.total > 0 ? `<text x="${x + (bw - 12) / 2}" y="${H - B - h - 5}" text-anchor="middle" font-size="10.5" fill="#5b5140">${m.total >= 1e4 ? Math.round(m.total / 1e4).toLocaleString('ko-KR') + '만' : Math.round(m.total)}</text>` : '') + '</g>';
    });
    $('cfChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="월별 예상 분배금">${g}</svg>`;
    $('cfMonths').innerHTML = '<thead><tr><th>월</th><th>예상 입금(세전)</th><th>종목 수</th></tr></thead><tbody>' + months.map(m => `<tr><td>${m.label}</td><td>${m.total ? won(m.total) : '—'}</td><td>${m.items.length ? '<details><summary>' + m.items.length + '개</summary>' + m.items.sort((a, b) => b.amt - a.amt).map(i => `<div><small>${esc(i.day)}</small> ${esc(i.name)} ${won(i.amt)}</div>`).join('') + '</details>' : '—'}</td></tr>`).join('') + '</tbody>';
    const rows = [...byAsset.values()].sort((a, b) => b.value - a.value);
    $('cfHold').innerHTML = '<thead><tr><th>종목</th><th>평가금액</th><th>총보수율</th><th>연 보수</th><th>예상 연 분배금</th><th>분배율</th><th>이력(건)</th></tr></thead><tbody>' + rows.map(a => `<tr><td>${esc(a.name)} <small>${esc(a.ticker)}</small></td><td>${won(a.value)}</td><td>${a.fee != null ? pct(a.fee) : '—'}</td><td>${a.ann != null ? won(a.ann) : '—'}</td><td>${a.div ? won(a.div) : '—'}</td><td>${a.div && a.value ? pct(a.div / a.value * 100) : '—'}</td><td>${a.n || '—'}</td></tr>`).join('') + '</tbody>';
  }
  // AI 설명(관리자가 켠 경우에만, 로그인 필요). 서버가 로컬 LLM 을 호출한다.
  async function aiInit() {
    const box = $('cfAI'); if (!box) return;
    let on = false; try { on = (await J('/api/v1/ai/status')).enabled; } catch (_) { /* 꺼짐 */ }
    box.hidden = !on; if (!on) return;
    $('cfAIGo').onclick = async () => {
      const out = $('cfAIOut'); out.textContent = 'AI가 설명을 만드는 중입니다… (몇 초~1분)'; $('cfAIGo').disabled = true;
      try {
        const r = await fetch('/api/v1/ai/explain', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: '배당·비용 리포트', question: $('cfAIQ').value, data: window.__cfSummary }) });
        const p = await r.json().catch(() => ({}));
        out.textContent = r.ok ? p.answer + '\n\n— ' + p.note + (p.model ? ' (모델: ' + p.model + ')' : '') : (r.status === 401 ? '로그인한 뒤 사용할 수 있습니다.' : (p.error || '실패했습니다.'));
      } catch (e) { out.textContent = e.message; }
      $('cfAIGo').disabled = false;
    };
  }
  init().catch(e => { $('cfBadge').textContent = '불러오지 못함'; $('cfTiles').innerHTML = '<div class="cf-empty">' + esc(e.message) + '</div>'; });
})();
