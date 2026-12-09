(() => {
'use strict';
const $=id=>document.getElementById(id), won=n=>new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0}).format(Math.round(Number(n)||0))+'원';
const man=n=>won((Number(n)||0)*10000), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let timer=null, refs=[], activeRules=null;
function accounts(){return [...document.querySelectorAll('.acct')].map(el=>({type:el.dataset.type,name:el.dataset.name,balance:Math.max(0,Number(el.value)||0)*10000}));}
function fillSelect(id, values, selected, suffix=''){fillElement($(id),values,selected,suffix);}
function fillElement(el, values, selected, suffix=''){el.innerHTML=values.map(v=>`<option value="${v}">${new Intl.NumberFormat('ko-KR').format(v)}${suffix}</option>`).join('');el.value=String(selected);}
function initSelects(){
 const currentYear=new Date().getFullYear();fillSelect('taxYear',Array.from({length:Math.max(1,currentYear+6-2024)},(_,i)=>2024+i),currentYear,'년');
 fillSelect('age',Array.from({length:31},(_,i)=>50+i),55,'세');fillSelect('startAge',Array.from({length:71},(_,i)=>50+i),55,'세');
 fillSelect('horizon',Array.from({length:50},(_,i)=>i+1),20,'년');fillSelect('expense',Array.from({length:146},(_,i)=>50+i*10),300,'만원');
 fillSelect('inflation',Array.from({length:61},(_,i)=>Number((i/10).toFixed(1))),2.1,'%');
 for(const id of ['publicPension','privatePension','otherIncome'])fillSelect(id,Array.from({length:101},(_,i)=>i*10),0,'만원');
 fillSelect('gainRatio',Array.from({length:21},(_,i)=>i*5),30,'%');
 fillSelect('monthlyWage',Array.from({length:101},(_,i)=>i*50),300,'만원');
 fillSelect('propertyBase',[...new Set([0,...Array.from({length:1001},(_,i)=>i*100),14005])].sort((a,b)=>a-b),0,'만원');
 // 계좌 잔액은 select가 아닌 range 슬라이더로 직접 조정합니다.
 document.querySelectorAll('.acct').forEach(el=>{const out=el.closest('.account-control')?.querySelector('.acct-value');if(out)out.textContent=new Intl.NumberFormat('ko-KR').format(Number(el.value)||0)+'만원';});
}
function total(){return accounts().reduce((s,a)=>s+a.balance,0);}
function updateInputs(){ $('totalAssets').textContent=man(total()/10000);document.querySelectorAll('.acct').forEach(el=>{const out=el.closest('.account-control')?.querySelector('.acct-value');if(out)out.textContent=new Intl.NumberFormat('ko-KR').format(Number(el.value)||0)+'만원';}); }
function statValue(key,band){const x=refs.find(v=>v.dataKey===key&&v.ageBand===band&&v.status==='ACTIVE');return x&&x.value!=null?Number(x.value):null;}
function applyPropertyEstimate(){
 // 서울 연령대별 주택가격 통계가 확인되지 않아 임의의 전국 평균으로 과세표준을 만들지 않습니다.
 // 재산세 과세표준은 사용자가 실제 공시가격 기준으로 직접 선택합니다.
}
function renderStats(){
 const rate=statValue('seoul_household_home_ownership_rate','서울');
 const owners=statValue('seoul_individual_homeowners','서울');
 $('statInfo').textContent=`서울 가구 주택소유율(2025): ${rate==null?'자료 없음':rate.toFixed(1)+'%'}${owners==null?'':` · 서울 거주 주택소유자: ${new Intl.NumberFormat('ko-KR').format(owners)}명`}. 연령대별 서울 주택자산액은 공식 자료 미확보로 자동 추정하지 않습니다.`;
 applyPropertyEstimate();
}
function makePayload(){
 const housing=$('housing').value;
 return {taxYear:Number($('taxYear').value),age:Number($('age').value),startAge:Number($('startAge').value),horizon:Number($('horizon').value),
 monthlyExpense:Number($('expense').value)*10000, inflationRate:Number($('inflation').value),
 monthlyPublicPension:Number($('publicPension').value||0)*10000,monthlyPrivatePension:Number($('privatePension').value||0)*10000,monthlyOtherIncome:Number($('otherIncome').value||0)*10000,
 healthType:$('healthType').value,annualWage:Number($('monthlyWage').value||0)*120000,propertyTaxBase:housing==='owner'?Number($('propertyBase').value||0)*10000:0,
 taxableGainRatio:Number($('gainRatio').value)/100,accounts:accounts(),
 annualInterestIncome:Number($('annualInterestIncome').value||0),annualDividendIncome:Number($('annualDividendIncome').value||0),generalETFType:$('generalETFType').value,generalReturn:Number($('generalReturn').value),generalDividend:Number($('generalDividend').value),
 isaReturn:Number($('isaReturn').value),isaDividend:Number($('isaDividend').value),
 usBuyPrice:Number($('usBuyPrice').value),usSellPrice:Number($('usSellPrice').value),usDividend:Number($('usDividend').value),pensionReturn:Number($('pensionReturn').value),pensionDividend:Number($('pensionDividend').value)};
}
function depletion(l){if(!l.depleted)return '계산 기간 내 고갈 없음';return `${l.depletionAge}세 ${l.depletionMonth}개월 차`;}
function render(data){
 const scenarios=data.scenarios, cells=scenarios.map(x=>x.living), mid=cells[1];
 const selected=Number(document.querySelector('.scenario-cards article.active')?.dataset.index ?? 0);
 $('scenarioCards').innerHTML=scenarios.map((s,i)=>{const l=s.living,first=l.years&&l.years[0];return `<article class="${i===selected?'active':''}" data-index="${i}" role="button" tabindex="0" aria-pressed="${i===selected}"><b>${['보수적','중립적','공격적'][i]} <small class="rate-label">연 ${Number(s.portfolioReturnRate||0).toFixed(2)}%</small></b><div class="scenario-metrics"><span class="metric-label">첫해 세후 월 가용소득</span><strong class="income-metric">${man(first?first.netAnnual/12/10000:0)}</strong><span class="metric-label">자산 고갈 시점</span><strong class="depletion-metric">${depletion(l)}</strong></div><small>계산 종료 잔액: ${man(l.balanceAtEnd/10000)}</small></article>`}).join('');
 const rows=[
 ['계좌잔액 가중 연수익률',...scenarios.map(s=>Number(s.portfolioReturnRate||0).toFixed(2)+'%')],
 ['월 생활비(첫해)',...cells.map(l=>man(l.years?.[0]?.monthlyExpense/10000))],
 ['물가상승률',...cells.map(()=>Number($('inflation').value).toFixed(1)+'%')],
 ['예상 세금(첫해)',...cells.map(l=>man((l.years?.[0]?.tax||0)/12/10000))],
 ['예상 건보료(월, 첫해)',...cells.map(l=>man((l.years?.[0]?.healthPremium||0)/12/10000))],
 ['건보료 산정 대상 소득(연)',...cells.map(l=>man((l.years?.[0]?.healthIncomeBase||0)/10000))],
 ['건보료 반영 금융소득(연)',...cells.map(l=>man((l.years?.[0]?.healthFinancialIncome||0)/10000))],
 ['건보료 소득분(월)',...cells.map(l=>man((l.years?.[0]?.healthIncomePremium||0)/12/10000))],
 ['건보료 재산분(월)',...cells.map(l=>man((l.years?.[0]?.healthPropertyPremium||0)/12/10000))],
 ['장기요양보험료(월)',...cells.map(l=>man((l.years?.[0]?.healthLongTermCare||0)/12/10000))],
 ['자산 고갈 시점',...cells.map(depletion)],
 ['월 세후 가용소득(첫해)',...cells.map(l=>man((l.years?.[0]?.netAnnual||0)/12/10000))],
 ['계산 종료 금융자산',...cells.map(l=>man(l.balanceAtEnd/10000))]
 ];
 $('compareRows').innerHTML=rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('');
 $('yearRows').innerHTML=(mid.years||[]).map(y=>`<tr><td>${y.yearIndex}년 차</td><td>${y.age}세</td><td>${man(y.annualExpense/10000)}</td><td>${man(y.annualIncome/10000)}</td><td>${man(y.drawn/10000)}</td><td>${man(y.tax/10000)}</td><td>${man(y.healthPremium/10000)}</td><td>${man(y.netAnnual/10000)}</td><td>${man(y.endBalance/10000)}</td></tr>`).join('')||'<tr><td colspan="9">표시할 연도별 결과가 없습니다.</td></tr>';
 $('ruleBadge').textContent=`${data.taxRuleVersion} · ${data.healthRuleVersion}`;$('calcStatus').textContent='계산 완료';
 const healthNote=mid.years?.[0]?.healthCalculationNote;if(healthNote){$('easyAssumption').querySelector('small').textContent += ' 건보료: '+healthNote;}
 const p=makePayload(), gain=p.usBuyPrice>0?(p.usSellPrice/p.usBuyPrice-1)*100:0;
 $('fxDisplay').textContent=Number(data.usdKRW)>0?`${won(data.usdKRW)} / USD · 기준일 ${data.fxDate||'DB 최신값'} · 매수 ${p.usBuyPrice}달러=${won(p.usBuyPrice*data.usdKRW)} · 매도 ${p.usSellPrice}달러=${won(p.usSellPrice*data.usdKRW)}`:'DB 환율 자료 없음 — 미국 직투 원화 환산 불가';
 $('easyAssumption').querySelector('small').textContent=`미국 직투 매매차익 ${gain.toFixed(1)}%, 연 배당률 ${p.usDividend}%. 별도 이자 ${won(p.annualInterestIncome)}원/년·배당 ${won(p.annualDividendIncome)}원/년. 연금 배당률 ${p.pensionDividend}%, 일반계좌 ${p.generalReturn}%+배당 ${p.generalDividend}%, ISA ${p.isaReturn}%+배당 ${p.isaDividend}%. 상세 조건은 입력값을 사용하며, 계좌별 실제 취득원가가 아닌 가정치입니다.`;
 updateScenarioHighlight(selected);
}
function updateScenarioHighlight(index){
 document.querySelectorAll('.scenario-cards article').forEach((el,i)=>{el.classList.toggle('active',i===index);el.setAttribute('aria-pressed',String(i===index));});
 document.querySelectorAll('.compare-table tr').forEach(row=>row.querySelectorAll('th,td').forEach((cell,i)=>cell.classList.toggle('selected-col',i===index+1)));
}
function updateWageVisibility(){
 const employee=$('healthType').value==='employee';$('monthlyWageWrap').hidden=!employee;
 if(!employee)$('monthlyWage').value='0';
}
async function calculate(){
 updateInputs();$('errorBox').hidden=true;$('calcStatus').textContent='계산 중…';
 try{
  const payload=makePayload();
  if(payload.startAge<payload.age)throw Error('은퇴 나이는 현재 나이 이상이어야 합니다.');
  if(payload.accounts.every(a=>a.balance===0))throw Error('계좌 잔액을 1개 이상 입력하세요.');
  if(payload.healthType==='employee'&&payload.annualWage<=0)throw Error('직장가입자를 선택하셨습니다. 정확한 건강보험료 계산을 위해 월 보수액을 입력해 주세요.');
  const res=await fetch('/api/v1/public/retirement/calculate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
  const data=await res.json();if(!res.ok)throw Error(data.error||data.message||'계산에 실패했습니다.');
  render(data);$('errorBox').hidden=true;
 }catch(e){$('calcStatus').textContent='계산 실패';$('errorBox').textContent=e.message+' 기준표가 없거나 필수 항목이 누락된 경우 임의 계산하지 않습니다.';$('errorBox').hidden=false;}
}
function schedule(){updateInputs();clearTimeout(timer);timer=setTimeout(calculate,220);}
async function loadRules(){
 try{const rr=await fetch(`/api/v1/public/taxcalc/rules?year=${$('taxYear').value}`,{cache:'no-store'});const rd=await rr.json();if(!rr.ok)throw Error(rd.error||'세금·건보 기준표 조회 실패');activeRules=rd;$('ruleBadge').textContent=`${rd.tax_rule_version||'세금 기준표'} · ${rd.health_rule_version||'건보 기준표'}`;return true;}
 catch(e){activeRules=null;$('ruleBadge').textContent='기준표 조회 실패';$('errorBox').textContent=e.message;$('errorBox').hidden=false;return false;}
}
async function init(){
 initSelects();updateInputs();await loadRules();
 try{const r=await fetch('/api/v1/public/retirement/reference-data',{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'통계 조회 실패');refs=d.items||[];$('refBadge').textContent=`통계 DB ${refs.length}건`;renderStats();}
 catch(e){$('refBadge').textContent='통계 DB 연결 실패';$('statInfo').textContent=e.message+' SQL 초기 데이터를 먼저 등록해야 합니다.';}
 updateWageVisibility();
 document.querySelectorAll('input,select').forEach(el=>{el.addEventListener('input',()=>{if(el.classList.contains('acct'))updateInputs();if(el.id==='age')renderStats();if(el.id==='healthType')updateWageVisibility();if(el.id==='age'&&Number($('startAge').value)<Number(el.value))$('startAge').value=el.value;schedule();});el.addEventListener('change',async()=>{if(el.id==='age')renderStats();if(el.id==='healthType')updateWageVisibility();if(el.id==='taxYear'){await loadRules();}schedule();});});
 $('scenarioCards').addEventListener('click',e=>{const card=e.target.closest('article[data-index]');if(card)updateScenarioHighlight(Number(card.dataset.index));});
 $('compareRows').addEventListener('click',e=>{const cell=e.target.closest('td');if(!cell)return;const index=cell.cellIndex-1;if(index>=0&&index<3)updateScenarioHighlight(index);});
 let draggedAccount=null;document.querySelectorAll('.account-head[draggable=true]').forEach(head=>{head.addEventListener('dragstart',e=>{draggedAccount=head.closest('.account-control');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','account');});head.addEventListener('dragover',e=>{if(draggedAccount){e.preventDefault();e.dataTransfer.dropEffect='move';}});head.addEventListener('drop',e=>{if(!draggedAccount)return;e.preventDefault();const target=head.closest('.account-control');if(target&&target!==draggedAccount){const parent=target.parentNode;const nodes=[...parent.children];if(nodes.indexOf(draggedAccount)<nodes.indexOf(target))parent.insertBefore(draggedAccount,target.nextSibling);else parent.insertBefore(draggedAccount,target);}draggedAccount=null;schedule();});head.addEventListener('dragend',()=>{draggedAccount=null;});});
 $('scenarioCards').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('article[data-index]')){e.preventDefault();updateScenarioHighlight(Number(e.target.dataset.index));}});
 $('useStats').addEventListener('change',()=>{if($('useStats').checked)applyPropertyEstimate();else $('propertyBase').value=0;schedule();});
 $('housing').addEventListener('change',()=>{if($('housing').value!=='owner')$('propertyBase').value=0;else applyPropertyEstimate();schedule();});
 $('houseType').addEventListener('change',()=>{if($('houseType').value!=='single')$('propertyBase').value=0;else applyPropertyEstimate();schedule();});
 calculate();
}
document.addEventListener('DOMContentLoaded',init);
})();