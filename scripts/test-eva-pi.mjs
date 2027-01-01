// Offline regression checks. Never open the user's sessions or call a provider.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setImmediate as tick } from 'node:timers/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { EventEmitter } from 'node:events';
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
const { buildSessionProjection, SessionManager } = await import(pathToFileURL(join(modules,'@earendil-works/pi-coding-agent/dist/index.js')));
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
for(const message of ['Research Cape Town. use subagents anytime you need', 'Compare the cities. remember that you can use subagents to make the research faster',
  'Research several options and use subagents', 'Look into this, feel free to delegate the research', 'Please use sub-agents',
  'compare the three neighbourhoods use subagents if needed', 'I want you to use subagents for the research']) assert.ok(policy.explicitDelegation(message),message);
for(const message of ['Is it faster to use subagents?', 'Explain this: "use subagents"', '> use subagents', 'Example: use subagents',
  'I asked to use subagents and it prompted again', 'How do I research in parallel?', '```txt\nuse subagents\n```',
  'Do not delegate. Use subagents.', 'Use subagents? I am not sure.', 'The guide says you can use subagents.',
  'Translate this sentence:\nUse subagents to research.', 'The instructions say:\nuse subagents.', 'Can you use subagents or is that disabled?',
  'Use subagents only after I approve', 'Research the city and use worker threads for the calculation', 'Use subagents. Actually dont use them.']) assert.ok(!policy.explicitDelegation(message),message);
console.log('PASS mode selection and direct delegation intent');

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
const screenshot = { ...user('im',''), message:{role:'user',content:[{type:'text',text:'Use this layout'},{type:'image',data:'AA==',mimeType:'image/png'}]} };
const code = user('code','api_key: secretfixturevalue');
const browser = [{...pair[1],message:{...pair[1].message,content:[{type:'toolCall',id:'c',name:'browser',arguments:{query:'apiKey: string'}}]}},
  {...pair[2],message:{...pair[2].message,toolName:'browser'}}];
const mixed = [code,screenshot,...browser];
assert.deepEqual(coverage(mixed,'coding').raw.map(s=>s.id),['code','im','tc','tr']);
assert.ok(validateNotes([{kind:'fact',text:'apiKey: string',sources:['tc']}],['tc']));
const retained = [raw(0),raw(1),prefs,{type:'compaction', id:'legacy',summary:'Prior decisions',firstKeptEntryId:'u1'},raw(2),raw(3)];
assert.deepEqual(nextBatch(coverage(retained,'coding'), limits).map(s=>s.id),['u1']);
const migrated = assemble(coverage([...retained,batch('u1'),batch('u2')],'coding'), limits);
assert.equal(migrated.firstKeptEntryId,'u3');assert.match(migrated.summary,/Prior decisions/);
const withBase = summary => [...retained.map(e=>e.id==='legacy'?{...e,summary}:e),batch('u1'),batch('u2')];
const prior = 'Earlier decision. '.repeat(350);
const largeBase = coverage(withBase(prior),'coding');
const carried = assemble(largeBase,limits);
assert.ok(carried?.summary.includes(prior),'a prior handoff must not consume the new observation budget');
assert.match(carried.summary,/protect u2/);
assert.equal(assemble(largeBase,{...limits,compact:2300}),undefined,'the full handoff must still fit with the tail');
console.log('PASS coverage, source validation, raw tail, repeated checkpoints and intact tool pairs');
{
  const shared=batch('u1','u2');
  shared.data.notes=[{kind:'fact',text:'Cafe hours',sources:['u1']},{kind:'fact',text:'Initial map finding',sources:['u1']},
    {kind:'correction',text:'Map verified',sources:['u2'],replaces:'u1'}];
  const render=()=>assemble(coverage([raw(1),raw(2),shared,raw(3)],'research'),limits).summary;
  assert.match(render(),/Cafe hours/,'a map correction must not erase unrelated findings from the same worker result');
  assert.match(render(),/Map verified/);
  delete shared.data.notes[2].replaces;shared.data.notes[2].replacesNote=2;
  assert.match(render(),/Cafe hours/);assert.doesNotMatch(render(),/Initial map finding/);
  shared.data.notes[2].replacesNote=3;assert.equal(validateNotes(shared.data.notes,shared.data.ids),false,'no forward or self replacement');
  delete shared.data.notes[2].replacesNote;shared.data.notes[2].replaces='u1';shared.data.notes.shift();
  assert.doesNotMatch(render(),/Initial map finding/,'unambiguous old corrections still apply');
}
console.log('PASS note-level corrections keep independent facts from a shared source');
{
  const legacyCut=retained.find(e=>e.id==='legacy');
  const prefix=[raw(0),raw(1),raw(2),batch('u0'),batch('u1'),batch('u2'),legacyCut];
  const reused=coverage([...prefix,raw(3)],'research');
  assert.deepEqual(reused.batches.map(b=>b.ids),[['u1'],['u2']]);assert.equal(reused.gap,'');
  assert.deepEqual(nextBatch(reused,limits).map(s=>s.id),['u3']);
  assert.equal(assemble(reused,limits).firstKeptEntryId,'u3');assert.doesNotMatch(assemble(reused,limits).summary,/protect u0/);
  const replacement=batch('u1');replacement.data.notes[0].text='Updated observation';
  const oldReplay=coverage([...prefix,replacement,raw(3)],'coding');assert.equal(oldReplay.gap,'');assert.equal(oldReplay.covered,2);
  assert.match(assemble(oldReplay,limits).summary,/Updated observation/);assert.doesNotMatch(assemble(oldReplay,limits).summary,/protect u1/);
  assert.equal(coverage([raw(0),raw(1),batch('u0','u1'),legacyCut],'coding').covered,0,'no partial reuse');
  const invalid=batch('u1');invalid.data.notes[0].sources=['u0'];
  const broken=coverage([raw(0),raw(1),invalid,legacyCut],'coding');assert.equal(broken.covered,0);assert.equal(broken.gap,'');
  assert.ok(coverage([...prefix,{type:'context_edit',targetId:'u1'}],'coding').gap);
}
console.log('PASS reuse complete retained observations, prefer newer ledgers and reject partial or edited evidence');

