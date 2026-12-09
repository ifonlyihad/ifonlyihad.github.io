(function(){
  'use strict';
  /* v3 디자인: 왼쪽 사이드바(메뉴 15개) + 상단 바(경로·로그인·테마·MY). 기존 화면의 header/main 은 그대로 두고 감싼다. */
  var MENU=[
    ['대시보드',[
      ['home','⌂','오늘의 요약','3줄로 먼저 보기','/'],
      ['portfolio','▣','포트폴리오 관리','계좌·보유자산 정리','portfolio.html'],
      ['assets','◔','자산 현황','어디에 얼마','assets.html'],
      ['perf','⌁','포트폴리오 성과','시장과 비교','performance.html'],
      ['tax','▧','세금·건강보험','얼마나 빠지나','tax.html'],
      ['plan27','▣','27년 절세계획','연간 소득 비교','plan27.html'],
      ['simulate','✳','절세 시뮬레이션','바꾸면 얼마','simulate.html'],
      ['easy_tax','▦','간편 은퇴 계산','수익률별 자산 흐름','easy-tax.html'],
      ['retire','⌂','은퇴 생활비 계획','몇 살까지 준비될까','retire.html']
    ]],
    ['도구',[
      ['data','✓','데이터 입력 5단계','','data.html'],
      ['my','○','내 프로필','','settings.html'],
      ['account','⚙','로그인·계정','','account.html'],
      ['update','↻','데이터 업데이트','PC에 받아 두기','update.html'],
      ['glossary','?','용어 사전','','glossary.html']
    ]]
  ];
  var ICON={"update": "<path d=\"M21 12a9 9 0 1 1-3-6.7\"/><polyline points=\"21 3 21 9 15 9\"/>", "home": "<path d=\"m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/><polyline points=\"9 22 9 12 15 12 15 22\"/>", "portfolio": "<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\"/><path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\"/>", "fees": "<line x1=\"19\" x2=\"5\" y1=\"5\" y2=\"19\"/><circle cx=\"6.5\" cy=\"6.5\" r=\"2.5\"/><circle cx=\"17.5\" cy=\"17.5\" r=\"2.5\"/>", "tpl": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M9 21V9\"/>", "assets": "<path d=\"M21.21 15.89A10 10 0 1 1 8 2.83\"/><path d=\"M22 12A10 10 0 0 0 12 2v10z\"/>", "perf": "<polyline points=\"22 7 13.5 15.5 8.5 10.5 2 17\"/><polyline points=\"16 7 22 7 22 13\"/>", "tax": "<path d=\"M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z\"/><path d=\"M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8\"/><path d=\"M12 17.5v-11\"/>", "plan27": "<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/>", "simulate": "<line x1=\"21\" x2=\"14\" y1=\"4\" y2=\"4\"/><line x1=\"10\" x2=\"3\" y1=\"4\" y2=\"4\"/><line x1=\"21\" x2=\"12\" y1=\"12\" y2=\"12\"/><line x1=\"8\" x2=\"3\" y1=\"12\" y2=\"12\"/><line x1=\"21\" x2=\"16\" y1=\"20\" y2=\"20\"/><line x1=\"12\" x2=\"3\" y1=\"20\" y2=\"20\"/><line x1=\"14\" x2=\"14\" y1=\"2\" y2=\"6\"/><line x1=\"8\" x2=\"8\" y1=\"10\" y2=\"14\"/><line x1=\"16\" x2=\"16\" y1=\"18\" y2=\"22\"/>", "easy_tax": "<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"6\" y2=\"6\"/><path d=\"M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M16 14v4M12 18h.01M8 18h.01\"/>", "retire": "<path d=\"M22 12a10.06 10.06 1 0 0-20 0Z\"/><path d=\"M12 12v8a2 2 0 0 0 4 0\"/><path d=\"M12 2v1\"/>", "data": "<path d=\"M22 11.08V12a10 10 0 1 1-5.93-9.14\"/><polyline points=\"22 4 12 14.01 9 11.01\"/>", "my": "<path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>", "account": "<path d=\"M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4\"/><polyline points=\"10 17 15 12 10 7\"/><line x1=\"15\" x2=\"3\" y1=\"12\" y2=\"12\"/>", "glossary": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3\"/><path d=\"M12 17h.01\"/>"};
  if(!ICON.admin) ICON.admin=ICON.account||ICON.home;
  function svg(k){return '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON[k]||'')+'</svg>';}
  var ROUTE={'update.html':'update','/':'home','portfolio.html':'portfolio','pf-list.html':'portfolio','pf-accounts.html':'portfolio','pf-trades.html':'portfolio','pf-divs.html':'portfolio','import.html':'portfolio','fees.html':'fees','templates.html':'tpl','assets.html':'assets','performance.html':'perf','tax.html':'tax','plan27.html':'plan27','plan27-detail.html':'plan27','retire-detail.html':'retire','mypage.html':'my','simulate.html':'simulate','easy-tax.html':'easy_tax','retire.html':'retire','data.html':'data','settings.html':'my','update.html':'my','account.html':'account','glossary.html':'glossary'};
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function install(){
    if(document.querySelector('.ifo-sidebar')) return;
    const body=document.body;
    const host=body.querySelector(':scope > .app-shell') || body;
    const oldHeader=host.querySelector(':scope > header');
    const oldMain=host.querySelector(':scope > main');
    if(!oldMain) return;
    const title=oldHeader && (oldHeader.querySelector('h1') || oldHeader.querySelector('h2'));
    const desc=oldHeader && oldHeader.querySelector('p');
    const badges=oldHeader && oldHeader.querySelector('.badges');
    const actions=oldHeader && oldHeader.querySelector('.top-actions');
    const heading=document.createElement('section'); heading.className='ifo-page-intro';
    const copy=document.createElement('div');
    if(title) copy.appendChild(title.cloneNode(true));
    if(desc) copy.appendChild(desc.cloneNode(true));
    if(copy.childNodes.length) heading.appendChild(copy);
    if(badges) heading.appendChild(badges.cloneNode(true));
    if(actions) heading.appendChild(actions.cloneNode(true));
    const IM=!!window.IFO_M||/^\/m(\/|$)/.test(__ifoPath());
    const L=function(h){return IM&&/^\/(?!m\/|a\/|api\/)/.test(h)?'/m'+(h==='/'?'/':h):h;};
    const P=__ifoPath().replace(/^\/m(?=\/|$)/,'').replace(/\/+$/,'')||'/';
    const page=ROUTE[P]||'home';
    var navHtml='',mobHtml='';
    MENU.forEach(function(g,gi){
      var gk='common.'+(gi?'group_tools':'group_dashboard');
      navHtml+='<p class="ifo-navlabel" data-i18n="'+gk+'">'+esc(g[0])+'</p><nav class="ifo-nav nav" aria-label="'+esc(g[0])+'" data-i18n-attr="aria-label:'+gk+'">';
      g[1].forEach(function(m){
        var on=m[0]===page?' active" aria-current="page':'';
        navHtml+='<a class="ifo-navlink'+on+'" href="'+L(m[4])+'" data-page="'+m[0]+'"><span class="ico">'+svg(m[0])+'</span><span><span data-i18n="common.nav_'+m[0]+'">'+esc(m[2])+'</span>'+(m[3]?'<small data-i18n="common.nav_'+m[0]+'_sub">'+esc(m[3])+'</small>':'')+'</span></a>';
        mobHtml+='<a class="'+(m[0]===page?'active':'')+'" href="'+L(m[4])+'" data-i18n="common.nav_'+m[0]+'">'+esc(m[2])+'</a>';
      });
      navHtml+='</nav>';
    });
    const aside=document.createElement('aside'); aside.className='ifo-sidebar sidebar';
    aside.setAttribute('aria-label','주요 메뉴'); aside.setAttribute('data-i18n-attr','aria-label:common.aria_main_menu');
    aside.innerHTML='<a class="ifo-brand brand" href="'+L('index.html')+'"><span class="ifo-mark mark">IF<i></i></span><span><b>IFonlyIhad</b><small data-i18n="common.brand_sub">금융 시뮬레이션 노트</small></span></a>'+navHtml+'<div class="ifo-sidefoot"><div class="ifo-samplecard" hidden><p><i></i><span data-i18n="common.sample_card_title">샘플 데이터로 보는 중</span></p><span data-i18n="common.sample_card_desc">입력한 데이터가 없어 예시로 채운 화면이에요. 실제 내 자산과는 다릅니다.</span><a href="pf-accounts.html" data-i18n="common.sample_card_link">내 데이터 연결 →</a></div><div class="ifo-sidenote" data-i18n="common.side_note">모든 세금·건보료 숫자는 추정치이며 투자 권유나 세무·재무 자문이 아닙니다.</div></div>';
    const topbar=document.createElement('header'); topbar.className='ifo-topbar';
    const crumb=document.createElement('div'); crumb.className='ifo-crumb'; var crumbT=(title&&title.textContent)||document.title.split(' · ')[0]||'IFonly'; crumb.innerHTML='<span data-i18n="common.crumb_prefix">내 대시보드 / </span><span class="ifo-crumbt">'+esc(crumbT)+'</span>'; if(window.I18N&&!(title&&title.textContent)){I18N.ready.then(function(){var c=crumb.querySelector('.ifo-crumbt');if(c)c.textContent=document.title.split(' · ')[0]||'IFonly';});}
    const mob=document.createElement('details'); mob.className='ifo-mobnav';
    mob.innerHTML='<summary aria-label="메뉴 열기" data-i18n-attr="aria-label:common.aria_open_menu">☰</summary><nav class="ifo-mobmenu" aria-label="모바일 메뉴" data-i18n-attr="aria-label:common.aria_mobile_menu">'+mobHtml+'</nav>';
    const right=document.createElement('div'); right.className='ifo-topright topright';
    const login=document.createElement('button'); login.type='button'; login.className='ifo-login'; login.textContent='로그인'; login.setAttribute('data-i18n','common.login');
    const avatar=document.createElement('div'); avatar.className='ifo-avatar avatar'; avatar.textContent='MY';
    var chip=document.createElement('span'); chip.className='ifo-chip'; chip.hidden=true; chip.innerHTML='<i></i><span data-i18n="common.chip_sample">샘플 데이터</span>';
    var dt=new Date(),pz=function(x){return (x<10?'0':'')+x}; var date=document.createElement('span'); date.className='ifo-date'; date.textContent=dt.getFullYear()+'.'+pz(dt.getMonth()+1)+'.'+pz(dt.getDate())+' 기준'; if(window.I18N){I18N.ready.then(function(){date.textContent=I18N.t('common.asof',{date:dt.getFullYear()+'.'+pz(dt.getMonth()+1)+'.'+pz(dt.getDate())});});}
    fetch('/api/v1/public/net/internal',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){
      if(!j||!j.internal||!j.admin_url) return;
      var navs=aside.querySelectorAll('.ifo-nav'), last=navs[navs.length-1]; if(!last) return;
      var a=document.createElement('a'); a.className='ifo-navlink'; a.href=j.admin_url; a.setAttribute('data-page','admin');
      a.innerHTML='<span class="ico">'+svg('admin')+'</span><span><span>관리자</span><small>내부 사용자 전용</small></span>'; last.appendChild(a);
    }).catch(function(){});
    var dchip=document.createElement('a'); dchip.className='ifo-datachip'; dchip.href=L('data.html'); dchip.hidden=true; dchip.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span></span>';
    (function(){var t=0,iv=setInterval(function(){var V=window.V3;if(!V||!V.load){if(++t>40)clearInterval(iv);return;}clearInterval(iv);V.load().then(function(d){var A=d.accounts||[],H=d.holdings||[];return Promise.all(A.map(function(a){return Promise.all([V.J('/api/accounts/'+a.id+'/dividends').catch(function(){return[]}),V.J('/api/accounts/'+a.id+'/sold').catch(function(){return[]})]);})).then(function(rs){var dv=rs.reduce(function(s,r){return s+(r[0]||[]).length},0),so=rs.reduce(function(s,r){return s+(r[1]||[]).length},0);var ok=[A.some(function(a){return a.total>0}),A.some(function(a){return a.principal>0}),dv>0,H.length>0,H.some(function(h){return h.buy>0})||so>0].filter(Boolean).length;dchip.querySelector('span').textContent=(window.I18N?I18N.t('common.data_n',{n:ok}):'데이터 '+ok+'/5');dchip.hidden=false;});}).catch(function(){});},150);})();
    right.appendChild(chip); right.appendChild(date); dchip.style.display='none'; right.appendChild(dchip); right.appendChild(login); right.appendChild(avatar);
    var tries=0,tm=setInterval(function(){var b=document.getElementById('ifoSampleBar'),on=!!b&&/샘플|[Ss]ample|サンプル/.test(b.textContent);chip.hidden=!on;var c=document.querySelector('.ifo-samplecard');if(c)c.hidden=!on;if(on||++tries>20)clearInterval(tm);},500);
    topbar.appendChild(mob); topbar.appendChild(crumb); topbar.appendChild(right);
    body.classList.add('ifo-shell','ifo-v3','ifo-noanim');
    document.querySelectorAll('link[href*="app-shell.css"]').forEach(function(l){l.remove();}); /* 옛 상단메뉴형 셸 CSS 가 v3 사이드바(!important)와 충돌해 화면이 깨짐 */
    if(oldHeader) oldHeader.remove();
    var wrapper;
    if(host===body){ wrapper=document.createElement('div'); wrapper.className='ifo-main'; body.insertBefore(aside,oldMain); body.insertBefore(wrapper,oldMain); }
    else { body.insertBefore(aside,host); wrapper=host; host.classList.add('ifo-main'); }
    if(host===body){ wrapper.appendChild(topbar); if(heading.childNodes.length) wrapper.appendChild(heading); wrapper.appendChild(oldMain); }
    else { host.insertBefore(heading,host.firstChild); host.insertBefore(topbar,host.firstChild); }
    oldMain.classList.add('ifo-content');
    if(IM){
      body.classList.add('ifo-m');
      var cl=document.createElement('link'); cl.rel='stylesheet'; cl.href='/m/a/v3m.css?v=3'; document.head.appendChild(cl);
      var cn=document.createElement('nav'); cn.className='m-chipnav'; cn.setAttribute('aria-label','화면 이동');
      var seen={}; cn.innerHTML=MENU.reduce(function(a,g){return a.concat(g[1]);},[]).filter(function(m){if(seen[m[0]])return false;seen[m[0]]=1;return true;}).map(function(m){return '<a href="'+L(m[4])+'"'+(m[0]===page?' class="on" aria-current="page"':'')+' data-i18n="common.nav_'+m[0]+'">'+esc(m[2])+'</a>';}).join('');
      topbar.insertAdjacentElement('afterend',cn);
      function ifoChipArrows(nav){if(!nav||nav.__arr)return;nav.__arr=1;var mk=function(c,t,l){var b=document.createElement('button');b.type='button';b.className='m-cn-arr '+c;b.setAttribute('aria-label',l);b.textContent=t;b.addEventListener('click',function(e){e.preventDefault();nav.scrollBy({left:(c==='l'?-1:1)*Math.max(160,nav.clientWidth*.6),behavior:'smooth'});});return b;};var L=mk('l','‹','왼쪽으로 이동'),R=mk('r','›','오른쪽으로 이동');nav.insertBefore(L,nav.firstChild);nav.appendChild(R);var rest=function(){try{var sv=sessionStorage.getItem('ifo.cn');if(sv!=null)nav.scrollLeft=+sv;var on=nav.querySelector('a.on');if(on){var l=on.offsetLeft,r=l+on.offsetWidth;if(l<nav.scrollLeft+44||r>nav.scrollLeft+nav.clientWidth-44)nav.scrollLeft=l-(nav.clientWidth-on.offsetWidth)/2;}}catch(e){}};rest();window.addEventListener('load',rest);setTimeout(rest,300);setTimeout(rest,900);var upd=function(){var m=nav.scrollWidth-nav.clientWidth;L.hidden=nav.scrollLeft<4;R.hidden=nav.scrollLeft>m-4||m<=0;};nav.addEventListener('scroll',function(){upd();try{sessionStorage.setItem('ifo.cn',nav.scrollLeft)}catch(e){}},{passive:true});window.addEventListener('resize',upd);setTimeout(upd,50);setTimeout(upd,500);}      ifoChipArrows(cn);
      var on=cn.querySelector('.on'); if(on&&on.scrollIntoView) on.scrollIntoView({inline:'center',block:'nearest'});
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',install,{once:true}); else install();
  if(window.IFO_M||/^\/m(\/|$)/.test(__ifoPath())){
    document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="/"]');if(!a||e.defaultPrevented||a.target==='_blank'||e.ctrlKey||e.metaKey)return;var h=a.getAttribute('href');if(/^\/(m|a|api)(\/|$)/.test(h))return;e.preventDefault();location.href='/m'+(h==='/'?'/':h);},true);
  }
})();
/* 마우스오버 설명: title 속성을 홈 화면과 같은 흰 카드 말풍선으로 표시 (add-only) */
(function(){
  if(window.__ifoTip) return; window.__ifoTip=1;
  var tip=null,cur=null;
  function mk(){ if(tip) return tip; tip=document.createElement('div'); tip.className='ifo-tip'; document.body.appendChild(tip); return tip; }
  function hide(){ if(tip) tip.classList.remove('on'); if(cur&&cur.__t){cur.setAttribute('title',cur.__t);cur.__t=null;} cur=null; }
  document.addEventListener('mouseover',function(e){
    var el=e.target.closest&&e.target.closest('[title],[data-tip]'); if(!el||el===cur) return;
    hide();
    var t=el.getAttribute('data-tip')||el.getAttribute('title'); if(!t) return;
    if(el.hasAttribute('title')){el.__t=el.getAttribute('title');el.removeAttribute('title');}
    cur=el; var d=mk(); d.textContent=t; d.classList.add('on');
    var r=el.getBoundingClientRect(),w=d.offsetWidth,h=d.offsetHeight;
    var x=Math.min(Math.max(8,r.left),innerWidth-w-8),y=r.bottom+8; if(y+h>innerHeight-8) y=Math.max(8,r.top-h-8);
    d.style.left=x+'px'; d.style.top=y+'px';
  });
  document.addEventListener('mouseout',function(e){ if(cur&&!cur.contains(e.relatedTarget)) hide(); });
  document.addEventListener('scroll',hide,true);
})();
/* 로그인 팝업 불러오기 (add-only) */
(function(){var s=document.createElement('script');s.src='login-popup.js?v=20261115-oauth-direct-buttons';document.head.appendChild(s);})();
(function(){var s=document.createElement('script');s.src='sample.js?v=16';document.head.appendChild(s);})();
/* 2026-11-22 상단 메뉴 공통 스타일·드롭다운(홈과 같은 파일): 셸 화면에도 topbar.css / topbar.js 적용 */
(function(){
  if(document.querySelector('link[href*="v3.css"]')) return;
  var l=document.createElement('link'); l.rel='stylesheet'; l.href='v3.css?v=2'; document.head.appendChild(l);
  var o=document.createElement('script'); o.src='onboarding.js?v=7'; document.body.appendChild(o);
})();

