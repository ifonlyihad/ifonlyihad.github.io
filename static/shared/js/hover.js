/* PROJECT-V29-V3-CHART-FIX-20260723 */
import {createChart,fmtP,fmtR} from './charts.js';

let timer=null,chart=null,token=0,detailAbort=null;

function normalizeDetailMarket(value,symbol=''){
  const m=String(value||'').trim().toUpperCase();
  if(['KR','국내','KOSPI','KOSDAQ','KOSPI200'].includes(m))return 'KR';
  if(['US','해외','NASDAQ','NYSE','AMEX'].includes(m))return 'US';
  if(['JP','JPX','TSE','일본'].includes(m))return 'JP';
  return /^\d{6}$/.test(String(symbol||'').trim())?'KR':'US';
}


async function getDetail(symbol,market,days=365,signal){
  const normalizedMarket=normalizeDetailMarket(market,symbol);
  const r=await fetch(`/api/dash-old/detail?symbol=${encodeURIComponent(symbol)}&market=${encodeURIComponent(normalizedMarket)}&days=${days}`,{cache:'no-store',signal});
  if(!r.ok)throw new Error(await r.text());
  return r.json();
}

function rowForSymbolEl(el){
  const symbol=el.dataset.symbol||el.dataset.code||'';
  const market=el.dataset.market||'';
  const normalizedMarket=normalizeDetailMarket(market,symbol);
  const rows=window.dash3Rows||[];
  return rows.find(r=>r.symbol===symbol&&normalizeDetailMarket(r.market,r.symbol)===normalizedMarket) || rows.find(r=>r.symbol===symbol) || {
    symbol, market: normalizedMarket, name:(el.textContent||symbol).trim(), universes:'',
    price:0, change_rate:0, today_high:0, today_low:0, rate_7d:0, rate_30d:0
  };
}

function showState(anchor,message,isError=false){
  const p=document.getElementById('hoverPanel');
  if(!p)return;
  if(chart){try{chart.destroy()}catch{}chart=null}
  p.innerHTML=`<div class="dash3-hover-loading${isError?' hover-error':''}">${message}</div>`;
  p.hidden=false;
  const r=anchor.getBoundingClientRect();
  let left=r.right+8,top=Math.max(8,r.top-40);
  if(left+470>innerWidth)left=Math.max(8,r.left-468);
  if(top+240>innerHeight)top=Math.max(8,innerHeight-248);
  p.style.left=left+'px';p.style.top=top+'px';
}


function hideHover(){
  clearTimeout(timer);
  if(detailAbort){detailAbort.abort();detailAbort=null}
  token++;
  const p=document.getElementById('hoverPanel');
  if(p)p.hidden=true;
  if(chart){try{chart.destroy()}catch{}chart=null}
}

function rateFrom(rows,back){
  if(!rows||rows.length<2)return 0;
  const last=Number(rows[rows.length-1].close||0);
  const base=Number(rows[Math.max(0,rows.length-1-back)].close||0);
  return base?((last-base)/base)*100:0;
}

function marketRow(el,rows){
  const code=el.dataset.idxCode;
  const market=el.dataset.idxMarket==='국내'?'KR':'US';
  const linked=(rows||[]).find(r=>r.symbol===code&&(r.market===market||r.market===el.dataset.idxMarket));
  if(linked)return linked;
  const valueText=(el.querySelector('b')?.textContent||'').replace(/,/g,'');
  const price=Number((valueText.match(/-?\d+(?:\.\d+)?/)||[])[0]||0);
  const rateValue=el.dataset.rate||(el.querySelector('em')?.textContent||valueText);
  const rate=Number((String(rateValue).match(/([+-]?\d+(?:\.\d+)?)%?/)||[])[1]||0);
  return {
    symbol:code,
    market,
    name:el.dataset.idxLabel||code,
    universes:'시장지표',
    price,
    change_rate:rate,
    today_high:0,
    today_low:0,
    rate_7d:0,
    rate_30d:0
  };
}