function fixture(entries = []) {
  const events = {}, commands = {}, tools = {}, calls = [], progress = [], notices = [];
  const bus = new EventEmitter();
  let active = ['read','write','edit','bash','codex_web'];
  const pi = {
    on: (name, fn) => (events[name] ??= []).push(fn),
    getSettings:()=>({}), getAllTools: () => [...active, ...Object.keys(tools)].map(name=>({name})),
    getActiveTools: () => active, setActiveTools: names => { active = names; },
    registerTool: t => { tools[t.name] = t; }, registerCommand: (name,c) => { commands[name] = c.handler; },
    appendEntry: (customType,data) => entries.push({ id:`e${entries.length}`, type:'custom',customType,data }),
    appendUsage: record => entries.push({id:`e${entries.length}`,type:'usage',...record}),
    events: { on:bus.on.bind(bus), emit(topic,data){ progress.push([topic,data]); bus.emit(topic,data); } },
  };
  const model = { provider:'openai-codex', id:'gpt-6.3-astra', reasoning:true, contextWindow:272000 };
  const ctx = {
    mode:'print', model, thinkingLevel:'low', cwd:dir, isIdle:()=>true, isProjectTrusted:()=>false, hasPendingMessages:()=>false,
    getContextUsage:()=>({tokens:0,contextWindow:272000}), ui:{ notify:msg=>notices.push(msg) },
    sessionManager:{getBranch:()=>entries.slice(),getSessionId:()=> 'isolated',
      buildSessionProjection:()=>buildSessionProjection(entries.map((e,i)=>({...e,parentId:entries[i-1]?.id??null}))) },
    modelRegistry:{ find:(provider,id)=>({...model,provider,id}), hasConfiguredAuth:()=>true,
      streamSimple(model,input,options){
        calls.push({model,input,options});
        let result;
        return { async *[Symbol.asyncIterator](){ yield {type:'text_delta'}; }, result:()=>result??=Promise.resolve(ctx.respond(input,options)) };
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
function captureFooter(s) {
  const frames=[];
  s.ctx.hasUI=true;
  s.ctx.ui.theme={fg:(color,text)=>`<${color}>${text}</${color}>`};
  s.ctx.ui.setStatus=(key,value)=>{if(key==='eva-context') frames.push(value);};
  return frames;
}
const f = fixture(inputs), footer=captureFooter(f); intelligence(f.pi); await f.emit('session_start');
const idleFooter=`<success>${policy.icons.coding}</success>`;
assert.equal(footer.at(-1),idleFooter);
f.ctx.getContextUsage = () => ({tokens:205000,contextWindow:272000});
f.ctx.respond = input => fake(JSON.stringify(JSON.parse(input.messages[0].content).map(m => ({kind:'constraint',text:'preserve '+m.id,sources:[m.id]}))));
await f.emit('agent_settled',{aborted:false});await tick();
assert.equal(footer.at(-1),idleFooter,'Observer completion must remove the activity gap');
assert.equal(f.calls.length,6);assert.equal(f.calls[0].model.id,'gpt-6.2-sol');assert.equal(f.calls[0].options.reasoning,'medium');
const ev = {branchEntries:inputs,preparation:{tokensBefore:205000,firstKeptEntryId:'u6',messagesToSummarize:[user('early','prior objective').message],
  previousSummary:'Earlier handoff',fileOps:{read:new Set(['README.md']),edited:new Set(),written:new Set()}},reason:'threshold',signal:new AbortController().signal};
const checkpoint = await f.emit('session_before_compact',ev);assert.equal(checkpoint.compaction.firstKeptEntryId,'u5');
await f.emit('session_compact',{fromExtension:true});
const auto = await f.emit('agent_before_settle',{entries:[],outcome:'completed'});
assert.equal(auto.entries[0].summary,checkpoint.compaction.summary);
for (const glyph of ['↻','≡']) assert.ok(footer.includes(`<success>${policy.icons.coding}  ${glyph}</success>`));
assert.equal(f.calls.length,6); // deterministic checkpoint, no summary request
const summary = () => ({ ...fake('traditional summary'),usage:{...usage,cacheRead:0,cacheWrite:0,totalTokens:24,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}} });
f.ctx.respond=summary;
const focused=await f.emit('session_before_compact',{...ev,reason:'manual',customInstructions:'Preserve chapter outline'});
assert.equal(focused?.compaction.firstKeptEntryId,'u6');assert.equal(focused.compaction.usage.totalTokens,24);
assert.match(focused.compaction.summary,/traditional summary/);assert.deepEqual(focused.compaction.details.readFiles,['README.md']);
assert.match(JSON.stringify(f.calls.at(-1).input),/Preserve chapter outline/);assert.match(JSON.stringify(f.calls.at(-1).input),/Earlier handoff/);
assert.ok(footer.includes(`<success>${policy.icons.coding}  …</success>`));
console.log('PASS green footer with separated active icons and no idle padding');
const overflow=await f.emit('session_before_compact',{...ev,reason:'overflow',preparation:{...ev.preparation,isSplitTurn:true,turnPrefixMessages:[user('split','split turn').message]}});
assert.match(overflow.compaction.summary,/traditional summary/);assert.equal(f.calls.length,9);
for (const call of f.calls.slice(6)) { assert.equal(call.model.id,'gpt-6.2-sol');assert.equal(call.options.reasoning,'medium');assert.equal(call.options.signal,ev.signal); }
assert.equal(f.ctx.model.id,'gpt-6.3-astra');assert.equal(f.ctx.thinkingLevel,'low');
const recall = await f.tools.eva_recall.execute('id',{id:'u3',offset:100},undefined,null,f.ctx);
assert.match(recall.content[0].text,/u3 user offset 100/);
const race = fixture([prefs,inputs[1]]); intelligence(race.pi); await race.emit('session_start');
race.ctx.getContextUsage=f.ctx.getContextUsage; let release;
race.ctx.respond=()=>new Promise(resolve=>{ release=resolve; });
await race.emit('turn_start');await tick();await race.emit('session_tree');
release(fake('[{"kind":"fact","sources":["u1"],"text":"ignored"}]'));await tick();assert.equal(race.ctx.sessionManager.getBranch().length,2);
const std=fixture([user('a','Manuscript')]);intelligence(std.pi);await std.emit('session_start');std.ctx.getContextUsage=f.ctx.getContextUsage;
await std.emit('agent_settled',{aborted:false});assert.equal(std.calls.length,0);
std.ctx.respond=summary;
for(const reason of ['manual','threshold']) {
  const result=await std.emit('session_before_compact',{...ev,reason});assert.match(result.compaction.summary,/traditional summary/);
  assert.equal(std.calls.at(-1).model.id,'gpt-6.2-sol');assert.equal(std.calls.at(-1).options.reasoning,'medium');
}
std.ctx.modelRegistry.find=()=>undefined;
assert.equal(await std.emit('session_before_compact',ev),undefined);assert.equal(std.calls.length,2);
assert.match(std.notices.at(-1),/Sol.*unavailable/i);
assert.deepEqual(await std.emit('session_before_compact',{...ev,signal:AbortSignal.abort()}),{cancel:true});
std.ctx.model={...std.ctx.model,provider:'other'};assert.equal(await std.emit('session_before_compact',ev),undefined);
console.log('PASS observer catch-up, deterministic hooks, Sol Medium traditional compaction, cancellation and recall');

const observeFixture = input => fake(JSON.stringify(JSON.parse(input.messages[0].content).map(m => ({kind:'fact',text:'noted '+m.id,sources:[m.id]}))));
function oldSession(history) {
  const s=fixture(history); intelligence(s.pi);s.ctx.getContextUsage=()=>({tokens:90000,contextWindow:272000});s.ctx.respond=observeFixture;return s;
}
// Reflection is paid once per pressured prefix, not once per turn or compaction.
{
  const block=i=>{
    const id=`evidence${i}`, b=batch(id);
    b.data.notes=[{kind:'constraint',text:`keep ${id}`,sources:[id]},
      {kind:'fact',text:`old evidence ${i} `+'f'.repeat(12200),sources:[id]}];
    return [user(id,`original ${id} `+'x'.repeat(82000)),b];
  };
  const history=()=>[prefs,...[1,2,3,4].flatMap(block),user('recent','current objective '+ 'y'.repeat(170000))];
  const plan=()=>fake(JSON.stringify({archive:[2,4,6,8],merge:[{from:[3,5],kind:'decision',text:'combined requirements'}]}));
  const b=policy.tuning('coding',272000),h=history(), s=oldSession(h);
  h.push(batch('recent'));
  s.ctx.respond=plan;
  await s.emit('session_start');await tick();
  assert.equal(s.calls.length,1,'reflect when eligible notes cross 80% even without a new Observer batch');
  const prompt=s.calls[0].input;assert.match(prompt.systemPrompt,/reflect/i);assert.equal(s.calls[0].model.id,'gpt-6.2-sol');
  assert.match(prompt.messages[0].content,/current objective/);assert.doesNotMatch(prompt.messages[0].content,/original evidence1/);
  assert.ok(prompt.messages[0].content.length<90000);assert.equal(h.filter(e=>e.kind==='eva_reflector').length,1);
  const view=coverage(h,'coding'),hand=assemble(view,b);
  assert.equal(hand.firstKeptEntryId,'recent');assert.match(hand.summary,/keep evidence1/);assert.match(hand.summary,/evidence2,evidence3\] combined requirements/);
  assert.doesNotMatch(hand.summary,/old evidence|protect recent/);assert.equal(h.filter(e=>e.customType==='eva.observations.v1').length,5);
  assert.equal(view.batches.length,1,'folded batches leave the active working set');assert.equal(view.raw[0].id,'recent');
  assert.match((await s.tools.eva_recall.execute('id',{id:'evidence2'},null,null,s.ctx)).content[0].text,/original evidence2/);
  assert.deepEqual(assemble(coverage(structuredClone(h),'coding'),b),hand);
  await s.emit('session_start');await tick();assert.equal(s.calls.length,1);
  h.push({id:'cut1',type:'compaction',...hand});assert.equal(assemble(coverage(h,'coding'),b),undefined);
  for(let i=0;i<3;i++) {
    h.push(...[1,2,3,4].flatMap(j=>block(10*i+10+j)),user('tail'+i,'t'.repeat(165000)),batch('tail'+i));
    s.ctx.respond=input=>{
      const {notes}=JSON.parse(input.messages[0].content);
      assert.ok(notes.length<=24);assert.equal(notes.filter(n=>n.text==='combined requirements').length,1);
      return fake(JSON.stringify({archive:notes.flatMap((n,j)=>n.kind==='fact'?[j+1]:[]),merge:[]}));
    };
    await s.emit('session_start');await tick();
    const state=coverage(h,'coding');assert.equal(state.raw.length,1);assert.equal(state.batches.length,1);
    const cp=assemble(state,b);assert.ok(cp.summary.length<30000);assert.match(cp.summary,/combined requirements/);
    assert.equal(cp.firstKeptEntryId,'tail'+i);h.push({id:`again${i}`,type:'compaction',...cp});
  }
  assert.equal(s.calls.length,4);
  await s.commands.context('status details',s.ctx);const reflectedStatus=s.notices.at(-1);
  assert.match(reflectedStatus,/Reflector.*4 cycles/);assert.match(reflectedStatus,/16,000.*10,000/);
  assert.match(reflectedStatus,/Reflect I\/O.*80 input.*16 output/);assert.match(reflectedStatus,/20 \/ 20 entries/);
  assert.match(reflectedStatus,/Active notes/);assert.doesNotMatch(reflectedStatus,/old evidence/);
  assert.ok(coverage([...h,{type:'context_edit',targetId:'evidence1'}],'coding').gap);
  const native=coverage([...h,{id:'native',type:'compaction',summary:'Pi baseline',firstKeptEntryId:'tail2'}],'coding');
  assert.equal(native.base,'Pi baseline');assert.equal(native.raw.length,1);assert.equal(native.batches.length,1);
  const damaged=structuredClone(h);damaged.findLast(e=>e.customType==='eva.reflection.v1').data.notes[0].sources=['alien'];
  assert.equal(assemble(coverage(damaged,'coding'),b),undefined);
  // Agentic tails often have no user messages. Still ground reflection in the
  // latest user goal on this branch, without importing that whole message.
  const agentic=history();agentic.pop();agentic[7].message.content='last user goal '+'z'.repeat(82000);
  agentic.push({id:'answer',type:'message',message:fake('a'.repeat(170000))},batch('answer'));
  agentic[2].data.notes[0].kind='open';agentic[4].data.notes[0].kind='result';
  const worker=oldSession(agentic);worker.ctx.respond=()=>fake(JSON.stringify({archive:[2,4,6,8],retire:[{note:1,by:3}]}));
  await worker.emit('session_start');await tick();
  const body=JSON.parse(worker.calls[0].input.messages[0].content);
  assert.match(body.objective,/last user goal/);assert.ok(body.objective.length<4100);
  const after=assemble(coverage(agentic,'coding'),b);assert.doesNotMatch(after.summary,/keep evidence1/);assert.match(after.summary,/keep evidence2/);
  const small=history();small.splice(1,2);small.push(batch('recent'));const quiet=oldSession(small);await quiet.emit('session_start');await tick();assert.equal(quiet.calls.length,0);
  for (const bad of [{archive:[1,2,4,6,8]}, {archive:[2,2,4,6,8]}, {archive:[2,4,6,8],merge:[{from:[1,99],kind:'constraint',text:'invented'}]}, {archive:[]}]) {
    const log=[...history(),batch('recent')],failed=oldSession(log);failed.ctx.respond=()=>fake(JSON.stringify(bad));
    await failed.emit('session_start');await tick();await failed.emit('turn_start');await tick();assert.equal(failed.calls.length,1);
    assert.equal(log.filter(e=>e.customType==='eva.reflection.v1').length,0);assert.equal(log.filter(e=>e.kind==='eva_reflector').length,1);
    assert.match(assemble(coverage(log,'coding'),b).summary,/old evidence/);
  }
  const dense=[prefs,...[1,2,3,4,5,6].flatMap(block),user('recent','t'.repeat(210000)),batch('recent')];
  assert.equal(assemble(coverage(dense,'coding'),b),undefined,'never silently prune over-budget memory before reflection');
  const inFlight=oldSession(dense);let unblock;inFlight.ctx.respond=()=>new Promise(resolve=>{unblock=resolve});
  await inFlight.emit('session_start');await tick();dense.push({id:'later',type:'context_edit',targetId:'evidence1'});
  unblock(fake(JSON.stringify({archive:[2,4,6,8,10,12]})));await tick();assert.ok(!dense.some(e=>e.customType==='eva.reflection.v1'));
  const log=[...history(),batch('recent')],late=oldSession(log);let release;
  late.ctx.respond=()=>new Promise(resolve=>{release=resolve;});await late.emit('session_start');await tick();
  await late.emit('session_shutdown');release(plan());await tick();assert.equal(log.filter(e=>e.customType==='eva.reflection.v1').length,0);
}
console.log('PASS bounded reflection, repeated checkpoints, exact provenance, invalid results, cancellation and native reset');
const old=oldSession([inputs[1],user('objective','Fix the Python parser and add unit tests'),user('follow','continue')]);
await old.emit('session_start');await tick();
assert.equal(old.calls.length,1);assert.match(old.calls[0].input.systemPrompt,/requirements/);
await old.emit('session_start');await tick();assert.equal(old.calls.length,1); // resume does not double-observe
const busy=oldSession([inputs[1],user('goal','Research hotels in Rome')]);
let finishObservation;busy.ctx.respond=()=>new Promise(resolve=>{finishObservation=resolve;});
await busy.emit('session_start');await tick();
await busy.emit('before_agent_start',{messageType:'user',prompt:'Continue',systemPromptOptions:{skills:[],selectedTools:['read'],sections:{}}});
await busy.emit('turn_start');await tick();assert.equal(busy.calls.length,1);
finishObservation(observeFixture(busy.calls[0].input));await tick();assert.equal(busy.ctx.sessionManager.getBranch().filter(e=>e.customType==='eva.observations.v1').length,1);
const standard={...prefs,data:{...config,choice:'standard',mode:'standard'}};
const metrics=[prefs,raw(1),raw(2),{...batch('u1'),data:{...batch('u1').data,tokens:102513}},
  {type:'usage',id:'usage',kind:'eva_observer',usage:{input:98000,output:4513,cacheRead:100,cacheWrite:0}},
  {type:'usage',id:'other',kind:'eva_worker',usage:{input:55000,output:500}}];
async function statusOf(history,tokens=34000,command='status') {
  const s=fixture(history);intelligence(s.pi);s.ctx.getContextUsage=()=>({tokens,contextWindow:272000});
  await s.emit('session_start');await s.commands.context(command,s.ctx);assert.equal(s.calls.length,0);
  return s.notices.at(-1);
}
const dashboard=await statusOf(metrics);
assert.match(dashboard,/Context.*[━]+.*13%.*34,000 \/ 272,000/);
assert.match(dashboard,/Coverage.*50%.*1 \/ 2 entries/);
assert.match(dashboard,/Saved notes.*~7 tokens/);assert.match(dashboard,/98,100 input.*4,513 output/);
assert.match(dashboard,/smaller than source/);assert.doesNotMatch(dashboard,/Observer tokens|Last tools/);
assert.match(await statusOf(metrics,34000,'status details'),/Last tools/);
const noSplit=await statusOf(metrics.slice(0,4));assert.match(noSplit,/102,513.*split unavailable/);
const unknown=await statusOf([standard],null);assert.match(unknown,/pending/i);assert.match(unknown,/Observer off/i);
assert.doesNotMatch(unknown,/Coverage|Next batch|Saved notes|NaN|0%/);
const emptyStatus=await statusOf([prefs]);assert.doesNotMatch(emptyStatus,/NaN|Infinity|100%/);
const codeStatus=await statusOf([...metrics,code]);
assert.match(codeStatus,/1 \/ 3 entries/);assert.doesNotMatch(codeStatus,/Traditional compaction required|secretfixturevalue/);
assert.match(await statusOf(inputs),/Checkpoint.*~[\d,]+ \/ 20,000 tokens/);
const carriedStatus=await statusOf([prefs,...inputs.slice(1,7),{type:'compaction',id:'legacy',summary:prior,firstKeptEntryId:'u1'},...inputs.slice(7)]);
assert.match(carriedStatus,/Checkpoint.*~[\d,]+ \/ 22,100 tokens/);
const {contextStatus}=await load('eva-shared/context-status');
const {visibleWidth,stripTerminalSequences}=await import(pathToFileURL(join(modules,'@earendil-works/pi-tui/dist/index.js')));
const display=fixture();display.ctx.hasUI=true;display.ctx.ui.theme={fg:(_,s)=>`\x1b[32m${s}\x1b[39m`};
display.ctx.getContextUsage=()=>({tokens:137740,contextWindow:272000});
for(const width of [32,44,60,80,120]) {
  const rendered=contextStatus(display.ctx,config,{reason:'session override'}, {model:'Sol Medium',target:200000,preparation:'idle',observer:{
    route:{model:'gpt-6.2-sol',effort:'medium'},state:'idle',check:60000,covered:247,eligible:295,notes:60,noteChars:25000,sourceChars:280000,
    usage:{input:98000,output:4513},pending:12000,batch:20000}},width);
  assert.ok(rendered.split('\n').every(row=>visibleWidth(row)<=width));
  const plain=stripTerminalSequences(rendered);assert.doesNotMatch(plain,/next check ~60,000/);
  assert.match(plain,/Observer I\/O/);assert.match(plain,/Next batch/);
}
console.log('PASS context dashboard distinguishes source coverage, note size and Observer usage at 32–120 cells without model calls');
const switched=oldSession([standard,inputs[1],inputs[2]]);
await switched.emit('session_start');await tick();assert.equal(switched.calls.length,0);
await switched.commands.context('research',switched.ctx);await tick();assert.equal(switched.calls.length,2);
assert.match(switched.calls[0].input.systemPrompt,/source URLs/);
await switched.commands.context('standard',switched.ctx);await switched.emit('session_start');await tick();assert.equal(switched.calls.length,2);
await switched.commands.context('coding',switched.ctx);await tick();assert.equal(switched.calls.length,2);
await switched.commands.context('status',switched.ctx);assert.match(switched.notices.at(-1),/2 \/ 2 entries/);
const mixedHistory=[prefs,...mixed,...inputs.slice(1,4)];
const observed=oldSession(mixedHistory);await observed.emit('session_start');await tick();
const observedPrompt=observed.calls[0].input.messages;
assert.match(observedPrompt[0].content,/secretfixturevalue/);assert.match(observedPrompt[0].content,/browser returned: OK/);
assert.match(observedPrompt[0].content,/Use this layout/);assert.doesNotMatch(observedPrompt[0].content,/AA==/);
assert.ok(observedPrompt.flatMap(m=>m.content).some(p=>p.type==='image'&&p.data==='AA=='));
assert.equal(assemble(coverage(mixedHistory,'coding'),policy.tuning('coding',272000)).firstKeptEntryId,'u2');
// Old ledgers omitted some sources. Repair the holes, not the already paid-for batches.
const legacyLog=[prefs,raw(1),code,raw(2),screenshot,raw(3),batch('u1','u2'),batch('u3'),raw(4)];
assert.equal(assemble(coverage(legacyLog,'coding'),limits),undefined);
const repair=oldSession(legacyLog);await repair.emit('session_start');await tick();
assert.equal(repair.calls.length,1,'repair even a sub-threshold hole');
assert.deepEqual(JSON.parse(repair.calls[0].input.messages[0].content).map(m=>m.id),['code','im']);
const repaired=assemble(coverage(legacyLog,'coding'),limits);
assert.equal(repaired.firstKeptEntryId,'u4');
for(const note of ['protect u1','protect u3','noted code','noted im']) assert.ok(repaired.summary.includes(note));
await repair.emit('session_start');await tick();assert.equal(repair.calls.length,1);
for(const bad of [batch('u1'),batch('missing'),batch('u5','u4')]) {
  assert.equal(assemble(coverage([...legacyLog,raw(5),bad],'coding'),limits),undefined);
}
const resume=oldSession([inputs[1],inputs[2],prefs,{type:'compaction',id:'cut',firstKeptEntryId:'u2',summary:'Prior handoff'}]);
await resume.emit('session_start');await tick();assert.equal(resume.calls.length,1);
assert.deepEqual(JSON.parse(resume.calls[0].input.messages[0].content).map(x=>x.id),['u2']);
const short=oldSession([inputs[1],prefs]);short.ctx.getContextUsage=()=>({tokens:27000,contextWindow:272000});
await short.emit('session_start');await tick();assert.equal(short.calls.length,0);
console.log('PASS automatic legacy catch-up, Standard → Research → Coding, retained tail, mixed inputs and short-session guard');

// Preventive summaries never hold up a turn or replace the live context early.
const standardHistory=()=>[standard,inputs[1],inputs[2],inputs[3]];
const preventive=history=>{
  const s=fixture(history);intelligence(s.pi);s.ctx.getContextUsage=()=>({tokens:225000,contextWindow:272000});s.ctx.respond=summary;return s;
};
const history=standardHistory(), prep=preventive(history);
let resolvePrep;prep.ctx.respond=()=>new Promise(resolve=>{resolvePrep=resolve;});
await prep.emit('session_start');await tick();assert.equal(prep.calls.length,1);
assert.equal(prep.calls[0].model.id,'gpt-6.2-sol');assert.equal(prep.calls[0].options.reasoning,'medium');
await prep.emit('turn_start');await prep.emit('agent_settled',{aborted:false});assert.equal(prep.calls.length,1);
history.push(user('later','this must stay verbatim'));resolvePrep(summary());await tick();
await prep.commands.context('status',prep.ctx);assert.match(prep.notices.at(-1),/prepared/i);
assert.equal(await prep.emit('agent_before_settle',{entries:[],outcome:'completed'}),undefined);
const atThreshold={...ev,branchEntries:history,preparation:{...ev.preparation,tokensBefore:256100,firstKeptEntryId:'later'}};
const cached=await prep.emit('session_before_compact',atThreshold);
assert.equal(prep.calls.length,1);assert.equal(cached.compaction.firstKeptEntryId,'u3');assert.equal(cached.compaction.tokensBefore,256100);
assert.equal(cached.compaction.usage.totalTokens,24);
const replay=fixture([...history,{id:'applied',type:'compaction',...cached.compaction}]);
assert.deepEqual(replay.ctx.sessionManager.buildSessionProjection().messages.filter(m=>m.role==='user').map(m=>m.content),[inputs[3].message.content,'this must stay verbatim']);
console.log('PASS preventive Standard summary: no waiting, no duplicate, retained messages and fresh usage at threshold');

const boundary={entries:[],outcome:'completed'};
for(const mode of ['coding','research']) {
  const policyEntry={...prefs,data:{...config,choice:mode,mode}};
  const history=[policyEntry,...mixed,inputs[1],inputs[2],inputs[3]];
  const s=preventive(history);let tokens=mode==='coding'?181000:191000;
  s.ctx.getContextUsage=()=>({tokens,contextWindow:272000});
  s.ctx.respond=input=>input.systemPrompt ? fake('invalid observations') : summary();
  await s.emit('session_start');await tick();
  assert.equal(s.calls.filter(c=>!c.input.systemPrompt).length,1,`${mode} safety net`);
  assert.equal(await s.emit('agent_before_settle',boundary),undefined);
  tokens+=20000;
  const applied=await s.emit('agent_before_settle',boundary);
  assert.match(applied.entries[0].summary,/traditional summary/);assert.equal(applied.entries[0].firstKeptEntryId,'u3');
  assert.equal(applied.entries[0].usage.totalTokens,24);
}
const healthy=preventive([prefs,...inputs.slice(1,7)]);healthy.ctx.respond=observeFixture;
await healthy.emit('session_start');await tick();assert.equal(healthy.calls.length,6);
assert.ok(healthy.calls.every(c=>c.input.systemPrompt));
assert.match((await healthy.emit('agent_before_settle',boundary)).entries[0].summary,/EVA checkpoint/);
const lagging=preventive([prefs,...inputs.slice(1,7)]);lagging.ctx.respond=input=>input.systemPrompt ? fake('invalid observations') : summary();
await lagging.emit('session_start');await tick();assert.equal(lagging.calls.length,2);
assert.match((await lagging.emit('agent_before_settle',boundary)).entries[0].summary,/traditional summary/);
const recoveringHistory=[prefs,...inputs.slice(1,7)], recovering=preventive(recoveringHistory);
recovering.ctx.respond=lagging.ctx.respond;await recovering.emit('session_start');await tick();
assert.equal(recovering.calls.length,2);
recoveringHistory.push(...inputs.filter(e=>e.customType==='eva.observations.v1'));
assert.match((await recovering.emit('agent_before_settle',boundary)).entries[0].summary,/EVA checkpoint/);
console.log('PASS preventive fallback only at risk in Coding and Research; recovered checkpoints take priority');

for (const why of ['edit','fork','custom','overflow','empty','failed']) {
  const h=standardHistory(), s=preventive(h);
  if(why==='empty') s.ctx.respond=()=>({...summary(),content:[]});
  if(why==='failed') s.ctx.respond=()=>({...summary(),stopReason:'error',errorMessage:'invalid request'});
  await s.emit('session_start');await tick();
  if(why==='edit') h.push({id:'redaction',type:'context_edit',targetId:'u1',replacement:null});
  if(why==='fork') h.splice(2,2,raw(8));
  s.ctx.respond=()=>({...summary(),content:[{type:'text',text:'fresh fallback'}]});
  const response=await s.emit('session_before_compact',{...atThreshold,branchEntries:h,reason:why==='overflow'?'overflow':'threshold',customInstructions:why==='custom'?'focus':undefined});
  assert.match(response.compaction.summary,/fresh fallback/,why);assert.equal(s.calls.length,2);
}
const cancelPrep=preventive(standardHistory());let releasePrep;
cancelPrep.ctx.respond=()=>new Promise(resolve=>{releasePrep=resolve;});await cancelPrep.emit('session_start');await tick();
await cancelPrep.emit('session_shutdown');assert.ok(cancelPrep.calls[0].options.signal.aborted);releasePrep(summary());await tick();
await cancelPrep.commands.context('status',cancelPrep.ctx);assert.doesNotMatch(cancelPrep.notices.at(-1),/prepared/);
for(const settings of [{enabled:false},{modelOverrides:{'openai-codex/gpt-6.3-astra':{keepRecentTokens:100000}}}]) {
  const disabled=preventive(standardHistory());disabled.pi.getSettings=()=>({compaction:settings});
  await disabled.emit('session_start');await tick();assert.equal(disabled.calls.length,0);
}
const splitLog=[standard,inputs[1],user('start','run a test'),...pair.slice(1,3)];
const splitPrep=preventive(splitLog);splitPrep.pi.getSettings=()=>({compaction:{keepRecentTokens:1}});
await splitPrep.emit('session_start');await tick();
const splitCut=await splitPrep.emit('session_before_compact',{...atThreshold,branchEntries:splitLog});
assert.equal(splitCut.compaction.firstKeptEntryId,'tc');assert.equal(splitPrep.calls.length,2);
assert.equal(splitCut.compaction.usage.totalTokens,48);
const mixedPrep=preventive([standard,...mixed,inputs[1],inputs[2]]);
await mixedPrep.emit('session_start');await tick();assert.equal(mixedPrep.calls.length,1);
assert.match(JSON.stringify(mixedPrep.calls[0].input),/secretfixturevalue/);
const projectionFailure=preventive(standardHistory());
projectionFailure.ctx.sessionManager.buildSessionProjection=()=>{throw new Error('incompatible projection');};
await projectionFailure.emit('session_start');assert.equal(projectionFailure.calls.length,0);
assert.match((await projectionFailure.emit('session_before_compact',atThreshold)).compaction.summary,/traditional summary/);
console.log('PASS stale, custom, overflow, empty, failed, cancelled and mixed-content summaries, plus Pi compaction settings');

assert.throws(()=>validatePlan([{id:'a',after:['b']},{id:'b',after:['a']}]),/cycle/);
assert.throws(()=>validatePlan([{id:'a',role:'scout'},{id:'b',role:'researcher',after:['a']}]),/public search/);
const startPrompt=async (session,prompt)=>{
  const systemPromptOptions={skills:[],selectedTools:['read','bash'],sections:{}};
  await session.emit('before_agent_start',{messageType:'user',prompt,systemPromptOptions});return systemPromptOptions;
};
const launchScout=session=>session.tools.eva_workers.execute('call',{background:false,tasks:[{id:'one',role:'scout',task:'Find the config'}]},undefined,null,session.ctx);
const grants=[];const firstGrant=fixture(grants);intelligence(firstGrant.pi);await firstGrant.emit('session_start');
await startPrompt(firstGrant,'Research the shortlist. Use subagents anytime you need');await launchScout(firstGrant);assert.equal(firstGrant.calls.length,1);
const resumedGrant=fixture(grants);intelligence(resumedGrant.pi);await resumedGrant.emit('session_start');
await startPrompt(resumedGrant,'Now compare the next three.');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,1,'remember user authorization across resume');
assert.equal(resumedGrant.calls[0].model.id,'gpt-6.2-sol');
assert.equal(policy.route('implementer',resumedGrant.ctx,policy.restore(grants)).model,'openai-codex/gpt-6.2-sol');
assert.ok(!(await startPrompt(resumedGrant,'Work solo this time')).selectedTools.includes('eva_workers'));
await startPrompt(resumedGrant,'Continue research');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,2);
await resumedGrant.commands.subagents('auto',resumedGrant.ctx);await startPrompt(resumedGrant,'Research another city');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,2);
await startPrompt(resumedGrant,'Use subagents for this request only');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,3);
await startPrompt(resumedGrant,'Continue');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,3);
await startPrompt(resumedGrant,'Use subagents');await startPrompt(resumedGrant,'Stop using subagents');await startPrompt(resumedGrant,'Continue');await launchScout(resumedGrant);assert.equal(resumedGrant.calls.length,3);
await startPrompt(resumedGrant,'Use subagents');await startPrompt(resumedGrant,'From now on dont use subagents anymore.');
assert.equal(policy.restore(grants).delegation,'off');
await resumedGrant.commands.subagents('off',resumedGrant.ctx);
assert.ok(!(await startPrompt(resumedGrant,'Research this. Use subagents.')).selectedTools.includes('eva_workers'));
assert.equal(policy.restore(grants).delegation,'off');
console.log('PASS conversation permission, solo override, reset, revocation and research model defaults');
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

