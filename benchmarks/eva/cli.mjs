#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { openSync,closeSync,writeSync } from 'node:fs';
import { cases } from './cases.mjs';
import { profiles,aggregate,compare } from './prices.mjs';
import { engine,replay } from './replay.mjs';
import { paidRuntime } from './pi.mjs';

const help=`EVA context replay — default: offline plan (no model, login or download)
  node benchmarks/eva/cli.mjs plan --file PATH --format qasper --limit 1 [--models luna,terra,sol,astra,mixed]
  node benchmarks/eva/cli.mjs run --models luna --billing api|subscription --confirm --max-calls N --out NEW.jsonl
  --arms raw,pi,eva,filtered   --schedule paired|natural   --repeat N   --window 272000
  Required for plan and run: --file PATH --format qasper|jsonl|trajectory|longmemeval (--limit N or --id ID)
  --source URL or release ID (required for jsonl/trajectory)  --mode research|coding|standard
  LongMemEval contains simulated conversations. No datasets are bundled.
  --effort medium|high   --worker luna|terra|sol|astra (override EVA memory only)
  --note-ratio 0.08   --answer-tokens 512   --summary-tokens 3000
See benchmarks/eva/README.md for scope, assumptions and billing.`;
const arms=['raw','pi','eva','filtered'];
function integer(s,name) {
  const n=Number(s);
  if(!Number.isSafeInteger(n)||n<=0) throw new Error(`Expected positive integer --${name}`);
  return n;
}
function pick(value,allowed) {
  if(!allowed.includes(value)) throw new Error(`Expected one of ${allowed.join(', ')}`);
  return value;
}
function choices(raw,allowed) {
  const values=raw.split(',').map(s=>pick(s,allowed));
  if(new Set(values).size!==values.length) throw new Error('Duplicate selection');
  return values;
}
export function options(argv) {
  const names=['billing','out','max-calls','models','worker','arms','schedule','effort','repeat','file','format','source','limit','id','mode','window','note-ratio','answer-tokens','summary-tokens'];
  const {values:v,positionals}=parseArgs({args:argv,allowPositionals:true,strict:true,options:{
    ...Object.fromEntries(names.map(k=>[k,{type:'string'}])),confirm:{type:'boolean'},help:{type:'boolean',short:'h'},
  }});
  if(v.help) return {help:true};
  if(positionals.length>1) throw new Error('Expected plan or run');
  const command=pick(positionals[0]??'plan',['plan','run']);
  if(command==='run'&&(!v.confirm||!v.out||!v.models||!v['max-calls']||!['api','subscription'].includes(v.billing))) {
    throw new Error('Run requires --models, --billing api|subscription, --confirm, --max-calls and a new --out path');
  }
  if(command==='plan'&&(v.billing||v.confirm||v['max-calls'])) throw new Error('Plans do not accept billing, confirmation or call limits');
  if(!v.file||!v.format) throw new Error('No bundled benchmark. Supply --file and --format. See benchmarks/eva/README.md');
  if(!v.limit&&!v.id) throw new Error('Dataset requires an explicit --limit or --id');
  const format=pick(v.format,['qasper','jsonl','trajectory','longmemeval']);
  const source=v.source?.trim()||({qasper:'allenai/qasper v0.3',longmemeval:'xiaowu0162/longmemeval-cleaned (simulated)'}[format]);
  if(!source) throw new Error('Provide --source with the original benchmark release or dataset URL');
  const window=integer(v.window??272000,'window');
  const noteRatio=Number(v['note-ratio']??0.08);
  const answerTokens=integer(v['answer-tokens']??512,'answer-tokens');
  if(window<=40000||window>1000000||answerTokens>=window||!(noteRatio>0&&noteRatio<=1)) throw new Error('Invalid window or forecast settings');
  return {command,confirm:v.confirm,billing:v.billing,out:v.out,maxCalls:v['max-calls']&&integer(v['max-calls'],'max-calls'),
    models:choices(v.models??Object.keys(profiles).join(','),Object.keys(profiles)),arms:choices(v.arms??arms.join(','),arms),
    worker:v.worker&&pick(v.worker,['luna','terra','sol','astra']),
    schedule:pick(v.schedule??'paired',['paired','natural']),effort:pick(v.effort??'medium',['medium','high']),
    repeat:integer(v.repeat??1,'repeat'),file:v.file,format,source,
    limit:integer(v.limit??1,'limit'),id:v.id,mode:v.mode&&pick(v.mode,['research','coding','standard']),
    window,noteRatio,answerTokens,summaryTokens:integer(v['summary-tokens']??3000,'summary-tokens')};
}

