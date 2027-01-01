// Reference card only, standard speed, per million tokens. See README for sources.
// Short API input / cached read / output, then ChatGPT credits in the same order.
export const rates={
  luna:  {id:'gpt-6-luna',    api:[0.10,0.01,0.50], credit:[2.5,0.25,12.5]},
  terra: {id:'gpt-6.1-terra', api:[1,0.05,5],       credit:[25,1.25,125]},
  sol:   {id:'gpt-6.2-sol',   api:[2,0.10,10],      credit:[50,2.5,250]},
  astra: {id:'gpt-6.3-astra', api:[8,0.40,40],      credit:[200,10,1000]},
};
// [main, EVA memory]. Stock Pi always summarizes with the main model.
export const profiles={...Object.fromEntries(Object.keys(rates).map(k=>[k,[k,k]])),mixed:['astra','sol']};

export function price(model,{input=0,output=0,cacheRead=0,cacheWrite=0}) {
  if(![input,output,cacheRead,cacheWrite].every(n=>Number.isSafeInteger(n)&&n>=0)) throw new Error('Bad token count');
  const {api:[i,r,o],credit:[ci,cr,co]}=rates[model];
  const long=input+cacheRead+cacheWrite>272000;
  // 30-minute writes; no cache writes assumed when planning. Credit card has no
  // confirmed long-context multiplier. These are NOT remaining plan percentages.
  const usd=((input*i+cacheRead*r+cacheWrite*i*1.25)*(long?2:1)+output*o*(long?1.5:1))/1e6;
  const credits=(input*ci+cacheRead*cr+output*co)/1e6;
  return {usd,credits,long};
}

function usage() {
  return {calls:0,input:0,cacheRead:0,cacheWrite:0,totalInput:0,output:0,totalTokens:0,usd:0,credits:0};
}

// Pi reports uncached input and cache reads/writes separately. The price on
// each call already accounts for its model and that request's context tier.
function addCall(total,c) {
  total.calls++;
  for(const field of ['input','output','cacheRead','cacheWrite','usd','credits']) total[field]+=c[field]??0;
  total.totalInput=total.input+total.cacheRead+total.cacheWrite;
  total.totalTokens=total.totalInput+total.output;
}

export function aggregate(rows) {
  const total={...usage(),byModel:{},byRole:{},cases:0,skipped:0,scored:0,correct:0,cuts:0,fallbacks:0,
    observerInput:0,summaryMs:0,elapsedMs:0,long:0};
  for(const row of rows) {
    total.cases++;if(row.status!=='ok') total.skipped++;
    if(row.correct!=null) {total.scored++;total.correct+=Number(row.correct);}
    total.cuts+=row.cuts.length;total.fallbacks+=row.cuts.filter(c=>c.kind==='fallback').length;
    total.elapsedMs+=row.elapsedMs;
    for(const c of row.calls) {
      addCall(total,c);
      addCall(total.byModel[c.model]??=usage(),c);
      addCall(total.byRole[c.role]??=usage(),c);
      if(c.role==='summary') total.summaryMs+=c.ms;
      if(c.long) total.long++;
    }
  }
  total.observerInput=total.byRole.observer?.totalInput??0;
  total.usdPerCorrect=total.correct?total.usd/total.correct:null;
  return total;
}

// Compare like with like: a skipped raw history is not a free answer.
export function compare(rows,baseline,candidate) {
  const key=r=>JSON.stringify([r.profile,r.id,r.round]);
  const completed=rows.filter(r=>r.status==='ok');
  const base=new Map(completed.filter(r=>r.arm===baseline).map(r=>[key(r),r]));
  const after=completed.filter(r=>r.arm===candidate&&base.has(key(r)));
  const before=after.map(r=>base.get(key(r)));
  const a=aggregate(before),b=aggregate(after);
  const saved={},percent={};
  for(const metric of ['totalInput','output','totalTokens','observerInput','usd','credits']) {
    saved[metric]=a[metric]-b[metric];
    percent[metric]=a[metric]?100*saved[metric]/a[metric]:null;
  }
  const scored=after.filter((r,i)=>r.correct!=null&&before[i].correct!=null);
  const wins=scored.length?scored.filter(r=>r.correct&&!base.get(key(r)).correct).length:null;
  const losses=scored.length?scored.filter(r=>!r.correct&&base.get(key(r)).correct).length:null;
  return {baseline,candidate,pairs:after.length,wins,losses,saved,percent};
}