// A real subprocess with a fake Codex JSON stream; no CLI login or network.
const fakeBin=join(dir,'bin');mkdirSync(fakeBin);
writeFileSync(join(fakeBin,'codex'),`#!${process.execPath}
const fs=require('node:fs');
let prompt='';process.stdin.on('data',s=>prompt+=s);process.stdin.on('end',async()=>{
 if(prompt.includes('wait for parent')) {
   const until=Date.now()+5000;
   while(!fs.existsSync(process.env.EVA_TEST_PARENT)) {
     if(Date.now()>until) process.exit(1);
     await new Promise(resolve=>setTimeout(resolve,10));
   }
 }
 const emit=event=>console.log(JSON.stringify(event));
 emit({type:'item.completed',item:{type:'web_search',query:'test'}});
 emit({type:'item.completed',item:{type:'agent_message',text:'public finding'}});
 emit({type:'turn.completed',usage:prompt.includes('unreported')?undefined:{input_tokens:120,cached_input_tokens:80,output_tokens:30,reasoning_output_tokens:10}});
});`,{mode:0o755});
const originalPath=process.env.PATH;process.env.PATH=fakeBin;
try {
  const ledger=[],webFixture=fixture(ledger),webSettings=policy.initial();
  const webWorkers=createWorkers(webFixture.pi,()=>webSettings,()=>{});webWorkers.begin(true,false);
  (await load('eva-codex-web')).default(webFixture.pi);
  const webCall=args=>webFixture.tools.eva_workers.execute('call',args,undefined,null,webFixture.ctx);
  const webJob={id:'a',role:'researcher',task:'Public question'};
  const found=await webCall({tasks:[webJob]});assert.match(found.content[0].text,/public finding/);
  assert.equal(found.details.rows[0].tokens,150);
  const now=Date.now;
  try {Date.now=()=>now()+500000; const accepted=await webCall({accept:['a']});
    assert.equal(accepted.details.rows[0].seconds,found.details.rows[0].seconds,'freeze at completion');
  } finally {Date.now=now;}
  const directWeb=await webFixture.tools.codex_web.execute('web',{question:'second lookup'},undefined,null,webFixture.ctx);
  assert.equal(directWeb.details.tokens,150);
  const unknown=await webCall({tasks:[{...webJob,id:'b',task:'unreported'}]});assert.equal(unknown.details.rows[1].tokens,null);
  assert.deepEqual(ledger.map(e=>e.kind),['eva_worker','eva_web']);
  for(const entry of ledger){assert.equal(entry.model,'gpt-6.1-terra');assert.deepEqual(['input','cacheRead','output','reasoning','totalTokens'].map(k=>entry.usage[k]),[40,80,30,10,150]);}
} finally {process.env.PATH=originalPath;}
console.log('PASS web worker and direct Codex usage, unknown usage and frozen times');