function report(rows,save) {
  const models=[...new Set(rows.map(r=>r.profile))];
  const count=n=>n.toLocaleString('en-US');
  const pct=n=>n==null?'—':`${n.toFixed(1)}%`;
  const print=cols=>console.log(cols.map((c,i)=>String(c).padStart([17,5,4,7,4,5,11,10,11,9,8,9][i])).join(' '));
  print(['Profile / arm','cases','skip','exact','cuts','calls','input','output','total','API USD','credits','USD/hit']);
  function show(label,t) {
    print([label,t.cases,t.skipped,t.scored?`${t.correct}/${t.scored}`:'—',t.cuts,t.calls,count(t.totalInput),count(t.output),
      count(t.totalTokens),t.usd.toFixed(4),t.credits.toFixed(2),t.usdPerCorrect?.toFixed(4)??'—']);
  }
  for(const profile of models) {
    const group=rows.filter(r=>r.profile===profile);
    const selected=arms.filter(arm=>group.some(r=>r.arm===arm));
    for(const arm of selected) {
      const totals=aggregate(group.filter(r=>r.arm===arm));
      show(`${profile} / ${arm}`,totals);
      save({type:'arm',profile,arm,...totals});
    }
    const totals=aggregate(group);
    show(`${profile} TOTAL`,totals);save({type:'profile',profile,...totals});
    for(const [model,t] of Object.entries(totals.byModel)) {
      console.log(`  ${model}: ${count(t.totalInput)} in + ${count(t.output)} out = ${count(t.totalTokens)} tokens · $${t.usd.toFixed(4)} API equivalent`);
    }
    for(const [i,candidate] of selected.entries()) for(const baseline of selected.slice(0,i)) {
      const pair=compare(group,baseline,candidate);
      save({type:'comparison',profile,...pair});
      const label=`  ${candidate} vs ${baseline} (${pair.pairs} pairs)`;
      if(!pair.pairs) {console.log(`${label}: no comparable cases`);continue;}
      const quality=pair.wins==null?'':` · ${pair.wins} wins / ${pair.losses} losses`;
      console.log(`${label}: saved ${pct(pair.percent.totalTokens)} tokens · ${pct(pair.percent.usd)} API USD · ${pct(pair.percent.credits)} credits${quality}`);
    }
  }
  const totals=aggregate(rows);
  if(models.length>1) show('ALL PROFILES',totals);
  save({type:'totals',...totals,finished:new Date().toISOString()});
  console.log('Negative savings mean increased usage. USD and credits are alternatives, not additive or remaining Pro allowance.');
}

async function main() {
  const cfg=options(process.argv.slice(2));
  if(cfg.help) {console.log(help);return;}
  const rows=[];
  const fd=cfg.out?openSync(cfg.out,'wx',0o600):undefined;
  const save=value=>{if(fd!==undefined) writeSync(fd,JSON.stringify(value)+'\n');};
  let pi,live;
  try {
    console.log(cfg.command==='plan'?'OFFLINE PLAN · approximate tokens, not measured calls or accuracy':`LIVE · ${cfg.billing} only · ${cfg.maxCalls} requests authorized`);
    console.log(`Schedule: ${cfg.schedule} · effort: ${cfg.effort} · EVA worker: ${cfg.worker??'profile default'}`);
    const {file,out,...parameters}=cfg;
    save({type:'config',...parameters,dataset:cfg.source,created:new Date().toISOString()});
    pi=await engine();
    let index=0;
    for await(const item of cases(cfg)) {
      if(!live&&cfg.command==='run') live=await paidRuntime(pi,cfg);
      for(let round=0;round<cfg.repeat;round++) for(const profile of cfg.models) {
        // Rotate first arm across cases and repetitions; do not score future turns.
        for(let i=0;i<cfg.arms.length;i++) {
          const arm=cfg.arms[(index+round+i)%cfg.arms.length];
          try {
            const row={...await replay(pi,item,arm,profile,cfg,live),round:round+1};
            save({type:'case',...row,totals:aggregate([row])});
            const {prediction,...metrics}=row;rows.push(metrics);
          } catch(error) {
            if(error.partial) {
              const partial={...error.partial,round:round+1};
              save({type:'case',...partial,totals:aggregate([partial])});
              save({type:'partial-totals',...aggregate([...rows,partial]),finished:new Date().toISOString()});
            }
            throw error;
          }
        }
      }
      index++;
    }
    report(rows,save);
  } finally {
    if(fd!==undefined) closeSync(fd);
    try {await live?.dispose();} finally {pi?.close();}
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) main().catch(error=>{
  console.error('EVA benchmark stopped:',error.message);process.exitCode=1;
});
