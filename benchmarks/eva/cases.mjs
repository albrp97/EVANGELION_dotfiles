import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';

// Read one object at a time even for multi-GB LongMemEval-M arrays. The input
// contract is an array of objects, not arbitrary Javascript or executable YAML.
async function* objects(file) {
  const stream=createReadStream(file,{encoding:'utf8'});
  let started=false,ended=false,depth=0,quoted=false,escaped=false,row='',separator=false;
  for await(const chunk of stream) {
    let from=depth?0:-1;
    for(let i=0;i<chunk.length;i++) {
      const c=chunk[i];
      if(!depth) {
        if(/\s/.test(c)) continue;
        if(!started&&c==='[') {started=true;continue;}
        if(!started||ended) throw new Error('Expected one JSON array');
        if(c===']') {ended=true;continue;}
        if(separator&&c===',') {separator=false;continue;}
        if(separator||c!=='{') throw new Error('Expected a dataset object');
        from=i;depth=1;continue;
      }
      if(escaped) {escaped=false;continue;}
      if(quoted&&c==='\\') {escaped=true;continue;}
      if(c==='"') {quoted=!quoted;continue;}
      if(quoted) continue;
      if(c==='{') depth++;
      if(c==='}'&&--depth===0) {
        const value=JSON.parse(row+chunk.slice(from,i+1));row='';from=-1;separator=true;
        yield value;
      }
    }
    if(from>=0) row+=chunk.slice(from);
  }
  if(!ended||depth) throw new Error('Incomplete dataset');
}

function longmem(row,mode) {
  const events=[];
  for(const [i,session] of row.haystack_sessions.entries()) {
    const date=row.haystack_dates?.[i];
    for(const [n,m] of session.entries()) {
      if(typeof m.content!=='string') throw new Error('Expected LongMemEval text');
      events.push({role:m.role,text:(n===0?`[Session ${i+1}${date?`, ${date}`:''}]\n`:'')+m.content});
    }
  }
  return {id:row.question_id,category:row.question_type,mode:mode??'research',events,
    question:(row.question_date?`As of ${row.question_date}: `:'')+row.question,answer:row.answer};
}

// QASPER v0.3: keep original paper sections separate, and never feed the reader
// a question, annotation ID, evidence label or answer as part of the history.
async function* qasper(file) {
  const papers=JSON.parse(await readFile(file,'utf8'));
  for(const [paperId,paper] of Object.entries(papers)) {
    const events=[{role:'user',text:[paper.title,paper.abstract].filter(Boolean).join('\n\n')}];
    for(const section of paper.full_text) {
      const text=[section.section_name,...section.paragraphs].filter(Boolean).join('\n\n');
      if(text) events.push({role:'user',text});
    }
    for(const qa of paper.qas) {
      const answers=qa.answers.map(({answer:a})=>{
        if(a.unanswerable) return 'UNKNOWN';
        if(typeof a.yes_no==='boolean') return a.yes_no?'Yes':'No';
        if(a.extractive_spans?.length) return a.extractive_spans.join(', ');
        return a.free_form_answer;
      }).filter(a=>typeof a==='string'&&a.trim());
      if(!answers.length) throw new Error(`Missing reference for QASPER question ${qa.question_id}`);
      yield {id:qa.question_id,category:paperId,mode:'research',events,question:qa.question,answer:answers[0],answers};
    }
  }
}

// Explicit external questions prevent accidentally replaying a gold patch or a
// future solution. Never execute commands in a recorded SWE-agent trajectory.
function trajectory(row) {
  if(!Array.isArray(row.trajectory)||!Number.isSafeInteger(row.beforeStep)||row.beforeStep<1||row.beforeStep>row.trajectory.length)
    throw new Error('Provide trajectory and an exclusive beforeStep cut');
  const events=[{role:'user',text:row.task}];
  for(const step of row.trajectory.slice(0,row.beforeStep)) {
    if(typeof step.action!=='string'||typeof step.observation!=='string') throw new Error('Expected action/observation trajectory');
    events.push({role:'tool',name:'bash',args:{command:step.action},text:step.observation,isError:!!step.isError});
  }
  return {id:row.id,mode:'coding',events,question:row.question,answer:row.answer};
}

function validate(item) {
  const {id,question,mode,events,answer}=item;
  if(typeof id!=='string'||!id||typeof question!=='string'||!question.trim()||!['coding','research','standard'].includes(mode)||
    !Array.isArray(events)||!events.length||!['number','string'].includes(typeof answer)||!String(answer).trim()) throw new Error('Invalid benchmark case');
  for(const e of events) {
    if(!['user','assistant','tool'].includes(e.role)||typeof e.text!=='string') throw new Error(`Invalid event in ${id}`);
    if(e.role==='tool'&&(!/^[a-zA-Z0-9_-]{1,64}$/.test(e.name??'')||Array.isArray(e.args)||typeof (e.args??{})!=='object')) throw new Error(`Invalid tool in ${id}`);
  }
  return item;
}

async function* source({file,format,mode}) {
  if(!file||!format) throw new Error('Specify a dataset with --file and --format');
  if(format==='qasper') {yield* qasper(file);return;}
  if(format==='longmemeval') { for await(const row of objects(file)) yield longmem(row,mode);return; }
  const input=createReadStream(file,{encoding:'utf8'});
  const lines=createInterface({input,crlfDelay:Infinity});
  try {
    for await(const line of lines) if(line.trim()) {
      const row=JSON.parse(line);
      yield format==='trajectory'?trajectory(row):row;
    }
  } finally {lines.close();input.destroy();}
}
export async function* cases(config) {
  let count=0;const ids=new Set();
  for await(const item of source(config)) {
    if(config.mode) item.mode=config.mode;
    if(config.id&&item.id!==config.id) continue;
    if(ids.has(item.id)) throw new Error('Duplicate case ID');
    ids.add(item.id);yield validate(item);
    if(++count>=config.limit) return;
  }
  if(!count) throw new Error('No matching cases');
}
const normalize=v=>String(v).normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
export const grade=(item,text)=>(item.answers??[item.answer]).some(answer=>normalize(answer)===normalize(text));

// Experimental D only. Transform copies of the observer's already sanitized
// rows. Do not change tool pairs, skip a source ID or modify main-model context.
export function selective(rows,mode) {
  const seen=new Map();
  return rows.map(row=>{
    const {role,text,id}=row;
    if(role!=='toolResult') return row;
    const name=text.match(/^([\w-]+) returned: /)?.[1];
    if(!name) return row;
    if(/^todo_(read|write|update)$/.test(name)) return {...row,text:`${name}: progress recorded`};
    if(text.length<4000) return row;
    if(seen.has(text)) return {...row,text:`${name}: duplicate of ${seen.get(text)}`};
    seen.set(text,id);
    const evidence=mode==='research' ? /https?:\/\/|\b(?:source|estimate|uncertain|conflict|revised)\b|\d[.,]\d|\d\s*(?:%|USD|EUR|kg|mg|km)|\d{4}-\d{2}/i :
      /\b(?:error|exception|assertion|failed|fail|warning|expected|actual|test|function|class|export|import|traceback|decision|revert)\b|^\s*(?:at |[+-]{2,}|@@)/i;
    const middle=text.slice(1200,-800).split('\n').filter(line=>evidence.test(line));
    // Experimental previews, not guaranteed lossless. Report losses on buried facts.
    return {...row,text:[text.slice(0,1200),'[excerpt]',middle.join('\n').slice(0,1800),'[excerpt]',text.slice(-800)].join('\n')};
  });
}