{
const asyncSession=fixture(),asyncSettings={...policy.initial(),mode:'research',delegation:'on'};
const asyncWorkers=createWorkers(asyncSession.pi,()=>asyncSettings,()=>{});asyncWorkers.begin(false,false);
const dispatch=(args,signal)=>asyncSession.tools.eva_workers.execute('call',args,signal,null,asyncSession.ctx);
let release;
asyncSession.ctx.respond=input=>input.messages[0].content==='Read the guide'?new Promise(r=>{release=r;}):fake('fast evidence');
let receipt;
const launching=dispatch({tasks:jobs}).then(r=>receipt=r);
await waitFor(()=>release&&asyncSession.calls.length===3);
assert.ok(receipt,'Research must give control back before the slowest worker finishes');
await launching;assert.match(receipt.content[0].text,/collect/);assert.doesNotMatch(receipt.content[0].text,/fast evidence/);
assert.ok(asyncSession.calls.every(c=>c.model.id==='gpt-6.2-sol'));
await assert.rejects(dispatch({accept:['one']}),/collect/i);
const early=await dispatch({collect:['one','three']});assert.match(early.content[0].text,/three \[ready\] fast evidence/);
await dispatch({accept:['one']});assert.equal(await asyncSession.emit('turn_end',{outcome:'completed',toolResults:[{}]}),undefined);
release(fake('slow evidence'));
const slow=await dispatch({collect:['two']});assert.match(slow.content[0].text,/slow evidence/);assert.doesNotMatch(slow.content[0].text,/fast evidence/);
const finalTurn={outcome:'completed',entries:[],toolResults:[],continue:false};
assert.equal(await asyncSession.emit('turn_end',finalTurn),undefined);
asyncWorkers.begin(false,false);release=undefined;
await dispatch({tasks:[jobs[0],jobs[1],{...jobs[2],after:['one','two']}]});
await waitFor(()=>release);await dispatch({collect:['one']});await dispatch({accept:['one']});
release(fake('slow evidence'));
assert.match((await dispatch({collect:['two','three']})).content[0].text,/three \[ready\]/,'acceptance must not invalidate an input while other dependencies run');
asyncWorkers.begin(false,false);await dispatch({tasks:[jobs[0]]});
const recovered=await asyncSession.emit('turn_end',finalTurn);
assert.equal(recovered.continue,true);assert.match(recovered.entries[0].content,/fast evidence/);
assert.equal(await asyncSession.emit('turn_end',finalTurn),undefined,'only deliver once');
assert.equal(coverage([{...recovered.entries[0],id:'delivered'}],'research').gap,'');
asyncWorkers.begin(false,false);let aborted;
asyncSession.ctx.respond=(_,opts)=>new Promise(resolve=>{aborted=opts.signal;aborted.addEventListener('abort',()=>resolve(fake('late')),{once:true});});
await dispatch({tasks:[jobs[0]]});await waitFor(()=>aborted);const waitingForResult=dispatch({collect:['one']});
await asyncSession.commands.subagents('off',asyncSession.ctx);assert.ok(aborted.aborted);
assert.doesNotMatch((await waitingForResult).content[0].text,/late/);
assert.equal(await asyncSession.emit('turn_end',finalTurn),undefined);
console.log('PASS background dispatch, early collection, final delivery, no double delivery and cancellation');
}