async function getMarketDetail(row,signal){
  const r=await fetch('/api/dash3/market-series?code='+encodeURIComponent(row.symbol)+'&period=7d',{cache:'no-store',signal});
  if(!r.ok)throw new Error(await r.text());
  const points=await r.json();
  const intraday=(points||[]).map(x=>({time:x.t,close:Number(x.p||0),volume:0}));
  // 카드의 현재가/등락률과 hover 헤더 및 그래프의 마지막 값을 동일하게 유지한다.
  // /api/market_indices가 최신 표시값이고 sparkline은 수집 시점 차이로 마지막 값이 늦을 수 있다.
  if(intraday.length && Number.isFinite(Number(row.price)) && Number(row.price)!==0){
    intraday[intraday.length-1].close=Number(row.price);
  }
  const prices=intraday.map(x=>x.close).filter(Number.isFinite);
  if(prices.length){
    row.today_high=Math.max(...prices);
    row.today_low=Math.min(...prices);
    row.rate_7d=rateFrom(intraday,Math.min(intraday.length-1,5));
    row.rate_30d=rateFrom(intraday,Math.min(intraday.length-1,21));
  }
  return {intraday,daily:[]};
}

function scheduleHover(row,anchor,isMarket=false){
  clearTimeout(timer);
  if(detailAbort)detailAbort.abort();
  const my=++token;
  timer=setTimeout(async()=>{
    detailAbort=new AbortController();
    showState(anchor,'그래프 데이터를 불러오는 중입니다.');
    try{
      const d=isMarket?await getMarketDetail(row,detailAbort.signal):await getDetail(row.symbol,row.market,7,detailAbort.signal);
      if(my!==token)return;
      show(row,d,anchor);
    }catch(e){
      if(e?.name==='AbortError')return;
      console.error('dash3 hover:',e);
      if(my===token)showState(anchor,'그래프 데이터를 불러오지 못했습니다.',true)
    }
  },120)
}

function show(row,d,anchor){
  const p=document.getElementById('hoverPanel');
  if(!p)return;
  if(chart){try{chart.destroy()}catch{}chart=null}
  p.innerHTML=`<div class="hover-head"><div><div class="hover-title">${row.name||''} (${row.symbol})</div><small>${row.market} · ${window.dash3UniverseText?window.dash3UniverseText(row.universes):(row.universes||'')}</small></div><strong class="${row.change_rate>=0?'price-up':'price-down'}">${fmtP(row.price)}<br>${fmtR(row.change_rate)}</strong></div><div class="hover-metrics"><span>고가<br>${fmtP(row.today_high)}</span><span>저가<br>${fmtP(row.today_low)}</span><span>5거래일<br>${fmtR(row.rate_7d)}</span><span>21거래일<br>${fmtR(row.rate_30d)}</span></div><div id="hoverChartCanvas" class="hover-chart"></div><div class="hover-foot">당일 1분봉 우선 · 없으면 최근 일봉</div>`;
  p.hidden=false;
  const r=anchor.getBoundingClientRect();
  let left=r.right+8,top=Math.max(8,r.top-40);
  if(left+470>innerWidth)left=Math.max(8,r.left-468);
  if(top+330>innerHeight)top=innerHeight-338;
  p.style.left=left+'px';p.style.top=top+'px';
  const rows=(d.intraday||[]).length?d.intraday:(d.daily||[]).slice(-90);
  chart=createChart(document.getElementById('hoverChartCanvas'),rows,(d.intraday||[]).length?'intraday':'daily')
}

document.addEventListener('mouseover',e=>{
  const symbolEl=e.target.closest('.dash3-symbol-name[data-symbol],.td-nm[data-code],.watch-row[data-symbol]');
  if(symbolEl){
    const row=rowForSymbolEl(symbolEl);
    if(row.symbol)scheduleHover(row,symbolEl,false);
    return;
  }
  const marketEl=e.target.closest('.market-idx[data-idx-code]');
  if(marketEl){
    const row=marketRow(marketEl,window.dash3Rows||[]);
    scheduleHover(row,marketEl,true);
  }
});

document.addEventListener('mouseout',e=>{
  const el=e.target.closest('.dash3-symbol-name[data-symbol],.td-nm[data-code],.watch-row[data-symbol],.market-idx[data-idx-code]');
  if(!el)return;
  if(e.relatedTarget&&el.contains(e.relatedTarget))return;
  hideHover()
});

document.addEventListener('click',hideHover);
