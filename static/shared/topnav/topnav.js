(function(){
  'use strict';
  const routes = [
    ['main', p => p === '/' || p === '/main'],
    ['workspace', p => p === '/workspace' || p.startsWith('/workspace/')],
    ['dashboard', p => p === '/dashboard' || p === '/dash' || p === '/dash3' || p.startsWith('/dashboard/')],
    ['charts', p => p === '/charts' || p.startsWith('/charts/')],
    ['ai-search', p => p === '/ai-search' || p.startsWith('/ai-search/')],
    ['ai-advisor', p => p === '/ai-advisor' || p === '/ai-advisor/index.html' || p.startsWith('/ai-advisor/')],
    ['v2', p => p === '/v2' || p === '/dash-v2' || p.startsWith('/v2/')],
    ['v3', p => p === '/v3' || p === '/dash-v3' || p.startsWith('/v3/')],
    ['cardview', p => p === '/cardview' || p.startsWith('/cardview/')],
    ['splitview', p => p === '/splitview' || p.startsWith('/splitview/')],
    ['etf-home', p => p === '/etf-home' || p.startsWith('/etf-home/')],
    ['etf-analysis', p => p === '/etf-analysis' || p.startsWith('/etf-analysis/')],
    ['etf', p => p === '/etf' || p.startsWith('/etf/')],
    ['admin', p => p === '/admin' || p.startsWith('/admin/')],
    ['portfolio', p => p === '/portfolio' || p === '/pf' || p.startsWith('/pf/')]
  ];
  function activeKey(host){
    const forced=(host.dataset.active||'').trim(); if(forced)return forced;
    const path=window.location.pathname||'/'; const hit=routes.find(([,match])=>match(path)); return hit?hit[0]:'';
  }
  function themeLabel(btn){
    if(!btn)return;
    const legacy=document.getElementById('themeBtn');
    if(legacy && legacy.textContent && legacy.textContent.includes('🎨')){btn.textContent=legacy.textContent.trim();return;}
    const t=(localStorage.getItem('theme')||'THEME').toUpperCase(); btn.textContent='🎨 '+t;
  }
  function wireTheme(host){
    const btn=host.querySelector('#globalTopnavThemeBtn'); if(!btn)return; themeLabel(btn);
    btn.addEventListener('click',()=>{
      const legacy=document.getElementById('themeBtn');
      if(legacy && legacy!==btn) legacy.click();
      else {
        const mainToggle=document.getElementById('themeToggle');
        if(mainToggle) mainToggle.click();
        else if(typeof window.toggleTheme==='function') window.toggleTheme();
      }
      setTimeout(()=>themeLabel(btn),50);
    });
  }
  async function mount(){
    const host=document.getElementById('globalTopNavHost'); if(!host||host.dataset.loaded==='1')return;
    try{
      const r=await fetch('/static/shared/topnav/topnav.html?v=20260901-2',{cache:'no-store'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      host.innerHTML=await r.text(); host.dataset.loaded='1';
      const key=activeKey(host); host.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===key));
      wireTheme(host);
      setTimeout(()=>themeLabel(host.querySelector('#globalTopnavThemeBtn')),120);
    }catch(e){console.error('[TOPNAV INCLUDE]',e);host.innerHTML='<div style="padding:8px 12px;color:#d9534f;font-size:12px">상단 메뉴 로드 실패</div>';}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