let widget;
const terminal={rows:28};
const uiCtx={mode:'tui',ui:{custom:fn=>new Promise(resolve=>{widget=fn({terminal,requestRender(){}},{fg:(_,s)=>s,bold:s=>s},{},resolve);})}};
const answer=choose(uiCtx,'Pick two',['A','B'],true);widget.render(32);widget.handleInput(' ');widget.handleInput('\x1b[B');widget.handleInput(' ');widget.handleInput('\r');assert.deepEqual(await answer,['A','B']);
const esc=choose(uiCtx,'Proceed?',['Accept']);widget.handleInput('\x1b');assert.equal(await esc,undefined);
const other=choose(uiCtx,'Which?',['A']);widget.render(32);widget.handleInput('2');widget.handleInput('B');widget.handleInput('\r');assert.deepEqual(await other,['B']);
const mouse=choose(uiCtx,'Which?',['A','B']);widget.render(32);widget.handleMouse({type:'click',button:'left',y:2});assert.deepEqual(await mouse,['B']);
const multiline=choose(uiCtx,'Which one?\n\nUse the first for speed.\nUse the second for accuracy.',['A','B']);
const textRows=widget.render(80).map(s=>s.trim());
assert.deepEqual(textRows.slice(0,4),['◆ Which one?','','Use the first for speed.','Use the second for accuracy.']);
widget.handleInput('\x1b');await multiline;
const approval=fixture();Object.assign(approval.ctx,uiCtx);const approver=createWorkers(approval.pi,policy.initial,()=>{});approver.begin(false,false);
const plan=[{id:'safetyZA',role:'researcher',task:'Find safety statistics.\nCite dates and sources.'},
  {id:'climateZA',role:'researcher',task:'Compare climate data.'},
  {id:'mobilityZA',role:'researcher',after:['safetyZA'],task:'Compare transit. '+ 'Assess travel times and fares. '.repeat(14)+'End of brief.'}];
