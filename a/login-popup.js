/* 로그인 팝업 — 새 화면(/local 계열)에서 페이지를 벗어나지 않고 그 자리에서 로그인/회원가입/로그아웃. 홈 화면 색·글꼴 그대로. */
(function(){
  function T(k,ko,p){return window.I18N&&I18N.has('common.'+k)?I18N.t('common.'+k,p):ko};
  if(window.ifoLogin) return;
  var css='.ifo-lp{position:fixed;inset:0;background:rgba(41,45,53,.35);display:none;align-items:center;justify-content:center;padding:16px;z-index:3000}.ifo-lp.on{display:flex}'
   +'.ifo-lp .box{position:relative;width:min(400px,100%);background:#fffdf8;border:1px solid #e9e1d5;border-radius:14px;padding:24px;box-shadow:0 6px 18px rgba(60,50,30,.12);font-family:Inter,"Noto Sans KR","Apple SD Gothic Neo",sans-serif;font-size:11px;color:#292d35}'
   +'.ifo-lp h2{margin:0 0 4px;font-size:17px;letter-spacing:-.4px}.ifo-lp .sub{margin:0 0 14px;color:#777b82;font-size:11px}'
   +'.ifo-lp label{display:block;font-weight:750;margin:12px 0 7px}.ifo-lp input{width:100%;box-sizing:border-box;padding:10px 11px;border:1px solid #e4ddd2;border-radius:9px;background:#fffefa;color:#42464d;font:inherit}.ifo-lp input:focus{border-color:#9baac0;outline:none}'
   +'.ifo-lp .row{display:flex;gap:8px;margin-top:16px}.ifo-lp button{border:0;border-radius:9px;padding:10px 15px;font:inherit;font-weight:750;cursor:pointer;background:#526d91;color:#fff}.ifo-lp button:hover:not(:disabled){background:#435e82}.ifo-lp button.sec{background:#f0ece4;color:#68655f}.ifo-lp button.sec:hover:not(:disabled){background:#e8e3d9}.ifo-lp button:disabled{opacity:.5}'
   +'.ifo-lp .x{position:absolute;right:10px;top:8px;background:none!important;color:#777b82!important;font-size:20px;padding:2px 8px}.ifo-lp .msg{min-height:16px;margin:10px 0 0;color:#a14a4a}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  var back=document.createElement('div');back.className='ifo-lp';back.innerHTML=
   '<div class="box" role="dialog" aria-modal="true"><button type="button" class="x" aria-label="닫기" data-i18n-attr="aria-label:common.close">×</button>'
   +'<h2 id="ifoLpT" data-i18n="common.login">로그인</h2><p class="sub" data-i18n="common.login_sub">로그인하면 내 데이터를 서버와 맞출 수 있습니다. 로그인하지 않아도 Local DB로 계속 쓸 수 있습니다.</p>'
   +'<a id="ifoGoogleOAuth" href="/api/v1/auth/google" style="display:block;text-align:center;text-decoration:none;border:1px solid #e4ddd2;border-radius:9px;padding:10px;margin:12px 0;color:#292d35;font-weight:750"><span data-i18n="common.google">Google 계정으로 로그인 / 가입</span></a>'
   +'<a id="ifoNaverOAuth" href="/api/v1/auth/naver" style="display:block;text-align:center;text-decoration:none;border:1px solid #03c75a;border-radius:9px;padding:10px;margin:8px 0;color:#fff;background:#03c75a;font-weight:750"><span data-i18n="common.naver">네이버로 로그인 / 가입</span></a>'
   +'<form><label data-i18n="common.email">이메일</label><input name="email" type="email" autocomplete="username" required>'
   +'<div class="rg" hidden><label data-i18n="common.display_name">표시 이름</label><input name="display_name" autocomplete="name"></div>'
   +'<label id="ifoLpPw" data-i18n="common.password">비밀번호</label><input name="password" type="password" autocomplete="current-password" required>'
   +'<div class="row"><button type="submit" id="ifoLpGo" data-i18n="common.login">로그인</button><button type="button" class="sec" id="ifoLpSw" data-i18n="common.to_signup">회원가입으로</button></div></form><p class="msg" role="alert"></p></div>';
  document.body.appendChild(back);
  var mode='login',form=back.querySelector('form'),msg=back.querySelector('.msg');
  // Provider buttons bypass IFONLYI's email form and navigate straight to the provider OAuth route.
  back.querySelector('#ifoGoogleOAuth').addEventListener('click',function(e){e.preventDefault();window.location.assign('/api/v1/auth/google')});
  back.querySelector('#ifoNaverOAuth').addEventListener('click',function(e){e.preventDefault();window.location.assign('/api/v1/auth/naver')});
  /* 로그인 요청은 XMLHttpRequest 로 서버에 직접 보낸다. 비로그인 화면의 local_api.js 가 window.fetch 를 가로채
     /api/v1/auth/* 에 가짜 응답(me=Local 사용자, login·register=501)을 주기 때문이다(local_api.js 는 수정 금지). */
  function authReq(method,url,body){return new Promise(function(res,rej){var x=new XMLHttpRequest();x.open(method,url,true);x.withCredentials=true;
    if(body)x.setRequestHeader('Content-Type','application/json');
    x.onload=function(){var d=null;try{d=JSON.parse(x.responseText)}catch(_){}res({ok:x.status>=200&&x.status<300,status:x.status,data:d})};
    x.onerror=function(){rej(new Error(T('err_server','서버에 연결하지 못했습니다.')))};x.send(body?JSON.stringify(body):null)})}
  function setMode(m){mode=m;var r=m==='register';back.querySelector('.rg').hidden=!r;
    document.getElementById('ifoLpT').textContent=r?T('signup','회원가입'):T('login','로그인');document.getElementById('ifoLpGo').textContent=r?T('signup','회원가입'):T('login','로그인');
    document.getElementById('ifoLpSw').textContent=r?T('to_login','로그인으로'):T('to_signup','회원가입으로');document.getElementById('ifoLpPw').textContent=r?T('password12','비밀번호 (12자 이상)'):T('password','비밀번호');
    form.password.minLength=r?12:0;form.password.autocomplete=r?'new-password':'current-password';msg.textContent='';}
  function show(m){setMode(m||'login');back.classList.add('on');setTimeout(function(){form.email.focus()},30)}
  function hide(){back.classList.remove('on');msg.textContent=''}
  back.querySelector('.x').onclick=hide;
  back.addEventListener('mousedown',function(e){if(e.target===back)hide()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&back.classList.contains('on'))hide()});
  document.getElementById('ifoLpSw').onclick=function(){setMode(mode==='login'?'register':'login')};
  form.addEventListener('submit',function(e){e.preventDefault();var b=document.getElementById('ifoLpGo');b.disabled=true;msg.textContent='';
    /* 로그인 API는 모르는 필드를 거부하므로 모드별로 필요한 칸만 보낸다(로그인: email·password, 가입: +display_name) */
    var body={email:form.email.value,password:form.password.value};if(mode==='register')body.display_name=form.display_name.value;
    authReq('POST','/api/v1/auth/'+(mode==='register'?'register':'login'),body)
     .then(function(r){if(!r.ok)throw new Error((r.data&&r.data.error)||T('err_req','요청에 실패했습니다.'));})
     .then(function(){location.reload()}).catch(function(err){msg.textContent=err.message}).then(function(){b.disabled=false});});
  var me=null;
  function btns(){return document.querySelectorAll('.ifo-login')}
  function paint(){btns().forEach(function(b){if(me){b.removeAttribute('data-i18n');b.textContent=T('logout','로그아웃');b.title=(me.display_name||me.email||T('member','회원'))+T('member_suffix',' 님')}else{b.textContent=T('login','로그인');b.removeAttribute('title')}})}
  authReq('GET','/api/v1/auth/me').then(function(r){me=r.ok&&r.data&&r.data.id>0&&r.data.mode!=='local'?r.data:null;paint();if(window.I18N)I18N.ready.then(paint)}).catch(function(){});
  window.ifoLogin=show;
  /* 오른쪽 위 MY: 내 정보 > 로그인 및 계정 관리로 이동 */
  var avs=document.createElement('style');avs.textContent='.ifo-avatar,.topright>.avatar{cursor:pointer}';document.head.appendChild(avs);
  document.addEventListener('click',function(e){
    var av=e.target.closest&&e.target.closest('.ifo-avatar,.topright>.avatar');if(!av)return;
    e.preventDefault();if(me){location.href=(/^\/m(\/|$)/.test(location.pathname)?'/m':'')+'/account'}else show('login');
  });
  document.addEventListener('click',function(e){
    var el=e.target.closest&&e.target.closest('a[href^="/api/v1/auth/google"],a[href^="/api/v1/auth/naver"]');if(el)return;
    el=e.target.closest&&e.target.closest('.ifo-login,a[href="#login"],a[href="#register"]');if(!el)return;
    if(el.matches('.ifo-login')&&me){e.preventDefault();e.stopImmediatePropagation();
      authReq('POST','/api/v1/auth/logout').then(function(){location.reload()},function(){location.reload()});return}
    // 일반 로그인은 제공자 선택 화면을 연다. Google/네이버 링크는 각각
    // 해당 제공자의 OAuth 시작 주소로 직접 이동하며, 네이버 인증 UI를 흉내 내지 않는다.
    e.preventDefault();e.stopImmediatePropagation();show(el.getAttribute('href')==='#register'?'register':'login');
  },true);
  if(location.hash==='#login'||location.hash==='#register'){show(location.hash.slice(1));history.replaceState(null,'',location.pathname+location.search)}
  setTimeout(paint,600);
  /* 세금·건보료 경계선 알림(왼쪽 메뉴 항목 + 상단 띠) */
  var bas=document.createElement('script');bas.src='/a/boundary-alert.js?v=20261113';document.head.appendChild(bas);
})();
