// Separate from the runner: consume only a project-scoped OpenAI CLI report.
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const date=ms=>new Date(ms).toISOString().slice(0,10);
const counts=values=>values.every(n=>Number.isSafeInteger(n)&&n>=0);
export function readRun(path) {
  let start,end,config,totals;
  if(statSync(path).isDirectory()) {
    // Parallel runs archive a wall-clock interval, not summed sample durations.
    const read=file=>JSON.parse(readFileSync(join(path,file),'utf8'));
    config=read('config.json');
    ({start,end,totals}=read('summary.json'));
  } else {
    const lines=readFileSync(path,'utf8').trim().split('\n');
    config=JSON.parse(lines[0]);totals=JSON.parse(lines.at(-1));
    if(config.type!=='config'||!['totals','partial-totals'].includes(totals.type)) throw Error('Missing run totals');
    start=Date.parse(config.created);end=Date.parse(totals.finished);
  }
  if(config.command!=='run'||config.billing!=='api') throw Error('Expected a direct API run');
  if(!counts([start,end])||end<start) throw Error('Missing or invalid run timestamps');
  const {calls,totalInput,output,usd}=totals;
  if(!counts([calls,totalInput,output])||!calls||!Number.isFinite(usd)||usd<0) throw Error('Invalid run totals');
  return {from:date(start),to:date(end+86400000),calls,totalInput,output,estimatedUsd:usd};
}

export function reconcile(run,report) {
  const {from,to,project_id,timezone,completions,costs}=report;
  if(!project_id||timezone!=='UTC'||from!==run.from||to!==run.to) throw Error('Expected matching UTC dates and a single project scope');
  if(report.partial!==false||completions?.status!=='complete'||costs?.status!=='complete'||!Array.isArray(costs.rows))
    throw Error('Incomplete platform report');
  const fields=[completions.requests,completions.input_tokens,completions.output_tokens];
  if(!fields.every(x=>/^\d+$/.test(String(x)))||!counts(fields.map(Number))) throw Error('Invalid reported usage');
  const [calls,totalInput,output]=fields.map(Number);
  const usageMatches=calls===run.calls&&totalInput===run.totalInput&&output===run.output;
  if(costs.rows.some(r=>r.currency!=='usd'||!String(r.amount??'').trim()||!Number.isFinite(Number(r.amount))))
    throw Error('Expected USD amounts only');
  const projectUsd=costs.rows.length?costs.rows.reduce((s,r)=>s+Number(r.amount),0):null;
  const differenceUsd=projectUsd===null?null:Number((projectUsd-run.estimatedUsd).toFixed(10));
  const status=!usageMatches?'usage-mismatch':differenceUsd===0?'matches':'cost-unresolved';
  return {status,usageMatches,from,to,estimatedUsd:run.estimatedUsd,projectUsd,differenceUsd,
    local:{calls:run.calls,totalInput:run.totalInput,output:run.output},platform:{calls,totalInput,output}};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const [path,report,...extra]=process.argv.slice(2);
    if(!path||extra.length) throw Error('Usage: node benchmarks/eva/reconcile.mjs RUN [REPORT.json | -]');
    const run=readRun(path);
    // Printing the date range needs neither credentials nor a network request.
    const result=report?reconcile(run,JSON.parse(readFileSync(report==='-'?0:report,'utf8'))):run;
    console.log(JSON.stringify(result,null,2));
  } catch(error) {
    console.error(error instanceof SyntaxError?'Invalid JSON input':error.message);process.exitCode=1;
  }
}