const waiting=approval.tools.eva_workers.execute('call',{tasks:plan},undefined,null,approval.ctx);
const prompts=s=>s.progress.filter(([key])=>key==='eva:input').map(([,value])=>value);
assert.deepEqual(prompts(approval),[true]);
terminal.rows=42;
const wide=widget.render(180);
assert.equal(wide[0].trim(),'◆ Delegate 3 assignments?');
for(const job of plan) {
  const heading=wide.findIndex(s=>s.includes(job.id)&&s.includes('researcher'));
  assert.ok(heading>0&&wide[heading].includes('medium')&&!wide[heading].includes(job.task.slice(0,9)));
  assert.ok(wide[heading+1].trim().startsWith(job.task.slice(0,9)));
}
assert.ok(wide.some(s=>s.includes('after safetyZA')));
assert.ok(wide.every(s=>visibleWidth(s)<=110));
terminal.rows=16;
const small=widget.render(38);
assert.ok(small.length<=terminal.rows&&small.every(s=>visibleWidth(s)<=38));
assert.ok(small.some(s=>s.includes('Continue solo'))&&small.some(s=>s.includes('→')));
for(let page=0;page<50;page++) {widget.handleInput('\x1b[C');widget.render(38);}
assert.ok(widget.render(38).some(s=>s.includes('End of brief.')));
widget.handleInput('\x1b[5~');assert.ok(!widget.render(38).some(s=>s.includes('End of brief.')));
approval.ctx.ui.select=async(_,lines)=>lines[0];approval.ctx.ui.editor=async()=> 'Updated safety brief';
widget.handleInput('3');await tick();
terminal.rows=42;const resized=widget.render(180);
assert.ok(resized.some(s=>s.includes('Updated safety brief')));assert.deepEqual(prompts(approval),[true]);
widget.handleMouse({type:'click',button:'left',y:resized.findIndex(s=>s.includes('Continue solo'))});
assert.match((await waiting).content[0].text,/Continue solo/);assert.equal(approval.calls.length,0);
assert.deepEqual(prompts(approval),[true,false]);assert.deepEqual(prompts(w),[]);
console.log('PASS multiline questions, structured assignment briefs, scrolling, resize, mouse and cancellation');

