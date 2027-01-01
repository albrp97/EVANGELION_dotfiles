// The planner never constructs a ModelRuntime. Only the explicit live path
// opens a credential store, and the benchmark never loads agent extensions.
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rates, profiles } from './prices.mjs';

const agent=process.env.PI_CODING_AGENT_DIR||join(homedir(),'.pi/agent');
const modules=resolve(process.env.PI_NODE_MODULES||join(agent,'install/releases/1.12.0/node_modules'));
const root=join(modules,'@earendil-works/pi-coding-agent/dist');
const load=path=>import(pathToFileURL(path).href);

export async function engine() {
  const sdk=await load(join(root,'index.js'));
  const ai=await load(join(modules,'@earendil-works/pi-ai/dist/index.js'));
  const {prepareCompaction}=await load(join(root,'core/compaction/compaction.js'));
  const {createJiti}=await load(join(modules,'jiti/lib/jiti.mjs'));
  const dir=mkdtempSync(join(tmpdir(),'eva-benchmark-'));
  const close=()=>rmSync(dir,{recursive:true,force:true});
  try {
    symlinkSync(modules,join(dir,'node_modules'),'dir');
    const source=new URL('../../dotfiles/common/.pi/agent/extensions/eva-shared/',import.meta.url);
    for(const name of ['memory','reflection','preventive','inference','policy','context-status']) {
      copyFileSync(new URL(name+'.ts',source),join(dir,name+'.ts'));
    }
    const jiti=createJiti(join(dir,'bench.mjs'),{fsCache:false,tryNative:false});
    const memory=await jiti.import('./memory.ts');
    const policy=await jiti.import('./policy.ts');
    return {sdk,ai,prepareCompaction,memory,policy,dir,close};
  } catch(error) {close();throw error;}
}

// A fresh API-only store prevents an existing /login openai OAuth credential
// from taking precedence over the requested API key. Never copy refresh tokens.
async function credentials(provider) {
  if(provider==='openai') {
    const key=process.env.OPENAI_API_KEY?.trim();
    if(!key||key.startsWith('!')) throw new Error('API mode requires OPENAI_API_KEY');
    return {list:async()=>[{providerId:provider,type:'api_key'}],
      read:async id=>id===provider?{type:'api_key',key}:undefined,
      modify:async()=>{throw new Error('No API credential changes allowed');}};
  }
  const {AuthStorage}=await load(join(root,'core/auth-storage.js'));
  const storage=AuthStorage.create(join(agent,'auth.json'));
  const list=async()=> (await storage.list()).filter(x=>x.providerId===provider&&x.type==='oauth');
  if(!(await list()).length) throw new Error('Subscription mode requires Pi /login openai-codex');
  return {list,async read(id,opts) {
    if(id!==provider) return;
    const stored=await storage.read(id,opts);
    if(stored?.type!=='oauth') throw new Error('Codex OAuth unavailable');
    return stored;
  },async modify(id,fn,opts) {
    if(id!==provider) throw new Error('Unexpected credential provider');
    return storage.modify(id,async current=>{
      if(current?.type!=='oauth') throw new Error('Expected Codex OAuth');
      const next=await fn(current);
      if(next&&next.type!=='oauth') throw new Error('Refusing to switch credential type');
      return next;
    },opts);
  }};
}

export async function paidRuntime(pi,cfg) {
  if(cfg.command!=='run'||!cfg.confirm||!['api','subscription'].includes(cfg.billing)||!(cfg.maxCalls>0)) throw new Error('Live access not authorized');
  const provider=cfg.billing==='api'?'openai':'openai-codex';
  const store=join(agent,'models-store.json');
  if(existsSync(store)) copyFileSync(store,join(pi.dir,'models-store.json'));
  const rt=await pi.sdk.ModelRuntime.create({credentials:await credentials(provider),modelsPath:join(pi.dir,'models.json'),allowModelNetwork:false});
  try {
    if(cfg.billing==='subscription'?!rt.isUsingSubscription(provider):rt.isUsingOAuth(provider)) throw new Error('Selected billing path is not available');
    const models=new Map();
    const memoryUsed=cfg.arms.includes('eva')||cfg.arms.includes('filtered');
    const needed=cfg.models.flatMap(key=>{
      const [main,helper]=profiles[key];
      return memoryUsed?[main,cfg.worker??helper]:[main];
    });
    for(const name of new Set(needed)) {
      const m=rt.getModel(provider,rates[name].id);
      if(!m||m.provider!==provider||m.id!==rates[name].id||!rt.hasConfiguredAuth(provider)) throw new Error(`Missing ${provider}/${rates[name].id}; no substitute`);
      if(!pi.ai.getSupportedThinkingLevels(m).includes(cfg.effort)) throw new Error(`${name} does not support ${cfg.effort} on this route`);
      if(cfg.models.some(profile=>profiles[profile][0]===name)&&m.contextWindow<cfg.window) {
        throw new Error(`Use --window <= ${m.contextWindow} for ${name}`);
      }
      models.set(name,m);
    }
    let remaining=cfg.maxCalls;
    return {provider,model:name=>models.get(name),dispose:()=>rt.dispose(),
      stream(name,input,options) {
        if(remaining<=0) throw new Error('Authorized request count reached');
        remaining--;
        return rt.streamSimple(models.get(name),input,{...options,reasoning:cfg.effort,cacheRetention:'none',maxRetries:0});
      }};
  } catch(error) {await rt.dispose();throw error;}
}
