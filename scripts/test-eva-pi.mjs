// Offline regression checks. Never open the user's sessions or call a provider.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setImmediate as tick } from 'node:timers/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const modules = process.env.PI_NODE_MODULES ?? join(homedir(), '.pi/agent/install/releases/1.12.0/node_modules');
const dir = mkdtempSync(join(tmpdir(), 'eva-pi-test-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
process.env.PI_CODING_AGENT_DIR = join(dir, 'agent');
const agent = fileURLToPath(new URL('../dotfiles/common/.pi/agent/', import.meta.url));
cpSync(agent, process.env.PI_CODING_AGENT_DIR, { recursive: true });
symlinkSync(modules, join(dir, 'node_modules'), 'dir');
const { createJiti } = await import(pathToFileURL(join(modules, 'jiti/lib/jiti.mjs')));
const jiti = createJiti(join(dir, 'test.mjs'), { fsCache: false, tryNative: false });
const load = name => jiti.import(`./agent/extensions/${name}.ts`);
const policy = await load('eva-shared/policy');
assert.equal(policy.inferMode('Translate chapter 4 from Spanish into English', 'coding'), 'standard');
assert.equal(policy.inferMode('Fix the Python parser and add unit tests', 'standard'), 'coding');
assert.equal(policy.inferMode('Research prices and compare sources using Python', 'coding'), 'research');
assert.equal(policy.inferMode('yes, continue', 'research'), 'research');
assert.equal(policy.inferMode('Add password reset', 'standard'), 'coding');
assert.equal(policy.explicitDelegation('do not use subagents'), false);
assert.equal(policy.explicitDelegation('use three subagents in parallel'), true);
assert.equal(policy.explicitDelegation('How can I use three subagents in parallel?'), false);
async function waitFor(predicate) {
  const until = Date.now() + 2000;
  while (!predicate()) {
    assert.ok(Date.now() < until, 'Timed out waiting for fixture');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}
console.log('PASS mode selection');

const { coverage, assemble, validateNotes, nextBatch } = await load('eva-shared/memory');
const { createWorkers, validatePlan } = await load('eva-shared/workers');
const { choose } = await load('eva-shared/decision');
const { default: intelligence } = await load('eva-intelligence');
const usage = { input: 20, output: 4 };
const fake = text => ({ role: 'assistant', content: [{ type: 'text', text }], stopReason: 'stop', usage, timestamp: Date.now() });
const user = (id, text) => ({ id, type: 'message', message: { role: 'user', content: text, timestamp: Date.now() } });
const config = { ...policy.initial(), mode: 'coding', choice: 'coding' };
const prefs = { type: 'custom', id: 'cfg', customType: policy.settingsKey, data: config };
const batch = (...ids) => ({ type: 'custom', id: `notes${ids[0]}`, customType: 'eva.observations.v1', data: { mode: 'coding', ids, notes: [{ kind: 'constraint', text: `protect ${ids[0]}`, sources: ids }] } });
const raw = n => user(`u${n}`, 'abc '.repeat(400));
const limits = { batch: 330, tail: 380, compact: 7000, pool: 1800 };
const entries = [prefs, raw(1), raw(2), raw(3), batch('u1'), batch('u2')];
const one = assemble(coverage(entries,'coding'), limits);
assert.equal(one.firstKeptEntryId, 'u3');
assert.deepEqual(assemble(coverage(entries, 'coding'), limits), one);
const twice = [...entries, { type: 'compaction', id: 'cut', ...one }, raw(4), batch('u3')];
const two = assemble(coverage(twice,'coding'), limits);
assert.equal(two.firstKeptEntryId, 'u4');
assert.equal(two.summary.split('protect u1').length, 2);
assert.equal(assemble(coverage(entries.filter(e=>e.id!=='notesu1'),'coding'), limits), undefined);
assert.equal(assemble(coverage([...entries,{type:'context_edit',targetId:'u1'}],'coding'), limits), undefined);
assert.equal(assemble(coverage([user('old','chapter'),...entries],'coding'), limits), undefined);
assert.equal(validateNotes([{kind:'fact',text:'unlinked',sources:['x']}],['u1']),false);
const pair = [prefs, { id:'tc', type:'message', message:{ ...fake('x'.repeat(1900)), content:[{type:'toolCall', id:'c', name:'read',arguments:{path:'x'.repeat(1900)}}] } }, { type:'message',id:'tr',message:{role:'toolResult',toolName:'read',toolCallId:'c',isError:false,content:[{type:'text',text:'OK'}]} }, raw(5)];
assert.deepEqual(nextBatch(coverage(pair,'coding'), limits).map(s=>s.id),['tc','tr']);
assert.equal(assemble(coverage([...pair,batch('tc')],'coding'),limits),undefined);
assert.ok(coverage([prefs,user('x','api_key: secretfixturevalue')],'coding').gap);
console.log('PASS coverage, privacy, raw tail, repeated checkpoints and intact tool pairs');

function fixture(entries = []) {
  const events = {}, commands = {}, tools = {}, calls = [], progress = [], notices = [];
  let active = ['read','write','edit','bash','codex_web'];
  const pi = {
    on: (name, fn) => (events[name] ??= []).push(fn),
    getAllTools: () => [...active, ...Object.keys(tools)].map(name=>({name})),
    getActiveTools: () => active, setActiveTools: names => { active = names; },
    registerTool: t => { tools[t.name] = t; }, registerCommand: (name,c) => { commands[name] = c.handler; },
    appendEntry: (customType,data) => entries.push({ id:`e${entries.length}`, type:'custom',customType,data }),
    appendUsage: record => entries.push({id:`e${entries.length}`,type:'usage',...record}),
    events: { emit: (topic, data) => progress.push([topic,data]) },
  };
  const model = { provider:'openai-codex', id:'gpt-6.3-astra', reasoning:true, contextWindow:272000 };
  const ctx = {
    mode:'print', model, thinkingLevel:'low', cwd:dir, isIdle:()=>true, isProjectTrusted:()=>false, hasPendingMessages:()=>false,
    getContextUsage:()=>({tokens:0,contextWindow:272000}), ui:{ notify:msg=>notices.push(msg) },
    sessionManager:{getBranch:()=>entries.slice(),getSessionId:()=> 'isolated'},
    modelRegistry:{ find:(provider,id)=>({...model,provider,id}), hasConfiguredAuth:()=>true,
      streamSimple(model,input,options){
        calls.push({model,input,options});
        return { async *[Symbol.asyncIterator](){ yield {type:'text_delta'}; }, result:async()=>ctx.respond(input,options) };
      } },
    respond: () => fake('verified fixture'),
  };
  async function emit(type, payload={}) {
    let answer;
    for (const fn of events[type] ?? []) answer = (await fn({type,...payload},ctx)) ?? answer;
    return answer;
  }
  return {pi,ctx,commands,events,tools,calls,notices,emit,progress};
}
const inputs = [prefs,...[1,2,3,4,5,6].map(i=>user('u'+i,'word '.repeat(18000)))];
const f = fixture(inputs); intelligence(f.pi); await f.emit('session_start');
f.ctx.getContextUsage = () => ({tokens:205000,contextWindow:272000});
f.ctx.respond = input => fake(JSON.stringify(JSON.parse(input.messages[0].content).map(m => ({kind:'constraint',text:'preserve '+m.id,sources:[m.id]}))));
await f.emit('agent_settled',{aborted:false});await tick();
assert.equal(f.calls.length,6);assert.equal(f.calls[0].model.id,'gpt-6.2-sol');assert.equal(f.calls[0].options.reasoning,'medium');
const ev = {branchEntries:inputs,preparation:{tokensBefore:205000},reason:'threshold',signal:new AbortController().signal};
const checkpoint = await f.emit('session_before_compact',ev);assert.equal(checkpoint.compaction.firstKeptEntryId,'u5');
await f.emit('session_compact',{fromExtension:true});
const auto = await f.emit('agent_before_settle',{entries:[],outcome:'completed'});
assert.equal(auto.entries[0].summary,checkpoint.compaction.summary);
assert.equal(await f.emit('session_before_compact',{...ev,customInstructions:'Preserve chapter outline'}),undefined);
assert.equal(await f.emit('session_before_compact',{...ev,reason:'overflow'}),undefined);
const recall = await f.tools.eva_recall.execute('id',{id:'u3',offset:100},undefined,null,f.ctx);
assert.match(recall.content[0].text,/u3 user offset 100/);
const race = fixture([prefs,inputs[1]]); intelligence(race.pi); await race.emit('session_start');
race.ctx.getContextUsage=f.ctx.getContextUsage; let release;
race.ctx.respond=()=>new Promise(resolve=>{ release=resolve; });
await race.emit('turn_start');await tick();await race.emit('session_tree');
release(fake('[{"kind":"fact","sources":["u1"],"text":"ignored"}]'));await tick();assert.equal(race.ctx.sessionManager.getBranch().length,2);
const std=fixture([user('a','Manuscript')]);intelligence(std.pi);await std.emit('session_start');std.ctx.getContextUsage=f.ctx.getContextUsage;
await std.emit('agent_settled',{aborted:false});assert.equal(std.calls.length,0);
assert.equal(await std.emit('session_before_compact',ev),undefined);
console.log('PASS observer catch-up, deterministic auto/manual hooks, native fallback, stale jobs and recall');

assert.throws(()=>validatePlan([{id:'a',after:['b']},{id:'b',after:['a']}]),/cycle/);
assert.throws(()=>validatePlan([{id:'a',role:'scout'},{id:'b',role:'researcher',after:['a']}]),/public search/);
const w=fixture();const settings=policy.initial(); const workers=createWorkers(w.pi,()=>settings,()=>{});
const invoke=args=>w.tools.eva_workers.execute('call',args,undefined,null,w.ctx);
const jobs=[{id:'one',role:'scout',task:'Find the config'},{id:'two',role:'analyst',task:'Read the guide'},{id:'three',role:'reviewer',task:'Check result',after:['one']}];
workers.begin(false,false);await invoke({tasks:jobs});assert.equal(w.calls.length,0);
workers.begin(true,false);let done;
w.ctx.respond = data => data.messages[0].content==='Read the guide' ? new Promise(r=>{done=r}) : fake('found paths');
const running=invoke({tasks:jobs});
await waitFor(()=>w.calls.length===3 && done);done(fake('complete'));
const results=await running;assert.match(results.content[0].text,/three \[ready\]/);
assert.equal(w.calls[2].model.id,'gpt-6.3-astra');assert.equal(w.calls[2].options.reasoning,'medium');
assert.equal(w.ctx.thinkingLevel,'low');assert.ok(w.calls.every(c=>c.input.tools.every(t=>['read','grep','find','ls'].includes(t.name))));
assert.equal((await invoke({accept:['one']})).details.rows[0].stage,'accepted');
workers.begin(true,false); let cancel;
w.ctx.respond=(_,opts)=>new Promise(resolve=>{cancel=opts.signal;opts.signal.addEventListener('abort',()=>resolve(fake('late')),{once:true});});
const pending=invoke({tasks:[jobs[0]]});await waitFor(()=>cancel);await w.commands.subagents('off',w.ctx);
assert.ok(cancel.aborted);assert.doesNotMatch((await pending).content[0].text,/late/);
assert.match((await invoke({tasks:jobs})).content[0].text,/disabled/);
console.log('PASS no implicit approval, independent dependency release, model floor, acceptance and cancellation');

let widget;
const uiCtx={mode:'tui',ui:{custom:fn=>new Promise(resolve=>{widget=fn({terminal:{rows:28},requestRender(){}},{fg:(_,s)=>s},{},resolve);})}};
const answer=choose(uiCtx,'Pick two',['A','B'],true);widget.render(32);widget.handleInput(' ');widget.handleInput('\x1b[B');widget.handleInput(' ');widget.handleInput('\r');assert.deepEqual(await answer,['A','B']);
const esc=choose(uiCtx,'Proceed?',['Accept']);widget.handleInput('\x1b');assert.equal(await esc,undefined);
const other=choose(uiCtx,'Which?',['A']);widget.render(32);widget.handleInput('2');widget.handleInput('B');widget.handleInput('\r');assert.deepEqual(await other,['B']);
const mouse=choose(uiCtx,'Which?',['A','B']);widget.render(32);widget.handleMouse({type:'click',button:'left',y:2});assert.deepEqual(await mouse,['B']);
console.log('PASS decision picker multi-select, custom answer, mouse and cancellation');

// Real Pi CLI + a fake, offline provider. Exercise transcript restoration, not just hook mocks.
const provider=join(dir,'agent/extensions/test-provider.ts');
writeFileSync(provider,`import { fauxProvider, fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import {appendFileSync} from 'node:fs';
export default function(pi) {
 const f=fauxProvider({provider:'eva-testing',models:[{id:'sample',reasoning:true,contextWindow:272000}]});
 f.setResponses(Array.from({length:6},()=>ctx=>{
   appendFileSync('calls',JSON.stringify(ctx)+'\\n');
   const last = ctx.messages.at(-1);
   const child = ctx.messages.some(m=>m.role==='system'&&m.content?.includes('one-request'));
   if(child) return last.role==='user' ? fauxAssistantMessage([fauxToolCall('read',{path:'sample.txt'})],{stopReason:'toolUse'}) : fauxAssistantMessage('worker read: '+last.content[0].text);
   if(last.role==='user' && last.content[0].text.includes('Use subagents')) return fauxAssistantMessage([fauxToolCall('eva_workers',{tasks:[{id:'one',role:'implementer',task:'read sample.txt then propose a change'}]})],{stopReason:'toolUse'});
   return fauxAssistantMessage('fixture finished');
 }));
 pi.registerProvider(f.provider);
 pi.on('agent_start',()=>appendFileSync('tools',JSON.stringify(pi.getActiveTools())+'\\n'));
}`);
const cli = join(modules,'@earendil-works/pi-coding-agent/dist/cli.js');
for(const [i,prompt] of ['Add password reset','/review','Translate chapter 4 to Spanish','Research hotels in Rome'].entries()) {
 const out=execFileSync(process.execPath,[cli,'--offline','--agent-dir',join(dir,'agent'),'--model','eva-testing/sample',...(i?['-c']:[]),'-p',prompt],{cwd:dir,encoding:'utf8',timeout:15000});
 assert.match(out,/fixture finished/);
}
const calls=readFileSync(join(dir,'calls'),'utf8').trim().split('\n');
const tools=readFileSync(join(dir,'tools'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
assert.match(calls[0],/# Test-driven development/);assert.match(calls[0],/# Focused review/);
assert.ok(tools[1].includes('eva_diff')); assert.ok(!tools[1].some(t=>['bash','write','edit','codex_web','eva_workers'].includes(t)));
assert.doesNotMatch(calls[2],/# Coding|# Test-driven|# Focused review|eva_workers|codex_web/);
assert.ok(tools[2].includes('edit'));assert.ok(tools[3].includes('codex_web'));assert.match(calls[3],/# Research/);
console.log('PASS isolated Pi CLI: Coding → read-only Review → Standard → Research across resume');
writeFileSync(join(dir,'sample.txt'),'isolated content');
execFileSync(process.execPath,[cli,'--offline','--agent-dir',join(dir,'agent'),'--model','eva-testing/sample','-p','Use subagents to implement an example'],{cwd:dir,timeout:15000});
const nested=JSON.parse(readFileSync(join(dir,'calls'),'utf8').trim().split('\n').at(-1));
assert.match(nested.messages.at(-1).content[0].text,/one \[ready\] worker read: isolated content/);
console.log('PASS real Pi nested worker loop with a local fixture and fake provider');