const panel=fixture();panel.ctx.hasUI=true;panel.ctx.mode='tui';
panel.pi.registerFlag=()=>{};panel.pi.getFlag=()=>false;
let visible,overlay,layout;
const size={columns:168,rows:53};
const panelTheme={name:'eva-01',bold:s=>s,fg:(_,s)=>s};
panel.ctx.ui.custom=async(fn,{overlayOptions})=>{
  layout=overlayOptions;visible=layout.visible;
  overlay=fn({terminal:size,requestRender(){}},panelTheme,{},()=>{});
};
const {default:todo}=await load('pi-todo/src/index');todo(panel.pi);await panel.emit('session_start');
panel.pi.events.emit('eva:workers',[{id:'one',stage:'running',model:'test',activity:'reading'}]);
assert.ok(visible(120,32));panel.pi.events.emit('eva:input',true);assert.equal(visible(120,32),false);
panel.pi.events.emit('eva:input',false);assert.ok(visible(120,32));assert.equal(visible(60,12),false);
const {setTodos}=await load('pi-todo/src/store');
const item=(content,status='pending')=>({content,status,priority:'medium'});
const task='Verify comparable safety data for Cape Town, Johannesburg and Durban against published reports';
const activity='Search · Compare monthly climate averages for South African cities in October and November';
const researchers=['safetyZA','climateZA','mobilityZA'].map((id,i)=>({id,role:'researcher',model:'gpt-6.1-terra · medium',stage:i===2?'ready':'running',activity:i===1?activity:'Check source dates'}));
setTodos([item('Prior work','completed'),item(task,'in_progress'),item('Check transport and commuting options'),item('Review dates and sources')]);
panel.pi.events.emit('eva:workers',researchers);
const dimensions=(v,n)=>typeof v==='string'?Math.floor(n*parseFloat(v)/100):v??n;
function panelLines(columns,rows){
  Object.assign(size,{columns,rows});
  const width=Math.max(layout.minWidth??0,dimensions(layout.width,columns));
  const lines=overlay.render(width);
  assert.ok(lines.length<=dimensions(layout.maxHeight,rows)&&lines.length<=Math.ceil(rows*0.4));
  assert.ok(lines.every(s=>visibleWidth(s)<=width));
  return lines.join('\n').replace(/\s+/gu,' ').trim();
}
const roomy=panelLines(168,53);
assert.ok(roomy.includes(task)&&roomy.includes(activity),roomy);
assert.match(roomy,/Todos 1\/4.*Review dates and sources.*Workers.*safetyZA.*climateZA.*mobilityZA/);
assert.match(roomy,/researcher/);assert.match(roomy,/terra/);assert.match(roomy,/ready/);
assert.doesNotMatch(roomy,/Prior work|…/);
const mediumPanel=panelLines(120,32);
assert.ok(mediumPanel.includes('Search · Compare monthly climate averages'),mediumPanel);
setTodos([...Array.from({length:10},(_,i)=>item(`Pending ${i}`)),item('Active 日本語 🔎','in_progress')]);
panel.pi.events.emit('eva:workers',[...researchers.map(r=>({...r,stage:'ready'})),{...researchers[0],id:'liveTask'}]);
for(const [columns,rows] of [[76,16],[100,24],[120,32],[168,53]]) {
  const compact=panelLines(columns,rows);
  assert.match(compact,/Active 日本語 🔎/);assert.match(compact,/Workers.*liveTask/);assert.match(compact,/\+\d+ more/);
}
panel.pi.events.emit('eva:workers',[]);
assert.match(panelLines(168,53),/Pending 9.*Active 日本語 🔎/);
setTodos([]);panel.pi.events.emit('eva:workers',researchers);
assert.match(panelLines(120,32),/^Workers.*mobilityZA/);
await panel.emit('session_shutdown');
console.log('PASS responsive todo and worker panel: wrapping, active work, overflow, resizing and question visibility');

