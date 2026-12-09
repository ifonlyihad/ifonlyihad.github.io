/* 포트폴리오 리스트 / 계좌 리스트 / 대시보드 / 공개 템플릿 / 템플릿 내보내기·가져오기
   user.html 안에서 동작합니다. user.html 의 $, esc, apiRequest, head, go, pageMeta 를 사용합니다. */
(function () {
  'use strict';
  const PFG = (window.PFG = { cur: 0, pages: {} });
  // 값을 바꾸는 요청(추가·수정·삭제)이 있으면 세금 숫자 캐시를 비워 다음 표시 때 새로 계산합니다.
  const api = (p, m, b) => { if (m && m !== 'GET' && window.PFT) PFT.bust(); return apiRequest(p, m || 'GET', b); };
  const won = n => Math.round(n || 0).toLocaleString('ko-KR') + '원';
  const usd = n => '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = n => (n >= 0 ? '+' : '') + (n || 0).toFixed(2) + '%';
  const cl = n => (n >= 0 ? 'up' : 'dn');
  const ret = (r, cost) => (cost > 0 ? `<b class="${cl(r)}">${pct(r)}</b>` : '<b>—</b>');
  const TYPES = ['종합', '개인연금', '퇴직연금', 'ISA', '일반'];

  function mount(k, html) {
    $('#pagecontent').innerHTML = head(k) + '<div class="pfg">' + html + '</div>';
    return $('#pagecontent .pfg');
  }
  // 로컬 새 화면(app-shell 이 body 에 ifo-shell 을 붙임)에서는 포트폴리오 리스트와 계좌 리스트를 한 화면(위: 포트폴리오, 아래: 계좌·탭)으로 합쳐 보여 준다.
  const merged = () => document.body.classList.contains('ifo-shell') && !!document.getElementById('pfAccHost');
  function mountAcc(html) {
    const host = document.getElementById('pfAccHost');
    if (!host || !document.body.classList.contains('ifo-shell')) return mount('pfaccounts', html);
    host.innerHTML = '<div class="pfg">' + html + '</div>';
    return host.querySelector('.pfg');
  }
  function fail(k, e) {
    mount(k, `<div class="panel"><div class="ph"><h2>불러오지 못했습니다</h2></div><div class="err">${esc(e.message || e)}</div><div class="note">서버에서 sql/15_portfolio_groups.sql 을 한 번 실행했는지 확인하세요.</div></div>`);
  }
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'pfg-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }
  function modal(html, small) {
    const ov = document.createElement('div');
    ov.className = 'pfg pfg-ov';
    ov.innerHTML = `<div class="pfg-md${small ? ' sm' : ''}">${html}</div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    ov.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    document.body.appendChild(ov);
    return { el: ov, close, q: s => ov.querySelector(s) };
  }
  const num = s => Number(String(s).replace(/[^\d.]/g, '')) || 0;

  // 포트폴리오 카드 한 장. 포트폴리오 리스트와 대시보드가 같은 카드를 쓴다(로컬·로그인 모두 같은 코드).
  function pfCardHtml(p, sel) {
    const slim = document.body.classList.contains('ifo-shell'); // 로컬 새 화면: 금액은 아래 '포트폴리오 자산 현황' 박스로 옮겼다
    const rc = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : 'st');
    const rr = (r, cost) => (cost > 0 ? `<span class="${rc(r)}">${pct(r)}</span>` : '<span class="st">—</span>');
    return `<div class="ac-card${sel ? ' sel' : ''}${slim ? ' pf-big' : ''}" data-open="${p.id}" style="opacity:${p.active ? 1 : 0.5}">
${slim ? `  <div class="pf-topbtns"><button class="b-edit" data-ren="${p.id}">이름수정</button><button class="b-del" data-del="${p.id}">삭제</button></div>` : `  <button class="b-del" data-del="${p.id}">삭제</button>`}
  <div class="ac-name">${esc(p.name)}${slim ? ` <button type="button" class="pf-kind pf-kindbtn ${p.kind === 'simple' ? 'simple' : 'pro'}" data-kind="${p.id}" data-to="${p.kind === 'simple' ? 'pro' : 'simple'}" title="눌러서 ${p.kind === 'simple' ? '전문(종목·수량 입력)' : '간단(투자금액만 입력)'}으로 바꿉니다">${p.kind === 'simple' ? '간단' : '전문'} ⇄</button>${p.is_real ? ' <span class="pf-kind real">실제</span>' : ''}` : ''}</div>
  <div class="ac-count">${slim && p.kind === 'simple' ? `계좌 ${p.account_count}개 · 투자금액 입력형` : `계좌 ${p.account_count}개 · 종목 ${p.holding_count}개`}</div>
${slim ? `  <div class="ac-row"><span>현재 총자산 국내</span><b>${won(p.total_krw)}</b></div>
  <div class="ac-row"><span>현재 총자산 해외</span><b>${usd(p.total_usd)}</b></div>` : `  <div class="ac-row"><span>국내 평가금액</span><span>${won(p.total_krw)}</span></div>
  <div class="ac-row"><span>국내 수익률</span>${rr(p.domestic_return, p.domestic_cost)}</div>
  <div class="ac-row"><span>해외 평가금액</span><span>${usd(p.total_usd)}</span></div>
  <div class="ac-row"><span>해외 수익률</span>${rr(p.overseas_return, p.overseas_cost)}</div>
  <div data-pft-pf="${p.id}"></div>`}
${slim ? `  <div class="ac-btns pf-onerow"><button class="b-act${p.active ? ' on' : ''}" data-tog="${p.id}" data-act="${p.active ? 0 : 1}">${p.active ? '✔ 활성' : '비활성'}</button>${p.is_real ? '' : `<button class="b-real" data-real="${p.id}" data-on="1">실제투자</button>`}<button class="b-open" data-exp="${p.id}">템플릿 저장</button><button class="b-imp" data-tplimp="1">템플릿 가져오기</button></div></div>` : `  <div class="ac-btns"><button class="b-act${p.active ? ' on' : ''}" data-tog="${p.id}" data-act="${p.active ? 0 : 1}">${p.active ? '✔ 활성' : '비활성'}</button><button class="b-edit" data-ren="${p.id}">이름수정</button></div>
  <div class="ac-btns"><button class="b-open" data-open="${p.id}">계좌 리스트 ›</button><button class="b-open" data-exp="${p.id}">템플릿 저장</button></div></div>`}`;
  }
  // 위쪽 포트폴리오 카드의 금액·계좌/종목 수를 서버(또는 Local DB)의 최신 값으로 제자리에서 바꾼다(화면 전체를 다시 그리지 않음).
  async function refreshPfCards() {
    if (!document.querySelector('.ac-card[data-open]')) return;
    try {
      const data = await api('/api/portfolios');
      (data.portfolios || []).forEach(p => {
        const el = document.querySelector('.ac-card[data-open="' + p.id + '"]');
        if (!el) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = pfCardHtml(p, Number(el.dataset.open) === PFG.cur);
        const n = tmp.firstElementChild;
        if (n) { el.replaceWith(n); if (window.PFT && n.querySelector('[data-pft-pf]')) PFT.fill(n); }
      });
    } catch (e) { /* 카드 갱신 실패는 조용히 둔다(아래 계좌 영역은 정상 동작) */ }
  }
  function bindPfCards(root, list, reload) {
    root.addEventListener('click', async e => {
        const t = e.target.closest('button,[data-open]');
        if (!t) return;
        if (t.dataset.tplimp) {
          e.stopPropagation();
          try {
            const tl = await api('/api/pf_templates?scope=public');
            const m = modal(`<div class="mh"><div><h2>템플릿 가져오기</h2><p>가져올 공개 템플릿을 고르세요</p></div><button class="mx" data-close>×</button></div><div class="mb">${tl.length ? tl.map(x => `<div class="ac-row" style="padding:6px 0;border-bottom:1px solid #eee"><span><b>${esc(x.title)}</b> <small>작성자 ${esc(x.author)} · ${x.accounts.length}개 계좌 · ${won(x.total_krw)}</small></span><button class="b-imp" data-pick="${x.id}">선택</button></div>`).join('') : '<div class="empty">공개된 템플릿이 아직 없습니다.</div>'}</div>`);
            m.el.addEventListener('click', ev => { const b = ev.target.closest('[data-pick]'); if (!b) return; const tpl = tl.find(y => y.id == b.dataset.pick); m.close(); if (tpl) PFG.openImport(tpl); });
          } catch (er) { toast(er.message); }
        } else if (t.dataset.kind) {
          e.stopPropagation();
          const to = t.dataset.to, nm = to === 'simple' ? '간단(투자금액만 입력)' : '전문(계좌별 종목·수량 입력)';
          // 브라우저 confirm() 은 "이 페이지의 대화상자 차단" 이 켜져 있으면 아무 표시 없이 취소로 처리돼 버튼이 안 눌린 것처럼 보인다 → 화면 안 모달로 확인한다.
          const km = modal(`<div class="mh"><div><h2>포트폴리오 종류 변경</h2></div><button class="mx" data-close>×</button></div><div class="mb">이 포트폴리오를 <b>${nm}</b> 방식으로 바꿀까요?<div class="help">계좌·종목 데이터는 지워지지 않고 입력 화면만 바뀝니다.</div><div class="err" id="kne"></div></div><div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 solid" id="kns">바꾸기</button></div>`, true);
          km.q('#kns').addEventListener('click', async () => {
            try { await api('/api/portfolios/' + t.dataset.kind, 'PUT', { kind: to }); km.close(); toast('종류를 바꿨습니다'); reload(); } catch (er) { km.q('#kne').textContent = er.message; }
          });
        } else if (t.dataset.real) {
          e.stopPropagation();
          try { await api('/api/portfolios/' + t.dataset.real, 'PUT', { is_real: Number(t.dataset.on) }); toast(Number(t.dataset.on) ? '실제투자 포트폴리오로 지정했습니다 (기존 지정은 해제됩니다)' : '실제투자 지정을 해제했습니다'); reload(); } catch (er) { toast(er.message); }
        } else if (t.dataset.exp) {
          e.stopPropagation();
          PFG.openExport(Number(t.dataset.exp));
        } else if (t.dataset.ren) {
          e.stopPropagation();
          const p = list.find(x => x.id == t.dataset.ren);
          const m = modal(`<div class="mh"><div><h2>이름 수정</h2></div><button class="mx" data-close>×</button></div><div class="mb"><input id="rnv" maxlength="30" value="${esc(p.name)}"><div class="err" id="rne"></div></div><div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 solid" id="rns">저장</button></div>`, true);
          m.q('#rnv').focus();
          m.q('#rns').addEventListener('click', async () => {
            try { await api('/api/portfolios/' + p.id, 'PUT', { name: m.q('#rnv').value }); m.close(); reload(); }
            catch (er) { m.q('#rne').textContent = er.message; }
          });
        } else if (t.dataset.tog) {
          e.stopPropagation();
          try { await api('/api/portfolios/' + t.dataset.tog, 'PUT', { active: Number(t.dataset.act) }); reload(); } catch (er) { toast(er.message); }
        } else if (t.dataset.del) {
          e.stopPropagation();
          const p = list.find(x => x.id == t.dataset.del);
          const m = modal(`<div class="mh"><div><h2>포트폴리오 삭제</h2></div><button class="mx" data-close>×</button></div><div class="mb">「<b>${esc(p.name)}</b>」을(를) 삭제할까요?<div class="help">계좌 ${p.account_count}개와 보유종목은 지워지지 않고 미배정으로 남습니다.</div></div><div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 danger" id="dls">삭제</button></div>`, true);
          m.q('#dls').addEventListener('click', async () => {
            try { await api('/api/portfolios/' + p.id, 'DELETE'); m.close(); toast('삭제했습니다'); reload(); }
            catch (er) { toast(er.message); }
          });
        } else if (t.dataset.open) {
          e.stopPropagation();
          PFG.cur = Number(t.dataset.open);
          if (merged()) {
            root.querySelectorAll('.ac-card[data-open]').forEach(c => c.classList.toggle('sel', Number(c.dataset.open) === PFG.cur));
            pfaccounts();
            const h = document.getElementById('pfAccHost'); if (h) h.scrollIntoView({ block: 'start' });
            return;
          }
          go('pfaccounts');
        }
      });
  }

  // ------------------------------------------------------------ 포트폴리오 리스트
  async function pflist() {
    try {
      const data = await api('/api/portfolios');
      const list = data.portfolios || [];
      const max = data.max || 12;
      const cards = list.map(p => pfCardHtml(p, p.id === PFG.cur)).join('');
      const full = list.length >= max;
      const shell = document.body.classList.contains('ifo-shell');
      const addBox = `<input id="pfNewName" maxlength="30" placeholder="이름 (예: 실계좌, 공격형, 수비형, 배당형)" ${full ? 'disabled' : ''}><label class="pf-kindlbl">종류 <select id="pfNewKind" title="간단: 계좌별 종류·투자금액만 입력 / 전문: 계좌별 종목·수량 등록"><option value="simple">간단 — 투자금액만 입력</option><option value="pro">전문 — 종목·수량 입력</option></select></label><button class="btn2 g" id="pfAdd" ${full ? 'disabled' : ''}>추가</button><span class="err" id="pfAddErr">${full ? '최대 ' + max + '개까지 만들 수 있습니다.' : ''}</span>`;
      const root = mount('pflist', `<div class="panel"><div class="ph"><h2>내 포트폴리오</h2>${shell ? `<div class="toolrow pf-addrow"><b>+ 포트폴리오 추가</b>${addBox}</div>` : ''}<span class="sub">${list.length} / ${max}</span></div>
  ${shell ? '<div class="note" style="margin:0 0 10px"><b>실제 1개 + 비교용 여러 개</b>로 쓰세요. 예) 실계좌(실제투자로 지정) · 공격형 · 수비형 · 배당형. <b>간단</b>은 계좌 종류와 투자금액만, <b>전문</b>은 계좌별 종목·수량까지 입력합니다. 카드의 <b>간단/전문 ⇄</b> 버튼으로 나중에 바꿀 수 있습니다.</div>' : ''}
  <div class="ac-grid">${cards}${shell ? '' : `
    <div class="add"><b>+ 포트폴리오 추가</b><input id="pfNewName" maxlength="30" placeholder="새 포트폴리오명 (예: A안)" ${full ? 'disabled' : ''}>
    <button class="btn2 g" id="pfAdd" ${full ? 'disabled' : ''}>추가</button><div class="err" id="pfAddErr">${full ? '최대 ' + max + '개까지 만들 수 있습니다.' : ''}</div></div>`}
  </div>
  <div class="note">포트폴리오를 삭제해도 계좌와 보유종목은 지워지지 않고 “미배정” 상태로 남습니다.${data.unassigned_accounts ? ' 현재 미배정 계좌 ' + data.unassigned_accounts + '개 — 아래 계좌 영역에서 연결할 수 있습니다.' : ''}</div></div>${shell ? '<div id="pfAccHost"></div>' : ''}`);
      const reload = () => pflist();
      if (window.PFT) PFT.fill($('#pagecontent'));
      const add = async () => {
        const name = $('#pfNewName').value.trim();
        if (!name) { $('#pfAddErr').textContent = '포트폴리오 이름을 입력해 주세요.'; return; }
        try { await api('/api/portfolios', 'POST', { name, kind: ($('#pfNewKind') || {}).value || 'pro' }); toast('포트폴리오를 추가했습니다'); reload(); }
        catch (e) { $('#pfAddErr').textContent = e.message; }
      };
      $('#pfAdd').addEventListener('click', add);
      $('#pfNewName').addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
      bindPfCards(root, list, reload);
      if (document.getElementById('pfAccHost') && list.length) {
        if (!list.some(p => p.id === PFG.cur)) PFG.cur = list[0].id;
        root.querySelectorAll('.ac-card[data-open]').forEach(c => c.classList.toggle('sel', Number(c.dataset.open) === PFG.cur));
        pfaccounts();
      }
    } catch (e) { fail('pflist', e); }
  }

  // ------------------------------------------------------------ 계좌 리스트 (포트폴리오에 계좌·종목 연결)
  async function pfaccounts() {
    try {
      const data = await api('/api/portfolios');
      const list = data.portfolios || [];
      if (!list.length) {
        mountAcc(`<div class="panel"><div class="empty">포트폴리오가 없습니다. 먼저 포트폴리오를 만들어 주세요.${document.getElementById('pfAccHost') ? '' : '<br><br><button class="btn2 g" data-page="pflist">포트폴리오 리스트로 이동 ›</button>'}</div></div>`);
        return;
      }
      if (!list.some(p => p.id === PFG.cur)) PFG.cur = list[0].id;
      const pid = PFG.cur;
      if (PFG.accPid !== pid) { PFG.accPid = pid; PFG.acc = 0; }
      const cur = list.find(p => p.id === pid);
      const [accounts0, holdings, free, ovList, rawList] = await Promise.all([
        api(`/api/portfolios/${pid}/accounts`),
        api(`/api/portfolios/${pid}/holdings`),
        api('/api/portfolio_accounts/unassigned'),
        api('/api/accounts_overview'),
        api('/api/accounts'),
      ]);
      // 원래 포트폴리오 화면의 계좌 정보(투자원금·투자시작 여부)를 계좌 번호로 합칩니다.
      const ovm = new Map((ovList || []).map(o => [o.id, o])), rawm = new Map((rawList || []).map(o => [o.id, o]));
      const accounts = accounts0.map(a => Object.assign({}, a, ovm.get(a.id) || {}, { account_type: a.account_type, sort_order: Number((rawm.get(a.id) || {}).sort_order) || 0 }));
      if (!accounts.some(a => a.id === PFG.acc)) PFG.acc = 0;
      const money = (c, v) => (c === 'USD' ? usd(v) : won(v));
      // 계좌 카드: 원래 포트폴리오 화면과 같은 구성(이름·삭제 / 종목 수 / 국내·해외 총자산(수익률) / 활성·이름수정·투자시작).
      // 총자산 = 평가금액 + 예수금, 수익률은 투자원금 대비(원금이 없으면 매입금액 대비).
      const ws = n => Math.round(n || 0).toLocaleString('ko-KR') + '원';
      const dl = n => '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const accRet = (tot, prin, fb) => (prin > 0 ? (tot - prin) / prin * 100 : (fb || 0));
      const rr = v => `<span class="${cl(v)}">(${v >= 0 ? '+' : ''}${v.toFixed(1)}%)</span>`;
      const simple = document.body.classList.contains('ifo-shell') && cur.kind === 'simple'; // 간단 포트폴리오: 계좌 종류 + 투자금액만 입력
      const cardHtml = a => {
        const dT = (a.domestic_value || 0) + (a.cash_krw || 0), oT = (a.overseas_value || 0) + (a.cash_usd || 0);
        const dr = accRet(dT, a.invested_capital, a.domestic_return), or_ = accRet(oT, a.invested_capital_usd, a.overseas_return);
        const rc = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : 'st');
        const sg = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
        const trading = a.trading_started ? `<span class="b-badge">● 투자중</span><button class="b-reset" data-reset="${a.id}">초기화</button>` : `<button class="b-start" data-start="${a.id}">투자시작</button>`;
        return `<div class="ac-card${a.id === PFG.acc ? ' sel' : ''}" data-sel="${a.id}" style="opacity:${a.active ? 1 : 0.5}">
  <button class="b-del" data-delacc="${a.id}">삭제</button>
  <div class="ac-name">${esc(a.name)}</div>
  <div class="ac-count">${a.holding_count || 0}개 종목 · <select data-type="${a.id}" class="ac-type">${TYPES.map(t => `<option${t === a.account_type ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
${simple ? `  <div class="ac-row"><span>투자금액(원)</span><input type="number" class="pf-amt" min="0" step="any" data-amt="${a.id}" data-cur="${Math.round(a.cash_krw || 0)}" value="${Math.round(a.cash_krw || 0)}"></div>` : `  <div class="ac-row"><span>국내</span><span class="${rc(dr)}">${Math.round(dT).toLocaleString('ko-KR')}원(${sg(dr)})</span></div>
  <div class="ac-row"><span>해외</span><span class="${rc(or_)}">${Math.round(oT).toLocaleString('ko-KR')}$(${sg(or_)})</span></div>`}
  <div data-pft-acct="${a.id}"></div>
  <div class="ac-btns"><button class="b-act${a.active ? ' on' : ''}" data-tog="${a.id}">${a.active ? '✔ 활성' : '비활성'}</button><button class="b-edit" data-ren="${a.id}">이름수정</button>${trading}<button class="b-unlink" data-unlink="${a.id}">연결 해제</button></div></div>`;
      };
      const cards = accounts.map(cardHtml).join('');
      const mg = !!document.getElementById('pfAccHost');
      const root = mountAcc(`${mg ? `<div class="panel"><div class="ph"><h2>포트폴리오 자산 현황 — ${esc(cur.name)}</h2><div class="toolrow"><button class="btn2 g" id="pfExport">템플릿 저장</button><button class="btn2 g" id="pfScenario">시나리오로 저장</button></div></div>
  <div id="accSum"></div><div class="note">합계는 비활성 계좌를 포함한 전체 계좌를 더합니다. <span id="selName" style="display:none"></span></div></div>
  <div class="panel"><div class="ph"><h3 class="h3">계좌 자산 현황</h3><button class="ac-all${PFG.acc === 0 ? ' on' : ''}" id="accAll" data-sel="0">전체 계좌</button></div>
  ${accounts.length ? `<div class="ac-grid" id="accCards">${cards}</div>` : '<div class="empty">연결된 계좌가 없습니다. 아래에서 새 계좌를 추가하거나 기존 계좌를 연결하세요.</div>'}
  <div class="toolrow" style="margin-top:14px"><input id="acName" maxlength="40" placeholder="새 계좌명 (예: 키움증권-일반)"><select id="acType">${TYPES.map(t => `<option>${t}</option>`).join('')}</select>${simple ? '<input id="acAmt" type="number" min="0" step="any" placeholder="투자금액(원)" style="width:140px">' : ''}<button class="b-add" id="acAdd">+ 계좌 추가</button></div>
  <div class="toolrow" style="margin-top:8px"><select id="acFree" style="min-width:220px"><option value="">기존 계좌 연결 (미배정 ${free.length}개)</option>${free.map(a => `<option value="${a.id}">${esc(a.name)} · ${esc(a.account_type)}</option>`).join('')}</select><button class="b-add" id="acLink">연결</button></div>
  <div class="err" id="acErr"></div></div>
` : `<div class="panel"><div class="ph"><div class="toolrow">${mg ? '' : '<button class="btn2" data-page="pflist">← 포트폴리오 리스트</button>'}
  <select id="pfSel">${list.map(p => `<option value="${p.id}"${p.id === pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
  <span class="chip${cur.active ? ' on' : ''}">${cur.active ? '활성' : '비활성'}</span></div>
  <div class="toolrow"><button class="btn2 g" id="pfExport">템플릿 저장</button><button class="btn2 g" id="pfScenario">시나리오로 저장</button></div></div>
  <div class="pfgrid4" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-bottom:6px">
    <div class="bx"><div class="sh">계좌</div><div class="bv">${cur.account_count}개</div></div>
    <div class="bx"><div class="sh">국내 평가금액</div><div class="bv">${won(cur.total_krw)}</div><div class="bs">${ret(cur.domestic_return, cur.domestic_cost)}</div></div>
    <div class="bx"><div class="sh">해외 평가금액</div><div class="bv">${usd(cur.total_usd)}</div><div class="bs">${ret(cur.overseas_return, cur.overseas_cost)}</div></div></div></div>
  <div class="accrow"><div class="panel"><div class="ph"><h3 class="h3">계좌</h3><button class="ac-all${PFG.acc === 0 ? ' on' : ''}" id="accAll" data-sel="0">전체 계좌</button></div>
  ${accounts.length ? `<div class="ac-grid" id="accCards">${cards}</div>` : '<div class="empty">연결된 계좌가 없습니다. 아래에서 새 계좌를 추가하거나 기존 계좌를 연결하세요.</div>'}
  <div class="toolrow" style="margin-top:14px"><input id="acName" maxlength="40" placeholder="새 계좌명 (예: 키움증권-일반)"><select id="acType">${TYPES.map(t => `<option>${t}</option>`).join('')}</select>${simple ? '<input id="acAmt" type="number" min="0" step="any" placeholder="투자금액(원)" style="width:140px">' : ''}<button class="b-add" id="acAdd">+ 계좌 추가</button></div>
  <div class="toolrow" style="margin-top:8px"><select id="acFree" style="min-width:220px"><option value="">기존 계좌 연결 (미배정 ${free.length}개)</option>${free.map(a => `<option value="${a.id}">${esc(a.name)} · ${esc(a.account_type)}</option>`).join('')}</select><button class="b-add" id="acLink">연결</button></div>
  <div class="err" id="acErr"></div></div>
  <div class="panel"><h3 class="h3">요약 — <span id="selName"></span></h3><div id="accSum"></div></div></div>
`}
  ${mg ? `<div class="panel" style="padding:8px 12px"><h3 class="h3" style="margin:4px 0 8px">계좌 보유 종목</h3><div class="ctabs" id="pfTabs">${[['hold', '보유종목'], ['profit', '수익현황'], ['tax', '세금·건보료']].map(([k, t]) => `<button class="tab${(PFG.tab || 'hold') === k ? ' on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div></div>` : ''}
  <div class="panel" data-pane="hold"><div class="ph"><h2>보유종목</h2><span class="sub" id="holdSub"></span></div>
  <div id="holdBody"></div></div>
  <div class="panel" data-pane="profit"><h3 class="h3">수익 현황 그래프 (<span id="chartSub"></span>)</h3>
  <div class="ctabs" id="amtabs"><button class="tab on" data-m="domRate">국내 수익률</button><button class="tab" data-m="ovsRate">해외 수익률</button><button class="tab" data-m="domTrend">국내 추이</button><button class="tab" data-m="ovsTrend">해외 추이</button><button class="tab" data-m="domTick">국내 종목</button><button class="tab" data-m="ovsTick">해외 종목</button></div>
  <div class="ctabs" id="csub"></div>
  <div class="chart" id="apfChart"><div class="empty">불러오는 중…</div></div></div>
  <div class="panel" data-pane="tax"><div class="ph"><h2>세금·건보료 추이</h2><span class="sub" id="pftSub"></span></div><div id="pftChartHost"></div></div>`);
      // 계좌·종목·예수금을 바꾸면 아래 계좌 영역만이 아니라 위쪽 포트폴리오 카드(현재 총자산 국내/해외)도 같이 새로 받아 그린다.
      const again = () => { refreshPfCards(); return pfaccounts(); };
      const showTab = k => {
        if (!mg) return;
        PFG.tab = k;
        root.querySelectorAll('[data-pane]').forEach(p => { p.style.display = p.dataset.pane === k ? '' : 'none'; });
        root.querySelectorAll('#pfTabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === k));
      };
      if (simple) { // 간단 포트폴리오는 종목이 없으므로 보유종목·수익현황·세금 탭을 숨긴다(세금 계산은 나중에 연결)
        const tp = root.querySelector('#pfTabs'); if (tp && tp.closest('.panel')) tp.closest('.panel').style.display = 'none';
        root.querySelectorAll('[data-pane]').forEach(x => { x.style.display = 'none'; });
        root.addEventListener('change', async e => {
          const el = e.target.closest('.pf-amt'); if (!el) return;
          const next = Math.max(0, Number(el.value) || 0), delta = next - Number(el.dataset.cur || 0);
          if (!delta) return;
          // 투자금액은 '현재 금액'이자 '투자원금'이다. 예전 방식(증감 조정)은 줄일 때 원금이 줄지 않아 수익이 -91% 처럼 틀어졌다 → 값을 직접 저장하고 원금도 같이 맞춘다.
          const ac0 = accounts.find(x => String(x.id) === String(el.dataset.amt)) || {};
          try {
            try { await api(`/api/accounts/${el.dataset.amt}/cash`, 'PUT', { cash_krw: next, cash_usd: Number(ac0.cash_usd) || 0, sync_principal: true }); }
            catch (e1) { await api(`/api/accounts/${el.dataset.amt}/cash/adjust`, 'POST', { delta, currency: 'krw' }); }
            toast('투자금액을 저장했습니다'); again();
          } catch (er) { toast(er.message); }
        });
      }
      if (mg && !simple) { root.querySelector('#pfTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); }); showTab(PFG.tab || 'hold'); }
      const accName = () => { const a = accounts.find(x => x.id === PFG.acc); return a ? a.name : '전체 계좌'; };
      // 종목 표: 선택한 계좌만. 평단가·수량은 칸에서 바로 고치고(엔터/칸 이동 시 저장), 맨 아래 줄에서 입력 후 엔터로 추가합니다.
      const drawHold = () => {
        const shown = holdings.filter(h => !PFG.acc || h.account_id === PFG.acc);
        const rows = shown.map(h => `<tr data-hid="${h.id}"><td style="font-size:11.5px;color:var(--mu)">${esc(h.account_name)}</td><td>${esc(h.name)}</td><td>${esc(h.ticker)}</td>
  <td class="num"><input type="number" class="e-bp" min="0" step="any" value="${Math.round(h.buy_price * 100) / 100}" style="width:100px;text-align:right;padding:4px 8px"></td>
  <td class="num"><input type="number" class="e-qt" min="0" step="any" value="${h.quantity}" style="width:80px;text-align:right;padding:4px 8px"></td>
  <td class="num">${h.current_price ? money(h.currency, h.current_price) : '—'}</td>
  <td class="num">${h.current_price ? money(h.currency, h.value) : '—'}</td>
  <td class="num">${h.current_price ? `<b class="${cl(h.return)}">${pct(h.return)}</b>` : '—'}</td>
  <td class="num" data-pft-hold="${h.id}">…</td>
  <td class="num"><button class="btn2 sm danger" data-delh="${h.id}" data-nm="${esc(h.name)}">삭제</button></td></tr>`).join('');
        const defAcc = PFG.acc || (accounts[0] && accounts[0].id) || 0;
        const newRow = accounts.length ? `<tr class="newrow"><td><select id="nAcc" style="padding:4px 6px">${accounts.map(a => `<option value="${a.id}"${a.id === defAcc ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></td>
  <td colspan="2"><div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px"><select id="nCat" style="padding:4px 6px;flex:1 1 160px" title="금융상품 검색과 같은 분류입니다"><option value="all">전체 (유니버스 + 관심종목)</option><optgroup label="관심종목"><option value="watchlist">관심종목 전체</option><option value="watchlist:kr">국내 관심종목</option><option value="watchlist:us">해외 관심종목</option></optgroup><optgroup id="nCatUni" label="유니버스"></optgroup><optgroup id="nCatGrp" label="관심그룹"></optgroup></select><input id="nSearch" placeholder="종목명 / Ticker 검색" autocomplete="off" style="flex:2 1 150px;min-width:150px"></div><input type="hidden" id="nSel" value=""><div id="nPick" style="font-size:11px;margin:2px 0;color:var(--mu)">종목을 목록에서 고르세요</div><div id="nList" tabindex="0" style="max-height:220px;overflow-y:auto;border:1px solid var(--line,#e9e1d5);border-radius:8px;min-width:240px;background:#fff"></div><span id="nCnt" style="display:block;color:var(--mu);font-size:10px"></span></td>
  <td class="num"><input id="nBp" type="number" min="0" step="any" placeholder="평단가" style="width:100px;text-align:right;padding:4px 8px"></td>
  <td class="num"><input id="nQt" type="number" min="0" step="any" placeholder="수량" style="width:80px;text-align:right;padding:4px 8px"></td>
  <td colspan="5" style="color:var(--mu);font-size:11px">↵ Enter로 추가<span id="nErr" class="err" style="display:block"></span></td></tr>` : '';
        $('#holdSub').textContent = accName();
        $('#holdBody').innerHTML = `<table><thead><tr><th>계좌</th><th>종목명</th><th>코드</th><th class="num">평단가</th><th class="num">수량</th><th class="num">현재가</th><th class="num">평가금액</th><th class="num">수익률</th><th class="num" title="오늘 전량 매도 가정 시 이 종목을 뺐을 때 줄어드는 세금(추정)">예상 세금</th><th class="num">작업</th></tr></thead><tbody>${rows}${rows ? '' : `<tr><td colspan="10" class="empty">보유종목이 없습니다. 아래 줄에서 종목을 골라 추가하세요.</td></tr>`}${newRow}</tbody></table>`;
        // 종목 목록(1.7MB)은 종목 추가 칸을 처음 누를 때 받는다(화면 로딩을 막지 않음)
        const nl = $('#nList'); if (nl) { const ph = document.createElement('div'); ph.style.cssText = 'padding:8px;color:#999;font-size:12px;cursor:pointer'; ph.textContent = '여기를 누르거나 분류·검색을 쓰면 종목 목록이 나와요'; nl.appendChild(ph); }
        if (window.PFT) PFT.fill($('#holdBody'), pid);
      };
      // 종목 목록: 금융상품 검색과 같은 데이터(/api/dashboard/bootstrap)·같은 분류 규칙. 300개씩 보여 주고 스크롤하면 이어 붙임.
      let ttimer = null, tlist = [], tShown = 0, tHi = -1;
      const T_PAGE = 300;
      const tHas = (arr, v) => (arr || []).some(x => String(x || '').trim().toLowerCase() === v);
      const tScope = (row, scope) => {
        const v = String(scope || 'all').toLowerCase();
        if (v === 'all') return true;
        if (v === 'watchlist') return !!(row.watchlist || (row.watchlist_markets || []).length);
        if (v === 'watchlist:kr') return tHas(row.watchlist_markets, '국내') || (row.watchlist && row.market === 'KR');
        if (v === 'watchlist:us') return tHas(row.watchlist_markets, '해외') || (row.watchlist && row.market === 'US');
        if (v.startsWith('universe:')) return tHas(row.universe_codes, v.slice(9));
        if (v.startsWith('group:')) return (row.group_ids || []).map(Number).includes(Number(v.slice(6)));
        return false;
      };
      const tBoot = () => PFG.boot || (PFG.boot = fetch('/api/dashboard/bootstrap', { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error('종목 목록을 불러오지 못했습니다 (' + r.status + ')'); return r.json(); })
        .then(d => ({ rows: (d.items || []).map(x => Object.assign({}, x, { market: String(x.market || '').toUpperCase(), symbol: String(x.symbol || '').toUpperCase() })), filters: d.filters || {} }))
        .catch(e => { PFG.boot = null; throw e; }));
      const tItem = (t, i) => {
        const d = document.createElement('div');
        d.dataset.i = i;
        d.style.cssText = 'padding:5px 8px;cursor:pointer;font-size:12px;border-bottom:1px solid #f3efe8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
        const ok = Number(t.asset_id) > 0;
        d.textContent = t.name + ' (' + t.symbol + ' · ' + (t.market === 'KR' ? '국내' : t.market === 'US' ? '해외' : t.market) + (t.asset_type ? ' · ' + (t.asset_type === 'ETF' ? 'ETF' : '주식') : '') + ')' + (ok ? '' : ' — 추가 불가(종목 연결 없음)');
        if (!ok) { d.style.color = '#aaa'; d.style.cursor = 'default'; }
        return d;
      };
      const tMore = () => {
        const box = $('#nList'); if (!box) return;
        const end = Math.min(tlist.length, tShown + T_PAGE);
        const frag = document.createDocumentFragment();
        for (let i = tShown; i < end; i++) frag.appendChild(tItem(tlist[i], i));
        box.appendChild(frag); tShown = end;
        const cnt = $('#nCnt'); if (cnt) cnt.textContent = tlist.length.toLocaleString() + '개 · ' + tShown.toLocaleString() + '개 표시 (스크롤하면 더 나옴) · ↑↓ 이동, Enter 선택';
      };
      const tMark = (i) => {
        const box = $('#nList'); if (!box) return;
        while (i >= tShown && tShown < tlist.length) tMore();
        const prev = box.querySelector('[data-hi]'); if (prev) { prev.removeAttribute('data-hi'); prev.style.background = ''; }
        tHi = i;
        const el = box.querySelector('[data-i="' + i + '"]');
        if (el) { el.setAttribute('data-hi', '1'); el.style.background = '#e8edf3'; el.scrollIntoView({ block: 'nearest' }); }
      };
      const tPick = (i) => {
        const t = tlist[i]; if (!t || !(Number(t.asset_id) > 0)) return false;
        $('#nSel').value = String(t.asset_id);
        { // 선택한 종목의 현재가를 평단가 칸에 채운다(고칠 수 있음). 보유종목 표의 '현재가'와 같은 값(최근 일봉 종가)을 쓴다.
          const bp = $('#nBp'), want = String(t.asset_id);
          if (bp) {
            fetch('/api/portfolio_asset_price?asset_id=' + encodeURIComponent(want), { credentials: 'same-origin', cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => {
              const cur = $('#nSel');
              if (d && d.price > 0 && cur && cur.value === want) bp.value = String(Math.round(d.price * 100) / 100);
              else if (cur && cur.value === want && !bp.value && Number(t.price) > 0) bp.value = String(Math.round(Number(t.price) * 100) / 100);
            }).catch(() => {});
          }
        }
        const p = $('#nPick'); if (p) { p.textContent = '선택: ' + t.name + ' (' + t.symbol + ')'; p.style.color = 'var(--gr,#526d91)'; p.style.fontWeight = '700'; }
        tMark(i); return true;
      };
      const loadTickers = async (qs) => {
        const box = $('#nList'); if (!box) return;
        box.dataset.ld = '1';
        try {
          const b = await tBoot();
          const uni = $('#nCatUni'), grp = $('#nCatGrp');
          if (uni && !uni.children.length) (b.filters.universes || []).forEach(x => { const o = document.createElement('option'); o.value = x.value; o.textContent = x.name + ' (' + Number(x.symbol_count || 0).toLocaleString() + ')'; uni.appendChild(o); });
          if (grp && !grp.children.length) (b.filters.groups || []).forEach(x => { const o = document.createElement('option'); o.value = x.value; o.textContent = x.name + ' (' + Number(x.symbol_count || 0).toLocaleString() + ')'; grp.appendChild(o); });
          const scope = ($('#nCat') || {}).value || 'all', q = String(qs || '').toLowerCase();
          tlist = b.rows.filter(r => tScope(r, scope) && (!q || r.symbol.toLowerCase().includes(q) || String(r.name || '').toLowerCase().includes(q)));
          while (box.firstChild) box.removeChild(box.firstChild);
          tShown = 0; tHi = -1; tMore();
          if (!tlist.length) { const e = document.createElement('div'); e.style.cssText = 'padding:8px;color:#999;font-size:12px'; e.textContent = '맞는 종목이 없습니다.'; box.appendChild(e); }
        } catch (e) { const er = $('#nErr'); if (er) er.textContent = e.message; }
      };
      const addInline = async () => {
        const er = $('#nErr');
        er.textContent = '';
        const tid = Number($('#nSel').value), bp = Math.round(parseFloat($('#nBp').value) * 100) / 100, qt = parseFloat($('#nQt').value);
        if (!tid) { er.textContent = '종목을 선택해 주세요.'; return; }
        if (isNaN(bp) || bp < 0) { er.textContent = '평단가는 0 이상이어야 합니다.'; return; }
        if (isNaN(qt) || qt <= 0) { er.textContent = '수량은 0보다 커야 합니다.'; return; }
        try {
          await api('/api/holdings', 'POST', { account_id: Number($('#nAcc').value), ticker_id: tid, buy_price: bp, quantity: qt });
          toast('종목을 추가했습니다'); again();
        } catch (e) { er.textContent = e.message; }
      };
      const saveRow = async tr => {
        const h = holdings.find(x => x.id === Number(tr.dataset.hid));
        if (!h) return;
        const bp = Math.round(parseFloat(tr.querySelector('.e-bp').value) * 100) / 100, qt = parseFloat(tr.querySelector('.e-qt').value);
        if (isNaN(bp) || bp < 0 || isNaN(qt) || qt <= 0) { toast('평단가는 0 이상, 수량은 0보다 커야 합니다'); drawHold(); return; }
        if (bp === Math.round(h.buy_price * 100) / 100 && qt === h.quantity) return;
        try { await api(`/api/holdings/${h.id}`, 'PUT', { buy_price: bp, quantity: qt, memo: h.memo || '' }); toast('저장했습니다'); again(); }
        catch (e) { toast(e.message); drawHold(); }
      };
      // 요약 — 선택한 계좌(전체면 활성 계좌의 합계). 원래 포트폴리오 화면과 같은 항목과 계산입니다.
      const targets = () => (PFG.acc ? accounts.filter(a => a.id === PFG.acc) : (document.getElementById('pfAccHost') ? accounts : accounts.filter(a => a.active)));
      let cd = { byDate: [], byTicker: [] };
      const dateMinus = (s, days) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() - days); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const periodRet = (dom, days) => {
        const rows = cd.byDate;
        if (!rows.length) return null;
        const last = rows[rows.length - 1], cut = dateMinus(last.date, days);
        let base = null;
        rows.forEach(r => { if (r.date <= cut) base = r; });
        if (!base) return null;
        const pv = dom ? base.dom_value : base.ovs_value, pc = dom ? base.dom_cost : base.ovs_cost, nv = dom ? last.dom_value : last.ovs_value;
        return pc > 0 ? (nv - pv) / pc * 100 : null;
      };
      const drawSum = () => {
        const host = $('#accSum');
        if (!host) return;
        const one = PFG.acc ? accounts.find(a => a.id === PFG.acc) : null;
        const T = targets();
        $('#selName').textContent = accName();
        const mgS = !!document.getElementById('pfAccHost'); // 홈 화면식 레이아웃: 위 자산 현황은 계좌를 골라도 포트폴리오 전체 합계를 유지
        const TS = mgS ? accounts : T;
        const sm = k => TS.reduce((s, a) => s + (Number(a[k]) || 0), 0);
        const W = v => Math.round(v).toLocaleString('ko-KR') + '원';
        const D = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const rc = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : 'st');
        const sg = (isU, v) => (isU ? (v >= 0 ? '+$' : '-$') + Math.abs(v).toFixed(2) : (v >= 0 ? '+' : '-') + Math.abs(Math.round(v)).toLocaleString('ko-KR') + '원');
        const rt = v => '(' + (v >= 0 ? '+' : '') + v.toFixed(2) + '%)';
        const col = isU => {
          const val = sm(isU ? 'overseas_value' : 'domestic_value'), cost = sm(isU ? 'overseas_cost' : 'domestic_cost');
          const cash = sm(isU ? 'cash_usd' : 'cash_krw'), prin = cur.kind === 'simple' ? cash : sm(isU ? 'invested_capital_usd' : 'invested_capital'); // 간단 포트폴리오: 투자원금 = 입력한 투자금액(예전 조정으로 쌓인 원금 무시)
          const tot = val + cash, key = isU ? 'usd' : 'krw', F = isU ? D : W;
          const profP = tot - prin, retP = prin > 0 ? profP / prin * 100 : 0, profC = val - cost, retC = cost > 0 ? profC / cost * 100 : 0;
          const pBase = isU ? (prin > 0 ? D(prin) : '-') : W(prin);
          const tiles = [[7, '7일'], [30, '30일'], [90, '90일'], [365, '1년']].map(([d, t]) => { const v = periodRet(!isU, d); return `<div class="sum-period-item"><div class="sp-l">${t}</div><div class="${v == null ? 'st' : rc(v)} sp-v">${v == null ? '-' : (v >= 0 ? '+' : '') + v.toFixed(2) + '%'}</div></div>`; }).join('');
          const oc = one ? (Number(one[isU ? 'cash_usd' : 'cash_krw']) || 0) : 0;
          const cashTxt = one ? (isU ? oc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(oc).toLocaleString('ko-KR')) : '';
          return `<div class="sum-box"><div class="sum-lbl">${isU ? '해외' : '국내'}</div>
  <div class="sum-overview-box"><div class="sum-ov-row"><span class="sum-ov-lbl">현재 총자산</span><span class="sum-ov-val">${F(tot)}</span></div>
  <div class="sum-ov-row"><span class="sum-ov-lbl">매입자금</span><span class="sum-ov-val">${F(cost)}</span></div>
  <div class="sum-ov-row"><span class="sum-ov-lbl">투자원금</span><span class="sum-ov-val">${isU ? (prin > 0 ? D(prin) : '-') : W(prin)}</span></div></div>
  <div class="sum-profit-box"><div class="sum-profit-title">수익 (원금 대비)</div>${prin > 0 ? `<div class="sum-detail-row"><span class="sum-detail-base">${pBase}</span><span class="sum-detail-sep">/</span><span class="sum-profit-amount ${rc(profP)}">${sg(isU, profP)}</span><span class="sum-profit-rate ${rc(profP)}">${rt(retP)}</span></div>` : '<div class="sum-detail-row"><span class="sum-detail-base">투자원금을 입력하지 않았습니다</span></div>'}</div>
  <div class="sum-profit-box"><div class="sum-profit-title">수익 (투자 대비)</div><div class="sum-detail-row"><span class="sum-detail-base">${F(cost)}</span><span class="sum-detail-sep">/</span><span class="sum-profit-amount ${rc(profC)}">${sg(isU, profC)}</span><span class="sum-profit-rate ${rc(profC)}">${rt(retC)}</span></div></div>
  <div class="sum-cash-box"><div class="sum-cash-row"><span>예수금</span><input type="text" data-cash="${key}" data-raw="${oc}" value="${cashTxt}"${one ? '' : ' disabled'}> ${isU ? '$' : '원'}</div>
  <div class="sum-cash-row"><span>조정</span><input type="number" data-adj="${key}" placeholder="${isU ? '+50' : '+50000'}"><button data-adjgo="${key}">적용</button></div></div>
  <div class="sum-period-row">${tiles}</div></div>`;
        };
        const mgm = !!document.getElementById('pfAccHost');
        const third = () => {
          const act = accounts.filter(a => a.active).length, hc = T.reduce((n, a) => n + (Number(a.holding_count) || 0), 0);
          return `<div class="sum-box"><div class="sum-lbl">포트폴리오</div>
  <div class="sum-overview-box"><div class="sum-ov-row"><span class="sum-ov-lbl">계좌 (활성 / 전체)</span><span class="sum-ov-val">${act} / ${accounts.length}개</span></div>
  <div class="sum-ov-row"><span class="sum-ov-lbl">보유 종목</span><span class="sum-ov-val">${hc}개</span></div>
  <div class="sum-ov-row"><span class="sum-ov-lbl">기준</span><span class="sum-ov-val">${one ? esc(one.name) : '전체 계좌 합계'}</span></div></div>
  <div class="sum-profit-box"><div class="sum-profit-title">세금·건보료 (추정)</div><div data-pft-pf="${pid}"></div></div></div>`;
        };
        host.innerHTML = `<div class="sum-grid${mgm ? ' sum3' : ''}">${col(false)}${col(true)}${mgm ? third() : ''}</div>`;
        if (mgm && window.PFT) PFT.fill(host, pid);
      };
      root.addEventListener('focusin', e => { const t = e.target; if (t.dataset && t.dataset.cash) { t.value = t.dataset.raw; t.select(); } });
      root.addEventListener('focusout', async e => {
        const t = e.target;
        if (!t.dataset || !t.dataset.cash) return;
        const a = accounts.find(x => x.id === PFG.acc);
        if (!a) return;
        const v = parseFloat(String(t.value).replace(/,/g, ''));
        const k = t.dataset.cash === 'usd' ? 'cash_usd' : 'cash_krw';
        if (isNaN(v) || v < 0) { toast('예수금은 0 이상의 숫자여야 합니다'); drawSum(); return; }
        if (v === (a[k] || 0)) { drawSum(); return; }
        try {
          await api(`/api/accounts/${a.id}/cash`, 'PUT', { cash_krw: k === 'cash_krw' ? v : (a.cash_krw || 0), cash_usd: k === 'cash_usd' ? v : (a.cash_usd || 0) });
          toast('예수금을 저장했습니다'); again();
        } catch (er) { toast(er.message); drawSum(); }
      });
      root.addEventListener('keydown', e => {
        const t = e.target;
        if (e.key !== 'Enter' || !t.dataset) return;
        if (t.dataset.cash) t.blur();
        else if (t.dataset.adj) { const g = root.querySelector(`[data-adjgo="${t.dataset.adj}"]`); if (g) g.click(); }
      });
      root.addEventListener('click', async e => {
        const g = e.target.closest('[data-adjgo]');
        if (!g) return;
        if (!PFG.acc) { alert('전체 계좌 모드에서는 예수금 조정이 불가합니다.\n개별 계좌를 선택하세요.'); return; }
        const inp = root.querySelector(`[data-adj="${g.dataset.adjgo}"]`);
        const delta = parseFloat(inp && inp.value);
        if (!delta) return;
        try {
          await api(`/api/accounts/${PFG.acc}/cash/adjust`, 'POST', { currency: g.dataset.adjgo, delta });
          again();
        } catch (er) { toast(er.message); }
      });

      // 수익 현황 그래프: 선택한 계좌(전체면 활성 계좌 합계)의 이력(/api/portfolio/chart_data)으로 그립니다.
      let ctab = 'domRate', cper = '30', cint = '1', cseq = 0;
      const mergeCharts = list => {
        const dates = [...new Set(list.flatMap(r => (r.by_date || []).map(d => d.date)))].sort();
        const byDate = dates.map(dt => ({ date: dt, dom_value: 0, dom_cost: 0, ovs_value: 0, ovs_cost: 0 }));
        list.forEach(r => {
          const rows = (r.by_date || []).slice().sort((x, y) => x.date.localeCompare(y.date));
          let p = 0, last = null;
          byDate.forEach(o => {
            while (p < rows.length && rows[p].date <= o.date) last = rows[p++];
            if (last) { o.dom_value += Number(last.dom_value) || 0; o.dom_cost += Number(last.dom_cost) || 0; o.ovs_value += Number(last.ovs_value) || 0; o.ovs_cost += Number(last.ovs_cost) || 0; }
          });
        });
        return { byDate, byTicker: list.flatMap(r => r.by_ticker || []) };
      };
      const axis = (isU, v) => {
        const a = Math.abs(v), sgn = v < 0 ? '-' : '';
        if (isU) return sgn + '$' + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : a.toFixed(0));
        return sgn + (a >= 1e8 ? (a / 1e8).toFixed(1) + '억' : a >= 1e4 ? Math.round(a / 1e4).toLocaleString('ko-KR') + '만' : Math.round(a).toLocaleString('ko-KR'));
      };
      const lineSvg = (labels, lines, fmt, zero) => {
        const W = 760, H = 260, L = 72, R = 34, T = 14, B = 28;
        const all = lines.flatMap(l => l.v);
        let mn = Math.min(...all), mx = Math.max(...all);
        if (zero) { mn = Math.min(mn, 0); mx = Math.max(mx, 0); }
        if (mn === mx) { mn -= 1; mx += 1; }
        const pad = (mx - mn) * 0.08; mn -= pad; mx += pad;
        const n = labels.length;
        const X = i => L + (n < 2 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), Y = v => T + (mx - v) / (mx - mn) * (H - T - B);
        let g = '';
        for (let k = 0; k <= 4; k++) { const v = mn + (mx - mn) * k / 4, y = Y(v); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e3e1df"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#78716c">${fmt(v)}</text>`; }
        if (zero) g += `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#a8a29e"/>`;
        const step = Math.max(1, Math.ceil(n / 6));
        for (let i = 0; i < n; i += step) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#78716c">${labels[i].slice(2)}</text>`;
        lines.forEach(l => {
          g += `<polyline fill="none" stroke="${l.c}" stroke-width="2" points="${l.v.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"/>`;
          if (n <= 40) g += l.v.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.5" fill="${l.c}"/>`).join('');
        });
        return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
      };
      const EMPTY = '<div class="empty">이력 없음 — 크롤러가 1시간마다 스냅샷 저장</div>';
      const renderChart = () => {
        const host = $('#apfChart');
        if (!host) return;
        const isU = ctab.startsWith('ovs'), kind = ctab.slice(3), rows = cd.byDate;
        const sub = $('#csub');
        sub.style.display = kind === 'Tick' ? 'none' : '';
        sub.innerHTML = kind === 'Rate'
          ? [['7', '7일'], ['30', '30일'], ['90', '90일'], ['365', '1년']].map(([d, t]) => `<button class="tab${cper === d ? ' on' : ''}" data-cper="${d}">${t}</button>`).join('')
          : kind === 'Trend' ? [['1', '1일 단위'], ['7', '7일 단위'], ['30', '30일 단위']].map(([d, t]) => `<button class="tab${cint === d ? ' on' : ''}" data-cint="${d}">${t}</button>`).join('') : '';
        const val = r => (isU ? r.ovs_value : r.dom_value), cost = r => (isU ? r.ovs_cost : r.dom_cost);
        if (kind === 'Tick') {
          const m = new Map();
          cd.byTicker.filter(t => !!t.domestic === !isU).forEach(t => {
            const o = m.get(t.code) || { ticker: t.ticker, cost: 0, value: 0 };
            o.cost += Number(t.cost) || 0; o.value += Number(t.value) || 0; m.set(t.code, o);
          });
          const list = [...m.values()].map(o => Object.assign(o, { rate: o.cost > 0 ? (o.value - o.cost) / o.cost * 100 : 0 })).sort((a, b) => b.rate - a.rate);
          if (!list.length) { host.innerHTML = '<div class="empty">보유 종목이 없습니다</div>'; return; }
          const mx = Math.max(1, ...list.map(o => Math.abs(o.rate)));
          host.innerHTML = '<div style="padding:10px 12px">' + list.map(o => `<div class="tkrow"><span class="tkn" title="${esc(o.ticker)}">${esc(o.ticker)}</span><div class="tkbar"><i style="width:${(Math.abs(o.rate) / mx * 50).toFixed(1)}%;${o.rate >= 0 ? 'left:50%;background:#ee4646' : 'right:50%;background:#3d81f5'}"></i></div><b class="${o.rate >= 0 ? 'pos' : 'neg'}">${pct(o.rate)}</b></div>`).join('') + '</div>';
          return;
        }
        if (!rows.length) { host.innerHTML = EMPTY; return; }
        if (kind === 'Rate') {
          const cut = dateMinus(rows[rows.length - 1].date, Number(cper));
          const pts = rows.filter(r => r.date >= cut && cost(r) > 0);
          if (!pts.length) { host.innerHTML = EMPTY; return; }
          host.innerHTML = lineSvg(pts.map(r => r.date), [{ c: '#22a06b', v: pts.map(r => (val(r) - cost(r)) / cost(r) * 100) }], v => v.toFixed(1) + '%', true);
          return;
        }
        const st = Number(cint), idx = [];
        for (let i = rows.length - 1; i >= 0; i -= st) idx.unshift(i);
        const pts = idx.map(i => rows[i]);
        host.innerHTML = lineSvg(pts.map(r => r.date), [{ c: '#22a06b', v: pts.map(val) }, { c: '#78716c', v: pts.map(cost) }], v => axis(isU, v), false)
          + '<div class="pflegend" style="padding:0 12px 8px"><span><i style="background:#22a06b"></i>평가금액</span><span><i style="background:#78716c"></i>매입금액</span></div>';
      };
      const drawChartNow = async () => {
        const my = ++cseq;
        $('#chartSub').textContent = accName();
        $('#apfChart').innerHTML = '<div class="empty">불러오는 중…</div>';
        try {
          const list = await Promise.all(targets().map(a => api(`/api/portfolio/chart_data?account_id=${a.id}`)));
          if (my !== cseq) return;
          cd = mergeCharts(list);
          drawSum(); renderChart();
        } catch (e) { if (my === cseq) $('#apfChart').innerHTML = `<div class="err" style="padding:14px">${esc(e.message)}</div>`; }
      };
      $('#amtabs').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; ctab = b.dataset.m; [...$('#amtabs').children].forEach(x => x.classList.toggle('on', x === b)); renderChart(); });
      $('#csub').addEventListener('click', e => {
        const p = e.target.closest('[data-cper]'), q = e.target.closest('[data-cint]');
        if (p) cper = p.dataset.cper; else if (q) cint = q.dataset.cint; else return;
        renderChart();
      });
      const mark = () => {
        root.querySelectorAll('#accCards [data-sel]').forEach(c => c.classList.toggle('sel', Number(c.dataset.sel) === PFG.acc));
        const al = $('#accAll');
        if (al) al.classList.toggle('on', PFG.acc === 0);
      };
      const drawTax = () => {
        const host = $('#pftChartHost');
        if (!host) return;
        $('#pftSub').textContent = accName() + ' · 추정치';
        host.innerHTML = `<div data-pft-chart="${PFG.acc ? 'acct' : 'pf'}" data-id="${PFG.acc || pid}"></div>`;
        if (window.PFT) PFT.fill(host, pid);
      };
      const choose = id => { PFG.acc = id; mark(); drawSum(); drawHold(); drawChartNow(); drawTax(); };
      mark(); drawSum(); drawHold(); drawChartNow(); drawTax();
      if (window.PFT) PFT.fill(root, pid);

      if ($('#pfSel')) $('#pfSel').addEventListener('change', e => { PFG.cur = Number(e.target.value); document.querySelectorAll('.ac-card[data-open]').forEach(c => c.classList.toggle('sel', Number(c.dataset.open) === PFG.cur)); again(); });
      $('#pfExport').addEventListener('click', () => PFG.openExport(pid));
      // 계좌별 금액만 표준 시나리오로 저장(종목·수량은 저장하지 않음). 계산기·만약에·숨은 변수가 같은 이름으로 불러옵니다.
      $('#pfScenario').addEventListener('click', () => {
        const TYPE_KEY = { '종합': 'comprehensive', '개인연금': 'pension', '퇴직연금': 'irp', 'ISA': 'isa', '일반': 'general' };
        const m = modal(`<div class="mh"><div><h2>시나리오로 저장</h2></div><button class="mx" data-close>×</button></div><div class="mb"><div class="help">이 포트폴리오의 계좌별 금액(국내 평가금액 + 원화 예수금)을 시나리오로 저장합니다. 종목·수량은 저장하지 않습니다. 저장한 시나리오는 계산기·만약에·숨은 변수에서 같은 이름으로 불러옵니다. 같은 이름이 이미 있으면 계좌별 금액만 바꾸고 나머지 입력은 그대로 둡니다.</div><input id="scNm" maxlength="60" value="${esc(cur ? cur.name : '')}" placeholder="시나리오 이름"><div class="err" id="scErr"></div></div><div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 solid" id="scGo">저장</button></div>`, true);
        m.q('#scNm').focus();
        m.q('#scGo').addEventListener('click', async () => {
          const name = m.q('#scNm').value.trim();
          if (!name) { m.q('#scErr').textContent = '시나리오 이름을 입력해 주세요.'; return; }
          if (!window.IfoScenario) { m.q('#scErr').textContent = '시나리오 저장 기능을 불러오지 못했습니다.'; return; }
          try {
            const saved = await IfoScenario.saveAccounts({ name, source: 'portfolio', accounts: accounts.map(a => ({ type: TYPE_KEY[a.account_type] || 'general', name: a.name, amount: Math.round((a.domestic_value || 0) + (a.cash_krw || 0)) })) });
            m.close(); toast(saved.updated ? '같은 이름 시나리오의 계좌별 금액을 바꿨습니다' : '시나리오로 저장했습니다');
          } catch (e) { m.q('#scErr').textContent = e.message; }
        });
      });
      $('#acAdd').addEventListener('click', async () => {
        const name = $('#acName').value.trim();
        if (!name) { $('#acErr').textContent = '계좌명을 입력해 주세요.'; return; }
        try {
          const made = await api(`/api/portfolios/${pid}/accounts`, 'POST', { name, account_type: $('#acType').value });
          const amt = simple ? Number(($('#acAmt') || {}).value) || 0 : 0;
          if (simple && amt > 0 && made && made.id) await api(`/api/accounts/${made.id}/cash/adjust`, 'POST', { delta: amt, currency: 'krw' });
          toast('계좌를 추가했습니다'); again();
        }
        catch (e) { $('#acErr').textContent = e.message; }
      });
      $('#acLink').addEventListener('click', async () => {
        const v = Number($('#acFree').value);
        if (!v) { $('#acErr').textContent = '연결할 계좌를 선택해 주세요.'; return; }
        try { await api(`/api/portfolios/${pid}/accounts`, 'POST', { account_id: v }); toast('계좌를 연결했습니다'); again(); }
        catch (e) { $('#acErr').textContent = e.message; }
      });
      root.addEventListener('input', e => {
        if (e.target.id === 'nSearch') { clearTimeout(ttimer); const v = e.target.value.trim(); ttimer = setTimeout(() => loadTickers(v), 200); }
      });
      root.addEventListener('scroll', e => { // 목록 끝에 가까워지면 300개 더
        const b = e.target; if (b.id === 'nList' && b.scrollTop + b.clientHeight >= b.scrollHeight - 40 && tShown < tlist.length) tMore();
      }, true);
      const tStart = () => { // 종목 추가 칸을 처음 쓰면(다시 그린 뒤에도) 목록을 받는다
        const nl = $('#nList'); if (!nl || nl.dataset.ld) return false;
        nl.dataset.ld = '1'; const s2 = $('#nSearch'); loadTickers(s2 ? s2.value.trim() : ''); return true;
      };
      root.addEventListener('focusin', e => { if (e.target.id && /^n(Cat|Search|List)$/.test(e.target.id)) tStart(); });
      root.addEventListener('click', e => {
        if (e.target.closest && e.target.closest('#nList') && tStart()) return;
        const it = e.target.closest && e.target.closest('#nList [data-i]'); if (!it) return;
        if (tPick(Number(it.dataset.i))) { const bp = $('#nBp'); if (bp && !bp.value) bp.focus(); }
      });
      root.addEventListener('keydown', e => {
        if ((e.target.id === 'nList' || e.target.id === 'nSearch') && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && tlist.length) {
          e.preventDefault();
          if (e.target.id === 'nSearch') $('#nList').focus();
          tMark(Math.max(0, Math.min(tlist.length - 1, tHi + (e.key === 'ArrowDown' ? 1 : -1))));
          return;
        }
        if (e.key !== 'Enter') return;
        if (e.target.id === 'nSearch') { // 검색칸: 바로 거르기 → 결과 1개면 선택 후 평단가로, 여러 개면 목록으로
          e.preventDefault(); clearTimeout(ttimer);
          loadTickers(e.target.value.trim()).then(() => {
            if (tlist.length === 1 && tPick(0)) $('#nBp').focus();
            else if (tlist.length) { $('#nList').focus(); tMark(0); }
          });
          return;
        }
        if (e.target.id === 'nList') { // 목록: 하이라이트한 종목 확정 → 평단가·수량이 있으면 바로 추가, 없으면 평단가로
          e.preventDefault();
          if (!tPick(tHi < 0 ? 0 : tHi)) return;
          if ($('#nBp').value && $('#nQt').value) addInline(); else $('#nBp').focus();
          return;
        }
        if (e.target.id === 'nQt' || e.target.id === 'nBp') { e.preventDefault(); addInline(); }
        else if (e.target.classList && (e.target.classList.contains('e-bp') || e.target.classList.contains('e-qt'))) e.target.blur();
      });
      root.addEventListener('focusout', e => {
        if (e.target.classList && (e.target.classList.contains('e-bp') || e.target.classList.contains('e-qt'))) saveRow(e.target.closest('tr'));
      });
      root.addEventListener('change', e => {
        if (e.target.id === 'nCat') { clearTimeout(ttimer); const s2 = $('#nSearch'); loadTickers(s2 ? s2.value.trim() : ''); }
      });
      root.addEventListener('click', async e => {
        const d = e.target.closest('[data-delh]');
        if (d) {
          if (!confirm(`${d.dataset.nm} 종목을 삭제할까요?`)) return;
          try { await api(`/api/holdings/${d.dataset.delh}`, 'DELETE'); toast('종목을 삭제했습니다'); again(); }
          catch (er) { toast(er.message); }
          return;
        }
        const bt = e.target.closest('[data-tog],[data-ren],[data-start],[data-reset],[data-delacc]');
        if (bt) {
          const aid = Number(bt.dataset.tog || bt.dataset.ren || bt.dataset.start || bt.dataset.reset || bt.dataset.delacc);
          const a = accounts.find(x => x.id === aid);
          if (!a) return;
          const put = extra => api(`/api/accounts/${aid}`, 'PUT', Object.assign({ name: a.name, sort_order: a.sort_order || 0, active: a.active ? 1 : 0, principal_krw: a.invested_capital || 0, principal_usd: a.invested_capital_usd || 0 }, extra));
          try {
            if (bt.dataset.tog) { await put({ active: a.active ? 0 : 1 }); again(); }
            else if (bt.dataset.ren) {
              const nm = bt.closest('.ac-card').querySelector('.ac-name');
              nm.innerHTML = `<input class="rn" value="${esc(a.name)}">`;
              const inp = nm.querySelector('input');
              inp.focus(); inp.select();
              let done = false;
              const save = async () => {
                if (done) return; done = true;
                const v = inp.value.trim();
                if (!v || v === a.name) { again(); return; }
                try { await put({ name: v }); toast('이름을 바꿨습니다'); } catch (er) { toast(er.message); }
                again();
              };
              inp.addEventListener('click', ev => ev.stopPropagation());
              inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') save(); else if (ev.key === 'Escape') { done = true; again(); } });
              inp.addEventListener('blur', save);
            }
            else if (bt.dataset.start) {
              if (!confirm('[' + a.name + ']\n투자시작 후에는 보유종목 추가/삭제 시 예수금이 자동으로 변동됩니다.\n계속하시겠습니까?')) return;
              await api(`/api/accounts/${aid}/start_trading`, 'POST'); again();
            }
            else if (bt.dataset.reset) {
              if (!confirm('[' + a.name + '] 투자시작 초기화\n\n· 예수금 0으로 초기화\n· 매도이력 전체 삭제\n· 거래내역 전체 삭제\n· 수익 그래프 이력 삭제\n· 보유종목 유지 (평단가 0으로 초기화)\n\n계속하시겠습니까?')) return;
              await api(`/api/accounts/${aid}/reset_trading`, 'POST'); again();
            }
            else if (bt.dataset.delacc) {
              if (!confirm('이 계좌와 보유종목 전체를 삭제합니다. 계속?')) return;
              await api(`/api/accounts/${aid}`, 'DELETE'); if (PFG.acc === aid) PFG.acc = 0; again();
            }
          } catch (er) { toast(er.message); }
          return;
        }
        const b = e.target.closest('[data-unlink]');
        if (b) {
          try { await api(`/api/portfolios/${pid}/accounts/${b.dataset.unlink}`, 'DELETE'); toast('연결을 해제했습니다'); again(); }
          catch (er) { toast(er.message); }
          return;
        }
        if (e.target.closest('select')) return;
        const c = e.target.closest('[data-sel]');
        if (c) choose(Number(c.dataset.sel));
      });
      root.addEventListener('change', async e => {
        const s = e.target.closest('[data-type]');
        if (!s) return;
        try { await api(`/api/accounts/${s.dataset.type}/type`, 'PUT', { account_type: s.value }); toast('계좌 유형을 바꿨습니다'); }
        catch (er) { toast(er.message); again(); }
      });
    } catch (e) { fail('pfaccounts', e); }
  }

  // ------------------------------------------------------------ 대시보드: 전체 합계 → 포트폴리오 카드 → 수익 현황
  function drawChart(series, metric) {
    const key = metric === 'overseas' ? 'overseas_return' : 'domestic_return';
    const dates = [...new Set(series.flatMap(s => s.points.map(p => p.date)))].sort();
    if (!dates.length) return '<div class="empty">아직 기록된 수익 현황이 없습니다. 계좌에 종목을 넣으면 기록이 쌓입니다.</div>';
    const W = 900, H = 260, L = 50, R = 16, T = 14, B = 28, pw = W - L - R, ph = H - T - B;
    const vals = series.flatMap(s => s.points.map(p => p[key]));
    let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
    const pad = (mx - mn) * 0.12 || 1; mn -= pad; mx += pad;
    const X = i => L + (dates.length === 1 ? pw / 2 : pw * i / (dates.length - 1));
    const Y = v => T + ph * (1 - (v - mn) / (mx - mn));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="포트폴리오별 수익률 추이">`;
    for (let g = 0; g <= 4; g++) {
      const v = mn + (mx - mn) * g / 4, y = Y(v);
      s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e3e1df"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="#78716c">${v.toFixed(1)}%</text>`;
    }
    const step = Math.max(1, Math.ceil(dates.length / 6));
    dates.forEach((d, i) => {
      if (i % step === 0 || i === dates.length - 1) s += `<text x="${X(i)}" y="${H - 8}" text-anchor="${i === dates.length - 1 && i > 0 ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="11" fill="#78716c">${esc(d.slice(5))}</text>`;
    });
    series.forEach(se => {
      const m = new Map(se.points.map(p => [p.date, p[key]]));
      let d = '', started = false, dots = '';
      dates.forEach((dt, i) => {
        if (!m.has(dt)) return;
        d += (started ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(m.get(dt)).toFixed(1) + ' ';
        started = true;
        dots += `<circle cx="${X(i).toFixed(1)}" cy="${Y(m.get(dt)).toFixed(1)}" r="3" fill="${esc(se.color)}"><title>${esc(se.name)} ${esc(dt)} ${pct(m.get(dt))}</title></circle>`;
      });
      s += `<path d="${d}" fill="none" stroke="${esc(se.color)}" stroke-width="2.4" stroke-linejoin="round"/>${dots}`;
    });
    return s + '</svg>';
  }

  // 원래 대시보드 위에 덧붙이는 영역(embed=true). 원래 화면은 그대로 두고 맨 위에 끼워 넣습니다.
  function embedMount(html) {
    const host = $('#pagecontent');
    const old = host.querySelector('.pfg.pfg-embed');
    if (old) old.remove();
    const d = document.createElement('div');
    d.className = 'pfg pfg-embed';
    d.innerHTML = html;
    host.insertBefore(d, host.firstChild);
    return d;
  }
  async function dashboard(embed) {
    try {
      const data = await api('/api/portfolios');
      const all = data.portfolios || [];
      const actAll = all.filter(p => p.active);
      // 대시보드는 선택한 포트폴리오 하나만 보여줍니다(합치지 않음).
      const selP = actAll.find(p => window.PFT && p.id === PFT.selected()) || actAll[0];
      const act = selP ? [selP] : [];
      const sum = (f) => act.reduce((a, p) => a + f(p), 0);
      const domV = sum(p => p.total_krw), domC = sum(p => p.domestic_cost), domVal = sum(p => p.domestic_value);
      const ovsV = sum(p => p.total_usd), ovsC = sum(p => p.overseas_cost), ovsVal = sum(p => p.overseas_value);
      // 위쪽 합계·세금은 선택한 포트폴리오 기준이고, 아래 포트폴리오 리스트는 활성 포트폴리오를 각각 보여 준다.
      const cards = actAll.map(p => pfCardHtml(p, !!(selP && p.id === selP.id))).join('');
      const root = (embed === true ? embedMount : h => mount('dashboard', h))(`<div class="panel"><div class="ph"><h2>포트폴리오 선택</h2><span class="toolrow"><select data-pft-select style="min-width:160px"></select></span><span class="sub">선택한 포트폴리오 1개 기준 · 국내(원)와 해외(달러)는 환산하지 않고 따로 표시합니다.</span></div>
  <div class="pfgrid4"><div class="bx"><div class="sh">국내 평가금액</div><div class="bv">${won(domV)}</div></div>
  <div class="bx"><div class="sh">국내 수익률</div><div class="bv">${ret(domVal > 0 || domC > 0 ? (domVal - domC) / (domC || 1) * 100 : 0, domC)}</div></div>
  <div class="bx"><div class="sh">해외 평가금액</div><div class="bv">${usd(ovsV)}</div></div>
  <div class="bx"><div class="sh">해외 수익률</div><div class="bv">${ret(ovsVal > 0 || ovsC > 0 ? (ovsVal - ovsC) / (ovsC || 1) * 100 : 0, ovsC)}</div></div></div></div>
  <div class="panel"><div class="ph"><h2>세금·건보료</h2><span class="sub">매일 바뀌는 추정치 · 오늘 전량 매도 가정 / 올해 확정 / 연말 예상</span></div><div data-pft-block="dash"><div class="pft-note">불러오는 중…</div></div></div>
  <div class="panel"><div class="ph"><h2>포트폴리오</h2><button class="btn2" data-page="pflist">리스트 관리 ›</button></div>
  ${actAll.length ? `<div class="ac-grid">${cards}</div>` : `<div class="empty">활성 포트폴리오가 없습니다.<br><br><button class="btn2 g" data-page="pflist">포트폴리오 만들기 ›</button></div>`}</div>
  <div class="panel"><div class="ph"><h2>수익 현황</h2></div>
  <div class="tabs" id="mtabs"><button class="tab on" data-m="domestic">국내 수익률</button><button class="tab" data-m="overseas">해외 수익률</button></div>
  <div class="tabs" id="dtabs"><button class="tab" data-d="7">7일</button><button class="tab" data-d="30">30일</button><button class="tab on" data-d="90">90일</button><button class="tab" data-d="365">1년</button></div>
  <div class="chart" id="pfChart"><div class="empty">불러오는 중…</div></div><div class="pflegend">${act.map(p => `<span><i style="background:${esc(p.color)}"></i>${esc(p.name)}</span>`).join('')}</div></div>`);
      bindPfCards(root, all, () => dashboard(embed));
      if (window.PFT) {
        PFT.fill(root);
        if (PFG._selH) window.removeEventListener('pft-select', PFG._selH);
        PFG._selH = () => { if ($('[data-pft-block=dash]')) dashboard(embed); };
        window.addEventListener('pft-select', PFG._selH);
      }
      let metric = 'domestic', days = '90', cache = null;
      const draw = () => { $('#pfChart').innerHTML = drawChart((cache && cache.series) || [], metric); };
      const load = async () => {
        try { cache = await api('/api/portfolios/chart_data?days=' + days); cache.series = (cache.series || []).filter(x => act.some(p => p.id === x.id)); draw(); }
        catch (e) { $('#pfChart').innerHTML = `<div class="err" style="padding:14px">${esc(e.message)}</div>`; }
      };
      $('#mtabs').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; metric = b.dataset.m; [...$('#mtabs').children].forEach(x => x.classList.toggle('on', x === b)); draw(); });
      $('#dtabs').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; days = b.dataset.d; [...$('#dtabs').children].forEach(x => x.classList.toggle('on', x === b)); load(); });
      load();
    } catch (e) { if (embed === true) embedMount(`<div class="panel"><div class="err">${esc(e.message || e)}</div></div>`); else fail('dashboard', e); }
  }

  // ------------------------------------------------------------ 템플릿 내보내기 팝업
  PFG.openExport = async function (pid) {
    let list;
    try { list = (await api('/api/portfolios')).portfolios || []; } catch (e) { toast(e.message); return; }
    if (!list.length) { toast('내보낼 포트폴리오가 없습니다. 먼저 포트폴리오를 만들어 주세요.'); return; }
    const ask = !pid; // 포트폴리오를 고르는 단계 포함 여부
    if (!pid) pid = list[0].id;
    const nn = i => i + (ask ? 1 : 0);
    const m = modal(`<div class="mh"><div><h2>템플릿 저장</h2><p>아래 번호 순서대로 채우면 됩니다. “필수”만 꼭 쓰고, “선택”은 비워도 됩니다.</p></div><button class="mx" data-close>×</button></div>
  <div class="mb">
  ${ask ? `<div class="step"><div class="n">1</div><div class="c"><div class="t">내보낼 포트폴리오<span class="req">필수</span></div><select id="exPf">${list.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div></div>` : ''}
  <div class="step"><div class="n">${nn(1)}</div><div class="c"><div class="t">템플릿 이름<span class="req">필수</span></div><input id="exName" maxlength="40" placeholder="예: 공격형 성장 포트폴리오"><div class="help">다른 사람에게 보이는 제목입니다. (40자 이내)</div></div></div>
  <div class="step"><div class="n">${nn(2)}</div><div class="c"><div class="t">설명<span class="opt">선택</span></div><textarea id="exDesc" rows="2" maxlength="200" placeholder="어떤 전략인지 간단히 적어 주세요. 비워도 됩니다."></textarea></div></div>
  <div class="step"><div class="n">${nn(3)}</div><div class="c"><div class="t">공개 범위<span class="req">필수</span></div>
    <div class="radio on" data-v="PUBLIC"><i></i><div><b>전체 공개</b><span>공개 템플릿 목록에 노출됩니다.</span></div></div>
    <div class="radio" data-v="LINK"><i></i><div><b>링크 공개</b><span>목록에는 나오지 않습니다.</span></div></div>
    <div class="radio" data-v="PRIVATE"><i></i><div><b>비공개</b><span>나만 볼 수 있습니다.</span></div></div></div></div>
  <div class="step"><div class="n">${nn(4)}</div><div class="c"><div class="t">공유되는 내용<span class="opt">자동 · 수정 불가</span></div><div id="exPrev"></div>
    <div class="excl">화면에 보이는 내용: 계좌 구성과 종목·종목별 비중. 수량·평단가는 화면에 나오지 않고, 가져오는 사람의 포트폴리오를 만드는 데만 쓰입니다. 공유되지 않는 내용: 매매내역·수익률·세금·건보료·메모</div><div class="help">금액은 원화 기준(국내 평가금액 + 원화 예수금)입니다.</div></div></div>
  <div class="err" id="exErr"></div></div>
  <div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 solid" id="exGo">공유 만들기</button></div>`);
    let vis = 'PUBLIC';
    m.el.querySelectorAll('.radio').forEach(r => r.addEventListener('click', () => { m.el.querySelectorAll('.radio').forEach(x => x.classList.remove('on')); r.classList.add('on'); vis = r.dataset.v; }));
    const sel = m.q('#exPf');
    const loadPrev = async () => {
      const id = sel ? Number(sel.value) : pid;
      try {
        const acc = await api(`/api/portfolios/${id}/accounts`);
        m.q('#exPrev').innerHTML = acc.length
          ? `<table><thead><tr><th>계좌</th><th>유형</th><th class="num">금액</th></tr></thead><tbody>${acc.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.account_type)}</td><td class="num">${won(a.domestic_value + a.cash_krw)}</td></tr>`).join('')}</tbody></table>`
          : '<div class="help">이 포트폴리오에는 계좌가 없습니다. 계좌를 먼저 추가해 주세요.</div>';
      } catch (e) { m.q('#exPrev').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    if (sel) sel.addEventListener('change', loadPrev);
    loadPrev();
    m.q('#exName').focus();
    m.q('#exGo').addEventListener('click', async () => {
      const title = m.q('#exName').value.trim();
      if (!title) { m.q('#exErr').textContent = `${nn(1)}번 템플릿 이름을 입력해 주세요.`; m.q('#exName').focus(); return; }
      try {
        await api('/api/pf_templates', 'POST', { portfolio_id: sel ? Number(sel.value) : pid, title, description: m.q('#exDesc').value, visibility: vis });
        m.close(); toast('템플릿을 만들었습니다 · 템플릿 관리 메뉴에서 확인할 수 있습니다');
        if (currentPage === 'shared') go('shared');
      } catch (e) { m.q('#exErr').textContent = e.message; }
    });
  };

  // ------------------------------------------------------------ 템플릿 가져오기 팝업
  PFG.openImport = function (t) {
    const m = modal(`<div class="mh"><div><h2>템플릿 가져오기</h2><p>${esc(t.title)} · 작성자 ${esc(t.author)}</p></div><button class="mx" data-close>×</button></div>
  <div class="mb">
  <div class="step"><div class="n">1</div><div class="c"><div class="t">계좌별 금액 수정<span class="opt">원하는 금액으로 바꿀 수 있습니다</span></div>
    <table><thead><tr><th>계좌</th><th>유형</th><th class="num">금액(원)</th></tr></thead><tbody>${(() => { const c = {}; return t.accounts.map((a, i) => { c[a.account_type] = (c[a.account_type] || 0) + 1; return `<tr><td>${esc(t.mine ? a.name : a.account_type + ' ' + c[a.account_type])}</td><td>${esc(a.account_type)}</td><td class="num"><input data-i="${i}" inputmode="numeric" value="${Math.round(a.amount_krw).toLocaleString('ko-KR')}"></td></tr>`; }).join(''); })()}</tbody></table>
    <div class="help">금액은 새 계좌의 원화 예수금으로 들어갑니다.</div></div></div>
  <div class="step"><div class="n">2</div><div class="c"><div class="t">종목 고르기</div><div class="help" style="margin:0">템플릿에 저장된 종목·수량·평단가가 함께 들어옵니다. 위에서 계좌 금액을 바꾸면 그 계좌는 종목 없이 예수금만 만들어집니다.</div></div></div>
  <div class="step"><div class="n">3</div><div class="c"><div class="t">새 포트폴리오 이름<span class="req">필수</span></div><input id="imName" maxlength="30" value="${esc(t.title.slice(0, 30))}"></div></div>
  <div class="err" id="imErr"></div></div>
  <div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 solid" id="imGo">저장</button></div>`);
    m.el.querySelectorAll('td input').forEach(inp => inp.addEventListener('blur', () => { inp.value = num(inp.value).toLocaleString('ko-KR'); }));
    m.q('#imGo').addEventListener('click', async () => {
      const name = m.q('#imName').value.trim();
      if (!name) { m.q('#imErr').textContent = '3번 새 포트폴리오 이름을 입력해 주세요.'; return; }
      const accounts = [...m.el.querySelectorAll('td input')].map(i => ({ index: Number(i.dataset.i), amount_krw: num(i.value) }));
      m.q('#imGo').disabled = true;
      try {
        const r = await api(`/api/pf_templates/${t.id}/import`, 'POST', { name, accounts });
        const amts = t.accounts.map(() => 0); accounts.forEach(o => { amts[o.index] = o.amount_krw; });
        const sc = await saveTemplateScenario(name, t, amts);
        m.close(); toast(sc.ok ? `내 포트폴리오와 시나리오(${sc.name})로 저장했습니다` : `내 포트폴리오로 저장했습니다. 시나리오 저장 실패: ${sc.error}`);
        PFG.cur = r.portfolio_id; go('pfaccounts');
      } catch (e) { m.q('#imErr').textContent = e.message; m.q('#imGo').disabled = false; }
    });
  };

  // ------------------------------------------------------------ 공개 템플릿 (카드) / 내 템플릿 공유
  // 카드에는 계좌별 총액과 비율만 보여 준다. 계좌 이름·종목·예수금·자산 구분은 공개하지 않는다(이름은 '유형 번호'로 대신 표시).
  function accountRows(t) {
    const n = {};
    const rows = t.accounts.map(a => { n[a.account_type] = (n[a.account_type] || 0) + 1; return { k: `${a.account_type} ${n[a.account_type]}`, v: Number(a.amount_krw) || 0 }; });
    const total = rows.reduce((x, r) => x + r.v, 0);
    return { rows: rows.map(r => Object.assign(r, { r: total > 0 ? r.v / total * 100 : 0 })), total };
  }
  // 계좌 종류별(종합·개인연금·퇴직연금·ISA·일반) 합계와 비율. 템플릿에는 계좌별 총액만 있어 종목·자산 구분은 알 수 없다.
  function kindRows(t) {
    const sum = {};
    t.accounts.forEach(a => { sum[a.account_type] = (sum[a.account_type] || 0) + (Number(a.amount_krw) || 0); });
    const total = Object.values(sum).reduce((x, v) => x + v, 0);
    const order = TYPES.concat(Object.keys(sum).filter(k => !TYPES.includes(k)));
    return { total, rows: order.filter(k => k in sum).map(k => ({ k, v: sum[k], r: total > 0 ? sum[k] / total * 100 : 0 })) };
  }
  // 자산 종류별(예금·해외주식·국내주식·국내ETF) 합계와 비율. 템플릿이 자산 구분을 저장해 둔 경우에만 있다(없으면 null). 달러 금액은 서버 환율로 원화로 바꾼다.
  function assetRows(t, fx) {
    const b = t.breakdown;
    if (!b || !(fx > 0)) return null;
    const rows = [['예금', (b.deposit_krw || 0) + (b.deposit_usd || 0) * fx], ['해외주식', (b.overseas_stock_usd || 0) * fx], ['국내주식', b.domestic_stock_krw || 0], ['국내ETF', b.domestic_etf_krw || 0]];
    const total = rows.reduce((x, r) => x + r[1], 0);
    return rows.map(r => ({ k: r[0], v: r[1], r: total > 0 ? r[1] / total * 100 : 0 }));
  }
  function accountRowsHtml(b) {
    if (!b.rows.length) return '<div class="help">금액 정보가 없습니다.</div>';
    return `<div style="display:flex;flex-direction:column;gap:9px;margin:8px 0">${b.rows.map(x => `<div>
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;margin-bottom:3px"><span>${esc(x.k)}</span><span><b>${x.r.toFixed(1)}%</b> · ${won(x.v)}</span></div>
      <div style="height:6px;background:var(--line);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:${x.r.toFixed(1)}%;background:var(--shell-a);border-radius:3px"></i></div></div>`).join('')}</div>`;
  }

  // 적용한 템플릿을 표준 시나리오로도 저장한다(계산기·만약에·인출설계 목록에 바로 뜸). 계좌별 총액만 들어가고 이름은 '유형 번호'로 둔다.
  // 같은 이름의 시나리오가 이미 있으면 덮어쓰지 않고 (2), (3)…을 붙인다. 실패해도 포트폴리오 적용은 그대로 둔다.
  const SC_TYPE = { '종합': 'comprehensive', '개인연금': 'pension', '퇴직연금': 'irp', 'ISA': 'isa', '일반': 'general' };
  async function saveTemplateScenario(baseName, t, amounts) {
    if (!window.IfoScenario) return { ok: false, error: '시나리오 저장 기능을 불러오지 못했습니다.' };
    try {
      const have = new Set((await IfoScenario.list()).filter(r => r.mode === 'personal').map(r => r.name));
      let name = baseName.slice(0, 60);
      for (let n = 2; have.has(name) && n < 100; n++) name = `${baseName.slice(0, 54)} (${n})`;
      const cnt = {};
      const accounts = t.accounts.map((a, i) => { cnt[a.account_type] = (cnt[a.account_type] || 0) + 1; return { type: SC_TYPE[a.account_type] || 'general', name: `${a.account_type} ${cnt[a.account_type]}`, amount: Math.round(amounts[i]) }; });
      await IfoScenario.saveAccounts({ name, source: 'template', accounts });
      return { ok: true, name };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // 템플릿을 모달 없이 바로 내 포트폴리오로 만든다(템플릿 금액 그대로). 같은 이름이 있으면 (2), (3)…을 붙인다.
  async function applyNow(t) {
    const base = t.title.slice(0, 30);
    for (let n = 1; n <= 9; n++) {
      const name = n === 1 ? base : `${base.slice(0, 30 - String(n).length - 3)} (${n})`;
      try {
        const r = await api(`/api/pf_templates/${t.id}/import`, 'POST', { name, accounts: [] });
        const sc = await saveTemplateScenario(name, t, t.accounts.map(a => Number(a.amount_krw) || 0));
        toast(sc.ok ? `「${name}」 포트폴리오와 시나리오(${sc.name})로 적용했습니다` : `「${name}」 포트폴리오로 적용했습니다. 시나리오 저장 실패: ${sc.error}`);
        PFG.cur = r.portfolio_id; go('pfaccounts');
        return;
      } catch (e) { if (!/같은 이름/.test(e.message)) { toast(e.message); return; } }
    }
    toast('같은 이름의 포트폴리오가 너무 많아 적용하지 못했습니다. [금액 수정 후 가져오기]에서 이름을 바꿔 주세요.');
  }

  async function templates() {
    try {
      const list = await api('/api/pf_templates?scope=public');
      const fxRate = Number((list.find(x => Number(x.usd_krw) > 0) || {}).usd_krw) || 0; // 서버가 알려 주는 현재 환율(모든 카드에 같은 값)
      const root = mount('templates', `<div class="panel"><div class="ph"><h2>공개 템플릿</h2><span class="sub">정렬: 최근 등록순</span></div>
  ${list.length ? `<div class="ac-grid" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${list.map(t => {
        const kinds = kindRows(t);
        return `<div class="ac-card" style="cursor:default">
  <div class="ac-name" style="margin-right:0" title="${esc(t.title)}">${esc(t.title)}</div>
  <div class="ac-count">${esc(t.description || '')}${t.description ? ' · ' : ''}작성자 ${esc(t.author)} · ${t.accounts.length}개 계좌</div>
  <div class="ac-row"><span>합계</span><span>${won(kinds.total || t.total_krw)}</span></div>
  ${kinds.rows.map(x => `<div class="ac-row"><span>${esc(x.k)}</span><span>${won(x.v)}(${x.r.toFixed(1)}%)</span></div>`).join('')}
  ${(() => { const ar = assetRows(t, fxRate); return ar ? ar.map(x => `<div class="ac-row"><span>${esc(x.k)}</span><span>${won(x.v)}(${x.r.toFixed(1)}%)</span></div>`).join('') : ''; })()}
  <div class="ac-row"><span>환율 (USD/KRW)</span><span>${fxRate > 0 ? Math.round(fxRate * 100) / 100 + '원' : '정보 없음'}</span></div>
  <div class="ac-count" style="margin:2px 0 0">${esc(t.created_at)}</div>
  <div class="ac-btns"><button class="b-open" data-apply="${t.id}">바로 적용</button><button class="b-edit" data-imp="${t.id}">금액 수정 후 가져오기</button></div></div>`; }).join('')}</div>` : '<div class="empty">공개된 템플릿이 아직 없습니다.<br>내 포트폴리오를 템플릿으로 내보내 첫 템플릿을 만들어 보세요.</div>'}
  <div class="note">수익률·인기 순 정렬은 제공하지 않습니다. 템플릿에는 계좌별 금액만 들어 있고 종목은 없습니다. [바로 적용]은 템플릿 금액 그대로 새 포트폴리오를 만듭니다.</div></div>`);
      root.addEventListener('click', e => {
        const ap = e.target.closest('[data-apply]');
        if (ap) { applyNow(list.find(t => t.id == ap.dataset.apply)); return; }
        const b = e.target.closest('[data-imp]');
        if (b) PFG.openImport(list.find(t => t.id == b.dataset.imp));
      });
    } catch (e) { fail('templates', e); }
  }

  async function shared() {
    try {
      const list = await api('/api/pf_templates?scope=mine');
      const vis = { PUBLIC: '전체 공개', LINK: '링크 공개', PRIVATE: '비공개' };
      const root = mount('shared', `<div class="panel"><div class="ph"><h2>내가 저장한 템플릿</h2><button class="btn2 g" id="shNew">+ 템플릿 저장</button></div>
  ${list.length ? `<table><thead><tr><th>템플릿명</th><th>공개 범위</th><th>계좌</th><th class="num">합계</th><th>등록일</th><th></th></tr></thead><tbody>${list.map(t => `<tr><td>${esc(t.title)}</td><td>${vis[t.visibility] || ''}</td><td>${t.accounts.length}개</td><td class="num">${won(t.total_krw)}</td><td>${esc(t.created_at)}</td><td class="num"><button class="btn2 sm danger" data-del="${t.id}">삭제</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">내보낸 템플릿이 없습니다.</div>'}</div>`);
      $('#shNew').addEventListener('click', () => PFG.openExport(0));
      root.addEventListener('click', e => {
        const b = e.target.closest('[data-del]');
        if (!b) return;
        const t = list.find(x => x.id == b.dataset.del);
        const m = modal(`<div class="mh"><div><h2>템플릿 삭제</h2></div><button class="mx" data-close>×</button></div><div class="mb">「<b>${esc(t.title)}</b>」을(를) 삭제할까요?<div class="help">이미 가져간 사람의 포트폴리오에는 영향이 없습니다.</div></div><div class="mf"><button class="btn2" data-close>취소</button><button class="btn2 danger" id="tdGo">삭제</button></div>`, true);
        m.q('#tdGo').addEventListener('click', async () => {
          try { await api('/api/pf_templates/' + t.id, 'DELETE'); m.close(); toast('삭제했습니다'); shared(); } catch (er) { toast(er.message); }
        });
      });
    } catch (e) { fail('shared', e); }
  }

  PFG.pages = { pflist, pfaccounts, templates, shared };
  PFG.dashboardTop = () => dashboard(true);
})();
