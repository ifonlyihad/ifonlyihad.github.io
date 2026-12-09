/* MARKET-20260813-LIGHTWEIGHT-LINE-HISTOGRAM-ONLY */
export function fmtP(v){return Number(v||0).toLocaleString('ko-KR',{maximumFractionDigits:2})}
export function fmtR(v){v=Number(v||0);return `${v>0?'+':''}${v.toFixed(2)}%`}

const num=v=>Number.isFinite(Number(v))?Number(v):null;
function toTime(value,mode='daily'){
  const s=String(value||'').trim();if(!s)return null;
  if(mode==='daily')return s.slice(0,10);
  const iso=/^\d{4}-\d{2}-\d{2} /.test(s)?s.replace(' ','T')+'+09:00':s;
  const ms=Date.parse(iso);return Number.isFinite(ms)?Math.floor(ms/1000):null;
}
function colors(){const cs=getComputedStyle(document.body);const g=(n,f)=>cs.getPropertyValue(n).trim()||f;return{bg:g('--bg-secondary','#fff'),text:g('--text-muted','#64748b'),grid:g('--border-color','#e2e8f0')}}
function options(container,mode='daily',height){const L=window.LightweightCharts,c=colors();return{autoSize:true,width:Math.max(20,container?.clientWidth||480),height:Math.max(100,height||container?.clientHeight||220),layout:{background:{type:'solid',color:c.bg},textColor:c.text,fontSize:10},grid:{vertLines:{color:c.grid},horzLines:{color:c.grid}},rightPriceScale:{borderColor:c.grid,scaleMargins:{top:.08,bottom:.28}},timeScale:{borderColor:c.grid,timeVisible:mode!=='daily',secondsVisible:false,rightOffset:2,barSpacing:5},crosshair:{mode:L?.CrosshairMode?.Normal??0},handleScroll:true,handleScale:true}}
function wrap(chart,container){let gone=false;const remove=()=>{if(gone)return;gone=true;try{chart.remove()}catch(_){}};return{chart,remove,destroy:remove}}
function addLine(chart,L,data,color,width=2){const s=chart.addSeries(L.LineSeries,{color,lineWidth:width,priceLineVisible:false,lastValueVisible:true});s.setData(data);return s}
function addBars(chart,L,data,id='volume',format='volume'){const s=chart.addSeries(L.HistogramSeries,{priceScaleId:id,priceFormat:{type:format},priceLineVisible:false,lastValueVisible:false});chart.priceScale(id).applyOptions({scaleMargins:{top:.76,bottom:0},borderVisible:false});s.setData(data);return s}

export function createChart(container,rows,mode='daily'){
  const L=window.LightweightCharts;if(!container||!L?.createChart||!L?.LineSeries||!L?.HistogramSeries)return null;
  const data=(rows||[]).map(x=>{const close=num(x.close),open=num(x.open),volume=num(x.volume)||0,time=toTime(mode==='daily'?x.date:x.time,mode);return{time,close,open:open??close,volume}}).filter(x=>x.time&&x.close!=null).sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  if(data.length<2)return null;container.replaceChildren();const chart=L.createChart(container,options(container,mode));const up='#ef4444',down='#3b82f6',lineColor=data.at(-1).close>=data[0].close?up:down;
  addLine(chart,L,data.map(x=>({time:x.time,value:x.close})),lineColor,2);
  addBars(chart,L,data.map(x=>({time:x.time,value:Math.max(0,x.volume),color:x.close>=(x.open??x.close)?'rgba(239,68,68,.42)':'rgba(59,130,246,.42)'})),'volume','volume');
  chart.timeScale().fitContent();return wrap(chart,container);
}

function technicalData(rows){return(rows||[]).map(d=>({time:toTime(d.log_date||d.date,'daily'),ma5:num(d.ma5),ma20:num(d.ma20),ma60:num(d.ma60),rsi14:num(d.rsi14),macd:num(d.macd),signal:num(d.macd_signal),hist:num(d.macd_hist)})).filter(d=>d.time).sort((a,b)=>String(a.time).localeCompare(String(b.time)))}
function makeTechnical(container,data,builder){const L=window.LightweightCharts;if(!container||!L?.createChart||!L?.LineSeries||!L?.HistogramSeries)return null;container.replaceChildren();const chart=L.createChart(container,options(container,'daily'));builder(chart,L);chart.timeScale().fitContent();return wrap(chart,container)}
export function createTechnicalCharts(root,rows){
  const data=technicalData(rows);if(!root||data.length<2)return[];const out=[];
  const ma=root.querySelector('[data-tech="ma"],[data-d3tech="ma"]');if(ma){const c=makeTechnical(ma,data,(chart,L)=>{addLine(chart,L,data.filter(x=>x.ma5!=null).map(x=>({time:x.time,value:x.ma5})),'#3b82f6',2);addLine(chart,L,data.filter(x=>x.ma20!=null).map(x=>({time:x.time,value:x.ma20})),'#f59e0b',2);addLine(chart,L,data.filter(x=>x.ma60!=null).map(x=>({time:x.time,value:x.ma60})),'#16a34a',2);addBars(chart,L,data.filter(x=>x.ma5!=null&&x.ma20!=null).map(x=>({time:x.time,value:x.ma5-x.ma20,color:x.ma5>=x.ma20?'rgba(239,68,68,.35)':'rgba(59,130,246,.35)'})),'bars','price')});if(c)out.push(c)}
  const rsi=root.querySelector('[data-tech="rsi"],[data-d3tech="rsi"]');if(rsi){const c=makeTechnical(rsi,data,(chart,L)=>{const line=addLine(chart,L,data.filter(x=>x.rsi14!=null).map(x=>({time:x.time,value:x.rsi14})),'#8b5cf6',2);try{line.createPriceLine({price:30,color:'#94a3b8',lineStyle:L.LineStyle?.Dashed??2,axisLabelVisible:true,title:'30'});line.createPriceLine({price:70,color:'#94a3b8',lineStyle:L.LineStyle?.Dashed??2,axisLabelVisible:true,title:'70'})}catch(_){}addBars(chart,L,data.filter(x=>x.rsi14!=null).map(x=>({time:x.time,value:x.rsi14-50,color:x.rsi14>=50?'rgba(239,68,68,.32)':'rgba(59,130,246,.32)'})),'bars','price')});if(c)out.push(c)}
  const macd=root.querySelector('[data-tech="macd"],[data-d3tech="macd"]');if(macd){const c=makeTechnical(macd,data,(chart,L)=>{addLine(chart,L,data.filter(x=>x.macd!=null).map(x=>({time:x.time,value:x.macd})),'#3b82f6',2);addLine(chart,L,data.filter(x=>x.signal!=null).map(x=>({time:x.time,value:x.signal})),'#f59e0b',2);addBars(chart,L,data.filter(x=>x.hist!=null).map(x=>({time:x.time,value:x.hist,color:x.hist>=0?'rgba(239,68,68,.45)':'rgba(59,130,246,.45)'})),'bars','price')});if(c)out.push(c)}
  return out;
}

/* Compatibility export: callers that previously built AG Charts options can now pass rows to createChart instead. */
export function chartOptions(container,rows,mode='daily'){return{container,rows,mode,engine:'lightweight',series:['line','histogram']}}