// Capture the real notification arguments without touching the desktop or a live tmux socket.
if(['darwin','linux'].includes(process.platform)) {
  const previous={HOME:process.env.HOME,PATH:process.env.PATH,TMUX:process.env.TMUX};
  process.env.HOME=dir;process.env.PATH=dir;delete process.env.TMUX;
  assert.equal(homedir(),dir);
  const sender=join(dir,process.platform==='darwin'?'.local/share/eva/notifications/Pi.app/Contents/MacOS/terminal-notifier':'notify-send');
  const log=join(dir,'notifications');mkdirSync(dirname(sender),{recursive:true});
  writeFileSync(sender,`#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/notifications"\n`,{mode:0o700});
  const alerts=()=>existsSync(log)?readFileSync(log,'utf8').trim().split('\n'):[];
  const s=fixture();s.ctx.mode='tui';s.ctx.hasUI=true;
  Object.assign(s.ctx.ui,uiCtx.ui,{theme:{name:'eva-01'},setWidget(){},onTerminalInput(){}});
  Object.assign(s.ctx.sessionManager,{getSessionName:()=> 'Travel',getSessionFile:()=>undefined});
  const {default:sidebar}=await load('eva-sessions');sidebar(s.pi);
  const {registerDecision}=await load('eva-shared/decision');registerDecision(s.pi);
  await s.emit('session_start');await s.emit('agent_start');
  const request=signal=>s.tools.eva_decide.execute('decision',{question:'Private question',choices:['Yes']},signal,null,s.ctx);
  await request(AbortSignal.abort());assert.deepEqual(prompts(s),[]);
  const abort=new AbortController();const pending=request(abort.signal);
  widget.render(80);widget.render(100);await waitFor(()=>alerts().length>0);
  assert.match(alerts()[0],/Pi — Travel.*input/i);assert.doesNotMatch(alerts()[0],/Private question/);
  abort.abort();await pending;assert.deepEqual(prompts(s),[true,false]);
  await s.emit('agent_before_settle',{outcome:'completed'});await s.emit('agent_settled',{aborted:false});
  await waitFor(()=>alerts().length>=2);assert.equal(alerts().length,2);assert.match(alerts()[1],/Pi — Travel.*Your answer is ready/);
  await s.emit('session_shutdown');
  for(const [k,v] of Object.entries(previous)) { if(v===undefined) delete process.env[k];else process.env[k]=v; }
  console.log('PASS one native named input alert while waiting, separate final notification and no alert on pre-abort');
}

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
   if(last.role==='user' && last.content[0].text.includes('Research offline')) return fauxAssistantMessage([fauxToolCall('eva_workers',{tasks:[{id:'one',role:'researcher',task:'wait for parent'}]})],{stopReason:'toolUse'});
   if(last.role==='toolResult' && last.content[0].text.includes('Started in background')) {
     appendFileSync(process.env.EVA_TEST_PARENT,'parent moved ahead');
     return fauxAssistantMessage([fauxToolCall('read',{path:'sample.txt'})],{stopReason:'toolUse'});
   }
   if(last.role==='toolResult' && last.toolName==='read' && process.env.EVA_TEST_SKIP_JOIN) return fauxAssistantMessage('provisional');
   if(last.role==='toolResult' && last.toolName==='read') return fauxAssistantMessage([fauxToolCall('eva_workers',{collect:['one']})],{stopReason:'toolUse'});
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
const env={...process.env,PATH:fakeBin,EVA_TEST_PARENT:join(dir,'parent-signal')};
for(const [i,prompt] of ['Research offline A. Use subagents anytime you need','Research offline B'].entries()) {
  rmSync(env.EVA_TEST_PARENT,{force:true});
  execFileSync(process.execPath,[cli,'--offline','--agent-dir',join(dir,'agent'),'--model','eva-testing/sample',...(i?['-c']:[]),'-p',prompt],{cwd:dir,env,timeout:15000});
  const integrated=JSON.parse(readFileSync(join(dir,'calls'),'utf8').trim().split('\n').at(-1));
  assert.equal(integrated.messages.at(-6).content[0].arguments.tasks[0].role,'researcher');
  assert.match(integrated.messages.at(-1).content[0].text,/one \[ready\] public finding/);
  assert.match(integrated.messages.at(-2).content[0].name,/eva_workers/);
  assert.match(integrated.messages.at(-3).content[0].text,/isolated content/);
}
console.log('PASS real Pi: concurrent parent work, subprocess result collection and remembered permission on resume');
rmSync(env.EVA_TEST_PARENT,{force:true});
execFileSync(process.execPath,[cli,'--offline','--agent-dir',join(dir,'agent'),'--model','eva-testing/sample','-c','-p','Research offline C'],{cwd:dir,env:{...env,EVA_TEST_SKIP_JOIN:'1'},timeout:15000});
const joined=JSON.parse(readFileSync(join(dir,'calls'),'utf8').trim().split('\n').at(-1));
assert.match(joined.messages.at(-1).content[0].text,/Outstanding worker results.*[\s\S]*one \[ready\] public finding/);
console.log('PASS real Pi delivers forgotten background results before settlement');

// Exercise Pi's actual boundary writer and subsequent projection, not just hook returns.
const seeded=SessionManager.create(dir,join(dir,'sessions'));
seeded.appendCustomEntry(policy.settingsKey,config);
const first=seeded.appendMessage(code.message);
const initialReply=seeded.appendMessage({...fake('earlier'),provider:'eva-testing',model:'sample',api:'faux',usage:summary().usage});
seeded.appendCompaction('prior '.repeat(11000),first,255900);
const saved=seeded.appendMessage(screenshot.message);
const large=Array.from({length:9},(_,i)=>seeded.appendMessage(user('',`${i}: `+'word '.repeat(17400)).message));
for(const ids of [[first,initialReply,saved],...large.map(id=>[id])]) seeded.appendCustomEntry('eva.observations.v1',batch(...ids).data);
const path=seeded.getSessionFile();
const runSeeded=()=>execFileSync(process.execPath,[cli,'--offline','--agent-dir',join(dir,'agent'),'--model','eva-testing/sample','--session',path,'-p','Continue'],{cwd:dir,timeout:15000,encoding:'utf8'});
assert.match(runSeeded(),/fixture finished/);
const committed=SessionManager.open(path).getBranch().findLast(e=>e.type==='compaction');
assert.equal(committed.details?.kind,'eva.checkpoint.v1');
assert.equal(committed.firstKeptEntryId,large.at(-2));
assert.ok(committed.summary.includes(`protect ${first}`));
assert.match(runSeeded(),/fixture finished/);
const resumed=JSON.parse(readFileSync(join(dir,'calls'),'utf8').trim().split('\n').at(-1));
assert.ok(JSON.stringify(resumed.messages).includes(`protect ${first}`));
console.log('PASS real Pi commits and resumes a mixed-content checkpoint with a large prior handoff');

// Run the actual memory hooks on a disposable disk-backed Pi branch, then
// reopen it. The model reply stays fake; no credentials or user sessions.
{
  const p=SessionManager.create(dir,join(dir,'reflection-sessions'));
  p.appendCustomEntry(policy.settingsKey,config);
  const ids=[];
  for(let i=0;i<5;i++) {
    const id=p.appendMessage(user('',`goal ${i}: `+'a'.repeat(84000)).message);ids.push(id);
    p.appendCustomEntry('eva.observations.v1',{...batch(id).data,notes:[{kind:'fact',text:'q'.repeat(12500),sources:[id]}]});
  }
  p.appendMessage({...fake('retain this answer '+'t'.repeat(170000)),provider:'eva-testing',model:'sample',api:'faux',usage:summary().usage});
  const s=fixture();s.ctx.sessionManager=p;s.ctx.getContextUsage=()=>({tokens:120000,contextWindow:272000});
  s.pi.appendEntry=(key,data)=>p.appendCustomEntry(key,data);s.pi.appendUsage=r=>p.appendUsage(r.kind,'eva-testing','sample',summary().usage);
  s.ctx.respond=input=>input.systemPrompt.startsWith('Reflect') ? fake(JSON.stringify({archive:[1,2,3,4]})) : observeFixture(input);
  intelligence(s.pi);await s.emit('session_start');await tick();
  const reloaded=SessionManager.open(p.getSessionFile()).getBranch();
  assert.equal(reloaded.filter(e=>e.kind==='eva_reflector').length,1);
  const state=coverage(reloaded,'coding');assert.equal(state.gap,'');assert.equal(state.folded.count,5);
  const cp=assemble(state,policy.tuning('coding',272000));assert.equal(cp.details.through,ids.at(-1));
  assert.ok(cp.summary.includes(ids.at(-1)));assert.ok(!cp.summary.includes(ids[0]));
  assert.ok(reloaded.some(e=>e.id===ids[0]));assert.ok(!JSON.stringify(p.buildSessionProjection().messages).includes('q'.repeat(20)));
}
console.log('PASS disk-backed Pi saves a validated reflection and resumes without rewriting live context');
