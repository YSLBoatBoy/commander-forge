(function(){
"use strict";
// ================= reference data =================
const GAME_CHANGERS = ["Ad Nauseam","Ancient Tomb","Aura Shards","Biorhythm","Bolas's Citadel","Braids, Cabal Minion","Chrome Mox","Coalition Victory","Consecrated Sphinx","Crop Rotation","Cyclonic Rift","Demonic Tutor","Drannith Magistrate","Enlightened Tutor","Farewell","Field of the Dead","Fierce Guardianship","Force of Will","Gaea's Cradle","Gamble","Gifts Ungiven","Glacial Chasm","Grand Arbiter Augustin IV","Grim Monolith","Humility","Imperial Seal","Intuition","Jeska's Will","Lion's Eye Diamond","Mana Vault","Mishra's Workshop","Mox Diamond","Mystical Tutor","Narset, Parter of Veils","Natural Order","Necropotence","Notion Thief","Opposition Agent","Orcish Bowmasters","Panoptic Mirror","Rhystic Study","Seedborn Muse","Serra's Sanctum","Smothering Tithe","Survival of the Fittest","Teferi's Protection","Tergrid, God of Fright","Thassa's Oracle","The One Ring","The Tabernacle at Pendrell Vale","Underworld Breach","Vampiric Tutor","Worldly Tutor"];
const GC = new Set(GAME_CHANGERS.map(s=>s.toLowerCase()));
const BRACKETS = {
  1:{name:"Exhibition",gc:0,mld:false,combo:false,xturn:"none",text:"Ultra-casual and theme-first. No Game Changers, no mass land denial, no extra-turn cards, no two-card infinite combos."},
  2:{name:"Core",gc:0,mld:false,combo:false,xturn:"few",text:"Precon-level power. No Game Changers, no mass land denial, no two-card infinite combos, and extra turns only in small, non-chaining doses."},
  3:{name:"Upgraded",gc:3,mld:false,combo:"late",xturn:"few",text:"Tuned, synergistic decks. Up to 3 Game Changers. No mass land denial, no chained extra turns, and two-card infinite combos only as late-game finishers (not before turn 6)."},
  4:{name:"Optimized",gc:Infinity,mld:true,combo:true,xturn:"any",text:"High power. Anything legal goes; only the banned list applies."},
  5:{name:"cEDH",gc:Infinity,mld:true,combo:true,xturn:"any",text:"Competitive. Built for a tournament metagame, anything legal goes."}
};
const BASIC = {W:"Plains",U:"Island",B:"Swamp",R:"Mountain",G:"Forest"};
const BASIC_NAMES = /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/i;

// ================= state & utils =================
let sample=null, downloads=null, mcp=null, LIVE=false;
// SERVER is true when the page is served by the self-hosted Commander Forge server (see /server).
let SERVER=false, SERVER_AI=null, BUILDS=null, SERVER_MODELS={}, LAST_AI=null;
const $ = id => document.getElementById(id);
const esc = s => String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = v => { v=Number(v)||0; return v>=1000? "$"+Math.round(v).toLocaleString() : "$"+(v>=100?Math.round(v):v.toFixed(2)); };
const key = n => String(n||"").toLowerCase().replace(/\s+/g," ").trim();
const slugify = n => String(n).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").split(" // ")[0].replace(/[^a-z0-9\s-]/g,"").trim().replace(/[\s-]+/g,"-");
let toastT; function toast(t,action){ const el=$("toast"); el.innerHTML=esc(t)+(action?` <button type="button" class="tbtn">${esc(action.label)}</button>`:""); if(action&&el.querySelector){ const b=el.querySelector(".tbtn"); if(b) b.onclick=()=>{ action.fn(); el.hidden=true; }; } el.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>el.hidden=true,action?7000:4200); }
function isGC(n){ const k=key(n); return GC.has(k) || GC.has(k.split(" // ")[0]); }

// ================= live data (in-app browser) =================
const CARDDB = {};      // key(name) -> scryfall summary
let tabId=null, bchain=Promise.resolve();
function resultText(r){ if(!r) return ""; if(Array.isArray(r.content)) return r.content.filter(b=>b&&b.type==="text").map(b=>b.text).join("\n"); return typeof r.payload==="string"?r.payload:JSON.stringify(r.payload||""); }
function pageJSON(t){
  const s=t.indexOf("\n---\n"); let body=s>=0?t.slice(s+5):t;
  const e=body.lastIndexOf("\n\nTab Context"); if(e>=0) body=body.slice(0,e);
  body=body.replace(/\n?\[truncated[^\]]*\]\s*$/,"").trim();
  return JSON.parse(body);
}
function browserGet(url){ return SERVER ? serverGet(url) : browserGetClaude(url); }
async function serverGet(url){
  let r; try{ r=await fetch("api/proxy?url="+encodeURIComponent(url)); }catch(e){ throw {code:"upstream_error",message:"Couldn't reach your Commander Forge server."}; }
  const t=await r.text(); let j; try{ j=JSON.parse(t); }catch(e){ throw {code:"upstream_error",message:"Unexpected data from "+url}; }
  if(r.status>=500||(r.status===400&&j&&j.code==="bad_url")) throw {code:"upstream_error",message:(j&&j.message)||"A data source didn't answer."};
  return j;
}
function browserGetClaude(url){
  const run = async () => {
    const B="host:claude_browser";
    if(!tabId){
      const r=await mcp.callTool(B,"preview_start",{url});
      const m=resultText(r).match(/tabId[:\s]+([A-Za-z0-9_-]+)/); tabId=m?m[1]:"";
    } else {
      try{ await mcp.callTool(B,"navigate",{url,tabId}); }
      catch(e){ if(e&&e.code==="tool_error"){ tabId=null; const r=await mcp.callTool(B,"preview_start",{url}); const m=resultText(r).match(/tabId[:\s]+([A-Za-z0-9_-]+)/); tabId=m?m[1]:""; } else throw e; }
    }
    const args={max_chars:600000}; if(tabId) args.tabId=tabId;
    const r=await mcp.callTool(B,"get_page_text",args);
    return pageJSON(resultText(r));
  };
  const p=bchain.then(run,run); bchain=p.catch(()=>{}); return p;
}
function rememberCard(d){
  const prices=d.prices||{};
  const usd = prices.usd!=null?Number(prices.usd): prices.usd_foil!=null?Number(prices.usd_foil): prices.usd_etched!=null?Number(prices.usd_etched): null;
  const front = d.card_faces&&d.card_faces[0]||{};
  const rec={name:d.name,mv:Number(d.cmc)||0,usd,gc:!!d.game_changer,ci:d.color_identity||[],legal:(d.legalities||{}).commander,type:d.type_line||front.type_line||"",mana:d.mana_cost||front.mana_cost||"",text:d.oracle_text||(d.card_faces||[]).map(f=>f.name+": "+(f.oracle_text||"")).join("\n"),rank:d.edhrec_rank,uri:d.scryfall_uri,prod:d.produced_mana||[],img:(d.image_uris||front.image_uris||{}).normal||""};
  rec.at=Date.now();
  CARDDB[key(d.name)]=rec; keepCard(key(d.name));
  if(d.card_faces) d.card_faces.forEach(f=>{ const k=key(f.name); if(!CARDDB[k]||CARDDB[k].at<rec.at){ CARDDB[k]=rec; keepCard(k); } });
  return rec;
}
// ---- card details kept on the server, so each card is looked up once (not on every visit) ----
const CARD_STALE_MS=3*864e5;          // prices older than this are refreshed when a deck needs them
const CARDKEEP=new Set(); let cardKeepT=0;
function keepCard(k){ if(!SERVER) return; CARDKEEP.add(k); clearTimeout(cardKeepT); cardKeepT=setTimeout(flushCards,1500); }
async function flushCards(){
  if(!CARDKEEP.size) return; const ks=[...CARDKEEP]; CARDKEEP.clear();
  for(let i=0;i<ks.length;i+=1000){
    const cards=ks.slice(i,i+1000).filter(k=>CARDDB[k]).map(k=>[k,CARDDB[k],CARDDB[k].at]);
    try{ await fetch("api/cards",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cards})}); }catch(e){}
  }
}
async function loadKeptCards(){
  try{ const j=await fetch("api/cards").then(r=>r.json()); (j.cards||[]).forEach(([k,d,t])=>{ if(k&&d&&d.name&&!CARDDB[k]){ d.at=Number(t)||0; CARDDB[k]=d; } }); }catch(e){}
}
// Names Scryfall couldn't find (or that failed) this visit, so redraws don't look them up again and again.
const SCRY_MISS=new Set();
// keepStale: true for the collection view, which only needs colors, types and costs (those don't change), not fresh prices.
async function scryNames(names, onProgress, keepStale){
  if(!LIVE) return;
  // In Claude every lookup drives the desktop browser page by page, so cards already here are used as they are.
  if(!SERVER) keepStale=true;
  const old=Date.now()-CARD_STALE_MS;
  const todo=[...new Set(names.map(n=>String(n||"").trim()).filter(n=>{ if(!n||SCRY_MISS.has(key(n))||BASIC_NAMES.test(n)) return false; const d=CARDDB[key(n)]; return !d||(!keepStale&&(d.at||0)<old); }))];
  for(let i=0;i<todo.length;i+=20){
    const chunk=todo.slice(i,i+20);
    const q=chunk.map(n=>'!"'+n.replace(/"/g,"")+'"').join(" or ");
    try{
      const j=await browserGet("https://api.scryfall.com/cards/search?unique=cards&q="+encodeURIComponent(q));
      (j.data||[]).forEach(rememberCard);
    }catch(e){ if(isLiveFatal(e)) throw e; }
    chunk.forEach(n=>{ const d=CARDDB[key(n)]; if(!d) SCRY_MISS.add(key(n)); else if((d.at||0)<old) d.at=Date.now(); });
    if(onProgress) onProgress(Math.min(todo.length,i+20),todo.length);
  }
}
function isLiveFatal(e){ return e && ["server_not_connected","not_in_manifest","not_granted","capability_disabled","blocked_by_policy","cancelled"].includes(e.code); }
async function scryCommander(q){
  let j=await browserGet("https://api.scryfall.com/cards/named?fuzzy="+encodeURIComponent(q));
  if(j.object==="error"){ const s=await browserGet("https://api.scryfall.com/cards/search?q="+encodeURIComponent(q+" is:commander")); j=s.data&&s.data[0]; }
  if(!j||j.object==="error") return null;
  return rememberCard(j);
}
async function edhrecPage(path){
  try{ const j=await browserGet("https://json.edhrec.com/pages/commanders/"+path+".json"); return j&&j.container?j:null; }catch(e){ if(isLiveFatal(e)) throw e; return null; }
}
function digestEdh(j){
  const jd=j.container.json_dict||{}; const seen={}; const pool=[];
  (jd.cardlists||[]).forEach(l=>(l.cardviews||[]).forEach(v=>{ const k=key(v.name); if(seen[k]) return; seen[k]=1;
    pool.push({n:v.name,syn:Math.round((v.synergy||0)*100),inc:v.potential_decks?Math.round(v.num_decks/v.potential_decks*100):null,decks:v.num_decks||0,list:l.tag}); }));
  return {numDecks:(jd.card&&jd.card.num_decks)||null, themes:(j.tag_counts||[]).slice(0,10).map(t=>({slug:t.slug,name:t.value,count:t.count})), pool, avg:{land:j.land,basic:j.basic,creature:j.creature}, brackets:j.bracket_counts||null};
}

// ================= rendering =================
// ---------- mana symbols (drawn here, so they work offline and inside Claude) ----------
const GLYPH={
  W:'<circle cx="12" cy="12" r="4.3"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.9 1.9M16.7 16.7l1.9 1.9M5.4 18.6l1.9-1.9M16.7 7.3l1.9-1.9"/>',
  U:'<path d="M12 2.4S5.4 10 5.4 14.6a6.6 6.6 0 0 0 13.2 0C18.6 10 12 2.4 12 2.4z"/>',
  B:'<path fill-rule="evenodd" d="M12 2.8a7.6 7.6 0 0 0-7.6 7.6c0 2.6 1.3 4.5 3.2 5.6V20h2.3v-2h1.1v2h2v-2h1.1v2h2.3v-4c1.9-1.1 3.2-3 3.2-5.6A7.6 7.6 0 0 0 12 2.8zM9 9.1a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2zm6 0a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z"/>',
  R:'<path d="M12.6 2.3c.7 3.4 5.6 5.7 5.6 11.2a6.2 6.2 0 0 1-12.4 0c0-3.1 1.8-5 3-6.2.1 2 1 3.2 2.3 3.7-.3-3.5.4-6.3 1.5-8.7z"/>',
  G:'<path d="M12 2.4l5.3 6.3h-2.7l3.7 5.1h-3.1l3.4 4.7H5.4l3.4-4.7H5.7l3.7-5.1H6.7z"/><rect x="10.8" y="18" width="2.4" height="3.6" rx=".6"/>',
  C:'<path fill-rule="evenodd" d="M12 2.8l7.2 9.2-7.2 9.2L4.8 12zm0 4.4L8.3 12l3.7 4.8 3.7-4.8z"/>',
  S:'<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  P:'<g fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="12" cy="12" r="5.4"/><path d="M12 3.2v17.6"/></g>',
  L:'<path d="M1.8 19.5l6.4-9.6 3.7 5.3 2.6-3.6 7.7 7.9z"/><circle cx="17.5" cy="6.5" r="2.2"/>',
};
const SYM_NAME={W:"White",U:"Blue",B:"Black",R:"Red",G:"Green",C:"Colorless",S:"Snow",X:"X",M:"Multicolor",L:"Land",Q:"Unknown"};
function manaSym(t){
  t=String(t).toUpperCase().trim();
  const nm=SYM_NAME[t]||t;
  if(t==="M") return `<span class="ms ms-M" role="img" aria-label="Multicolor" title="Multicolor"></span>`;
  if(t==="Q") return `<span class="ms ms-N" role="img" aria-label="Color not known yet" title="Color not known yet"><i>?</i></span>`;
  if(GLYPH[t]) return `<span class="ms ms-${t}" role="img" aria-label="${nm}" title="${nm}"><svg viewBox="0 0 24 24" aria-hidden="true">${GLYPH[t]}</svg></span>`;
  const hy=t.match(/^([WUBRGC2])\/([WUBRGP])$/);
  if(hy){ const a=hy[1], b=hy[2];
    if(b==="P") return `<span class="ms ms-${a} ms-phy" role="img" aria-label="Phyrexian ${SYM_NAME[a]||a}" title="Phyrexian ${SYM_NAME[a]||a}"><svg viewBox="0 0 24 24" aria-hidden="true">${GLYPH.P}</svg></span>`;
    return `<span class="ms ms-hy" style="--a:var(--s${a==="2"?"C":a});--b:var(--s${b})" role="img" aria-label="${a==="2"?"2":SYM_NAME[a]} or ${SYM_NAME[b]}" title="${a==="2"?"2":SYM_NAME[a]} or ${SYM_NAME[b]}">${a==="2"?"<i>2</i>":""}</span>`; }
  return `<span class="ms ms-N" role="img" aria-label="${esc(t)} generic mana" title="${esc(t)}"><i>${esc(t)}</i></span>`;
}

function pips(cost){
  return String(cost||"").split(/\s*\/\/\s*/).map(face=>(face.match(/\{[^}]+\}/g)||[]).map(t=>manaSym(t.slice(1,-1))).join("")).filter(Boolean).join('<span class="ms-sep">/</span>');
}
function colorPips(cols){ return `<span class="mss">${(cols&&cols.length?cols:["C"]).map(c=>manaSym(c)).join("")}</span>`; }

function buildsAll(){ if(SERVER&&BUILDS) return BUILDS; try{ return JSON.parse(localStorage.getItem("cforge.builds")||"{}"); }catch(e){ return {}; } }
function buildsPut(k,v){
  // Resolves when stored; rejects with a readable message when it wasn't.
  if(SERVER){ BUILDS=BUILDS||{}; BUILDS[k]=v;
    return fetch("api/builds/"+encodeURIComponent(k),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({state:v.state,count:v.count})})
      .then(async r=>{ if(!r.ok){ let m=""; try{ m=(await r.json()).message||""; }catch(e){} throw {message:`Your server didn't save it (${r.status}${m?": "+m:""}).`}; } },e=>{ if(e&&e.message&&/server didn't/.test(e.message)) throw e; throw {message:"Couldn't reach your Commander Forge server, so it wasn't saved there."}; }); }
  const all=buildsAll(); all[k]=v; try{ localStorage.setItem("cforge.builds",JSON.stringify(all)); }catch(e){ return Promise.reject({message:"Your browser's storage is full, so it wasn't saved."}); }
  return Promise.resolve();
}
function buildsDel(k){
  if(SERVER){ if(BUILDS) delete BUILDS[k]; fetch("api/builds/"+encodeURIComponent(k),{method:"DELETE"}).catch(()=>{}); return; }
  const all=buildsAll(); delete all[k]; try{ localStorage.setItem("cforge.builds",JSON.stringify(all)); }catch(e){}
}
async function buildState(k){ const all=buildsAll(); if(all[k]&&all[k].state) return all[k].state; if(SERVER){ try{ const j=await fetch("api/builds/"+encodeURIComponent(k)).then(r=>r.json()); return j.state||null; }catch(e){} } return null; }
function renderLive(){
  const chip=$("liveChip");
  chip.className = "live "+(LIVE?"on":"off");
  chip.lastElementChild.textContent = LIVE ? "Live: Scryfall + EDHREC" : "Estimates only";
  $("liveNote").hidden = LIVE || mcp===undefined;
}

// ================= Claude prompts =================
const ERR = {not_granted:"Claude access wasn't allowed for this page. Reload and choose Allow to get recommendations.",sampling_disabled:"Claude isn't available on this account.",rate_limited:"Too many requests right now. Wait a minute and try again.",session_expired:"Your session expired. Sign in again, then retry.",invalid_json:"Claude's answer couldn't be read. Try again.",refused:"Claude declined this request. Try rewording it.",upstream_error:"The connection dropped. Try again.",prompt_too_large:"Too much text in the request. Shorten your notes."};
Object.assign(ERR,{gemini_key:"Google rejected your Gemini API key. Check it under AI engine.",gemini_model:"Google doesn't recognize that Gemini model name. Check the models under AI engine.",gemini_blocked:"Couldn't reach Google Gemini. Inside Claude, outside connections are blocked; Gemini works in your self-hosted version."});
const errMsg = e => { if(SERVER&&e&&e.code!=="cancelled"&&e.message&&String(e.message).length<200) return e.message; if(e&&e.code==="rate_limited"&&sample===geminiSample) return "Gemini's rate limit was hit. The free tier allows only a few requests per minute, so wait a minute and try again."; if(e&&sample===geminiSample&&e.code==="invalid_json") return "Gemini's answer couldn't be read. Try again."; return ERR[e&&e.code] || (e&&e.message&&String(e.message).length<160 ? e.message : ("Something went wrong ("+(e&&e.code||"unknown")+"). Try again.")); };

// ================= AI engine (Claude or Google Gemini) =================
let claudeSample=null;
const GEM_DEFAULT={model:"gemini-3.8-flash",fast:"gemini-3.5-flash-lite"};
const inClaude = () => !!(window.claude && window.claude.use);
function aiCfg(){ let c={}; try{ c=JSON.parse(localStorage.getItem("cforge.ai")||"{}"); }catch(e){} return Object.assign({provider:inClaude()?"claude":"gemini",key:"",model:GEM_DEFAULT.model,fast:GEM_DEFAULT.fast},c); }
function saveAiCfg(c){ try{ localStorage.setItem("cforge.ai",JSON.stringify(c)); }catch(e){} }
async function gemCall(input, opts, asJson){
  opts=opts||{}; const cfg=aiCfg();
  if(!cfg.key) throw {code:"gemini_key",message:"Add your Gemini API key under AI engine."};
  const model=String((opts.modelTier==="quick"?cfg.fast:cfg.model)||GEM_DEFAULT.model).trim();
  const text = typeof input==="string" ? input : input.map(m=>(m.role==="assistant"?"Earlier answer:\n":"")+m.content).join("\n\n");
  const body={contents:[{role:"user",parts:[{text}]}],generationConfig:{temperature:0.7,maxOutputTokens:16384}};
  if(asJson) body.generationConfig.responseMimeType="application/json";
  let res;
  try{ res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":cfg.key},body:JSON.stringify(body),signal:opts.signal}); }
  catch(e){ if(opts.signal&&opts.signal.aborted) throw {code:"cancelled"}; throw {code:"gemini_blocked",message:""}; }
  if(!res.ok){ let msg=""; try{ const j=await res.json(); msg=(j.error&&j.error.message)||""; }catch(e){}
    throw {code: res.status===429?"rate_limited" : (/api key|API_KEY|permission/i.test(msg)||res.status===401||res.status===403)?"gemini_key" : res.status===404?"gemini_model" : "upstream_error", message:msg}; }
  const reader=res.body.getReader(), dec=new TextDecoder(); let buf="", full="", finish="";
  try{
    for(;;){ const {done,value}=await reader.read(); if(done) break; buf+=dec.decode(value,{stream:true});
      let i; while((i=buf.indexOf("\n"))>=0){ const line=buf.slice(0,i).trim(); buf=buf.slice(i+1); if(!line.startsWith("data:")) continue;
        let ev; try{ ev=JSON.parse(line.slice(5)); }catch(e){ continue; }
        if(ev.promptFeedback&&ev.promptFeedback.blockReason) throw {code:"refused",message:"Gemini blocked this request ("+ev.promptFeedback.blockReason+")."};
        const cand=ev.candidates&&ev.candidates[0]; if(cand&&cand.finishReason) finish=cand.finishReason;
        const delta=((cand&&cand.content&&cand.content.parts)||[]).filter(p=>!p.thought).map(p=>p.text||"").join("");
        if(delta){ full+=delta; if(opts.onText) try{ opts.onText({text:full,delta}); }catch(e){} } } }
  }catch(e){ if(opts.signal&&opts.signal.aborted) throw {code:"cancelled",text:full}; if(e&&e.code) throw Object.assign(e,{text:full}); throw {code:"upstream_error",text:full}; }
  if(!full.trim()) throw {code:"empty_completion",message:"Gemini returned an empty answer"+(finish?" ("+finish+")":"")+"."};
  return {text:full,truncated:finish==="MAX_TOKENS"};
}
function parseLoose(t){
  try{ return JSON.parse(t); }catch(e){}
  const f=t.match(/```(?:json)?\s*([\s\S]*?)```/); if(f){ try{ return JSON.parse(f[1]); }catch(e){} }
  const ia=t.indexOf("{"), ib=t.indexOf("["); const a=[ia,ib].filter(x=>x>=0).sort((x,y)=>x-y)[0]; const b=Math.max(t.lastIndexOf("}"),t.lastIndexOf("]"));
  if(a!=null&&b>a){ try{ return JSON.parse(t.slice(a,b+1)); }catch(e){} }
  throw {code:"invalid_json",text:t};
}
function geminiSample(input,opts){ return gemCall(input,opts,false); }
geminiSample.json = async (input,opts)=>{ const r=await gemCall(input,opts,true); if(r.truncated) throw {code:"invalid_json",text:r.text}; return parseLoose(r.text); };
async function serverCall(input,opts,asJson){
  opts=opts||{};
  const prompt = typeof input==="string" ? input : input.map(m=>(m.role==="assistant"?"Earlier answer:\n":"")+m.content).join("\n\n");
  let res;
  try{ res=await fetch("api/ai",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,tier:opts.modelTier||"default",json:!!asJson}),signal:opts.signal}); }
  catch(e){ if(opts.signal&&opts.signal.aborted) throw {code:"cancelled"}; throw {code:"upstream_error",message:"Couldn't reach your Commander Forge server."}; }
  if(!res.ok){ let j={}; try{ j=await res.json(); }catch(e){} throw {code:j.code||"upstream_error",message:j.message||""}; }
  noteModelUsed(res.headers.get("X-AI-Model"), res.headers.get("X-AI-Skipped"), opts.modelTier);
  const reader=res.body.getReader(), dec=new TextDecoder(); let raw="", shown=0;
  const MARK="\u0000ERR";
  try{
    for(;;){ const {done,value}=await reader.read(); if(done) break; raw+=dec.decode(value,{stream:true});
      const vis=raw.split(MARK)[0]; if(vis.length>shown){ const delta=vis.slice(shown); shown=vis.length; if(opts.onText) try{ opts.onText({text:vis,delta}); }catch(e){} } }
  }catch(e){ const vis=raw.split(MARK)[0]; if(opts.signal&&opts.signal.aborted) throw {code:"cancelled",text:vis}; throw {code:"upstream_error",text:vis}; }
  const parts=raw.split(MARK); const text=parts[0];
  if(parts.length>1){ let err={}; try{ err=JSON.parse(parts[1]); }catch(e){} if(err.code==="truncated") return {text,truncated:true}; throw {code:err.code||"upstream_error",message:err.message||"",text}; }
  if(!text.trim()) throw {code:"empty_completion"};
  return {text,truncated:false};
}
let fbToastAt=0;
function noteModelUsed(model, skipped, tier){
  if(!model) return;
  const sk=(skipped||"").split(",").filter(Boolean).map(x=>x.split(":")[0]);
  LAST_AI={model,skipped:sk,tier,at:Date.now()};
  if(sk.length && Date.now()-fbToastAt>15000){ fbToastAt=Date.now(); toast(`${sk.join(" and ")} ${sk.length>1?"were":"was"} busy, so this used ${model}.`); }
  if(SERVER && !$("gemNote").dataset.keep) renderAiBox();
}
function serverSample(input,opts){ return serverCall(input,opts,false); }
serverSample.json = async (input,opts)=>{ const r=await serverCall(input,opts,true); if(r.truncated) throw {code:"invalid_json",text:r.text}; return parseLoose(r.text); };
const serverProvider = () => (SERVER_AI&&SERVER_AI.provider==="anthropic")?"anthropic":"gemini";
function serverAiReady(){ return !!(SERVER_AI && SERVER_AI[serverProvider()] && SERVER_AI[serverProvider()].hasKey); }
async function refreshServerAi(){ try{ SERVER_AI=await fetch("api/settings/ai").then(r=>r.json()); }catch(e){} await loadServerModels(); }
async function loadServerModels(){ const prov=serverProvider(); try{ SERVER_MODELS[prov]=await fetch("api/ai/models?provider="+prov).then(r=>r.json()); }catch(e){} }
function fillModelSelect(sel, list, value){
  const ids=list.map(m=>m.id); const opts=list.slice(); if(value&&!ids.includes(value)) opts.unshift({id:value,label:value+" (current)"});
  sel.innerHTML=opts.map(m=>`<option value="${esc(m.id)}">${esc(m.label&&m.label!==m.id?m.label+" · "+m.id:m.id)}</option>`).join("");
  if(value) sel.value=value;
}
async function putServerAi(body){ const r=await fetch("api/settings/ai",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}); if(!r.ok) throw {code:"upstream_error",message:"Couldn't save settings on your server."}; SERVER_AI=await r.json(); if(body.provider||body.geminiKey||body.anthropicKey) await loadServerModels(); }
function applyProvider(){
  if(SERVER){
    sample = serverAiReady() ? serverSample : null;
    const nc=$("noClaude"); nc.textContent="Card recommendations need an AI engine. Open Settings & backup and add a Google Gemini key (free from Google AI Studio) or an Anthropic API key.";
    nc.hidden=!!sample; renderAiBox(); renderDecks(); return;
  }
  const c=aiCfg(); const gemOk=!inClaude()&&!!c.key;
  if(c.provider==="gemini"&&gemOk) sample=geminiSample;
  else if(claudeSample) sample=claudeSample;
  else if(gemOk) sample=geminiSample;
  else sample=null;
  const nc=$("noClaude");
  nc.textContent = inClaude() ? "Card recommendations need Claude, which isn't available in this view. Open this page in Claude while signed in, and allow it to use Claude when asked." : "Card recommendations need an AI engine. Add a Google Gemini API key under AI engine (it's free from Google AI Studio).";
  nc.hidden = !!sample || (inClaude() && claudeSample===undefined);
  renderAiBox(); renderDecks();
}
function renderAiBox(){
  if(SERVER){
    const prov=serverProvider(); const ui = prov==="anthropic"?"claude":"gemini"; const c=(SERVER_AI&&SERVER_AI[prov])||{};
    document.querySelectorAll("[data-ai]").forEach(b=>{ b.setAttribute("aria-pressed",String(b.dataset.ai===ui)); if(b.dataset.ai==="claude") b.textContent="Claude (API key)"; });
    $("aiGem").hidden=false; $("aiClaudeNote").hidden=true; $("gemInClaude").hidden=true;
    ["gemKey","gemModel","gemFast","gemTest"].forEach(id=>$(id).disabled=false);
    $("gemKey").parentNode.firstChild.textContent = prov==="anthropic"?"Anthropic API key":"Gemini API key";
    $("gemKey").placeholder = c.hasKey ? `Saved (${c.keyHint||"hidden"}). Paste a new key to replace it.` : (prov==="anthropic"?"Paste your key from console.anthropic.com":"Paste your key from Google AI Studio");
    if(c.keyFromEnv) $("gemKey").placeholder="Set by the container's environment variable.";
    $("gemModelInputs").hidden=true; $("srvModels").hidden=false; $("autoFbRow").hidden=false;
    const ml=((SERVER_MODELS[prov]||{}).models)||[];
    if(document.activeElement!==$("gemModelSel")) fillModelSelect($("gemModelSel"), ml, c.model);
    if(document.activeElement!==$("gemFastSel")) fillModelSelect($("gemFastSel"), ml, c.fast);
    $("autoFb").checked = !SERVER_AI || SERVER_AI.autoFallback!==false;
    const link=$("gemTest").nextElementSibling; if(link){ link.href = prov==="anthropic"?"https://console.anthropic.com/settings/keys":"https://aistudio.google.com/apikey"; link.textContent = prov==="anthropic"?"Get an API key":"Get a free key"; }
    if(!$("gemNote").dataset.keep){
      const last = LAST_AI && LAST_AI.skipped.length ? ` Last answer came from ${LAST_AI.model} because ${LAST_AI.skipped.join(", ")} ${LAST_AI.skipped.length>1?"were":"was"} busy.` : "";
      $("gemNote").textContent = (c.hasKey?`Using ${prov==="anthropic"?"Claude":"Gemini"}: ${c.model} (fast: ${c.fast}).${last} `:"")+"Keys are stored on your server only; this page never sees them again after you save.";
    }
    return;
  }
  const c=aiCfg(); const shown = inClaude() ? (c.provider==="gemini"?"gemini":"claude") : (c.provider==="claude"&&claudeSample?"claude":"gemini");
  document.querySelectorAll("[data-ai]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.ai===shown)));
  $("aiGem").hidden = shown!=="gemini";
  $("aiClaudeNote").hidden = shown!=="claude";
  $("aiClaudeNote").textContent = inClaude() ? "Built in when this page runs in Claude. Uses your Claude plan; no key needed." : "Claude isn't built into the self-hosted version. Use Gemini, or ask to add an Anthropic API key option.";
  $("gemInClaude").hidden = !inClaude();
  ["gemKey","gemModel","gemFast","gemTest"].forEach(id=>$(id).disabled=inClaude());
  if(document.activeElement!==$("gemKey")) $("gemKey").value=c.key||"";
  if(document.activeElement!==$("gemModel")) $("gemModel").value=c.model||GEM_DEFAULT.model;
  if(document.activeElement!==$("gemFast")) $("gemFast").value=c.fast||GEM_DEFAULT.fast;
  const chip=$("liveChip");
}
async function testServerAi(){
  const prov=serverProvider(); const note=$("gemNote"); note.dataset.keep="1";
  const body={provider:prov}; const key=$("gemKey").value.trim();
  if(key) body[prov==="anthropic"?"anthropicKey":"geminiKey"]=key;
  const m=($("gemModelSel").value||"").trim(), f=($("gemFastSel").value||"").trim(); body.autoFallback=$("autoFb").checked;
  if(m) body[prov==="anthropic"?"anthropicModel":"geminiModel"]=m;
  if(f) body[prov==="anthropic"?"anthropicFast":"geminiFast"]=f;
  note.innerHTML='<span class="dot"></span> Saving and testing…';
  try{
    await putServerAi(body); $("gemKey").value="";
    if(!serverAiReady()){ note.textContent="Saved. Paste an API key to turn on recommendations."; delete note.dataset.keep; applyProvider(); return; }
    LAST_AI=null; const a=await serverCall('Reply with only this JSON: {"ok":true}',{},true); const mainUsed=LAST_AI; const b=await serverCall('Reply with only this JSON: {"ok":true}',{modelTier:"quick"},true); LAST_AI=mainUsed||LAST_AI;
    if(!/ok/.test(a.text)||!/ok/.test(b.text)) throw {code:"upstream_error",message:"The AI answered, but not as expected. Try again."};
    const used=LAST_AI&&LAST_AI.model, want=SERVER_AI[prov].fast;
    note.textContent = LAST_AI&&LAST_AI.skipped.length ? `Connected, but ${LAST_AI.skipped.join(" and ")} ${LAST_AI.skipped.length>1?"are":"is"} busy right now, so it answered with ${used}. Recommendations will use your main model when it's free and fall back automatically when it isn't.` : `Connected. Recommendations use ${SERVER_AI[prov].model} (and ${want} for quick tasks).`;
  }catch(e){ note.textContent=errMsg(e); }
  applyProvider(); setTimeout(()=>{ delete note.dataset.keep; },100);
}
async function testGemini(){
  if(SERVER) return testServerAi();
  const c=aiCfg(); c.key=$("gemKey").value.trim(); c.model=$("gemModel").value.trim()||GEM_DEFAULT.model; c.fast=$("gemFast").value.trim()||GEM_DEFAULT.fast; c.provider="gemini"; saveAiCfg(c);
  const note=$("gemNote");
  if(!c.key){ note.textContent="Paste your key first."; return; }
  note.innerHTML='<span class="dot"></span> Testing both models…';
  try{
    const a=await gemCall('Reply with only this JSON: {"ok":true}',{},true); const b=await gemCall('Reply with only this JSON: {"ok":true}',{modelTier:"quick"},true);
    if(!/ok/.test(a.text)||!/ok/.test(b.text)) throw {code:"upstream_error"};
    note.textContent="Gemini is connected. Recommendations now use "+c.model+" (and "+c.fast+" for quick tasks).";
  }catch(e){ note.textContent=errMsg(e); }
  applyProvider();
}
const LIVE_ERR = {server_not_connected:"Live data needs this page open in the Claude desktop app.",not_in_manifest:"Browser access wasn't allowed for this page, so live data is off. Reload to be asked again.",cancelled:"Browser access was declined, so live data is off for now.",blocked_by_policy:"Your organization blocks browser access for this page."};

function needClaude(){ if(!sample){ applyProvider(); $("noClaude").hidden=false; $("noClaude").scrollIntoView({block:"center"}); return true; } return false; }
async function liveTry(fn, statusEl){
  if(!LIVE) return null;
  try{ return await fn(); }
  catch(e){ if(isLiveFatal(e)){ LIVE=false; renderLive(); if(statusEl) statusEl.insertAdjacentHTML("beforeend",`<div class="warnbox" style="flex-basis:100%">${esc(LIVE_ERR[e.code]||"Live data stopped working, so prices are estimates.")}</div>`); } return null; }
}
function statusLine(el, txt){ el.innerHTML = `<span class="dot"></span> ${esc(txt)}`; }


function parseList(text){
  const out=[]; let section="";
  for(const raw of String(text).split(/\r?\n/)){
    let l=raw.trim(); if(!l) continue;
    const hdr=l.replace(/^(\/\/|#)\s*/,"").replace(/[:\s]*(\(\d+\))?\s*$/,"").toLowerCase();
    if(/^(\/\/|#)/.test(l) || /^(commanders?|deck|mainboard|main|sideboard|maybeboard|maybe|companion|considering|tokens|lands|creatures|instants|sorceries|artifacts|enchantments|planeswalkers|battles|other)$/.test(hdr)){ section=hdr; continue; }
    const m=l.match(/^(\d+)\s*x?\s+(.+)$/i); if(!m) continue;
    let rest=m[2], cats=[];
    rest=rest.replace(/\[([^\]]*)\]/g,(_,c)=>{ cats.push(...c.split(",").map(s=>s.replace(/\{[^}]*\}/g,"").trim()).filter(Boolean)); return " "; });
    rest=rest.replace(/\^[^^]*\^/g," ").replace(/\*[A-Za-z]+\*/g," ").replace(/\s+\([A-Za-z0-9]{2,8}\)(\s+[\w\-★†]+)?/g," ").replace(/\s+/g," ").trim();
    if(!rest) continue;
    out.push({q:Number(m[1])||1,n:rest,cats,sec:section});
  }
  return out;
}

// ================= collection =================
// Each entry is one card in one place: your general collection (loc "") or a named deck.
const COLL=new Map();           // ckey(name, loc) -> {n, q, t, loc}
let BYNAME=new Map();           // key(name) and front face -> {n, q (every place), locs:[{loc,q}]}
const LOCSEP="\u241f";
function ckey(n,loc){ return (loc?fold(loc).trim()+LOCSEP:"")+key(n); }
let cdb=null, cuid=null, collSync="loading", collErr="", flushing=false, flushT=null;
const dirty=new Set();
let collLimit=150, pendingUpload=null;
function reindexColl(){
  BYNAME=new Map();
  const add=(k,v)=>{ let e=BYNAME.get(k); if(!e){ e={n:v.n,q:0,locs:[]}; BYNAME.set(k,e); } e.q+=v.q; e.locs.push({loc:v.loc||"",q:v.q}); };
  for(const v of COLL.values()){ const k=key(v.n); add(k,v); const f=k.split(" // ")[0]; if(f!==k) add(f,v); }
}
function owned(name){ if(!COLL.size||!name) return null; const k=key(name); return BYNAME.get(k)||BYNAME.get(k.split(" // ")[0])||null; }
// "in Vivi Storm" / "also in Vivi Storm" when some copies sit in a deck.
function ownedWhere(o){ if(!o) return ""; const decks=[...new Set(o.locs.filter(l=>l.loc).map(l=>l.loc))]; if(!decks.length) return ""; return (o.locs.some(l=>!l.loc)?"also in ":"in ")+decks.join(", "); }
function decksList(){ const m=new Map(); for(const v of COLL.values()) if(v.loc){ const e=m.get(v.loc)||{name:v.loc,cards:0,copies:0}; e.cards++; e.copies+=v.q; m.set(v.loc,e); } return [...m.values()].sort((a,b)=>a.name.localeCompare(b.name)); }
function uniqueCards(){ return new Set([...COLL.values()].map(v=>key(v.n))).size; }
const locLabel = loc => loc ? `deck “${loc}”` : "your general collection";
function bucket(k){ const ch=fold(k).charAt(0); return /[a-z]/.test(ch)?ch:"_"; }
function cleanName(n){
  return String(n||"").replace(/\s+\([A-Za-z0-9]{2,8}\)(\s+[\w\-★†]+)?\s*$/,"").replace(/\s\*[A-Za-z]+\*$/,"").replace(/\s+/g," ").replace(/^["']|["']$/g,"").trim();
}
function collMutate(fn, undoLabel){
  const before = undoLabel ? new Map([...COLL].map(([k,v])=>[k,Object.assign({},v)])) : null;
  const touched=fn();
  if(Array.isArray(touched)) touched.forEach(k=>dirty.add(bucket(k)));
  if(touched==="all"){ "abcdefghijklmnopqrstuvwxyz_".split("").forEach(b=>dirty.add(b)); }
  reindexColl(); saveCollLocal(); scheduleFlush(); collLimit=Math.max(collLimit,150);
  renderCollection(); renderCollCount(); renderDecks();
  if(before) return ()=>{ collMutate(()=>{ COLL.clear(); before.forEach((v,k)=>COLL.set(k,v)); return "all"; }); };
}
function collAddMany(list, mode, loc){ // list: [{n,q}]; mode: add | replace (replace only empties that place)
  loc=String(loc||"").trim();
  return collMutate(()=>{
    const t=Date.now(); const touched=[];
    if(mode==="replace"){ for(const [k,v] of [...COLL]) if((v.loc||"")===loc) COLL.delete(k); }
    list.forEach(({n,q})=>{ const k=ckey(n,loc); if(!key(n)) return; const cur=COLL.get(k); if(cur){ cur.q+=q; cur.t=t; } else COLL.set(k,{n,q,t,loc}); touched.push(k); });
    return mode==="replace"?"all":touched;
  }, true);
}
function collSet(name,q,loc){
  loc=String(loc||"").trim();
  return collMutate(()=>{ const k=ckey(name,loc); const cur=COLL.get(k); if(q<=0){ COLL.delete(k); } else if(cur){ cur.q=q; } else COLL.set(k,{n:name,q,t:Date.now(),loc}); return [k]; }, q<=0);
}
function deleteLocation(loc){ return collMutate(()=>{ for(const [k,v] of [...COLL]) if((v.loc||"")===loc) COLL.delete(k); return "all"; },true); }
function moveLocation(from,to){ return collMutate(()=>{ const t=Date.now(); for(const [k,v] of [...COLL]) if((v.loc||"")===from){ COLL.delete(k); const nk=ckey(v.n,to); const cur=COLL.get(nk); if(cur) cur.q+=v.q; else COLL.set(nk,{n:v.n,q:v.q,t,loc:to}); } return "all"; },true); }
// "100 cards (82 different)" when copies and unique names differ, else "82 cards".
function cardCount(list){ const copies=list.reduce((a,c)=>a+(Number(c.q)||1),0), uniq=list.length; return copies===uniq ? `${uniq.toLocaleString()} card${uniq===1?"":"s"}` : `${copies.toLocaleString()} cards (${uniq.toLocaleString()} different)`; }
function clearCollection(){ return collMutate(()=>{ COLL.clear(); return "all"; },true); }
const collTuple = v => [v.n,v.q,v.t||0,v.loc||""];
function collLoadTuples(list){ (list||[]).forEach(([n,q,t,loc])=>{ if(!n) return; loc=String(loc||""); COLL.set(ckey(n,loc),{n,q:Number(q)||1,t:Number(t)||0,loc}); }); }
function saveCollLocal(){ try{ localStorage.setItem("cforge.collection", JSON.stringify([...COLL.values()].map(collTuple))); }catch(e){} }
function loadCollLocal(){ try{ collLoadTuples(JSON.parse(localStorage.getItem("cforge.collection")||"[]")); }catch(e){} reindexColl(); }
function setSync(st,err){ collSync=st; collErr=err||""; renderSyncChip(); }
function scheduleFlush(){ clearTimeout(flushT); flushT=setTimeout(flushColl,900); }
async function flushColl(){
  if(SERVER){
    if(flushing||!dirty.size) return; flushing=true; setSync("saving"); dirty.clear();
    try{ const r=await fetch("api/collection",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:[...COLL.values()].map(collTuple)})}); if(!r.ok) throw 0; setSync("cloud"); }
    catch(e){ setSync("error","Couldn't reach your server."); "_".split("").forEach(b=>dirty.add(b)); }
    flushing=false; if(dirty.size) scheduleFlush(); return;
  }
  if(!cdb||!cuid||flushing||!dirty.size) return;
  flushing=true; setSync("saving");
  try{
    while(dirty.size){
      const b=[...dirty][0]; dirty.delete(b);
      const items=[]; for(const [k,v] of COLL) if(bucket(k)===b) items.push(collTuple(v));
      const ref=cdb.doc(`data/users/${cuid}/coll-${b}`);
      if(items.length) await ref.set({items}); else await ref.delete();
    }
    setSync("cloud");
  }catch(e){ setSync("error", e&&e.code==="quota_exceeded"?"Your account's storage for this page is full.":e&&e.code==="invalid_argument"?"One letter of your collection is too large to save in one piece.":"Couldn't reach your account just now."); }
  flushing=false;
  if(dirty.size) scheduleFlush();
}
// Claude's storage returns read-only (frozen) objects; anything the page edits later must be a plain copy.
function plainCopy(x){ try{ return JSON.parse(JSON.stringify(x)); }catch(e){ return x; } }
async function initCollectionStore(){
  if(SERVER){
    try{
      const j=await fetch("api/collection").then(r=>r.json());
      // The server's list always wins, so cards deleted on one device don't come back from another browser's copy.
      COLL.clear(); collLoadTuples(j.items); reindexColl(); saveCollLocal(); setSync("cloud");
    }catch(e){ setSync("error","Couldn't reach your server."); }
    await loadKeptCards();
    await loadMetaRemote();
    await loadSnapshot();
    renderCollection(); renderCollCount(); renderDecks(); return;
  }
  try{
    const db=await window.claude.use("db"); const user=await window.claude.use("user");
    if(!db||!user){ setSync("local"); return; }
    const id=await user.id(); if(!id){ setSync("local"); return; }
    cdb=db; cuid=id;
    const snap=await db.collection("data/users/"+id).get();
    snap.docs.filter(d=>d.exists&&/^cards-/.test(d.id)).forEach(d=>{ ((d.data()||{}).items||[]).forEach(([k,c])=>{ if(k&&c&&c.name&&!CARDDB[k]) CARDDB[k]=plainCopy(c); }); });
    const docs=snap.docs.filter(d=>d.exists&&/^coll-/.test(d.id));
    if(docs.length){
      COLL.clear();
      docs.forEach(d=>{ const body=d.data()||{}; collLoadTuples(body.items); });
      reindexColl(); saveCollLocal(); setSync("cloud");
    } else if(COLL.size){
      "abcdefghijklmnopqrstuvwxyz_".split("").forEach(b=>dirty.add(b)); setSync("saving"); await flushColl();
    } else setSync("cloud");
  }catch(e){ setSync("local"); }
  await loadMetaRemote();
  await loadSnapshot();
  renderCollection(); renderCollCount(); renderDecks();
}
function renderSyncChip(){
  const el=$("collSync"); if(!el) return;
  const t={loading:"Loading…",cloud:SERVER?"Saved on your server":"Saved to your Claude account",saving:"Saving…",local:"Saved in this browser only",error:collErr+" Saved in this browser for now."}[collSync]||"";
  el.className="sync "+collSync; el.lastElementChild.textContent=t;
}
function renderCollCount(){ const el=$("collCount"); if(el) el.textContent = COLL.size? " "+uniqueCards().toLocaleString() : ""; }
function renderCollection(){
  if(!$("collectionView")) return;
  renderSyncChip(); renderCollCount();
  let copies=0; COLL.forEach(v=>copies+=v.q);
  const decks=decksList();
  renderDest(); renderLocFilter(decks); renderDecks();
  $("collStats").innerHTML = `<div><b>${uniqueCards().toLocaleString()}</b><span>different cards</span></div><div><b>${copies.toLocaleString()}</b><span>total copies</span></div><div><b>${decks.length}</b><span>deck${decks.length===1?"":"s"}</span></div>`
  const q=fold($("collSearch").value.trim()), sort=$("collSort").value, where=$("collLoc").value||"*", place=where==="__gen"?"":where;
  let rows=[...COLL.values()]; if(where!=="*") rows=rows.filter(v=>(v.loc||"")===place); if(q) rows=rows.filter(v=>fold(v.n).includes(q));
  const cg=sort==="color", tg=sort==="type";
  const cmdSet=tg&&where!=="*"&&where!=="__gen"?new Set(deckCommanders(place).map(key)):null;
  const allRows=rows;
  if(COLLCF.size) rows=rows.filter(v=>COLLCF.has(colorGroup(v.n)));
  rows.sort(tg?(a,b)=>typeGroup(a.n,cmdSet)-typeGroup(b.n,cmdSet)||cardMv(a.n)-cardMv(b.n)||a.n.localeCompare(b.n):cg?(a,b)=>colorGroup(a.n)-colorGroup(b.n)||ciKey(a.n).localeCompare(ciKey(b.n))||a.n.localeCompare(b.n):sort==="qty"?(a,b)=>b.q-a.q||a.n.localeCompare(b.n):sort==="recent"?(a,b)=>(b.t||0)-(a.t||0)||a.n.localeCompare(b.n):(a,b)=>a.n.localeCompare(b.n));
  loadCollColors([...COLL.values()]);
  renderColorBar(allRows);
  const inDeck=new Set();
  if(!COLL.size){ $("collTable").innerHTML='<div class="empty">No cards yet. Upload a spreadsheet or add cards above, and your decks will start showing what you own and where.</div>'; return; }
  if(!rows.length){ $("collTable").innerHTML=`<div class="empty">${q?"No cards match that search here.":COLLCF.size?"No cards of those colors here.":"Nothing here yet."}</div>`; return; }
  const row=v=>{ const d=CARDDB[key(v.n)];
    return `<div class="crow"><span class="cn"><span class="cnl">${cardLink(v.n)}${where==="*"&&v.loc?` <span class="tag deckloc">${esc(v.loc)}</span>`:""}</span>${d&&d.type?`<span class="ctype">${esc(d.type)}</span>`:""}</span><span class="ccost">${d&&d.mana?pips(d.mana):""}</span><span class="step-q"><button type="button" data-cq="${esc(ckey(v.n,v.loc))}" data-d="-1" aria-label="One fewer ${esc(v.n)}">−</button><span>${v.q}</span><button type="button" data-cq="${esc(ckey(v.n,v.loc))}" data-d="1" aria-label="One more ${esc(v.n)}">+</button></span><button type="button" class="btn small ghost" data-crm="${esc(ckey(v.n,v.loc))}">Remove</button></div>`; };
  const vis=rows.slice(0,collLimit);
  let html="";
  if(tg){
    const tot={}; rows.forEach(v=>{ const g=typeGroup(v.n,cmdSet); const t=tot[g]||(tot[g]={cards:0,copies:0}); t.cards++; t.copies+=v.q; });
    const secs={}; vis.forEach(v=>{ const g=typeGroup(v.n,cmdSet); (secs[g]=secs[g]||[]).push(v); });
    html=`<div class="tgrid">${Object.keys(secs).map(Number).sort((a,b)=>a-b).map(g=>`<section class="tsec t${g}"><header><h3>${TYPE_GROUPS[g]}</h3><span class="cnt">${tot[g].copies.toLocaleString()}</span></header>${secs[g].map(v=>typeRow(v,where,inDeck)).join("")}</section>`).join("")}</div>`;
  } else if(cg){
    const tot={}; rows.forEach(v=>{ const g=colorGroup(v.n); const t=tot[g]||(tot[g]={cards:0,copies:0}); t.cards++; t.copies+=v.q; });
    let cur=-1, open=false;
    vis.forEach(v=>{ const g=colorGroup(v.n);
      if(g!==cur){ if(open) html+="</div></section>"; cur=g; open=true;
        html+=`<section class="cgsec g${g}"><header class="cghead">${groupSym(g)}<h3>${COLOR_GROUPS[g]}</h3><span class="cnt">${tot[g].cards.toLocaleString()} card${tot[g].cards===1?"":"s"} · ${tot[g].copies.toLocaleString()} cop${tot[g].copies===1?"y":"ies"}</span></header><div class="cgbody">`; }
      html+=row(v); });
    if(open) html+="</div></section>";
  } else html=`<div class="cglist">${vis.map(row).join("")}</div>`;
  $("collTable").innerHTML = html
    + (rows.length>collLimit?`<div class="row" style="padding:10px 0"><button type="button" class="btn small" id="collMore">Show ${Math.min(150,rows.length-collLimit)} more</button><span class="note">Showing ${collLimit} of ${rows.length.toLocaleString()}</span></div>`:"");
}
// ---------- sort by color ----------
const COLLCF=new Set();   // color groups the card list is filtered to (empty = all)
function groupSym(g){ return g<=4?manaSym("WUBRG"[g]):g===5?manaSym("M"):g===6?manaSym("C"):g===7?manaSym("L"):manaSym("Q"); }
function renderColorBar(rows){
  const el=$("collColors"); if(!el) return;
  const cnt={}; rows.forEach(v=>{ const g=colorGroup(v.n); cnt[g]=(cnt[g]||0)+v.q; });
  const groups=[0,1,2,3,4,5,6,7].concat(cnt[8]?[8]:[]);
  el.innerHTML=groups.map(g=>`<button type="button" class="cbtn" data-cg="${g}" aria-pressed="${COLLCF.has(g)}" title="${COLOR_GROUPS[g]}">${groupSym(g)}<span>${(cnt[g]||0).toLocaleString()}</span></button>`).join("")
    + (COLLCF.size?`<button type="button" class="btn small ghost" data-cg="all">Show all colors</button>`:"");
}
const COLOR_GROUPS=["White","Blue","Black","Red","Green","Multicolor","Colorless","Lands","Color not known yet"];
// ---------- sort by card type (Archidekt-style columns) ----------
const TYPE_GROUPS=["Commander","Planeswalkers","Battles","Creatures","Instants","Sorceries","Artifacts","Enchantments","Lands","Other","Type not known yet"];
// Front face decides (a "Instant // Land" card is an instant); creatures win over artifact/enchantment.
function typeGroup(n,cmds){
  if(cmds&&cmds.has(key(n))) return 0; if(BASIC_NAMES.test(n)) return 8;
  const d=CARDDB[key(n)]; if(!d||!d.type) return 10; const t=d.type.split("//")[0];
  return /Planeswalker/.test(t)?1:/\bBattle\b/.test(t)?2:/Creature/.test(t)?3:/\bLand\b/.test(t)?8:/Instant/.test(t)?4:/Sorcery/.test(t)?5:/Artifact/.test(t)?6:/Enchantment/.test(t)?7:9;
}
function cardMv(n){ const d=CARDDB[key(n)]; return d&&!BASIC_NAMES.test(n)?(Number(d.mv)||0):99; }
function typeRow(v,where,inDeck){
  const d=CARDDB[key(v.n)], k=esc(ckey(v.n,v.loc));
  return `<div class="trow" data-peek="${esc(v.n)}"><span class="tq">${v.q}</span><span class="tn">${cardLink(v.n)}${where==="*"&&v.loc?` <span class="tag deckloc">${esc(v.loc)}</span>`:""}${inDeck.has(key(v.n))?' <span class="tag info">In build</span>':""}</span><span class="ccost">${d&&d.mana?pips(d.mana):""}</span><span class="tact"><button type="button" data-cq="${k}" data-d="-1" aria-label="One fewer ${esc(v.n)}">−</button><button type="button" data-cq="${k}" data-d="1" aria-label="One more ${esc(v.n)}">+</button><button type="button" data-crm="${k}" aria-label="Remove ${esc(v.n)}">×</button></span></div>`;
}
// Card picture on hover (self-hosted only: pictures come from Scryfall's image server, which the Claude version can't load).
function cardImg(n){ const d=CARDDB[key(n)]; return (d&&d.img)||("https://api.scryfall.com/cards/named?format=image&version=normal&exact="+encodeURIComponent(n)); }
let peekEl=null;
function peek(e){
  if(!SERVER||!document.body||!document.createElement) return;
  const r=e.target.closest&&e.target.closest("[data-peek]");
  if(!r||(window.matchMedia&&window.matchMedia("(hover: none)").matches)){ if(peekEl) peekEl.hidden=true; return; }
  if(!peekEl){ peekEl=document.createElement("img"); peekEl.className="cardpeek"; peekEl.alt=""; peekEl.onload=()=>peekEl.classList.add("ok"); peekEl.onerror=()=>peekEl.classList.remove("ok"); document.body.appendChild(peekEl); }
  const src=cardImg(r.dataset.peek); if(peekEl.dataset.src!==src){ peekEl.dataset.src=src; peekEl.classList.remove("ok"); peekEl.src=src; }
  const W=244, H=340, x=e.clientX+18+W>innerWidth?e.clientX-W-18:e.clientX+18, y=Math.max(8,Math.min(innerHeight-H-8,e.clientY-H/2));
  peekEl.style.left=x+"px"; peekEl.style.top=y+"px"; peekEl.hidden=false;
}
function cardCi(n){ const d=CARDDB[key(n)]; if(d) return d.ci; const c=cmdInfo(n); return c?c.ci.split("").filter(Boolean):null; }
function colorGroup(n){ if(BASIC_NAMES.test(n)) return 7; const d=CARDDB[key(n)]; if(d&&isLandCard(n,d)) return 7; const ci=cardCi(n); if(!ci) return 8; return ci.length>1?5:ci.length?"WUBRG".indexOf(ci[0]):6; }
function ciKey(n){ const ci=cardCi(n)||[]; return ["W","U","B","R","G"].filter(c=>ci.includes(c)).join(""); }
let colorsLoading=false;
let COLL_LOOKUP_OK=false;   // Claude version: whole-collection lookups only after a click
async function loadCollColors(rows){
  if(colorsLoading||!LIVE) { if(!LIVE&&($("collSort").value==="color"||COLLCF.size)&&rows.some(v=>colorGroup(v.n)===8)) $("collNote").textContent="Colors and mana costs need live card data, so some cards show as “not known yet”."; return; }
  const need=[...new Set(rows.filter(v=>!CARDDB[key(v.n)]&&!SCRY_MISS.has(key(v.n))&&!BASIC_NAMES.test(v.n)).map(v=>v.n))]; if(!need.length){ $("collNote").textContent=""; return; }
  if(!SERVER&&!COLL_LOOKUP_OK){ $("collNote").innerHTML=`${need.length.toLocaleString()} card${need.length===1?" has":"s have"} no details yet. <button type="button" class="linkish" id="collLookup">Look ${need.length===1?"it":"them"} up</button> (uses the Claude app's browser and can take a while), or import a fresh backup from Unraid.`; return; }
  COLL_LOOKUP_OK=false;
  colorsLoading=true;
  await liveTry(()=>scryNames(need,(d,t)=>{ if(t>40) $("collNote").textContent=`Looking up your cards once (they're kept for next time)… ${d} / ${t}`; },true));
  colorsLoading=false; $("collNote").textContent=""; renderCollection();
}
function collRows(){ const w=$("collLoc").value||"*", place=w==="__gen"?"":w; return [...COLL.values()].filter(v=>w==="*"||(v.loc||"")===place).sort((a,b)=>(a.loc||"").localeCompare(b.loc||"")||a.n.localeCompare(b.n)); }
function collCSV(){ const q=s=>'"'+String(s).replace(/"/g,'""')+'"'; return "Quantity,Name,Location\n"+collRows().map(v=>v.q+","+q(v.n)+","+q(v.loc||"General collection")).join("\n"); }
function collText(){
  const where=$("collLoc")?$("collLoc").value:"*";
  if(where&&where!=="*"&&where!=="__gen"&&decksList().some(d=>d.name===where)) return deckPrintGroups(where).flatMap(g=>g.cards.map(v=>v.q+" "+v.n)).join("\n");
  return collRows().map(v=>v.q+" "+v.n).join("\n");
}
// Where new cards go: general collection, an existing deck, or a new deck you name.
function renderDest(){
  const sel=$("collDest"); if(!sel) return; const cur=sel.value; const decks=decksList();
  sel.innerHTML=`<option value="">General collection</option>${decks.length?`<optgroup label="Decks">${decks.map(d=>`<option value="${esc(d.name)}">${esc(d.name)} (${d.copies})</option>`).join("")}</optgroup>`:""}<option value="__new">New deck…</option>`;
  sel.value = Array.from(sel.options||[]).some(o=>o.value===cur) ? cur : (cur==="__new" ? "__new" : "");
  $("collDestName").hidden = sel.value!=="__new";
}
function currentDest(){ const v=$("collDest").value; if(v!=="__new") return {ok:true,loc:v}; const n=($("collDestName").value||"").trim().slice(0,80); return n?{ok:true,loc:n}:{ok:false}; }
function needDest(){ const d=currentDest(); if(!d.ok){ $("collDestName").focus(); toast("Name the deck first, in “Where are these cards?”."); } return d; }
function afterDest(loc){ if($("collDest").value==="__new"){ $("collDestName").value=""; renderDest(); $("collDest").value=loc; renderDest(); } }
function renderLocFilter(decks){
  const sel=$("collLoc"); if(!sel) return; const cur=sel.value||"*";
  const gen=[...COLL.values()].filter(v=>!v.loc).reduce((a,v)=>a+v.q,0);
  sel.innerHTML=`<option value="*">Everything</option><option value="__gen">General collection (${gen})</option>${decks.map(d=>`<option value="${esc(d.name)}">${esc(d.name)} (${d.copies})</option>`).join("")}`;
  sel.value=Array.from(sel.options||[]).some(o=>o.value===cur)?cur:"*";
  const isDeck=sel.value!=="*"&&sel.value!=="__gen"&&sel.value!=="";
  if($("locActions")) $("locActions").hidden=!isDeck;
}

// ================= deck shelf (decks kept in My collection) =================
// Per-deck extras live in DECKMETA[deckName]: {commanders:[], desc:{...}, descSig, descAt, sugg:{...}, suggSig, suggAt}.
let DECKMETA={}, OPENDECK=null, metaT=null;
const DECKBUSY={}, DECKERR={};
const deckEntries = loc => [...COLL.values()].filter(v=>v.loc===loc);
const deckCopies = loc => deckEntries(loc).reduce((a,v)=>a+v.q,0);
function hashStr(s){ let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return (h>>>0).toString(36); }
// Changes whenever the deck's cards or commander change, so saved write-ups can say they're out of date.
function deckSig(loc){ return hashStr(deckEntries(loc).map(v=>v.q+" "+key(v.n)).sort().join("|")+"#"+deckCommanders(loc).map(key).join("+")); }
let CMDSET=null;
function isCommanderName(n){ if(!CMDSET&&CMDS.length) CMDSET=new Set(CMDS.flatMap(c=>{ const k=key(c.n); return [k,k.split(" // ")[0]]; })); const k=key(n); return !!CMDSET&&(CMDSET.has(k)||CMDSET.has(k.split(" // ")[0])); }
// Commander lookups by name (an index, built once: scanning ~3,000 commanders per call made My collection take seconds).
let CMDINDEX=null;
function cmdInfo(n){
  if(!CMDINDEX||CMDINDEX.size===0&&CMDS.length){ CMDINDEX=new Map(); CMDS.forEach(c=>{ const k=key(c.n); if(!CMDINDEX.has(k)) CMDINDEX.set(k,c); const f=k.split(" // ")[0]; if(!CMDINDEX.has(f)) CMDINDEX.set(f,c); }); }
  const k=key(n); return CMDINDEX.get(k)||CMDINDEX.get(k.split(" // ")[0])||null;
}
function commanderCandidates(loc){
  return deckEntries(loc).filter(v=>{ const d=CARDDB[key(v.n)]; return isCommanderName(v.n)||(d&&/legendary/i.test(d.type)&&/creature|planeswalker/i.test(d.type)); }).map(v=>v.n).sort((a,b)=>a.localeCompare(b));
}
function deckCommanders(loc){
  const m=DECKMETA[loc]||{}, here=new Set(deckEntries(loc).map(v=>key(v.n)));
  if(m.commanders&&m.commanders.length) return m.commanders.filter(n=>here.has(key(n)));
  const c=commanderCandidates(loc); return c.length===1?c:[];
}
function deckColors(loc){
  const ci=new Set();
  deckCommanders(loc).forEach(n=>{ const d=CARDDB[key(n)]; const c=cmdInfo(n); ((d&&d.ci)||(c?c.ci.split(""):[])).forEach(x=>ci.add(x)); });
  return ["W","U","B","R","G"].filter(x=>ci.has(x));
}
function deckStats(loc){
  const e=deckEntries(loc); let value=0, priced=0, lands=0, mvSum=0, mvN=0, gc=0;
  e.forEach(v=>{ const d=CARDDB[key(v.n)]; if(d&&d.usd!=null){ value+=d.usd*v.q; priced++; } const isLand=BASIC_NAMES.test(v.n)||(d&&/\bLand\b/.test(d.type)&&!/Creature/.test(d.type)); if(isLand) lands+=v.q; else if(d){ mvSum+=d.mv*v.q; mvN+=v.q; } if(isGC(v.n)||(d&&d.gc)) gc++; });
  return {copies:deckCopies(loc), value, priced, known:e.filter(v=>CARDDB[key(v.n)]).length, total:e.length, lands, avgMv:mvN?mvSum/mvN:null, gc};
}
// ---- bracket for decks in the collection: official rules in code, plus the AI estimate when there's a write-up ----
const MLD_CARDS=new Set(["Armageddon","Ravages of War","Catastrophe","Decree of Annihilation","Jokulhaups","Obliterate","Ruination","Sunder","Boom // Bust","Wildfire","Impending Disaster","Destructive Force","Global Ruin","Keldon Firebombers","Epicenter","Desolation Angel","Rising Waters","Winter Orb","Static Orb","Back to Basics","Blood Moon","Magus of the Moon","Contamination","Hokori, Dust Drinker","Tangle Wire","Thoughts of Ruin","Numot, the Devastator","Burning of Xinye","Devastation","Apocalypse","Acid Rain","Flashfires","Myojin of Infinite Rage"].map(n=>n.toLowerCase()));
const MLD_RE=/\b(destroy|exile|return) all (nonbasic )?lands\b|each player sacrifices (all|half the|\w+) lands|lands don't untap|players can't play lands/i;
const XTURN_RE=/takes? (an|two|\w+) extra turns? after this one/i;
function cardFacts(n){ const d=CARDDB[key(n)], t=(d&&d.text)||""; return {gc:isGC(n)||!!(d&&d.gc), mld:MLD_CARDS.has(key(n))||MLD_RE.test(t), xturn:XTURN_RE.test(t)}; }
function deckBracket(loc){
  const names=[...new Set(deckEntries(loc).map(v=>v.n).concat(deckCommanders(loc)))];
  const gc=[], mld=[], xt=[]; names.forEach(n=>{ const f=cardFacts(n); if(f.gc) gc.push(n); if(f.mld) mld.push(n); if(f.xturn) xt.push(n); });
  const m=DECKMETA[loc]||{}, sig=deckSig(loc);
  let cb=m.combos&&m.combos.sig===sig?m.combos:null;
  // the data snapshot's combos (made for this deck on Unraid) count too
  const sc=SNAP&&SNAP.combos&&SNAP.combos[loc];
  if(!cb&&sc&&Array.isArray(sc.included)){ const here=new Set(deckEntries(loc).map(v=>key(v.n))); cb={list:sc.included.filter(v=>v.cards.length===2&&v.cards.every(n=>here.has(key(n)))&&(v.makes||[]).some(x=>/infinite|win the game/i.test(x))).map(v=>v.cards.join(" + "))}; }
  const two=cb?cb.list:[];
  let floor=1; const why=[];
  if(gc.length){ floor=Math.max(floor,gc.length>3?4:3); why.push(`${gc.length} Game Changer${gc.length>1?"s":""} (${gc.slice(0,6).join(", ")}${gc.length>6?"…":""})`+(gc.length>3?": more than 3 means bracket 4":"")); }
  if(mld.length){ floor=Math.max(floor,4); why.push(`mass land denial (${mld.join(", ")}) means bracket 4`); }
  if(xt.length){ floor=Math.max(floor,xt.length>=3?4:2); why.push(`${xt.length} extra-turn card${xt.length>1?"s":""} (${xt.join(", ")})${xt.length>=3?": enough to chain, so bracket 4":""}`); }
  if(two.length){ floor=Math.max(floor,3); why.push(`two-card combo${two.length>1?"s":""}: ${two.slice(0,3).join("; ")}${two.length>3?"…":""} (bracket 3 at least, 4 if it can win early)`); }
  const ai=m.desc&&Number(m.desc.bracket)&&m.descSig===sig?Math.round(Number(m.desc.bracket)):null;
  const level=Math.min(5,Math.max(floor, ai||0, 2));
  return {level, floor, ai, gc, mld, xt, combos:two, combosChecked:!!cb, why, name:BRACKETS[level].name};
}
const bracketBadge = b => `<span class="bkt b${b.level}" title="${esc("Bracket "+b.level+" · "+b.name+(b.why.length?": "+b.why.join("; "):""))}">B${b.level}<span>· ${esc(b.name)}</span></span>`;
// Two-card combos fully in the deck, from Commander Spellbook (needs live data). Cached per deck until the cards change.
const COMBOBUSY={};
async function checkDeckCombos(loc){
  if(!LIVE||COMBOBUSY[loc]) return; const m=DECKMETA[loc]||{}, sig=deckSig(loc); if(m.combos&&m.combos.sig===sig) return;
  if(!SERVER) return;   // in Claude the snapshot's combos are used instead (deckBracket)
  const names=[...new Set(deckEntries(loc).filter(v=>!BASIC_NAMES.test(v.n)).map(v=>v.n).concat(deckCommanders(loc)))]; if(names.length<10) return;
  COMBOBUSY[loc]=true; const has=new Set(names.flatMap(n=>[key(n),key(n).split(" // ")[0]])); const ci=(deckColors(loc).join("")||"wubrg").toLowerCase();
  const list=[]; const seen=new Set();
  try{
    for(let i=0;i<names.length;i+=45){
      const q=`coloridentity<=${ci} (${names.slice(i,i+45).map(n=>'card="'+n.replace(/"/g,"")+'"').join(" or ")})`;
      const j=await browserGet("https://backend.commanderspellbook.com/variants/?format=json&limit=100&ordering=-popularity&q="+encodeURIComponent(q));
      (j.results||[]).forEach(v=>{ if(seen.has(v.id)) return; seen.add(v.id); const cards=(v.uses||[]).map(u=>u.card&&u.card.name).filter(Boolean); if(cards.length===2&&cards.every(n=>has.has(key(n))||has.has(key(n).split(" // ")[0]))&&(!v.legalities||v.legalities.commander!==false)&&(v.produces||[]).some(p=>/infinite|win the game/i.test(p.feature&&p.feature.name||""))) list.push(cards.join(" + ")); });
    }
    setMeta(loc,{combos:{sig,list:[...new Set(list)],at:Date.now()}});
  }catch(e){ if(isLiveFatal(e)){ LIVE=false; renderLive(); } }
  delete COMBOBUSY[loc]; renderDecks();
}
function setMeta(loc,patch){ DECKMETA[loc]=Object.assign({},DECKMETA[loc]||{},patch); persistMeta(); }
function persistMeta(){ try{ localStorage.setItem("cforge.deckmeta",JSON.stringify(DECKMETA)); }catch(e){} clearTimeout(metaT); metaT=setTimeout(pushMeta,600); }
async function pushMeta(){ try{ if(SERVER) await fetch("api/decks",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({decks:DECKMETA})}); else if(cdb&&cuid) await cdb.doc(`data/users/${cuid}/meta-decks`).set({decks:DECKMETA}); }catch(e){} }
function loadMetaLocal(){ try{ DECKMETA=JSON.parse(localStorage.getItem("cforge.deckmeta")||"{}")||{}; }catch(e){ DECKMETA={}; } }
async function loadMetaRemote(){
  try{
    if(SERVER){ const j=await fetch("api/decks").then(r=>r.json()); if(j&&j.decks&&typeof j.decks==="object") DECKMETA=j.decks; }
    else if(cdb&&cuid){ const d=await cdb.doc(`data/users/${cuid}/meta-decks`).get(); if(d.exists) DECKMETA=plainCopy((d.data()||{}).decks||{}); }
    try{ localStorage.setItem("cforge.deckmeta",JSON.stringify(DECKMETA)); }catch(e){}
  }catch(e){}
  renderDecks();
}
function renameDeck(from,to){
  to=String(to||"").trim().slice(0,80); if(!to||to===from) return false;
  const undo=moveLocation(from,to);
  if(DECKMETA[from]){ DECKMETA[to]=Object.assign({},DECKMETA[to]||{},DECKMETA[from]); delete DECKMETA[from]; persistMeta(); }
  if(OPENDECK===from) OPENDECK=to;
  if($("collLoc").value===from){ renderCollection(); $("collLoc").value=to; }
  return undo;
}
// The deck list for AI prompts, followed by facts the app has checked itself (so the AI doesn't answer them from memory).
function deckListText(loc){
  const em=edhMap((SNAP&&SNAP.edh&&SNAP.edh[deckSlug(loc)])||EDHLIVE[deckSlug(loc)]);
  const list=deckEntries(loc).sort((a,b)=>a.n.localeCompare(b.n)).map(v=>{ const d=CARDDB[key(v.n)], f=cardFacts(v.n), e=em.get(key(v.n)), r=BASIC_NAMES.test(v.n)?[]:[...cardRoles(v.n)].filter(x=>x!=="land"), tx=BASIC_NAMES.test(v.n)?"":shortText(v.n);
    return `${v.q} ${v.n}${d?` | ${d.type}${d.mana?" "+d.mana:""}`:""}${f.gc?" | GAME CHANGER":""}${r.length?" | "+r.join("/"):""}${em.size&&!BASIC_NAMES.test(v.n)?" | "+(e?`EDHREC: in ${e.inc}% of decks`:"EDHREC: not listed"):""}${tx?" | "+tx:""}`; }).join("\n");
  return list+"\n\n"+deckFacts(loc);
}
function deckFacts(loc){
  const b=deckBracket(loc), none="none";
  return `CHECKED BY THE APP (exact, from the official lists; trust these over your memory and never contradict them):
- Game Changers in this deck (official list of ${GAME_CHANGERS.length} cards, checked against every card in the list): ${b.gc.length?[...b.gc].sort().join(", ")+` (${b.gc.length} total)`:none}. No other card in this deck is a Game Changer.
- Mass land denial: ${b.mld.length?b.mld.join(", "):none}.
- Extra-turn cards: ${b.xt.length?b.xt.join(", "):none}.
- Two-card combos (Commander Spellbook): ${b.combosChecked?(b.combos.length?b.combos.join("; "):none):"not checked yet"}.
- Bracket by the official rules: at least ${b.floor<2?"1 (1 or 2)":b.floor}. Game Changers: 0 for brackets 1-2, up to 3 for bracket 3, 4 or more means bracket 4.`;
}
function deckCmdText(loc){ const c=deckCommanders(loc); return c.length ? c.map(n=>{ const d=CARDDB[key(n)]; return n+(d&&d.text?" — "+d.text.replace(/\n/g," "):""); }).join(" | ") : "not set; infer the most likely commander from the list"; }
const firstObj = r => Array.isArray(r) ? (r.find(x=>x&&typeof x==="object"&&!Array.isArray(x))||{}) : (r&&typeof r==="object"?r:{});
const arr = (x,n) => (Array.isArray(x)?x:x?[x]:[]).map(v=>typeof v==="object"&&v?(v.text||v.name||v.n||JSON.stringify(v)):String(v)).filter(Boolean).slice(0,n||8);
async function loadDeckData(loc){ if(LIVE){ await liveTry(()=>scryNames(deckEntries(loc).map(v=>v.n))); } renderDecks(); if(LIVE&&OPENDECK===loc) checkDeckCombos(loc); }
async function describeDeck(loc){
  if(needClaude()) return;
  DECKBUSY[loc]="desc"; delete DECKERR[loc]; renderDecks();
  try{
    await loadDeckData(loc);
    const r=firstObj(await sample.json(`You are an expert Magic: The Gathering Commander player. Explain how this player's deck works, based only on the cards in it.
COMMANDER: ${deckCmdText(loc)}
DECK (${deckCopies(loc)} cards, "count name | type cost"):
${deckListText(loc)}

Reply with only one JSON object:
{"style":"3-6 word archetype, e.g. Izzet spellslinger storm","summary":"3-4 sentences on how the deck plays and wins, naming key cards","phases":["Early game: ...","Mid game: ...","Late game: ..."],"winCons":["2-4 concrete ways it wins, naming the cards"],"engines":["2-4 key synergies or engines, naming the cards"],"strengths":["2-3 short points"],"weaknesses":["2-3 short points"],"bracket":<estimated Commander bracket 1-5>,"bracketWhy":"one sentence"}`,{modelTier:"default"}));
    const desc={style:String(r.style||r.archetype||""),summary:String(r.summary||r.description||r.overview||""),phases:arr(r.phases||r.plan,4),winCons:arr(r.winCons||r.wincons||r.win_conditions,5),engines:arr(r.engines||r.synergies,5),strengths:arr(r.strengths,4),weaknesses:arr(r.weaknesses,4),bracket:Number(r.bracket)||null,bracketWhy:String(r.bracketWhy||r.bracket_why||"")};
    if(!desc.summary) throw {code:"no_desc",message:"The AI's answer didn't include a description. Try Regenerate."};
    setMeta(loc,{desc,descSig:deckSig(loc),descAt:Date.now(),descModel:(LAST_AI&&LAST_AI.model)||""});
  }catch(e){ if(!(e&&e.code==="cancelled")) DECKERR[loc]={part:"desc",msg:errMsg(e)}; }
  delete DECKBUSY[loc]; renderDecks();
}
// ================= Upgrade engine: numbers pick the candidates, the AI picks and explains =================
// EDHREC data for a deck: the snapshot (Unraid, or imported into Claude) first, else a live lookup.
let SNAP=null;                 // {at, edh:{slug:digest}, combos:{deck:{included,almost}}, commanders, ...}
const EDHLIVE={};
const deckSlug = loc => deckCommanders(loc).map(slugify).sort().join("-");
async function loadSnapshot(){
  if(SERVER){ try{ const j=await fetch("api/snapshot/data").then(r=>r.json()); SNAP=j.snapshot||null; }catch(e){} return; }
  if(!cdb||!cuid) return;
  try{
    const docs=(await cdb.collection("data/users/"+cuid).get()).docs.filter(d=>d.exists&&/^snap-/.test(d.id));
    const meta=docs.find(d=>d.id==="snap-meta"); if(!meta) return;
    const s=plainCopy(meta.data()||{}); s.edh={};
    docs.filter(d=>/^snap-edh-/.test(d.id)).forEach(d=>{ const x=plainCopy(d.data()||{}); if(x.slug&&x.d) s.edh[x.slug]=x.d; });
    SNAP=s;
  }catch(e){}
}
async function keepSnapInClaude(s){
  if(!cdb||!cuid||!s) return;
  const {edh,...meta}=s;
  try{ await cdb.doc(`data/users/${cuid}/snap-meta`).set(meta); }catch(e){}
  for(const [slug,d] of Object.entries(edh||{})){ try{ await cdb.doc(`data/users/${cuid}/snap-edh-${slug.slice(0,120)}`).set({slug,d}); }catch(e){} }
}
async function edhFor(loc){
  const slug=deckSlug(loc); if(!slug) return null;
  if(SNAP&&SNAP.edh&&SNAP.edh[slug]) return SNAP.edh[slug];
  if(EDHLIVE[slug]!==undefined) return EDHLIVE[slug];
  if(!LIVE) return null;
  const j=await liveTry(()=>edhrecPage(slug)); EDHLIVE[slug]=j?digestEdh(j):null; return EDHLIVE[slug];
}
const edhMap = e => new Map(((e&&e.pool)||[]).map(p=>[key(p.n),p]));

// ---- what a card does, from its rules text ----
function cardRoles(n){
  const d=CARDDB[key(n)]; const roles=new Set();
  const type=String(d&&d.type||"").split("//")[0], t=String(d&&d.text||"").toLowerCase().replace(/\([^)]*\)/g,"");
  if(BASIC_NAMES.test(n)||/\bLand\b/.test(type)){ roles.add("land"); return roles; }
  if(!d) return roles;
  if(/\{t\}[^.]*: add |\badd (\{|one mana|two mana|three mana|x mana|mana of)|search your library for (a|up to \w+|two) (basic )?(land|forest|plains|island|swamp|mountain)|you may put (a|an additional) land|create (a|two|three|x) treasure|lands? you control (have|tap for)|untap (all|target|up to \w+) lands?/.test(t)) roles.add("ramp");
  if(/\bdraws? (a card|two cards|three cards|\w+ cards|cards equal|that many cards|x cards|an additional card)|\binvestigate|connives?\b|exile the top [^.]* you may play|look at the top [^.]* put (one|two|three|that card|them|it) into your hand/.test(t)) roles.add("draw");
  if(/(destroy|exile) all |(destroy|exile) each |each (creature|other creature|nonland permanent|artifact|enchantment)[^.]*(gets -|is destroyed|are destroyed)|all creatures get -|return all [^.]*to (their|its) owner/.test(t)) roles.add("wipe");
  if(/(destroy|exile) (up to (one|two|three) )?(another )?target|counter target|return target [^.]*to (its|their) owner'?s? hand|deals? (\d+|x) damage to (any target|target creature|target planeswalker|target permanent)|target (opponent|player) sacrifices|fights? (target|up to)|tap target [^.]* it doesn't untap|gains? control of target/.test(t)) roles.add("removal");
  if(/search your library for (a|an|two|up to \w+) (card|creature|artifact|instant|sorcery|enchantment|planeswalker|legendary|nonland|equipment|aura)/.test(t)&&!/basic land/.test(t)) roles.add("tutor");
  if(/(gains?|have|has) (hexproof|indestructible|shroud|protection)|phase out|can't be countered|counter target (spell|ability) that targets/.test(t)) roles.add("protection");
  return roles;
}
// Rough targets for a 100-card deck (common deckbuilding guidance); shown as ranges, never enforced.
const ROLE_TARGETS={land:[36,38],ramp:[9,12],draw:[9,12],removal:[7,10],wipe:[2,4]};
const ROLE_LABEL={land:"Lands",ramp:"Ramp",draw:"Card draw",removal:"Removal",wipe:"Board wipes",tutor:"Tutors",protection:"Protection"};
function deckHealth(loc){
  const cmds=new Set(deckCommanders(loc).map(key));
  const counts={land:0,ramp:0,draw:0,removal:0,wipe:0,tutor:0,protection:0}, curve=[0,0,0,0,0,0,0]; let mvSum=0, spells=0, unknown=0;
  const pips={W:0,U:0,B:0,R:0,G:0}, sources={W:0,U:0,B:0,R:0,G:0};
  deckEntries(loc).forEach(v=>{
    const r=cardRoles(v.n), d=CARDDB[key(v.n)];
    r.forEach(x=>{ counts[x]+=v.q; });
    if(r.has("land")){ const prod=d&&d.prod&&d.prod.length?d.prod:(BASIC_MANA[fold(v.n).replace(/^snow-covered /,"")]||[]); prod.forEach(c=>{ if(sources[c]!=null) sources[c]+=v.q; }); return; }
    if(!d){ unknown+=v.q; return; }
    if(cmds.has(key(v.n))) return;
    const mv=Number(d.mv)||0; mvSum+=mv*v.q; spells+=v.q; curve[Math.min(6,Math.max(0,Math.round(mv)))]+=v.q;
    (String(d.mana||"").match(/\{[^}]+\}/g)||[]).forEach(tk=>{ String(tk).slice(1,-1).split("/").forEach(c=>{ if(pips[c]!=null) pips[c]+=v.q; }); });
    if(d.prod&&d.prod.length&&r.has("ramp")) d.prod.forEach(c=>{ if(sources[c]!=null) sources[c]+=v.q*0.5; });
  });
  const notes=[];
  Object.entries(ROLE_TARGETS).forEach(([r,[lo,hi]])=>{ if(counts[r]<lo) notes.push({role:r,need:lo-counts[r],text:`${ROLE_LABEL[r]}: ${counts[r]} (most decks run ${lo}–${hi})`}); else if(counts[r]>hi+2&&r!=="land") notes.push({role:r,extra:counts[r]-hi,text:`${ROLE_LABEL[r]}: ${counts[r]}, more than most decks (${lo}–${hi})`}); });
  if(counts.land>40) notes.push({role:"land",extra:counts.land-38,text:`Lands: ${counts.land}, more than most decks (36–38)`});
  const cols=deckColors(loc), weak=cols.filter(c=>pips[c]>=6&&sources[c]<Math.max(8,Math.round(counts.land*pips[c]/Math.max(1,Object.values(pips).reduce((a,b)=>a+b,0))*0.8)));
  weak.forEach(c=>notes.push({role:"land",text:`Only ${Math.round(sources[c])} sources of ${COLOR_NAME[c]||c} mana for ${pips[c]} ${COLOR_NAME[c]||c} symbols`}));
  return {counts,curve,avgMv:spells?mvSum/spells:null,spells,unknown,pips,sources,notes,cols};
}
const COLOR_NAME={W:"white",U:"blue",B:"black",R:"red",G:"green"};
const BASIC_MANA={plains:["W"],island:["U"],swamp:["B"],mountain:["R"],forest:["G"],wastes:["C"]};

// ---- options per deck (target bracket, price cap, ownership) ----
function upOpts(loc){ return Object.assign({bracket:0,maxPrice:0,budget:0,owned:"prefer"},(DECKMETA[loc]||{}).upOpts||{}); }
// ---- the shortlists ----
function upgradeCandidates(loc,edh,extra){
  extra=extra||{}; const cutFirst=new Set((extra.cutFirst||[]).map(key));
  const m=DECKMETA[loc]||{}, o=upOpts(loc), em=edhMap(edh), cmds=new Set(deckCommanders(loc).map(key));
  const locked=new Set((m.locked||[]).concat(extra.protect||[]).map(key)), noadd=new Set((m.noadd||[]).concat(extra.avoidAdd||[]).map(key));
  const here=new Set(deckEntries(loc).map(v=>key(v.n)));
  const health=deckHealth(loc), need={}; health.notes.forEach(x=>{ if(x.need) need[x.role]=x.need; });
  (extra.needRoles||[]).forEach(r=>{ if(r!=="land"||health.counts.land<=ROLE_TARGETS.land[1]) need[r]=need[r]||2; });
  const surplus={}; health.notes.forEach(x=>{ if(x.extra) surplus[x.role]=x.extra; });
  const b=deckBracket(loc), target=o.bracket||b.level, rules=BRACKETS[target]||BRACKETS[3];
  const gcRoom=rules.gc===Infinity?99:Math.max(0,rules.gc-b.gc.length);
  const snapCombos=SNAP&&SNAP.combos&&SNAP.combos[loc];
  const comboMakers=new Set(((snapCombos&&snapCombos.almost)||[]).filter(v=>v.cards&&v.cards.length===2&&v.missing&&v.missing.length===1).map(v=>key(v.missing[0])));
  const cols=new Set(deckColors(loc));
  // cuts: the least-played cards for this commander, never the commander, locked cards or lands when short
  const cuts=deckEntries(loc).filter(v=>!cmds.has(key(v.n))&&!locked.has(key(v.n))&&!BASIC_NAMES.test(v.n)).map(v=>{
    const e=em.get(key(v.n)), r=[...cardRoles(v.n)];
    if(r.includes("land")&&health.counts.land<=(ROLE_TARGETS.land[0])) return null;
    if(r.includes("land")&&need.land&&!cutFirst.has(key(v.n))) return null;
    const inc=e&&e.inc!=null?e.inc:0, syn=e?e.syn:0;
    let score=inc+Math.max(0,syn)*0.6; if(r.some(x=>surplus[x])) score-=8; if(r.some(x=>need[x])) score+=12; if(isGC(v.n)&&b.gc.length>(rules.gc===Infinity?99:rules.gc)) score-=30; if(cutFirst.has(key(v.n))) score-=40;
    return {n:v.n,inc:e?e.inc:null,syn:e?e.syn:null,roles:r,score,onEdh:!!e};
  }).filter(Boolean).sort((a,b)=>a.score-b.score).slice(0,extra.cutLimit||30);
  // adds: EDHREC cards this deck doesn't run, checked against colors, legality, budget, bracket and ownership
  let gcLeft=gcRoom;
  // a chosen EDHREC theme (from a gameplan change) adds that theme's cards to the pool and favors them
  const themeList=extra.themeListData||(extra.theme&&edh&&edh.themeLists&&edh.themeLists[extra.theme])||null;
  const themeSet=new Set((themeList||[]).map(([n])=>key(n)));
  const basePool=((edh&&edh.pool)||[]), inPool=new Set(basePool.map(p=>key(p.n)));
  const pool=themeList?basePool.concat(themeList.filter(([n])=>!inPool.has(key(n))).map(([n,syn,inc])=>({n,syn,inc}))):basePool;
  const adds=pool.filter(p=>!here.has(key(p.n))&&!noadd.has(key(p.n))&&!BASIC_NAMES.test(p.n)).map(p=>{
    const d=CARDDB[key(p.n)], ow=owned(p.n), inBinder=ow&&ow.locs.some(l=>!l.loc);
    if(d&&d.legal&&d.legal!=="legal") return null;
    if(d&&d.ci&&d.ci.some(c=>!cols.has(c))&&cols.size) return null;
    const f=cardFacts(p.n);
    if(f.mld&&!rules.mld) return null;
    if(f.xturn&&rules.xturn==="none") return null;
    if(o.owned==="only"&&!ow) return null;
    if(o.maxPrice&&!ow&&d&&d.usd!=null&&d.usd>o.maxPrice) return null;
    if(target<3&&comboMakers.has(key(p.n))) return null;   // would complete a two-card combo, which makes it bracket 3
    const r=[...cardRoles(p.n)];
    let score=(p.inc||0)+Math.max(0,p.syn)*1.2+(o.owned==="any"?0:(inBinder?18:ow?6:0))+(o.owned==="prefer"&&ow?6:0)+(r.some(x=>need[x])?16:0)+(themeSet.has(key(p.n))?20:0);
    return {n:d?d.name:p.n,inc:p.inc,syn:p.syn,decks:p.decks,roles:r,usd:d?d.usd:null,gc:f.gc,owned:ow?(inBinder?"binder":"deck"):"",where:ow?ownedWhere(ow):"",score,known:!!d,theme:themeSet.has(key(p.n))};
  }).filter(Boolean).sort((a,b)=>b.score-a.score).filter(c=>{ if(!c.gc) return true; if(gcLeft>0){ gcLeft--; return true; } return false; }).slice(0,extra.limit||60);
  return {cuts,adds,health,need,surplus,target,gcRoom,edh:!!edh};
}
// ---- the deck's gameplan: what every suggestion is measured against ----
// DECKMETA[loc].plan = {text, theme (EDHREC theme slug or ""), themeName}. Falls back to the AI write-up.
function deckPlan(loc){
  const m=DECKMETA[loc]||{}, p=m.plan||{};
  const d=m.desc;
  const text=String(p.text||"").trim()||(d&&d.summary?(d.style?d.style+". ":"")+d.summary:"");
  return {text, own:!!String(p.text||"").trim(), theme:p.theme||"", themeName:p.themeName||""};
}
function planPromptText(loc){
  const p=deckPlan(loc);
  if(!p.text&&!p.theme) return "not written down yet; work it out from the commander and the list, and say what you assumed in the summary";
  return (p.text||"")+(p.themeName?` (EDHREC theme: ${p.themeName})`:"");
}
// EDHREC cards for a theme page (snapshot's themeLists first, else a live lookup), as [[name,syn,inc]].
async function themeList(loc,theme){
  if(!theme) return null;
  const slug=deckSlug(loc), edh=await edhFor(loc);
  if(edh&&edh.themeLists&&edh.themeLists[theme]) return edh.themeLists[theme];
  const k=slug+"/"+theme; if(EDHLIVE[k]!==undefined) return EDHLIVE[k];
  if(!LIVE) return null;
  const j=await liveTry(()=>edhrecPage(k)); EDHLIVE[k]=j?digestEdh(j).pool.map(p=>[p.n,p.syn,p.inc]):null; return EDHLIVE[k];
}
const themeListNow = loc => { const p=deckPlan(loc); if(!p.theme) return null; const slug=deckSlug(loc), e=(SNAP&&SNAP.edh&&SNAP.edh[slug])||EDHLIVE[slug]; return (e&&e.themeLists&&e.themeLists[p.theme])||EDHLIVE[slug+"/"+p.theme]||null; };
const edhNow = loc => (SNAP&&SNAP.edh&&SNAP.edh[deckSlug(loc)])||EDHLIVE[deckSlug(loc)]||null;
// Make sure the deck's cards and the EDHREC pool have details (types, text, prices) before ranking.
async function loadUpgradeData(loc){
  await loadDeckData(loc);
  const edh=await edhFor(loc); const p=deckPlan(loc); if(p.theme) await themeList(loc,p.theme);
  if(LIVE&&edh){ const names=edh.pool.slice(0,250).map(x=>x.n).concat((themeListNow(loc)||[]).slice(0,80).map(x=>x[0])); await liveTry(()=>scryNames(names,null,true)); }
  return edh;
}
const shortText = n => { const d=CARDDB[key(n)]; return d&&d.text?String(d.text).replace(/\s+/g," ").slice(0,170):""; };
const statTxt = c => [c.inc!=null?`in ${c.inc}% of decks`:"not on EDHREC's list",c.syn!=null&&c.syn!==0?`synergy ${c.syn>0?"+":""}${c.syn}%`:""].filter(Boolean).join(", ");
const DATA_NOTE = (edh,loc) => { if(!edh) return "No EDHREC data for this commander yet"+(!deckCommanders(loc).length?" (pick the commander above first)":SERVER?" (make a data snapshot in Settings & backup)":LIVE?"":" (import a backup from your Unraid server, or open this page in the Claude desktop app for live data)")+"."; const s=SNAP&&SNAP.edh&&SNAP.edh[deckSlug(loc)]; return `EDHREC data ${s?"from the snapshot, "+ago(s.at||SNAP.at):"looked up live"}${edh.numDecks?` · ${Number(edh.numDecks).toLocaleString()} decks`:""}.`; };
const cardCost = n => { if(owned(n)) return 0; const d=CARDDB[key(n)]; return d&&d.usd!=null?Number(d.usd):0; };
async function suggestDeck(loc,opts){
  opts=opts||{};
  if(needClaude()) return;
  DECKBUSY[loc]="sugg"; delete DECKERR[loc]; renderDecks();
  try{
    const edh=await loadUpgradeData(loc);
    const plan=deckPlan(loc), tl=themeListNow(loc);
    const C=upgradeCandidates(loc,edh,Object.assign({theme:plan.theme,themeListData:tl},opts)), o=upOpts(loc), b=deckBracket(loc), rules=BRACKETS[C.target]||BRACKETS[3];
    const combos=SNAP&&SNAP.combos&&SNAP.combos[loc];
    const h=C.health;
    const here=new Set(deckEntries(loc).map(v=>key(v.n)));
    const spare=C.edh?[]:[...COLL.values()].filter(v=>!v.loc&&!here.has(key(v.n))&&!BASIC_NAMES.test(v.n)).map(v=>v.n).slice(0,200);
    const healthTxt=Object.entries(ROLE_TARGETS).map(([r,[lo,hi]])=>`${ROLE_LABEL[r]} ${h.counts[r]} (typical ${lo}–${hi})`).join("; ")+`; tutors ${h.counts.tutor}; protection ${h.counts.protection}; average mana value of spells ${h.avgMv!=null?h.avgMv.toFixed(2):"?"}; curve 0-1:${h.curve[0]+h.curve[1]} 2:${h.curve[2]} 3:${h.curve[3]} 4:${h.curve[4]} 5:${h.curve[5]} 6+:${h.curve[6]}`;
    const line = c => `${c.n} | ${c.roles.join("/")||"other"} | ${statTxt(c)}${c.theme?" | FITS THE CHOSEN THEME":""}${c.owned?` | OWNED (${c.owned==="binder"?"spare copy in binder":c.where})`:""}${c.usd!=null?` | $${Number(c.usd).toFixed(2)}`:""}${c.gc?" | GAME CHANGER":""}${shortText(c.n)?" | "+shortText(c.n):""}`;
    const budgetTxt = o.budget ? `Total budget for all adds together: $${o.budget} (cards the player owns cost $0).` : "";
    const prompt=`You are an expert Magic: The Gathering Commander deck builder helping a player upgrade their own deck. Suggest card swaps that make this deck play its gameplan better, using the checked data below.
COMMANDER: ${deckCmdText(loc)}
GAMEPLAN (the player's own words${plan.own?"":", taken from an earlier write-up"}): ${planPromptText(loc)}
TARGET: bracket ${C.target} (${rules.name}). ${rules.gc===Infinity?"Game Changers allowed.":`Game Changers allowed: up to ${rules.gc}; the deck has ${b.gc.length}.`} No swap may push the deck above bracket ${C.target}.
BUDGET: ${o.maxPrice?`each added card at most $${o.maxPrice} unless the player owns it.`:"no per-card price limit."} ${budgetTxt} ${o.owned==="only"?"Only cards the player owns.":o.owned==="prefer"?"Prefer cards the player owns when they're close.":""}
${opts.focus?`THE PLAYER WANTS: ${opts.focus}\n`:""}
${deckListText(loc)}
DECK HEALTH (counted by the app from each card's rules text): ${healthTxt}.
${h.notes.length?"ISSUES: "+h.notes.map(x=>x.text).join("; ")+".\n":""}${combos&&combos.almost&&combos.almost.length&&C.target>=3?`COMBOS ONE CARD AWAY (Commander Spellbook): ${combos.almost.slice(0,8).map(v=>v.cards.join(" + ")+` (missing ${v.missing.join(", ")}; ${v.makes.join(", ")})`).join("; ")}\n`:""}
${C.edh?`CUT CANDIDATES (the cards in this deck played least with this commander on EDHREC, with roles; pick every cut from this list):
${C.cuts.map(line).join("\n")}

ADD CANDIDATES (cards EDHREC players run with this commander that this deck doesn't, already checked by the app for color identity, legality, price, bracket and ownership; pick every add from this list):
${C.adds.map(line).join("\n")||"(none passed the checks)"}`:`No EDHREC data is available, so use your own knowledge for adds, but each add must be Commander-legal, inside the commander's color identity, not already in the deck${o.maxPrice?`, and under $${o.maxPrice}`:""}.${spare.length?`\nCARDS THE PLAYER OWNS BUT ISN'T USING (prefer these): ${spare.join("; ")}`:""}`}

How to choose:
- Suggest ${opts.swapCount||"6-10"} swaps, best first. Each swap is one add and one cut.${C.edh?" Never name a card that isn't in the lists above.":""}
- Every swap must serve the gameplan. Fix short roles first (cut from a role with a surplus or a card that does little); otherwise replace a card with one that does the same job better for this plan.
- A low EDHREC number alone isn't a reason to cut a card that clearly fits the gameplan.
- Base everything on the cards' actual rules text.
Reply with only one JSON object:
{"summary":"1-2 sentences on what this deck needs most for its gameplan","swaps":[{"add":"card name","cut":"card in the deck","role":"ramp|draw|removal|wipe|protection|tutor|land|synergy|finisher","why":"1-2 sentences: why this card is suggested for this deck","better":"1-2 sentences: why it plays better than the card it replaces in this gameplan, comparing what the two cards actually do"}]}`;
    const r=firstObj(await sample.json(prompt,{modelTier:"default"}));
    const addBy=new Map(C.adds.map(c=>[key(c.n),c])), cutBy=new Map(C.cuts.map(c=>[key(c.n),c])), deckBy=new Map(deckEntries(loc).map(v=>[key(v.n),v]));
    const cmds=new Set(deckCommanders(loc).map(key)), usedA=new Set(), usedC=new Set(); let gcLeft=C.gcRoom, spend=0; const dropped=[];
    const raw=(Array.isArray(r.swaps)?r.swaps:[]).filter(x=>x&&(x.add||x.cut)).map(x=>({add:String(x.add||x.in||"").trim(),cut:String(x.cut||x.out||"").trim(),why:String(x.why||x.reason||""),better:String(x.better||x.compare||x.vs||""),role:String(x.role||"")}));
    if(!C.edh&&LIVE) await liveTry(()=>scryNames(raw.map(x=>x.add).filter(Boolean),null,true));
    const cols=new Set(deckColors(loc));
    const sw=[];
    for(const x of raw){
      const ak=key(x.add), ck=key(x.cut);
      let ai=x.add?addBy.get(ak):null, ci=x.cut?cutBy.get(ck):null;
      if(x.add&&!ai){
        if(C.edh){ dropped.push(x.add); continue; }
        const d=CARDDB[ak]; if(here.has(ak)||(d&&((d.legal&&d.legal!=="legal")||(cols.size&&(d.ci||[]).some(c=>!cols.has(c)))))||(o.maxPrice&&d&&d.usd!=null&&d.usd>o.maxPrice&&!owned(x.add))){ dropped.push(x.add); continue; }
        ai={n:d?d.name:x.add,inc:null,syn:null,owned:owned(x.add)?"binder":"",usd:d?d.usd:null,gc:isGC(x.add)};
      }
      if(x.cut&&!ci){ const v=deckBy.get(ck); if(!v||cmds.has(ck)||((DECKMETA[loc]||{}).locked||[]).map(key).includes(ck)){ x.cut=""; } else ci={n:v.n,inc:null,syn:null}; }
      if(ai&&usedA.has(key(ai.n))) continue; if(ci&&usedC.has(key(ci.n))) continue;
      if(ai&&ai.gc){ if(gcLeft<=0){ dropped.push(ai.n); continue; } gcLeft--; }
      if(ai&&o.budget){ const c=cardCost(ai.n); if(spend+c>o.budget){ dropped.push(ai.n); continue; } spend+=c; }
      if(ai) usedA.add(key(ai.n)); if(ci) usedC.add(key(ci.n));
      sw.push({add:ai?ai.n:"",cut:ci?ci.n:"",why:x.why,better:x.better,role:x.role,ai:ai?{inc:ai.inc,syn:ai.syn,owned:ai.owned,where:ai.where||"",usd:ai.usd}:null,ci:ci?{inc:ci.inc,syn:ci.syn}:null});
      if(sw.length>=10) break;
    }
    const sugg={summary:String(r.summary||""),swaps:sw,dropped:[...new Set(dropped)].slice(0,8),focus:opts.focus||"",data:C.edh?(SNAP&&SNAP.edh&&SNAP.edh[deckSlug(loc)]?"snapshot":"live"):"none",target:C.target,plan:plan.text.slice(0,200)};
    if(!sugg.swaps.length) throw {code:"no_sugg",message:"The AI's answer didn't include any swaps that passed the checks. Try again, or loosen the price or bracket settings."};
    setMeta(loc,{sugg,suggSig:deckSig(loc),suggAt:Date.now()});
    const miss=sw.flatMap(x=>[x.add,x.cut]).filter(n=>n&&!CARDDB[key(n)]); if(miss.length&&LIVE) await liveTry(()=>scryNames(miss,null,true));
  }catch(e){ if(!(e&&e.code==="cancelled")) DECKERR[loc]={part:"sugg",msg:errMsg(e)}; }
  delete DECKBUSY[loc]; renderDecks();
}
// ---- the deck's upgrade settings: bracket, price per card, total budget, owned cards ----
function settingsPanel(loc){
  const o=upOpts(loc), b=deckBracket(loc), tgt=o.bracket||b.level;
  return `<div class="upset">
    <div class="upset-b"><span class="eyebrow">Keep it at bracket</span><div class="bkpick" role="group" aria-label="Target bracket">${[1,2,3,4,5].map(n=>`<button type="button" data-upb="${n}" aria-pressed="${tgt===n}" title="${esc(BRACKETS[n].text)}"><b>${n}</b><span>${esc(BRACKETS[n].name)}</span>${n===b.level?'<i>now</i>':""}</button>`).join("")}</div></div>
    <div class="upopts">
      <label class="f">Price per card<select data-upo="maxPrice">${[[0,"Any price"],[1,"Up to $1"],[2,"Up to $2"],[5,"Up to $5"],[10,"Up to $10"],[20,"Up to $20"],[50,"Up to $50"]].map(([v,t])=>`<option value="${v}" ${o.maxPrice===v?"selected":""}>${t}</option>`).join("")}</select></label>
      <label class="f">Total to spend<select data-upo="budget">${[[0,"No limit"],[10,"$10"],[25,"$25"],[50,"$50"],[100,"$100"],[200,"$200"],[500,"$500"]].map(([v,t])=>`<option value="${v}" ${o.budget===v?"selected":""}>${t}</option>`).join("")}</select></label>
      <label class="f">Cards I own<select data-upo="owned">${[["prefer","Prefer them"],["any","Don't mind"],["only","Only those"]].map(([v,t])=>`<option value="${v}" ${o.owned===v?"selected":""}>${t}</option>`).join("")}</select></label>
    </div>
  </div>`;
}
function healthPanel(loc){
  const h=deckHealth(loc);
  const chip=(r)=>{ const [lo,hi]=ROLE_TARGETS[r]||[0,99], n=h.counts[r], st=!ROLE_TARGETS[r]?"":n<lo?"low":n>hi+2?"high":"ok"; return `<span class="hchip ${st}" title="${ROLE_TARGETS[r]?`Most decks run ${lo}–${hi}`:""}"><b>${n}</b> ${ROLE_LABEL[r]}${ROLE_TARGETS[r]?`<span> ${lo}–${hi}</span>`:""}</span>`; };
  const short=h.notes.filter(x=>x.need).map(x=>ROLE_LABEL[x.role].toLowerCase()), many=h.notes.filter(x=>x.extra).map(x=>ROLE_LABEL[x.role].toLowerCase()), other=h.notes.filter(x=>!x.need&&!x.extra);
  return `<div class="uphealth">
    <div class="hchips">${["land","ramp","draw","removal","wipe","tutor","protection"].map(chip).join("")}${h.avgMv!=null?`<span class="hchip"><b>${h.avgMv.toFixed(2)}</b> avg mana value</span>`:""}</div>
    ${short.length?`<div class="small"><b>Short on:</b> ${esc(short.join(", "))}</div>`:""}${many.length?`<div class="small"><b>More than most decks:</b> ${esc(many.join(", "))}</div>`:""}${other.length?`<ul class="hnotes">${other.map(x=>`<li>${esc(x.text)}</li>`).join("")}</ul>`:""}
    ${h.unknown?`<div class="note small">${h.unknown} card${h.unknown===1?" has":"s have"} no details yet, so the counts may be a little low.</div>`:""}
  </div>`;
}
function planPanel(loc){
  const p=deckPlan(loc), m=DECKMETA[loc]||{}, edh=edhNow(loc), d=m.desc, busy=DECKBUSY[loc];
  const themes=(edh&&edh.themes||[]).slice(0,10);
  const draft=PLAND[loc]!=null?PLAND[loc]:(String((m.plan||{}).text||"")||"");
  return `<div class="dd-panel plan-panel"><div class="dd-ph"><h4>Gameplan</h4><button type="button" class="btn small" data-dact="desc" ${busy||!sample?"disabled":""}>${d?"Rewrite how it plays":"Have the AI read the deck"}</button></div>
    <p class="small muted" style="margin:0">Every suggestion is measured against this. Write it in your own words, pick an EDHREC theme, or both.</p>
    <textarea data-plan-in rows="2" maxlength="400" placeholder="${esc(p.text&&!p.own?p.text.slice(0,220):"e.g. go wide with tokens, then win with an anthem or drain")}">${esc(draft)}</textarea>
    <div class="row"><button type="button" class="btn small primary" data-dact="plansave">Save gameplan</button>${p.own?'<button type="button" class="btn small ghost" data-dact="planclear">Clear</button>':""}${!p.own&&p.text?'<span class="note">Using the AI write-up until you write your own.</span>':""}</div>
    ${themes.length?`<div class="themes"><span class="eyebrow">EDHREC themes for this commander</span><div class="examples">${themes.map(t=>`<button type="button" data-theme="${esc(t.slug)}" data-tname="${esc(t.name)}" aria-pressed="${p.theme===t.slug}">${esc(t.name)} <span class="muted">${Number(t.count||0).toLocaleString()}</span></button>`).join("")}</div></div>`:""}
    ${busy==="desc"?'<div class="progress"><span class="dot"></span> Reading the deck…</div>':""}
    ${d?`<details class="desc"><summary>How it plays (AI write-up${m.descSig!==deckSig(loc)?", the deck changed since":""})</summary>${d.style?`<div class="dd-style">${esc(d.style)}</div>`:""}<p class="dd-sum">${esc(d.summary)}</p><div class="dd-cols">${[["Ways it wins",d.winCons],["Key engines",d.engines],["Strengths",d.strengths],["Weak spots",d.weaknesses]].filter(([,a])=>a&&a.length).map(([t,a])=>`<div><span class="eyebrow">${t}</span><ul>${a.map(x=>`<li>${linkNames(x,loc)}</li>`).join("")}</ul></div>`).join("")}</div>${d.bracket?`<div class="small"><b>Estimated bracket ${d.bracket}.</b> ${esc(d.bracketWhy)}</div>`:""}</details>`:""}
  </div>`;
}
const PLAND={};   // loc -> gameplan text being typed

// ---- card names: every name is a button that shows the card's text ----
const cardLink = (n,label) => n?`<button type="button" class="cl" data-card="${esc(n)}">${esc(label||n)}</button>`:"";
// Card names inside AI text: names the app knows (this deck, suggestions, card details) become links.
function linkNames(t,loc){
  t=String(t||""); if(!t) return "";
  const names=new Set(); if(loc) deckEntries(loc).forEach(v=>{ if(!BASIC_NAMES.test(v.n)) names.add(v.n); });
  const m=loc&&DECKMETA[loc]; if(m&&m.sugg) m.sugg.swaps.forEach(x=>{ if(x.add) names.add(x.add); if(x.cut) names.add(x.cut); });
  if(m&&m.asks) m.asks.forEach(a=>a.changes&&[...a.changes.cut,...a.changes.add].forEach(n=>names.add(n)));
  if(loc){ const e=edhNow(loc); if(e) e.pool.forEach(p=>names.add(p.n)); }
  const list=[...names].filter(n=>n.length>=3).sort((a,b)=>b.length-a.length);
  if(!list.length) return esc(t);
  const re=new RegExp("("+list.map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|")+")","g");
  const byLow=new Map(list.map(n=>[n,n]));
  return t.split(re).map((part,i)=>i%2&&byLow.has(part)?cardLink(part):esc(part)).join("");
}
// The full card: cost, type, rules text, price, where you own it.
function cardBlock(n,opt){
  opt=opt||{}; const d=CARDDB[key(n)], ow=owned(n);
  const body=d?`${d.mana?`<span class="swc-cost">${pips(d.mana)}</span>`:""}<div class="swc-type small">${esc(d.type||"")}</div><div class="swc-text">${esc(d.text||"No rules text.").replace(/\n/g,"<br>")}</div><div class="small muted">${[d.usd!=null?money(d.usd):"",d.mv!=null&&!/\bLand\b/.test(d.type||"")?`MV ${d.mv}`:"",isGC(n)||d.gc?"Game Changer":""].filter(Boolean).join(" · ")}</div>`
    : `<p class="muted small">${CARDLOOK.has(key(n))?(SCRY_MISS.has(key(n))?"Couldn't find this card's text.":"Looking up the card text…"):LIVE?"Looking up the card text…":"No card text saved yet. "+(SERVER?"":"Card text comes from live data (Claude desktop app) or a backup from your server.")}</p>`;
  if(!d) setTimeout(()=>lookupCards([n]),0);
  return `<div class="swc ${opt.cls||""}">${opt.label?`<span class="eyebrow">${esc(opt.label)}</span>`:""}<div class="swc-name"><b>${opt.sign?esc(opt.sign)+" ":""}${cardLink(n)}</b>${ow?` <span class="tag own">Own ×${ow.q}${ownedWhere(ow)?" · "+esc(ownedWhere(ow)):""}</span>`:""}</div>${SERVER&&d&&d.img&&opt.img!==false?`<img class="swc-img" src="${esc(d.img)}" alt="" loading="lazy">`:""}${body}</div>`;
}
const CARDLOOK=new Set();
let lookT=0; const LOOKQ=new Set();
function lookupCards(names){
  names.filter(n=>n&&!CARDDB[key(n)]&&!CARDLOOK.has(key(n))&&!SCRY_MISS.has(key(n))&&!BASIC_NAMES.test(n)).forEach(n=>{ CARDLOOK.add(key(n)); LOOKQ.add(n); });
  if(!LOOKQ.size||!LIVE) return;
  clearTimeout(lookT); lookT=setTimeout(async()=>{ const q=[...LOOKQ]; LOOKQ.clear(); try{ await scryNames(q,null,true); }catch(e){} q.forEach(n=>{ if(!CARDDB[key(n)]) SCRY_MISS.add(key(n)); }); renderDecks(); renderCardPop(); },150);
}
let POPCARD=null;
function openCard(n){ POPCARD=n; renderCardPop(); }
function renderCardPop(){
  const el=$("cardPop"); if(!el) return;
  if(!POPCARD){ el.hidden=true; el.innerHTML=""; return; }
  const n=POPCARD, loc=OPENDECK, e=loc?edhMap(edhNow(loc)).get(key(n)):null, inDeck=loc&&deckEntries(loc).some(v=>key(v.n)===key(n));
  const roles=[...cardRoles(n)];
  el.innerHTML=`<div class="pop-in" role="dialog" aria-label="${esc(n)}"><button type="button" class="pop-x" data-popclose aria-label="Close">×</button>
    ${cardBlock(n,{img:true})}
    ${roles.length?`<div class="small">${roles.map(r=>`<span class="tag">${esc(ROLE_LABEL[r]||r)}</span>`).join(" ")}</div>`:""}
    ${e?`<div class="small muted">With ${esc(deckCommanders(loc).join(" + "))}: ${esc(statTxt(e))} (EDHREC)</div>`:""}
    <div class="row small">${loc&&inDeck&&!BASIC_NAMES.test(n)?`<button type="button" class="btn small" data-popalt="${esc(n)}">Better options for this card</button>`:""}<a href="https://scryfall.com/search?q=${encodeURIComponent('!"'+n+'"')}" target="_blank" rel="noopener">Open on Scryfall</a></div>
  </div>`;
  el.hidden=false;
}

// ---- better options for one card in the deck (all from the data, no AI) ----
const UPC={};   // cache of upgradeCandidates per deck
function candidatesNow(loc){
  const edh=edhNow(loc); if(!edh) return null;
  const p=deckPlan(loc), k=deckSig(loc)+"|"+JSON.stringify(upOpts(loc))+"|"+p.theme+"|"+Object.keys(CARDDB).length+"|"+JSON.stringify((DECKMETA[loc]||{}).noadd||[])+JSON.stringify((DECKMETA[loc]||{}).locked||[]);
  if(UPC[loc]&&UPC[loc].k===k) return UPC[loc].c;
  const c=upgradeCandidates(loc,edh,{theme:p.theme,themeListData:themeListNow(loc),limit:200,cutLimit:200});
  UPC[loc]={k,c}; return c;
}
function altsFor(loc,n){
  const C=candidatesNow(loc); if(!C) return null;
  const d=CARDDB[key(n)], mine=cardRoles(n), isLand=mine.has("land"), tg=typeGroup(n,new Set());
  const myInc=(edhMap(edhNow(loc)).get(key(n))||{}).inc;
  const roles=[...mine].filter(r=>r!=="land");
  const list=C.adds.filter(a=>{ const ar=new Set(a.roles); if(isLand) return ar.has("land"); if(ar.has("land")) return false; return roles.length?roles.some(r=>ar.has(r)):(typeGroup(a.n,new Set())===tg||!a.roles.length); })
    .map(a=>{ const ad=CARDDB[key(a.n)]; const shared=roles.filter(r=>a.roles.includes(r)); let s=a.score+(shared.length?10*shared.length:0)+(ad&&d&&ad.mv<d.mv?4:0);
      const why=[]; if(shared.length) why.push("same job: "+shared.map(r=>ROLE_LABEL[r].toLowerCase()).join(", ")); else if(isLand) why.push("land"); else why.push("same card type");
      if(a.inc!=null) why.push(`in ${a.inc}% of this commander's decks${myInc!=null?` (yours: ${myInc}%)`:" (yours isn't on EDHREC's list)"}`);
      if(a.syn>0) why.push(`synergy +${a.syn}%`); if(ad&&d&&!isLand&&ad.mv!==d.mv) why.push(`${Math.abs(ad.mv-d.mv)} mana ${ad.mv<d.mv?"cheaper":"more"}`);
      if(a.theme) why.push("fits your theme"); if(a.owned) why.push(a.owned==="binder"?"you have a spare copy":"you own it ("+a.where+")");
      return Object.assign({},a,{s,why}); }).sort((x,y)=>y.s-x.s).slice(0,6);
  return {list,C};
}
const ALTOPEN={};   // loc -> card name with its options open
function altPanel(loc,n){
  const A=altsFor(loc,n), m=DECKMETA[loc]||{}, locked=(m.locked||[]).some(x=>key(x)===key(n));
  if(!A) return `<div class="altp"><p class="small muted">${esc(DATA_NOTE(null,loc))}</p>${LIVE&&deckCommanders(loc).length?'<button type="button" class="btn small" data-dact="loaddata">Look up EDHREC data</button>':""}</div>`;
  const o=upOpts(loc);
  return `<div class="altp"><div class="altp-h"><span class="eyebrow">Better options for ${esc(n)}</span><span class="small muted">Bracket ${A.C.target}${o.maxPrice?` · up to ${money(o.maxPrice)} each`:""}${o.owned==="only"?" · cards you own":""}</span>
    <button type="button" class="linkish small" data-${locked?"unlock":"lock"}="${esc(n)}">${locked?"Allow cutting it":"Never cut it"}</button></div>
    ${A.list.length?`<div class="alts">${A.list.map(a=>`<div class="alt">${cardBlock(a.n,{img:false})}<div class="small alt-why">${esc(a.why.join(" · "))}</div><div class="row"><button type="button" class="btn small primary" data-altswap="${esc(a.n)}" data-altcut="${esc(n)}">Swap in</button><button type="button" class="linkish small" data-noadd="${esc(a.n)}">Not interested</button></div></div>`).join("")}</div>`
      :`<p class="small muted">Nothing on EDHREC's list for this commander does the same job and passes your price, bracket and ownership settings.</p>`}
    <div class="swc-mine">${cardBlock(n,{label:"Your card",img:false,cls:"cut"})}</div>
  </div>`;
}
// ---- the decklist, grouped like Archidekt, with weak cards marked ----
const LISTVIEW={};  // loc -> "type" | "weak"
function deckListPanel(loc){
  const view=LISTVIEW[loc]||"type", cmds=new Set(deckCommanders(loc).map(key)), C=candidatesNow(loc), em=edhMap(edhNow(loc));
  const weak=new Map((C?C.cuts.filter(c=>c.inc==null||c.inc<30).slice(0,12):[]).map((c,i)=>[key(c.n),i]));
  const rows=deckEntries(loc);
  const row=v=>{ const d=CARDDB[key(v.n)], e=em.get(key(v.n)), r=BASIC_NAMES.test(v.n)?[]:[...cardRoles(v.n)].filter(x=>x!=="land"), open=ALTOPEN[loc]&&key(ALTOPEN[loc])===key(v.n), isCmd=cmds.has(key(v.n));
    return `<div class="drow ${open?"open":""}"><span class="tq">${v.q}</span><span class="tn">${cardLink(v.n)}${weak.has(key(v.n))?' <span class="tag weak" title="Among the least-played cards in this deck for this commander">weak spot</span>':""}${r.map(x=>`<span class="tag mini">${esc(ROLE_LABEL[x]||x)}</span>`).join("")}</span><span class="ccost">${d&&d.mana?pips(d.mana):""}</span><span class="dinc small muted">${em.size&&!BASIC_NAMES.test(v.n)&&!isCmd?(e&&e.inc!=null?e.inc+"%":"—"):""}</span><span class="dpr small muted">${d&&d.usd!=null?money(d.usd):""}</span>${BASIC_NAMES.test(v.n)||isCmd?'<span></span>':`<button type="button" class="btn small ${open?"primary":""}" data-alt="${esc(v.n)}" aria-expanded="${open}">${open?"Close":"Better options"}</button>`}</div>${open?altPanel(loc,v.n):""}`; };
  let body="";
  if(view==="weak"&&C){ const list=rows.filter(v=>weak.has(key(v.n))).sort((a,b)=>weak.get(key(a.n))-weak.get(key(b.n)));
    body=list.length?`<p class="small muted">The cards in this deck that players of this commander run least, adjusted for what your deck is short on. Open one to see better options.</p>${list.map(row).join("")}`:'<p class="small muted">No weak spots found.</p>'; }
  else { const secs={}; rows.forEach(v=>{ const g=typeGroup(v.n,cmds); (secs[g]=secs[g]||[]).push(v); });
    body=Object.keys(secs).map(Number).sort((a,b)=>a-b).map(g=>`<div class="dsec"><h5>${TYPE_GROUPS[g]} <span class="cnt">${secs[g].reduce((a,v)=>a+v.q,0)}</span></h5>${secs[g].sort((a,b)=>cardMv(a.n)-cardMv(b.n)||a.n.localeCompare(b.n)).map(row).join("")}</div>`).join(""); }
  return `<div class="dd-panel decklist"><div class="dd-ph"><h4>Your list</h4><div class="seg small" role="group" aria-label="List view"><button type="button" data-lview="type" aria-pressed="${view==="type"}">By card type</button><button type="button" data-lview="weak" aria-pressed="${view==="weak"}" ${C?"":"disabled"}>Weak spots first</button></div></div>
    ${em.size?'<div class="drow dhead small muted"><span></span><span>Card</span><span>Cost</span><span title="Share of EDHREC decks for this commander that run it">EDHREC</span><span>Price</span><span></span></div>':""}
    ${body}</div>`;
}
// ---- top cards this deck isn't running (from the data, no AI) ----
const PICKROLE={};  // loc -> role filter
function picksPanel(loc){
  const C=candidatesNow(loc);
  if(!C) return "";
  const f=PICKROLE[loc]||"all", roles=["all","ramp","draw","removal","wipe","protection","tutor","land","other"];
  const list=C.adds.filter(a=>f==="all"?!a.roles.includes("land"):f==="other"?!a.roles.length:a.roles.includes(f)).slice(0,8);
  const cuts=C.cuts.slice(0,25);
  const bestCut=a=>{ const sh=cuts.find(c=>a.roles.some(r=>c.roles.includes(r))&&(a.roles.includes("land")===c.roles.includes("land"))); return (sh||cuts.find(c=>!c.roles.includes("land"))||{}).n||""; };
  return `<div class="dd-panel picks"><div class="dd-ph"><h4>Top cards you're not running</h4></div>
    <p class="small muted" style="margin:0">Straight from EDHREC for this commander, filtered by your bracket, price and ownership settings${deckPlan(loc).theme?" and favoring your theme":""}. ${C.need&&Object.keys(C.need).length?"Cards for roles you're short on rank higher.":""}</p>
    <div class="examples">${roles.map(r=>`<button type="button" data-pickrole="${r}" aria-pressed="${f===r}">${r==="all"?"All":r==="other"?"Synergy":esc(ROLE_LABEL[r])}</button>`).join("")}</div>
    ${list.length?`<div class="alts">${list.map(a=>{ const bc=bestCut(a); return `<div class="alt">${cardBlock(a.n,{img:false})}<div class="small alt-why">${esc([statTxt(a),a.theme?"fits your theme":"",a.owned?(a.owned==="binder"?"you have a spare copy":"you own it ("+a.where+")"):""].filter(Boolean).join(" · "))}</div>
      <div class="row small"><label class="f">Replacing<select data-pickcut="${esc(a.n)}">${cuts.map(c=>`<option ${c.n===bc?"selected":""}>${esc(c.n)}</option>`).join("")}</select></label><button type="button" class="btn small primary" data-pickswap="${esc(a.n)}">Swap in</button><button type="button" class="linkish small" data-noadd="${esc(a.n)}">Not interested</button></div></div>`; }).join("")}</div>`
      :'<p class="small muted">Nothing here passes your settings. Try a higher price limit or "Don\'t mind" for owned cards.</p>'}
  </div>`;
}
function swapOne(loc,cut,add){
  if(!cut||!add) return;
  const metaBefore=JSON.parse(JSON.stringify(DECKMETA[loc]||{}));
  const r=applyDeckChanges(loc,[cut],[add],SWAPBACK.v);
  if(ALTOPEN[loc]&&key(ALTOPEN[loc])===key(cut)) delete ALTOPEN[loc];
  renderDecks(); lookupCards([add]);
  toast(`Swapped ${cut} for ${add} in “${loc}”.`,{label:"Undo",fn:()=>{ r.undo(); DECKMETA[loc]=metaBefore; persistMeta(); renderDecks(); toast("Swap undone."); }});
}

// ---- Ask about this deck: free-form questions, with the matching precon diffed in code ----
const DECKASK={};   // loc -> {draft, busy, live, ctl}
const preconId = i => { const d=PRE.d[i]; return d?d[0]+"|"+d[1]:""; };
const preconLabel = i => { const d=PRE.d[i]; return d?`${d[0]} (${d[1]}, ${d[2]})`:""; };
function preconCounts(i){ const d=PRE.d[i], m=new Map(); const add=(ci,q)=>{ const n=PRE.n[ci]; const k=key(n); const cur=m.get(k); if(cur) cur.q+=q; else m.set(k,{n,q}); }; d[3].forEach(ci=>add(ci,1)); d[4].forEach(x=>{ const [ci,q]=Array.isArray(x)?x:[x,1]; add(ci,q); }); return m; }
function deckCounts(loc){ const m=new Map(); deckEntries(loc).forEach(v=>{ const k=key(v.n); const cur=m.get(k); if(cur) cur.q+=v.q; else m.set(k,{n:v.n,q:v.q}); }); return m; }
// Precons ranked by how many of their cards are in this deck; ones with the deck's commander get a boost.
const PREMATCH={};
function preconMatches(loc){
  if(!PRE||!PRE.d||!PRE.d.length) return [];
  const sig=deckSig(loc)+"#"+PRE.d.length; if(PREMATCH[loc]&&PREMATCH[loc].sig===sig) return PREMATCH[loc].list;
  const list=preconMatchesNow(loc); PREMATCH[loc]={sig,list}; return list;
}
function preconMatchesNow(loc){
  const dk=deckCounts(loc), cmds=new Set(deckCommanders(loc).map(key));
  return PRE.d.map((d,i)=>{ const pc=preconCounts(i); let shared=0; pc.forEach((_,k)=>{ if(dk.has(k)&&!BASIC_NAMES.test(pc.get(k).n)) shared++; }); const nonBasic=[...pc.values()].filter(x=>!BASIC_NAMES.test(x.n)).length||1; const cm=d[3].some(ci=>cmds.has(key(PRE.n[ci]))); return {i,shared,of:nonBasic,score:shared/nonBasic+(cm?0.25:0)}; })
    .filter(x=>x.shared>=15&&x.shared/x.of>=0.25).sort((a,b)=>b.score-a.score).slice(0,4);
}
function deckPrecon(loc){
  const m=DECKMETA[loc]||{}; if(m.precon==="none") return null;
  if(m.precon){ const i=PRE.d.findIndex((_,j)=>preconId(j)===m.precon); if(i>=0) return i; }
  const best=preconMatches(loc)[0]; return best?best.i:null;
}
function preconDiff(loc,i){
  const pc=preconCounts(i), dk=deckCounts(loc), cut=[], added=[];
  pc.forEach((v,k)=>{ const have=dk.has(k)?dk.get(k).q:0; if(have<v.q) cut.push({n:v.n,q:v.q-have}); });
  dk.forEach((v,k)=>{ const was=pc.has(k)?pc.get(k).q:0; if(v.q>was) added.push({n:v.n,q:v.q-was}); });
  const fmt=a=>a.sort((x,y)=>x.n.localeCompare(y.n)).map(x=>(x.q>1?x.q+" ":"")+x.n);
  return {cut:fmt(cut),added:fmt(added),kept:[...pc.keys()].filter(k=>dk.has(k)).length};
}
async function askDeck(loc,q){
  q=String(q||"").trim().slice(0,600); if(!q) return; if(needClaude()) return;
  const A=DECKASK[loc]=DECKASK[loc]||{}; if(A.busy) return;
  A.busy=true; A.q=q; A.live=""; A.err=""; A.draft=""; A.ctl=new AbortController(); renderDecks();
  try{
    await preconsReady; await loadDeckData(loc);
    const pi=deckPrecon(loc); const m=DECKMETA[loc]||{};
    const here=new Set(deckEntries(loc).map(v=>key(v.n)));
    const spare=[...new Set([...COLL.values()].filter(v=>v.loc!==loc&&!here.has(key(v.n))&&!BASIC_NAMES.test(v.n)).map(v=>v.n))].slice(0,250);
    let pre="ORIGINAL PRECON: none of the preconstructed Commander decks matches this list closely, so it was probably built from scratch. If the player asks about a precon, say that and suggest they check the commander's precon name.";
    if(pi!=null){ const df=preconDiff(loc,pi); pre=`ORIGINAL PRECON: ${preconLabel(pi)}. ${df.kept} of its cards are still in the deck. These lists were worked out exactly by comparing the two decklists; trust them over your own memory:
CUT FROM THE PRECON (in the precon, not in this deck now) — ${df.cut.length} entries: ${df.cut.join("; ")||"nothing"}
ADDED (in this deck, not in the precon) — ${df.added.length} entries: ${df.added.join("; ")||"nothing"}`; }
    const edh=SNAP&&SNAP.edh&&SNAP.edh[deckSlug(loc)]||EDHLIVE[deckSlug(loc)]||null;
    let cand="";
    if(edh){ const C=upgradeCandidates(loc,edh); const ln=c=>`${c.n} | ${c.roles.join("/")||"other"} | ${statTxt(c)}${c.owned?" | OWNED":""}${c.usd!=null?` | $${Number(c.usd).toFixed(2)}`:""}${c.gc?" | GAME CHANGER":""}`;
      cand=`\nUPGRADE DATA (EDHREC, checked by the app for colors, legality, the player's budget and bracket settings): when suggesting cards to add, prefer these: ${C.adds.slice(0,40).map(ln).join("; ")}.\nLeast-played cards in this deck for this commander: ${C.cuts.slice(0,20).map(ln).join("; ")}.\nDeck health: ${C.health.notes.map(x=>x.text).join("; ")||"role counts look normal"}.\n`; }
    const past=(m.asks||[]).slice(0,3).reverse().map(x=>`Q: ${x.q}\nA: ${x.a.slice(0,600)}`).join("\n\n");
    const prompt=`You are an expert Magic: The Gathering Commander player answering a question about one of the player's decks.
DECK NAME: ${loc}
COMMANDER: ${deckCmdText(loc)}
DECK (${deckCopies(loc)} cards, "count name | type cost"):
${deckListText(loc)}
GAMEPLAN: ${planPromptText(loc)}
BRACKET AND BUDGET SETTINGS: keep it at bracket ${upOpts(loc).bracket||deckBracket(loc).level}${upOpts(loc).maxPrice?`, cards up to $${upOpts(loc).maxPrice} each unless owned`:""}${upOpts(loc).budget?`, $${upOpts(loc).budget} total to spend`:""}.

${pre}
${spare.length?`\nOTHER CARDS THE PLAYER OWNS (not in this deck): ${spare.join("; ")}\n`:""}${cand}${past?`\nEARLIER QUESTIONS ABOUT THIS DECK (earlier answers may contain mistakes; where they disagree with the checked facts above, follow the facts and don't dwell on the earlier answer):\n${past}\n`:""}
THE PLAYER ASKS: "${q}"

Answer directly and specifically, naming cards. When listing cards, put one per line starting with "- ". Plain text only: no headings, no tables, no bold. Keep it under 250 words unless the player asks for a full list.
If your answer recommends changing the deck (cards to cut and/or cards to add), end with one last line, exactly in this form and nothing after it:
CHANGES: {"cut":["exact card names now in the deck"],"add":["exact card names to add"]}
Leave that line out when you aren't recommending changes.`;
    const r=await sample(prompt,{onText:({text})=>{ A.live=text; const el=$("deckDetail").querySelector("[data-ask-live]"); if(el) el.innerHTML=askHtml(text,loc); },signal:A.ctl.signal,modelTier:"default",cache:false});
    const raw=String((r&&r.text)||A.live||"").trim(); if(!raw) throw {code:"empty",message:"The AI didn't send an answer. Try again."};
    const {text:a,changes}=splitChanges(raw,loc);
    const asks=[{q,a,at:Date.now(),precon:pi!=null?preconLabel(pi):"",changes}].concat(m.asks||[]).slice(0,8);
    setMeta(loc,{asks});
  }catch(e){ if(!(e&&e.code==="cancelled")){ A.err=errMsg(e); A.draft=q; } }
  A.busy=false; A.live=""; renderDecks();
}
// The answer is plain text; "- " lines become a list.
function askHtml(t,loc){
  t=String(t||"").replace(/\n?\s*CHANGES:[\s\S]*$/,"");
  const out=[]; let ul=[];
  const flush=()=>{ if(ul.length){ out.push(`<ul>${ul.map(x=>`<li>${linkNames(x,loc)}</li>`).join("")}</ul>`); ul=[]; } };
  String(t||"").replace(/\*\*/g,"").split("\n").forEach(l=>{ const m=l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/); if(m){ ul.push(m[1]); return; } flush(); if(l.trim()) out.push(`<p>${linkNames(l.trim(),loc)}</p>`); });
  flush(); return out.join("");
}
// ---- changes proposed in an answer ("CHANGES: {...}" line, or "remove"/"add" lists as a fallback) ----
function splitChanges(raw,loc){
  let text=raw, cut=[], add=[];
  const mm=raw.match(/\n?\s*CHANGES:\s*(\{[\s\S]*\})\s*$/);
  if(mm){ text=raw.slice(0,mm.index).trim(); try{ const j=JSON.parse(mm[1]); cut=Array.isArray(j.cut)?j.cut:[]; add=Array.isArray(j.add)?j.add:[]; }catch(e){} }
  if(!cut.length&&!add.length){ let mode=null;
    raw.split("\n").forEach(l=>{ const h=l.trim(); const b=h.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
      if(!b){ mode=/\b(remove|cut|take out|swap out|drop)\b/i.test(h)&&/:\s*$/.test(h)?"cut":/\b(add|put in|swap in|include)\b/i.test(h)&&/:\s*$/.test(h)?"add":(h?null:mode); return; }
      if(mode){ const n=b[1].replace(/\*\*/g,"").split(/\s+[—–-]\s+|:\s|\s\(/)[0].trim(); if(n) (mode==="cut"?cut:add).push(n); } }); }
  const inDeck=new Map(deckEntries(loc).map(v=>[key(v.n),v.n]));
  cut=[...new Set(cut.map(n=>inDeck.get(key(String(n).trim()))).filter(Boolean))].slice(0,30);
  add=[...new Set(add.map(n=>String(n).replace(/^\d+x?\s+/i,"").trim()).filter(n=>n&&n.length<=141&&!inDeck.has(key(n))))].slice(0,30);
  return {text, changes:cut.length||add.length?{cut,add}:null};
}
// Cut cards leave the deck (back to the general collection when `back`); added cards come out of the general collection when a copy is there.
function applyDeckChanges(loc,cuts,adds,back){
  let nAdd=0, nCut=0, fromGen=0; const t=Date.now();
  const undo=collMutate(()=>{
    const take=(n,place)=>{ const k=ckey(n,place), v=COLL.get(k); if(!v) return false; if(v.q>1) v.q--; else COLL.delete(k); return true; };
    const put=(n,place)=>{ const k=ckey(n,place), v=COLL.get(k); if(v) v.q++; else COLL.set(k,{n,q:1,t,loc:place}); };
    cuts.forEach(c=>{ const real=deckEntries(loc).find(v=>key(v.n)===key(c)); if(real&&take(real.n,loc)){ nCut++; if(back) put(real.n,""); } });
    adds.forEach(a=>{ const g=[...COLL.values()].find(v=>!v.loc&&key(v.n)===key(a)); const name=g?g.n:a; if(g){ take(g.n,""); fromGen++; } put(name,loc); nAdd++; });
    return "all";
  },true);
  return {undo, summary:`+${nAdd} / −${nCut}${fromGen?` (${fromGen} moved from your general collection)`:""}`};
}
const ASKOFF={};   // "loc|at" -> Set of "c:name" / "a:name" left unticked
function askChangesUi(loc,x){
  if(x.changes===undefined&&x.a) x.changes=splitChanges(x.a,loc).changes;   // answers saved before changes were tracked
  const ch=x.changes; if(!ch) return "";
  const id=loc+"|"+x.at, off=ASKOFF[id]||new Set(), here=new Set(deckEntries(loc).map(v=>key(v.n)));
  const item=(kind,n)=>{ const tag=kind+":"+n, ow=kind==="a"&&owned(n), gone=kind==="c"&&!here.has(key(n)), dd=CARDDB[key(n)];
    return `<li><label class="sw">${ch.done?"":`<input type="checkbox" data-askch="${esc(x.at)}" data-tag="${esc(tag)}" ${off.has(tag)||gone?"":"checked"} ${gone?"disabled":""}>`}<span><span class="${kind==="a"?"p":"m"}">${kind==="a"?"+":"−"} ${esc(n)}</span>${ow?` <span class="tag own">Owned${ownedWhere(ow)?" · "+esc(ownedWhere(ow)):""}</span>`:""}${dd&&dd.usd!=null&&kind==="a"?` <span class="muted small">${money(dd.usd)}</span>`:""}${gone&&!ch.done?' <span class="muted small">(not in the deck now)</span>':""}</span></label></li>`; };
  const n=ch.cut.filter(c=>here.has(key(c))&&!off.has("c:"+c)).length+ch.add.filter(a=>!off.has("a:"+a)).length;
  return `<div class="ask-ch ${ch.done?"done":""}"><span class="eyebrow">${ch.done?"Changes made":"Changes in this answer"}</span>
    ${(()=>{ const L=ch.done&&ch.made?ch.made:ch; return `<div class="ask-cols">${L.cut.length?`<ul class="dd-swaps">${L.cut.map(c=>item("c",c)).join("")}</ul>`:""}${L.add.length?`<ul class="dd-swaps">${L.add.map(a=>item("a",a)).join("")}</ul>`:""}</div>`; })()}
    ${ch.done?"":`<div class="row sw-apply"><button type="button" class="btn primary" data-askapply="${esc(x.at)}" ${n?"":"disabled"}>${n?`Make ${n===1?"this change":"these "+n+" changes"}`:"Pick changes to make"}</button><label class="small"><input type="checkbox" data-swback ${SWAPBACK.v?"checked":""}> Put cut cards back in my general collection</label>${ch.cut.length!==ch.add.length?`<span class="note">${ch.cut.length} out, ${ch.add.length} in: the deck goes from ${deckCopies(loc)} to ${deckCopies(loc)-ch.cut.length+ch.add.length} cards.</span>`:""}</div>`}
  </div>`;
}
function applyAskChanges(loc,at){
  const m=DECKMETA[loc]||{}, asks=m.asks||[], x=asks.find(y=>String(y.at)===String(at)); if(!x) return;
  if(x.changes===undefined&&x.a) x.changes=splitChanges(x.a,loc).changes;
  if(!x.changes||x.changes.done) return;
  const off=ASKOFF[loc+"|"+x.at]||new Set();
  const cuts=x.changes.cut.filter(c=>!off.has("c:"+c)), adds=x.changes.add.filter(a=>!off.has("a:"+a)); if(!cuts.length&&!adds.length) return;
  const metaBefore=JSON.parse(JSON.stringify(m));
  const r=applyDeckChanges(loc,cuts,adds,SWAPBACK.v);
  x.changes.done=true; x.changes.made={cut:cuts,add:adds}; setMeta(loc,{asks});
  renderDecks();
  toast(`Updated “${loc}”: ${r.summary}.`,{label:"Undo",fn:()=>{ r.undo(); DECKMETA[loc]=metaBefore; persistMeta(); renderDecks(); toast("Changes undone."); }});
}
// Remove not-yet-made swaps matching `test` (after "never cut" / "not interested").
function dropSwaps(loc,test){ const m=DECKMETA[loc]||{}; if(!m.sugg) return; const sg=Object.assign({},m.sugg); sg.swaps=sg.swaps.filter(x=>x.done||!test(x)); SWAPOFF[loc]=new Set(); setMeta(loc,{sugg:sg}); }
// ---- make suggested swaps right in the collection deck ----
function applySwaps(loc){
  const m=DECKMETA[loc]||{}, sg=m.sugg; if(!sg) return;
  const off=SWAPOFF[loc]||new Set(); const pick=sg.swaps.map((x,i)=>i).filter(i=>!sg.swaps[i].done&&!off.has(i)); if(!pick.length) return;
  const metaBefore=JSON.parse(JSON.stringify(m));
  const cuts=pick.map(i=>sg.swaps[i].cut).filter(Boolean), adds=pick.map(i=>sg.swaps[i].add).filter(Boolean);
  const r=applyDeckChanges(loc,cuts,adds,SWAPBACK.v);
  pick.forEach(i=>{ sg.swaps[i].done=true; });
  setMeta(loc,{sugg:sg,suggSig:deckSig(loc)});
  renderDecks();
  toast(`Made ${pick.length} change${pick.length>1?"s":""} to “${loc}”: ${r.summary}.`,{label:"Undo",fn:()=>{ r.undo(); DECKMETA[loc]=metaBefore; persistMeta(); renderDecks(); toast("Changes undone."); }});
}
const ago = t => { if(!t) return ""; const m=Math.round((Date.now()-t)/60000); return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":new Date(t).toLocaleDateString(); };
function bandStyle(cols){ const v=(cols.length?cols:["C"]).map(c=>`var(--m${c})`); return `background:${v.length===1?v[0]:`linear-gradient(90deg,${v.join(",")})`}`; }
function renderDecks(){
  const grid=$("deckGrid"); if(!grid) return;
  const decks=decksList();
  if(OPENDECK && !decks.some(d=>d.name===OPENDECK)) OPENDECK=null;
  $("addDeck").hidden=!ADDOPEN&&decks.length>0;
  grid.innerHTML=`<button type="button" class="decktile addtile ${ADDOPEN?"on":""}" data-adddeck aria-pressed="${ADDOPEN}"><span class="dt-name">+ Add a deck</span><span class="dt-sum">Paste a list from Moxfield or Archidekt, or start from a precon.</span></button>`+decks.map(d=>{ const m=DECKMETA[d.name]||{}, cmds=deckCommanders(d.name), cols=deckColors(d.name), st=deckStats(d.name);
    const line=deckPlan(d.name).text.split(/(?<=\.)\s/)[0];
    return `<button type="button" class="decktile ${OPENDECK===d.name?"on":""}" data-deck="${esc(d.name)}" aria-pressed="${OPENDECK===d.name}">
      <span class="dt-band" style="${bandStyle(cols)}"></span>
      <span class="dt-name">${esc(d.name)}</span>
      <span class="dt-cmd">${cmds.length?esc(cmds.join(" + ")):'<span class="muted">Commander not set</span>'}</span>
      <span class="dt-row">${cols.length?colorPips(cols):""}${bracketBadge(deckBracket(d.name))}<span class="dt-meta">${st.copies} card${st.copies===1?"":"s"}${st.priced?" · "+money(st.value):""}</span></span>
      <span class="dt-sum">${line?esc(line.slice(0,140)):'<span class="muted">No gameplan yet</span>'}${m.sugg&&m.sugg.swaps.some(x=>!x.done)&&m.suggSig===deckSig(d.name)?` <span class="tag info">${m.sugg.swaps.filter(x=>!x.done).length} suggestions</span>`:""}</span>
    </button>`; }).join("");
  renderOldBuilds();
  renderDeckDetail();
}
// Re-rendering a panel replaces its HTML; keep the field the player is typing in focused, with its text and cursor.
// (Background lookups and storage syncs re-render the deck page often, which used to drop focus right after a click.)
function keepFocus(root,paint){
  const a=document.activeElement, inside=a&&root&&root.contains&&root.contains(a)&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName||"");
  let sel=null, val=null, ss=null, se=null;
  if(inside){ const at=[...(a.attributes||[])].find(x=>/^data-/.test(x.name)); if(at) sel=`${a.tagName.toLowerCase()}[${at.name}${at.value?`="${String(at.value).replace(/["\\]/g,"\\$&")}"`:""}]`; val=a.value; try{ ss=a.selectionStart; se=a.selectionEnd; }catch(e){} }
  paint();
  if(!sel||!root.querySelector) return;
  const b=root.querySelector(sel); if(!b) return;
  if(b.tagName!=="SELECT"&&val!=null&&b.value!==val) b.value=val;
  try{ b.focus({preventScroll:true}); if(ss!=null&&b.setSelectionRange) b.setSelectionRange(ss,se); }catch(e){}
}
function renderDeckDetail(){
  const el=$("deckDetail"); if(!el) return;
  const loc=OPENDECK; if(!loc){ el.innerHTML=decksList().length?'<div class="empty">Pick a deck above to see upgrades for it.</div>':""; return; }
  const m=DECKMETA[loc]||{}, cmds=deckCommanders(loc), cand=commanderCandidates(loc), cols=deckColors(loc), st=deckStats(loc), sig=deckSig(loc), busy=DECKBUSY[loc], err=DECKERR[loc];
  const opts=(sel)=>cand.map(n=>`<option value="${esc(n)}" ${sel&&key(sel)===key(n)?"selected":""}>${esc(n)}</option>`).join("");
  const cmdUi = cand.length ? `<label class="f">Commander<select data-dcmd="0"><option value="">Pick the commander…</option>${opts(cmds[0])}</select></label>
      <label class="f">Partner (optional)<select data-dcmd="1"><option value="">No partner</option>${cand.filter(n=>!cmds[0]||key(n)!==key(cmds[0])).map(n=>`<option value="${esc(n)}" ${cmds[1]&&key(cmds[1])===key(n)?"selected":""}>${esc(n)}</option>`).join("")}</select></label>`
    : `<div class="note">None of this deck's cards is a legal commander. Add your commander to the deck in My collection.</div>`;
  const bk=deckBracket(loc);
  keepFocus(el,()=>{ el.innerHTML=`<div class="deckdetail">
    <div class="dd-head"><span class="dt-band" style="${bandStyle(cols)}"></span>
      <div class="dd-title"><span class="eyebrow">Deck</span><h3>${esc(loc)}</h3><div class="stats">${cols.length?`<span>${colorPips(cols)}</span>`:""}<span><b>${st.copies}</b> cards</span>${st.lands?`<span><b>${st.lands}</b> lands</span>`:""}${st.avgMv!=null?`<span>avg MV <b>${st.avgMv.toFixed(2)}</b></span>`:""}${st.gc?`<span><b>${st.gc}</b> Game Changer${st.gc>1?"s":""}</span>`:""}${st.priced?`<span>value <b>${money(st.value)}</b></span>`:""}</div></div>
      <div class="dd-cmd">${cmdUi}</div>
    </div>
    ${st.copies!==100?`<div class="warnbox small">This deck has ${st.copies} cards; a Commander deck has 100 including the commander.</div>`:""}
    <div class="bkline small">${bracketBadge(bk)} <span><b>Bracket ${bk.level} (${esc(bk.name)}).</b> ${bk.why.length?esc(bk.why.join("; "))+".":bk.ai?"":"No Game Changers, mass land denial, extra turns or two-card combos, so the rules allow bracket 1 or 2."}${bk.ai?` The AI write-up estimates bracket ${bk.ai}${bk.ai>bk.floor&&bk.floor>1?" (stronger than the rules alone show)":""}.`:""}${bk.combosChecked?"":LIVE&&SERVER?(COMBOBUSY[loc]?" Checking Commander Spellbook for combos…":""):" Combos are checked on your server's snapshot."}</span></div>
    ${err?`<div class="err small">${esc(err.msg)}</div>`:""}
    <div class="row ddacts">
      <button type="button" class="btn small" data-dact="print">Print decklist (PDF)</button>
      <button type="button" class="btn small" data-dact="copy">Copy for Moxfield/Archidekt</button>
      <span class="sp" style="flex:1"></span>
      <input type="text" data-dact-name value="${esc(loc)}" aria-label="Deck name" maxlength="80" style="width:180px">
      <button type="button" class="btn small" data-dact="rename">Rename</button>
      <button type="button" class="btn small ghost" data-dact="move">Move cards to general collection</button>
      <button type="button" class="btn small ghost" data-dact="delete">Delete deck</button>
    </div>
    <div class="dd-top">${planPanel(loc)}<div class="dd-panel"><div class="dd-ph"><h4>Upgrade settings</h4></div>${settingsPanel(loc)}${healthPanel(loc)}<div class="note small">${esc(DATA_NOTE(edhNow(loc),loc))}</div>${!edhNow(loc)&&LIVE&&cmds.length?'<button type="button" class="btn small" data-dact="loaddata">Look up EDHREC data</button>':""}</div></div>
    ${suggPanel(loc)}
    ${deckListPanel(loc)}
    ${picksPanel(loc)}
    ${askPanel(loc)}
    ${!sample?'<div class="note">AI suggestions and questions need an AI engine; set one up in Settings &amp; backup. Better options and top cards work without it.</div>':""}
  </div>`; });
}
// ---- AI suggestions: swaps with both cards' text, why, and why it plays better ----
const SWAPOFF={};            // loc -> Set of unticked swap indexes
const SWAPBACK={v:true};     // put cut cards back in the general collection
const SWCMP=new Set();       // "loc|i": swaps whose card text the player hid (shown by default)
function suggPanel(loc){
  const m=DECKMETA[loc]||{}, sg=m.sugg, sstale=sg&&m.suggSig!==deckSig(loc), busy=DECKBUSY[loc];
  const off=SWAPOFF[loc]||new Set(), here=new Set(deckEntries(loc).map(v=>key(v.n)));
  const swapRow=(x,i)=>{ const ow=x.add&&owned(x.add), dd=x.add&&CARDDB[key(x.add)], cutGone=x.cut&&!here.has(key(x.cut)), shown=!SWCMP.has(loc+"|"+i);
    const box=x.done?'<span class="tag info">Done</span>':`<input type="checkbox" data-swap="${i}" ${off.has(i)?"":"checked"} aria-label="Include this change">`;
    const aStat=x.ai?[x.ai.inc!=null?`in ${x.ai.inc}% of decks`:"",x.ai.syn?`synergy ${x.ai.syn>0?"+":""}${x.ai.syn}%`:""].filter(Boolean).join(" · "):"";
    const cStat=x.ci?(x.ci.inc!=null?`in ${x.ci.inc}% of decks`:"not on EDHREC's list"):"";
    return `<li class="${x.done?"done":""}"><div class="sw">${box}<div class="swmain">
      <div class="swhead"><span class="p">+ ${cardLink(x.add)||"—"}</span>${ow?` <span class="tag own">Owned${ownedWhere(ow)?" · "+esc(ownedWhere(ow)):""}</span>`:""}${dd&&dd.usd!=null?` <span class="muted small">${money(dd.usd)}</span>`:""}${x.role?` <span class="tag">${esc(x.role)}</span>`:""}${x.cut?` <span class="m">− ${cardLink(x.cut)}</span>${cutGone&&!x.done?' <span class="muted small">(not in the deck now)</span>':""}`:""}</div>
      ${aStat||cStat?`<div class="small swstat">${aStat?`<span>+ ${esc(aStat)}</span>`:""}${cStat?`<span>− ${esc(cStat)}</span>`:""}</div>`:""}
      ${x.why?`<div class="swwhy"><b>Why:</b> ${linkNames(x.why,loc)}</div>`:""}${x.better?`<div class="swwhy"><b>Why it plays better:</b> ${linkNames(x.better,loc)}</div>`:""}
      ${shown?`<div class="swcmp">${x.add?cardBlock(x.add,{label:"Suggested",sign:"+",cls:"add"}):'<div class="swc empty"><span class="eyebrow">Suggested</span><p class="muted small">Nothing added.</p></div>'}${x.cut?cardBlock(x.cut,{label:"Your card",sign:"−",cls:"cut"}):'<div class="swc empty"><span class="eyebrow">Your card</span><p class="muted small">Nothing cut.</p></div>'}</div>`:""}
      <div class="swbtns"><button type="button" class="linkish small" data-swcmp="${i}" aria-expanded="${shown}">${shown?"Hide card text":"Show card text"}</button>${x.done?"":`${x.cut?`<button type="button" class="linkish small" data-lock="${esc(x.cut)}">Never cut ${esc(x.cut)}</button>`:""}${x.add?`<button type="button" class="linkish small" data-noadd="${esc(x.add)}">Not interested in ${esc(x.add)}</button>`:""}`}</div>
    </div></div></li>`; };
  const todo=sg?sg.swaps.map((x,i)=>i).filter(i=>!sg.swaps[i].done&&!off.has(i)):[];
  const spend=todo.reduce((a,i)=>a+(sg.swaps[i].add?cardCost(sg.swaps[i].add):0),0);
  const applyUi = sg&&sg.swaps.some(x=>!x.done) ? `<div class="row sw-apply"><button type="button" class="btn primary" data-dact="applysw" ${todo.length?"":"disabled"}>${todo.length?`Make ${todo.length===1?"this change":"these "+todo.length+" changes"}`:"Pick changes to make"}</button>${todo.length?`<span class="small">Cards to buy: <b>${money(spend)}</b></span>`:""}<label class="small"><input type="checkbox" data-swback ${SWAPBACK.v?"checked":""}> Put cut cards back in my general collection</label></div>` : "";
  const FOCUS=["More ramp and card draw","Better removal and interaction","Lower the mana curve","Stronger finishers","Cheaper versions of my priciest cards","Lean harder into the gameplan"];
  const body = busy==="sugg" ? '<div class="progress"><span class="dot"></span> Picking upgrades for your gameplan…</div>'
    : sg ? `${sstale?'<div class="warnbox small">The deck changed since these suggestions were made.</div>':""}
      ${sg.focus?`<div class="tag info">Asked for: ${esc(sg.focus)}</div>`:""}
      ${sg.summary?`<p class="small" style="margin:0"><b>${linkNames(sg.summary,loc)}</b></p>`:""}
      ${sg.swaps.length?`<ul class="dd-swaps">${sg.swaps.map(swapRow).join("")}</ul>${applyUi}${sg.dropped&&sg.dropped.length?`<div class="note small">Left out ${sg.dropped.length===1?"1 card that":sg.dropped.length+" cards that"} didn't pass the checks (colors, legality, price, budget, bracket or the candidate list): ${esc(sg.dropped.join(", "))}.</div>`:""}`:""}
      <div class="note">Made ${ago(m.suggAt)}.</div>`
    : '<p class="muted small">The AI picks swaps from what EDHREC players run with this commander, checked against your bracket, price and ownership settings, and explains each one against your gameplan.</p>';
  return `<div class="dd-panel" data-sugg-panel><div class="dd-ph"><h4>Suggested upgrades</h4><button type="button" class="btn small ${sg&&!sstale?"":"primary"}" data-dact="sugg" ${busy||!sample?"disabled":""}>${sg?"New suggestions":"Suggest upgrades"}</button></div>
    <div class="examples">${FOCUS.map(t=>`<button type="button" data-focus="${esc(t)}" ${busy||!sample?"disabled":""}>${esc(t)}</button>`).join("")}</div>
    ${body}</div>`;
}
function askPanel(loc){
  const A=DECKASK[loc]||{}, m=DECKMETA[loc]||{}, asks=m.asks||[];
  const pre=PRE&&PRE.d&&PRE.d.length?preconMatches(loc):[]; const cur=PRE&&PRE.d&&PRE.d.length?deckPrecon(loc):null;
  const preSel = pre.length||m.precon ? `<label class="f dd-pre">Compare with precon<select data-dpre><option value="none" ${m.precon==="none"?"selected":""}>No precon (built from scratch)</option>${[...new Set([...(cur!=null?[cur]:[]),...pre.map(x=>x.i)])].map(i=>{ const x=pre.find(y=>y.i===i); return `<option value="${esc(preconId(i))}" ${cur===i?"selected":""}>${esc(preconLabel(i))}${x?` · ${x.shared} of ${x.of} cards shared`:""}</option>`; }).join("")}</select></label>` : "";
  const ex=["What's the weakest card for my gameplan?","Which cards from the precon did we cut?","What's a better finisher at this bracket?","How many ramp and draw pieces does it run?","What should I cut to fit in another wincon?"].filter(t=>pre.length||!/precon/.test(t));
  const hist=asks.map(x=>`<div class="ask-qa"><div class="ask-q"><span>${esc(x.q)}</span><span class="muted small">${ago(x.at)}</span></div><div class="ask-a">${askHtml(x.a,loc)}</div>${askChangesUi(loc,x)}</div>`).join("");
  return `<div class="dd-panel dd-ask">
    <div class="dd-ph"><h4>Ask about this deck</h4>${asks.length&&!A.busy?'<button type="button" class="btn small ghost" data-dact="askclear">Clear answers</button>':""}</div>
    ${preSel}
    <div class="ask-box"><textarea data-ask-in rows="2" maxlength="600" placeholder="Ask anything, e.g. what's a better finisher at this bracket?" ${A.busy||!sample?"disabled":""}>${esc(A.draft||"")}</textarea>
      <button type="button" class="btn primary" data-dact="ask" ${A.busy||!sample?"disabled":""}>${A.busy?"Thinking…":"Ask"}</button></div>
    <div class="examples">${ex.map(t=>`<button type="button" data-ask-ex>${esc(t)}</button>`).join("")}</div>
    ${A.err?`<div class="err small">${esc(A.err)}</div>`:""}
    ${A.busy?`<div class="ask-qa"><div class="ask-q"><span>${esc(A.q)}</span></div><div class="ask-a" data-ask-live>${A.live?askHtml(A.live,loc):'<div class="progress"><span class="dot"></span> Reading the deck…</div>'}</div></div>`:""}
    ${hist}
  </div>`;
}

// ================= add a deck =================
let ADDOPEN=false;
function adParse(){
  const rows=parseList($("adText").value||"").filter(r=>r.sec!=="sideboard"&&r.sec!=="maybeboard"&&r.sec!=="maybe"&&r.sec!=="considering"&&r.sec!=="tokens");
  const m=new Map(), cmds=[];
  rows.forEach(r=>{ const n=cleanName(r.n); if(!n) return; const k=key(n); const cur=m.get(k); if(cur) cur.q+=r.q; else m.set(k,{n,q:r.q}); if((r.sec==="commander"||r.sec==="commanders"||r.cats.some(c=>/^commander$/i.test(c)))&&!cmds.some(c=>key(c)===k)) cmds.push(n); });
  // a pasted list without sections: a first line that is a legal commander is the commander
  if(!cmds.length&&rows.length&&rows[0].q===1&&isCommanderName(rows[0].n)) cmds.push(cleanName(rows[0].n));
  return {list:[...m.values()],cmds:cmds.slice(0,2)};
}
function adPreview(){
  const out=$("adPreview"); if(!out) return;
  const {list,cmds}=adParse(); if(!list.length){ out.innerHTML=""; return; }
  const copies=list.reduce((a,v)=>a+v.q,0), gen=list.filter(v=>COLL.has(ckey(v.n,""))).length;
  out.innerHTML=`<div class="small"><b>${copies}</b> card${copies===1?"":"s"}${cmds.length?` · commander: ${cmds.map(n=>cardLink(n)).join(" + ")}`:' · <span class="muted">no commander marked; you can pick it after adding</span>'}${copies!==100?` · <span class="muted">a Commander deck has 100</span>`:""}</div>
    ${gen?`<label class="small"><input type="checkbox" id="adTake" checked> Take the ${gen} card${gen===1?"":"s"} I already have in my general collection out of it (so they aren't counted twice)</label>`:""}`;
}
function addDeckFromText(){
  const name=($("adName").value||"").trim().slice(0,80), {list,cmds}=adParse(), note=$("adNote");
  if(!list.length){ note.textContent="Paste the decklist first, one card per line, like “1 Sol Ring”."; return; }
  if(!name){ note.textContent="Give the deck a name."; $("adName").focus(); return; }
  if(decksList().some(d=>d.name===name)){ note.textContent=`There's already a deck called “${name}”. Pick another name.`; return; }
  const take=$("adTake")&&$("adTake").checked;
  const undo=collMutate(()=>{ const t=Date.now();
    list.forEach(v=>{ if(take){ const g=COLL.get(ckey(v.n,"")); if(g){ const k=Math.min(g.q,v.q); if(g.q>k) g.q-=k; else COLL.delete(ckey(v.n,"")); } }
      const k=ckey(v.n,name), cur=COLL.get(k); if(cur) cur.q+=v.q; else COLL.set(k,{n:v.n,q:v.q,t,loc:name}); });
    return "all"; },true);
  if(cmds.length) setMeta(name,{commanders:cmds});
  $("adText").value=""; $("adName").value=""; $("adPreview").innerHTML=""; note.textContent="";
  ADDOPEN=false; OPENDECK=name; renderCollection(); renderDecks(); loadDeckData(name);
  toast(`Added “${name}” (${list.reduce((a,v)=>a+v.q,0)} cards).`,{label:"Undo",fn:()=>{ undo(); OPENDECK=null; renderDecks(); }});
}
// Builds saved by the old deck builder (before the remake) can become decks here.
function buildToList(st){
  const m=new Map(); const add=(n,q)=>{ if(!n) return; const k=key(n); const cur=m.get(k); if(cur) cur.q+=q; else m.set(k,{n,q}); };
  (st.commanders||[]).forEach(c=>add(c&&c.name,1)); const sel=(st.cards||[]).filter(c=>c&&c.sel); sel.forEach(c=>add(c.n,Number(c.q)||1));
  let basics=st.basics?Object.entries(st.basics).filter(([,k])=>k>0):null;
  if(!basics){ const n=Math.max(0,(Number(st.landTarget)||37)-sel.filter(c=>c.c==="land").length), cols=st.colors||[]; if(!cols.length) basics=n?[["Wastes",n]]:[]; else { const each=Math.floor(n/cols.length); basics=cols.map((c,i)=>[BASIC[c],each+(i<n-each*cols.length?1:0)]); } }
  basics.forEach(([b,k])=>add(b,k));
  return {list:[...m.values()],cmds:(st.commanders||[]).map(c=>c&&c.name).filter(Boolean)};
}
function renderOldBuilds(){
  const el=$("adOld"); if(!el) return;
  const all=buildsAll(), ks=Object.keys(all).filter(k=>!decksList().some(d=>d.name===k)).sort((a,b)=>(all[b].t||0)-(all[a].t||0));
  el.innerHTML=ks.length?`<span class="eyebrow">Saved in the old deck builder</span><div class="oldb">${ks.map(k=>`<div><span>${esc(k)}</span><span class="muted small">${esc(all[k].count||"")}</span><button type="button" class="btn small" data-oldb="${esc(k)}">Add to my decks</button></div>`).join("")}</div>`:"";
}
async function addOldBuild(k){
  const st=await buildState(k); if(!st){ toast("Couldn't open that build."); return; }
  const {list,cmds}=buildToList(st); if(!list.length){ toast("That build is empty."); return; }
  const undo=collAddMany(list,"add",k); if(cmds.length) setMeta(k,{commanders:cmds});
  OPENDECK=k; ADDOPEN=false; renderCollection(); renderDecks(); loadDeckData(k);
  toast(`Added “${k}” to your decks.`,{label:"Undo",fn:undo});
}

let xlsxP=null;
function loadXLSX(){
  if(window.XLSX) return Promise.resolve(window.XLSX);
  if(!xlsxP) xlsxP=new Promise((res,rej)=>{ const s=document.createElement("script"); s.src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload=()=>res(window.XLSX); s.onerror=()=>{ xlsxP=null; rej(new Error("load")); }; document.head.appendChild(s); });
  return xlsxP;
}
const NAME_RE=[/^name$/,/^card ?name$/,/^card$/,/^cardname$/,/^card_name$/,/^english name$/,/^title$/,/^product name$/];
const QTY_RE=[/^(quantity|qty|count|amount|copies|owned|have|total|#|number|no\.?|num)$/,/^(quantity|qty|count|copies)\b/,/\b(quantity|qty)\b/];
function detectCols(rows){
  for(let h=0;h<Math.min(15,rows.length);h++){
    const cells=(rows[h]||[]).map(c=>String(c).trim().toLowerCase());
    let ni=-1; for(const re of NAME_RE){ ni=cells.findIndex(c=>re.test(c)); if(ni>=0) break; }
    if(ni<0) ni=cells.findIndex(c=>/name/.test(c)&&!/set|edition|expansion|artist|language|condition|collection|deck|binder|folder|list/.test(c));
    if(ni<0) continue;
    let qi=-1; for(const re of QTY_RE){ qi=cells.findIndex((c,i)=>i!==ni&&re.test(c)&&!/trade|wish|want|foil count|for sale/.test(c)); if(qi>=0) break; }
    return {h,ni,qi,headers:rows[h].map(String)};
  }
  return null;
}
function rowsToCards(rows){
  rows=rows.filter(r=>r&&r.some(c=>String(c).trim()!==""));
  if(!rows.length) return {cards:[],how:"empty"};
  const det=detectCols(rows);
  const out=[];
  const push=(n,q)=>{ n=cleanName(n); q=Math.round(Number(String(q).replace(/[^\d.]/g,""))); if(!n||/^(name|card|card name|quantity|qty|count)$/i.test(n)) return; out.push({n,q:q>0?q:1}); };
  if(det){
    rows.slice(det.h+1).forEach(r=>push(r[det.ni], det.qi>=0?r[det.qi]:1));
    return {cards:out,how:`columns “${det.headers[det.ni]}”${det.qi>=0?` and “${det.headers[det.qi]}”`:" (no quantity column found, so 1 copy each)"}`};
  }
  // no header: guess from shape
  const isNum=v=>/^\s*\d+\s*x?\s*$/i.test(String(v));
  const sample=rows.slice(0,30);
  if(sample.every(r=>r.filter(c=>String(c).trim()).length===1)){
    rows.forEach(r=>{ const t=String(r.find(c=>String(c).trim())).trim(); const m=t.match(/^(\d+)\s*x?\s+(.+)$/i); if(m) push(m[2],m[1]); else push(t,1); });
    return {cards:out,how:"one card per line"};
  }
  if(sample.filter(r=>isNum(r[0])).length>sample.length*0.6){ rows.forEach(r=>push(r[1],r[0])); return {cards:out,how:"quantity in column A, name in column B"}; }
  if(sample.filter(r=>isNum(r[1])).length>sample.length*0.6){ rows.forEach(r=>push(r[0],r[1])); return {cards:out,how:"name in column A, quantity in column B"}; }
  rows.forEach(r=>push(r[0],1)); return {cards:out,how:"names in column A, 1 copy each"};
}
function aggregate(list){ const m=new Map(); list.forEach(({n,q})=>{ const k=key(n); const cur=m.get(k); if(cur) cur.q+=q; else m.set(k,{n,q}); }); return [...m.values()]; }
async function handleFile(file){
  const el=$("upPreview"); if(!file) return;
  el.innerHTML='<span class="progress"><span class="dot"></span> Reading '+esc(file.name)+'…</span>';
  try{
    let parsed;
    if(/\.(txt)$/i.test(file.name)){
      const text=await file.text(); parsed=rowsToCards(text.split(/\r?\n/).map(l=>[l]));
    } else {
      let XLSX; try{ XLSX=await loadXLSX(); }catch(e){ el.innerHTML='<div class="err">The spreadsheet reader didn\'t load. Check your connection and try again, or save the sheet as CSV.</div>'; return; }
      const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});
      let best=null;
      wb.SheetNames.forEach(sn=>{ const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:false,defval:""}); const p=rowsToCards(rows); p.sheet=sn; if(!best||p.cards.length>best.cards.length) best=p; });
      parsed=best;
    }
    const cards=aggregate(parsed.cards);
    if(!cards.length){ el.innerHTML='<div class="err">No cards found in that file. It needs a column of card names (ideally headed “Name”) and, optionally, a quantity column.</div>'; return; }
    pendingUpload=cards;
    const copies=cards.reduce((a,c)=>a+c.q,0);
    const already=cards.filter(c=>owned(c.n)).length;
    el.innerHTML = `<div class="prev"><div><b>${cards.length.toLocaleString()} different cards</b> (${copies.toLocaleString()} copies) found in ${esc(file.name)}${parsed.sheet?" · sheet “"+esc(parsed.sheet)+"”":""}, using ${esc(parsed.how)}.${already&&COLL.size?` ${already} are already in your collection.`:""}</div>
      <div class="prevtbl"><table><thead><tr><th>Qty</th><th>Name</th></tr></thead><tbody>${cards.slice(0,8).map(c=>`<tr><td>${c.q}</td><td>${esc(c.n)}</td></tr>`).join("")}${cards.length>8?`<tr><td></td><td class="muted">and ${(cards.length-8).toLocaleString()} more</td></tr>`:""}</tbody></table></div>
      <div class="row"><button type="button" class="btn primary small" id="upAdd">Add to ${esc(destName())}</button>${placeCount(currentDest().loc)?`<button type="button" class="btn small" id="upReplace">Replace everything in ${esc(destName())}</button>`:""}<button type="button" class="btn small ghost" id="upCancel">Cancel</button></div>
      ${COLL.size?'<span class="note">Add increases counts for cards already there. Replace clears that place first (other decks stay as they are), which is right if this file is a full export of it.</span>':""}</div>`;
  }catch(e){ el.innerHTML='<div class="err">That file couldn\'t be read. Save it as .xlsx or .csv and try again.</div>'; }
}
function destName(){ const d=currentDest(); return !d.ok ? "the new deck" : d.loc ? d.loc : "General collection"; }
function placeCount(loc){ return [...COLL.values()].filter(v=>(v.loc||"")===(loc||"")).length; }
function parsePasted(text){ return aggregate(String(text).split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{ const m=l.match(/^(\d+)\s*x?\s+(.+)$/i); return m?{n:cleanName(m[2]),q:Number(m[1])}:{n:cleanName(l),q:1}; }).filter(c=>c.n)); }

// ---------- add-card suggestions ----------
const AC2={items:[],active:-1,seq:0}; let ac2T=null;
function knownNames(){ const s=new Map(); const add=n=>{ if(n&&!s.has(key(n))) s.set(key(n),n); }; Object.values(CARDDB).forEach(d=>add(d.name)); CMDS.forEach(c=>add(c.n)); return [...s.values()]; }
function ac2Render(){
  const el=$("addList"), inp=$("addName");
  if(!AC2.items.length){ el.hidden=true; el.innerHTML=""; inp.setAttribute("aria-expanded","false"); return; }
  const q=inp.value;
  el.innerHTML=AC2.items.map((n,i)=>`<li role="option" id="ad${i}" data-i="${i}" aria-selected="${i===AC2.active}"><span class="an">${hl(n,q)}</span>${owned(n)?`<span class="ap tag own">Own ×${owned(n).q}</span>`:""}</li>`).join("");
  el.hidden=false; inp.setAttribute("aria-expanded","true");
}
function ac2Update(){
  const q=fold($("addName").value.trim()); const seq=++AC2.seq;
  if(q.length<2){ AC2.items=[]; ac2Render(); return; }
  const local=knownNames().filter(n=>fold(n).startsWith(q)||fold(n).split(/[\s,'\-]+/).some(w=>w.startsWith(q))).sort((a,b)=>(fold(a).startsWith(q)?0:1)-(fold(b).startsWith(q)?0:1)||a.localeCompare(b)).slice(0,10);
  AC2.items=local; AC2.active=local.length?0:-1; ac2Render();
  if(LIVE && q.length>=3){
    clearTimeout(ac2T);
    ac2T=setTimeout(async()=>{
      try{ const j=await browserGet("https://api.scryfall.com/cards/autocomplete?q="+encodeURIComponent($("addName").value.trim())); if(seq!==AC2.seq) return;
        const merged=[...new Set([...(j.data||[]),...AC2.items])].slice(0,12); AC2.items=merged; AC2.active=merged.length?0:-1; ac2Render(); }catch(e){}
    },450);
  }
}
function ac2Pick(i){ const n=AC2.items[i]; if(!n) return; $("addName").value=n; AC2.items=[]; ac2Render(); }


const isLandCard = (n,d) => BASIC_NAMES.test(n) || !!(d && /\bLand\b/.test(d.type) && !/Creature/.test(d.type));

// ================= MTGJSON precons =================
let PRE={n:[],d:[]};
function loadJsonData(id,file,apply){
  const el=document.getElementById(id);
  if(el&&el.textContent){ try{ apply(JSON.parse(el.textContent)); }catch(e){} return Promise.resolve(); }
  return fetch("data/"+file).then(r=>r.json()).then(apply).catch(()=>{});
}
const preconsReady = loadJsonData("preconData","precons.json",j=>{ PRE=j; });
function preconsFor(names){ const ks=names.map(key); return PRE.d.map((d,i)=>[d,i]).filter(([d])=>d[3].some(ci=>ks.includes(key(PRE.n[ci])))).map(([,i])=>i).slice(0,3); }
function preconText(i){
  const d=PRE.d[i]; const L=d[3].map(ci=>`1x ${PRE.n[ci]} [Commander{top}]`);
  d[4].forEach(x=>{ const [ci,q]=Array.isArray(x)?x:[x,1]; L.push(`${q} ${PRE.n[ci]}`); });
  return L.join("\n");
}
function renderPrecons(){
  const q=fold(($("preconFilter").value||"").trim()); const sel=$("preconSel"); const cur=sel.value;
  let html="", year="";
  PRE.d.forEach((d,i)=>{ const cmd=d[3].map(ci=>PRE.n[ci]).join(" + "); const label=`${d[0]} · ${cmd} (${d[1]})`; if(q && !fold(label).includes(q)) return;
    if(d[2]!==year){ if(year) html+="</optgroup>"; year=d[2]; html+=`<optgroup label="${esc(year)}">`; }
    html+=`<option value="${i}">${esc(label)}</option>`; });
  if(year) html+="</optgroup>";
  sel.innerHTML = html || '<option value="">No precons match</option>';
  if(cur && sel.querySelector && sel.querySelector(`option[value="${cur}"]`)) sel.value=cur;
}
function loadPrecon(i){
  if(!PRE.d[i]) return;
  $("adText").value=preconText(i);
  if(!$("adName").value.trim()) $("adName").value=PRE.d[i][0];
  adPreview();
}


// ================= commander list =================
const fold = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
let CMDS=[];
const cmdsReady = loadJsonData("cmdData","commanders.json",j=>{ CMDS=String(j).split("\n").map(l=>{ const p=l.split("|"); const n=p[0]; return {n,ci:p[1]||"",r:Number(p[2])||99999,f:fold(n),w:fold(n).split(/[\s,'\-]+/).filter(Boolean)}; }); });
function hl(name,q){
  const f=fold(name), qq=fold(q).trim(); let i=f.startsWith(qq)?0:f.indexOf(" "+qq)>=0?f.indexOf(" "+qq)+1:f.indexOf(qq);
  if(i<0||!qq) return esc(name);
  return esc(name.slice(0,i))+"<mark>"+esc(name.slice(i,i+qq.length))+"</mark>"+esc(name.slice(i+qq.length));
}

// ================= Backup & sync (move everything between the Unraid server and the Claude page) =================
let PENDING_BACKUP=null;
function backupCounts(collection,decks,builds){
  const places=new Set((collection||[]).map(x=>String(x[3]||"")).filter(Boolean));
  return {cards:(collection||[]).reduce((a,x)=>a+(Number(x[1])||1),0), unique:new Set((collection||[]).map(x=>key(x[0]))).size, decks:places.size, write:Object.keys(decks||{}).filter(k=>k!=="__pod").length, builds:Object.keys(builds||{}).length};
}
const countLine = c => `${c.cards.toLocaleString()} cards (${c.unique.toLocaleString()} different) in ${c.decks} deck${c.decks===1?"":"s"} plus the general collection, ${c.builds} saved build${c.builds===1?"":"s"}`;
// ---- data snapshot controls (Unraid only) ----
let snapPoll=0;
async function renderSnap(){
  const card=$("snapCard"); if(!card) return; card.hidden=!SERVER; if(!SERVER) return;
  let j; try{ j=await fetch("api/snapshot").then(r=>r.json()); }catch(e){ $("snapInfo").innerHTML='<span class="err">Couldn\'t reach your server.</span>'; return; }
  const st=j.status||{}, last=j.last;
  $("snapDays").value=String(j.days); $("snapRun").disabled=!!st.running;
  const cmds=last?Object.values(last.commanders||{}):[];
  $("snapInfo").innerHTML = (st.running?`<div class="progress"><span class="dot"></span> ${esc(st.step||"Working…")}${st.total?` (${st.done}/${st.total})`:""}</div>`:"")
    + (st.error?`<div class="err">The last snapshot stopped: ${esc(st.error)}</div>`:"")
    + (last?`<p style="margin:0">Last snapshot ${ago(last.at)}${last.took?` (took ${Math.max(1,Math.round(last.took/1000))}s)`:""}: EDHREC data for <b>${cmds.length}</b> commander${cmds.length===1?"":"s"}, details for <b>${(last.cards||0).toLocaleString()}</b> cards${last.cards===0?" (reused from today's earlier download)":""}, combos for <b>${last.decks}</b> deck${last.decks===1?"":"s"}.</p>
      ${cmds.length?`<p class="muted" style="margin:4px 0 0">${cmds.map(c=>esc(c.names.join(" + "))).join(", ")}</p>`:""}
      ${(last.missing||[]).length?`<p class="note" style="margin:4px 0 0">EDHREC has no page for: ${esc(last.missing.join(", "))}. Check the commander is set right on those decks.</p>`:""}
      ${(last.errors||[]).filter(x=>!/^EDHREC has no page/.test(x)).length?`<p class="note" style="margin:4px 0 0">${esc(last.errors.filter(x=>!/^EDHREC has no page/.test(x)).slice(0,4).join(" · "))}</p>`:""}`
      :(st.running?"":`<p style="margin:0">No snapshot yet. Set a commander on each deck in My collection, then click Make snapshot now. It takes a minute or two.</p>`));
  clearTimeout(snapPoll);
  if(st.running) snapPoll=setTimeout(renderSnap,2000);
  else if(snapPoll&&last&&(!SNAP||SNAP.at!==last.at)){ await loadSnapshot(); renderDecks(); }
}
function renderSync(){
  $("syncWhere").textContent = SERVER ? "This is your Unraid server's copy." : "This is the copy inside Claude.";
  const c=backupCounts([...COLL.values()].map(collTuple),DECKMETA,buildsAll());
  $("syncSummary").textContent = `Here now: ${countLine(c)}.`;
  $("syncDl").disabled=!downloads; if(!downloads) $("syncDlNote").textContent="Downloads aren't available here.";
  renderSnap();
}
async function downloadBackup(){
  const note=$("syncDlNote"), b=$("syncDl"); b.disabled=true; note.textContent="Gathering everything…";
  try{
    const builds={}; for(const [name,v] of Object.entries(buildsAll())){ try{ const st=await buildState(name); if(st) builds[name]={t:v.t||0,count:v.count||"",state:st}; }catch(e){} }
    const collection=[...COLL.values()].map(collTuple);
    const keys=new Set(); collection.forEach(([n])=>{ keys.add(key(n)); keys.add(key(n).split(" // ")[0]); });
    Object.values(builds).forEach(x=>{ const st=x.state||{}; (st.commanders||[]).forEach(c=>keys.add(key(c.name||""))); (st.cards||[]).filter(c=>c.sel).forEach(c=>keys.add(key(c.n||""))); });
    let snapshot=SNAP;
    if(SERVER){ try{ snapshot=(await fetch("api/snapshot/data").then(r=>r.json())).snapshot||null; }catch(e){} }
    if(snapshot){ Object.values(snapshot.edh||{}).forEach(d=>{ (d.pool||[]).forEach(p=>keys.add(key(p.n))); Object.values(d.themeLists||{}).forEach(l=>l.forEach(([n])=>keys.add(key(n)))); });
      Object.values(snapshot.combos||{}).forEach(c=>[...(c.included||[]),...(c.almost||[])].forEach(v=>(v.cards||[]).forEach(n=>keys.add(key(n))))); }
    // card pictures and links aren't needed on the other side; leaving them out keeps the file smaller
    const cards=[]; keys.forEach(k=>{ const d=CARDDB[k]; if(d&&d.name){ const {img,uri,...rest}=d; cards.push([k,rest]); } });
    const data={app:"commander-forge",v:1,exportedAt:new Date().toISOString(),from:SERVER?"server":"claude",collection,decks:DECKMETA,builds,cards,snapshot};
    const stamp=new Date().toISOString().slice(0,10);
    await downloads.save({filename:`commander-forge-backup-${stamp}.json`,data:JSON.stringify(data)});
    note.textContent=`Downloaded: ${countLine(backupCounts(collection,DECKMETA,builds))}, details for ${cards.length.toLocaleString()} cards${snapshot?`, EDHREC data for ${Object.keys(snapshot.edh||{}).length} commander${Object.keys(snapshot.edh||{}).length===1?"":"s"} (snapshot ${ago(snapshot.at)})`:", no data snapshot yet"}.`;
  }catch(e){ note.innerHTML=`<span class="err">Couldn't make the backup: ${esc((e&&e.message)||String(e))}</span>`; }
  b.disabled=false;
}
function readBackupFile(f){
  const out=$("syncPreview"); if(!f) return;
  const r=new FileReader();
  r.onload=()=>{
    let j=null; try{ j=JSON.parse(r.result); }catch(e){}
    if(!j||j.app!=="commander-forge"||!Array.isArray(j.collection)){ out.innerHTML='<div class="err">That file isn\'t a Commander Forge backup. Use the file from "Download backup".</div>'; PENDING_BACKUP=null; return; }
    PENDING_BACKUP=j;
    const now=backupCounts([...COLL.values()].map(collTuple),DECKMETA,buildsAll()), inc=backupCounts(j.collection,j.decks,j.builds);
    out.innerHTML=`<div class="syncprev"><p><b>From ${j.from==="server"?"your Unraid server":"the Claude page"}</b>, ${esc(new Date(j.exportedAt).toLocaleString())}: ${countLine(inc)}.</p>
      <p class="small muted">Here now: ${countLine(now)}. Importing replaces the collection and decks here.</p>
      <div class="row"><button type="button" class="btn primary" id="syncGo">Replace with this backup</button><button type="button" class="btn ghost" id="syncCancel">Cancel</button></div></div>`;
  };
  r.onerror=()=>{ out.innerHTML='<div class="err">Couldn\'t read that file.</div>'; };
  r.readAsText(f);
}
async function importBackup(btn){
  const j=PENDING_BACKUP; if(!j) return;
  btn.disabled=true; btn.textContent="Importing…";
  try{
    // card details first, so colors, types and costs show right away
    let nCards=0; (j.cards||[]).forEach(([k,d])=>{ if(k&&d&&d.name&&(!CARDDB[k]||(CARDDB[k].at||0)<(d.at||0))){ CARDDB[k]=d; keepCard(k); nCards++; } });
    if(!SERVER) await keepCardsInClaude(j.cards||[]);
    if(!SERVER&&j.snapshot&&j.snapshot.edh){ SNAP=j.snapshot; await keepSnapInClaude(j.snapshot); }
    // collection and decks
    COLL.clear(); collLoadTuples(j.collection); reindexColl(); saveCollLocal();
    "abcdefghijklmnopqrstuvwxyz_".split("").forEach(b=>dirty.add(b)); await flushColl();
    DECKMETA=(j.decks&&typeof j.decks==="object")?j.decks:{}; persistMeta(); await pushMeta();
    let nb=0; for(const [name,v] of Object.entries(j.builds||{})){ if(v&&v.state){ try{ await buildsPut(name,{t:v.t||Date.now(),count:v.count||"",state:v.state}); nb++; }catch(e){} } }
    if(SERVER) await flushCards();
    PENDING_BACKUP=null;
    $("syncPreview").innerHTML=`<div class="okbox">Imported: ${countLine(backupCounts(j.collection,j.decks,j.builds))}${nb?`, ${nb} old saved build${nb===1?"":"s"} (add them from My decks → Add a deck)`:""}. Open My decks to see them${SERVER?"":", and use “Ask about this deck” to ask Claude about them"}.</div>`;
    renderCollection(); renderDecks(); renderSync();
    toast("Backup imported.");
  }catch(e){ btn.disabled=false; btn.textContent="Replace with this backup"; $("syncPreview").insertAdjacentHTML("beforeend",`<div class="err">Import stopped: ${esc((e&&e.message)||String(e))}</div>`); }
}
// Inside Claude, card details are kept in the account's storage in one document per first letter.
async function keepCardsInClaude(list){
  if(!cdb||!cuid||!list.length) return;
  const by={}; list.forEach(([k,d])=>{ if(k&&d&&d.name){ const b=bucket(k); (by[b]=by[b]||[]).push([k,d]); } });
  for(const [b,items] of Object.entries(by)){ try{ await cdb.doc(`data/users/${cuid}/cards-${b}`).set({items}); }catch(e){} }
}
// ---------- copying ----------
// navigator.clipboard only exists on https pages (and not in every embedded view); the Unraid page is plain http,
// so fall back to the older copy command, and as a last resort show the text selected for Ctrl+C.
function copyText(t){
  t=String(t||"");
  const legacy=()=>{ const ta=document.createElement("textarea"); ta.value=t; ta.setAttribute("readonly",""); ta.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0"; document.body.appendChild(ta); ta.focus(); ta.select(); let ok=false; try{ ok=document.execCommand("copy"); }catch(e){} ta.remove(); return ok; };
  try{ if(navigator.clipboard&&window.isSecureContext!==false) return navigator.clipboard.writeText(t).catch(()=>{ if(legacy()) return; throw new Error("copy failed"); }); }catch(e){}
  return legacy()?Promise.resolve():Promise.reject(new Error("copy failed"));
}
function showCopyBox(t){
  let box=$("copyBox");
  if(!box){ box=document.createElement("div"); box.id="copyBox"; box.className="copybox"; box.innerHTML='<div class="copybox-in"><b>Copy this list</b><span class="small muted">Your browser blocked automatic copying here. The text is selected: press Ctrl+C (Cmd+C on a Mac).</span><textarea readonly></textarea><button type="button" class="btn small">Close</button></div>'; document.body.appendChild(box); box.querySelector("button").addEventListener("click",()=>{ box.hidden=true; }); }
  const ta=box.querySelector("textarea"); ta.value=t; box.hidden=false; ta.focus(); ta.select();
}

// ---------- printable decklist (PDF, built here: no libraries, no outside services) ----------
// Cards in the same order as the card type view: commander first, then by type, mana value, name.
function deckPrintGroups(loc){
  const cmds=new Set(deckCommanders(loc).map(key)), groups={};
  deckEntries(loc).slice().sort((a,b)=>typeGroup(a.n,cmds)-typeGroup(b.n,cmds)||cardMv(a.n)-cardMv(b.n)||a.n.localeCompare(b.n))
    .forEach(v=>{ const g=typeGroup(v.n,cmds); (groups[g]=groups[g]||[]).push(v); });
  return Object.keys(groups).map(Number).sort((a,b)=>a-b).map(g=>({name:TYPE_GROUPS[g],cards:groups[g],count:groups[g].reduce((a,v)=>a+v.q,0)}));
}
// PDF text uses WinAnsi (Latin-1 plus curly quotes and dashes); anything else becomes "?". Output stays plain ASCII.
function pdfStr(t){
  const map={"‘":0x91,"’":0x92,"“":0x93,"”":0x94,"–":0x96,"—":0x97,"•":0x95,"™":0x99,"…":0x85};
  let o=""; for(const ch of String(t)){ let c=ch.codePointAt(0); if(map[ch]) c=map[ch]; else if(c>255) c=63;
    if(ch==="("||ch===")"||ch==="\\") o+="\\"+ch; else if(c<32||c>126) o+="\\"+c.toString(8).padStart(3,"0"); else o+=ch; }
  return "("+o+")";
}
// Helvetica character widths (per 1000 em, standard AFM) for ASCII 32-126; other characters count as 556.
const HELV=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
function helvW(t,size){ let w=0; for(const ch of String(t)){ const c=ch.codePointAt(0); w+=(c>=32&&c<=126)?HELV[c-32]:(ch==="…"?1000:556); } return w*size/1000; }
function makePdf(pages){
  // pages: array of content-stream strings. Fonts: F1 Helvetica, F2 Helvetica-Bold. US Letter.
  const objs=[]; const add=s=>{ objs.push(s); return objs.length; };
  const cat=add(""), pagesId=add(""), f1=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"), f2=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids=pages.map(c=>{ const cs=add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`); return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cs} 0 R >>`); });
  objs[cat-1]=`<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId-1]=`<< /Type /Pages /Kids [${kids.map(k=>k+" 0 R").join(" ")}] /Count ${kids.length} >>`;
  let out="%PDF-1.4\n", offs=[];
  objs.forEach((o,i)=>{ offs.push(out.length); out+=`${i+1} 0 obj\n${o}\nendobj\n`; });
  const x=out.length;
  out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("");
  out+=`trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R >>\nstartxref\n${x}\n%%EOF`;
  return out;
}
// "Own ×5 · Binder ×3, Vivi Storm" — how many copies you have in total and where the others are.
function ownNote(n,loc){
  if(BASIC_NAMES.test(n)) return "";
  const o=owned(n); if(!o) return "Not in your collection";
  const others=new Map(); o.locs.forEach(l=>{ if(l.loc!==loc) others.set(l.loc,(others.get(l.loc)||0)+l.q); });
  const where=[...others.entries()].sort((a,b)=>(a[0]?1:0)-(b[0]?1:0)||b[1]-a[1]).map(([l,q])=>(l||"Binder")+(q>1?" ×"+q:""));
  return `Own ×${o.q}`+(where.length?" · "+where.join(", "):" · all in this deck");
}
// Mana cost tokens for the PDF: [{fill:[r,g,b] | [[r,g,b],[r,g,b]] (hybrid), label}], "//" between faces.
const PIPRGB={W:[.973,.945,.8],U:[.663,.851,.957],B:[.808,.769,.753],R:[.969,.675,.565],G:[.616,.831,.686],C:[.851,.831,.812],N:[.851,.831,.812]};
function pdfPips(cost){
  const out=[];
  String(cost||"").split(/\s*\/\/\s*/).forEach((face,fi)=>{
    if(fi) out.push({sep:true});
    (face.match(/\{[^}]+\}/g)||[]).forEach(t=>{
      const s=t.slice(1,-1).toUpperCase(), parts=s.split("/");
      if(parts.length===2&&parts[1]==="P") out.push({fill:PIPRGB[parts[0]]||PIPRGB.N,label:"P"});
      else if(parts.length>=2) out.push({fill:[PIPRGB[parts[0]]||PIPRGB.N,PIPRGB[parts[1]]||PIPRGB.N],label:/^\d$/.test(parts[0])?parts[0]:""});
      else if(PIPRGB[s]&&s!=="N") out.push({fill:PIPRGB[s],label:s==="C"?"C":s});
      else out.push({fill:PIPRGB.N,label:s});
    });
  });
  return out;
}
function deckPdf(loc){
  const groups=deckPrintGroups(loc), b=deckBracket(loc), total=deckCopies(loc);
  const W=612, H=792, M=36, cols=2, gap=18, colW=(W-2*M-gap*(cols-1))/cols;
  // Tighten line spacing (down to a floor) when the deck is just over one page, so a normal 100-card deck fits on one sheet.
  const rows=groups.reduce((a,g)=>a+g.cards.length+1.85,0), room=cols*((H-M-64)-(M+10));
  const lead=Math.max(9.6,Math.min(12.4,room*0.93/rows)), fs=Math.min(8.6,lead*0.7), R=Math.min(4.1,lead*0.33);
  const fit=(t,w,size)=>{ size=size||fs; if(helvW(t,size)<=w) return t; while(t.length>1&&helvW(t+"…",size)>w) t=t.slice(0,-1); return t.trimEnd()+"…"; };
  const pages=[]; let ops=[], col=0, y=0, top=0;
  const txt=(x,yy,t,bold,size,gray)=>ops.push(`${gray?gray+" g ":""}BT /${bold?"F2":"F1"} ${size||fs} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td ${pdfStr(t)} Tj ET${gray?" 0 g":""}`);
  const K=0.5523;
  const circ=(cx,cy,r)=>`${(cx+r).toFixed(2)} ${cy.toFixed(2)} m ${(cx+r).toFixed(2)} ${(cy+r*K).toFixed(2)} ${(cx+r*K).toFixed(2)} ${(cy+r).toFixed(2)} ${cx.toFixed(2)} ${(cy+r).toFixed(2)} c ${(cx-r*K).toFixed(2)} ${(cy+r).toFixed(2)} ${(cx-r).toFixed(2)} ${(cy+r*K).toFixed(2)} ${(cx-r).toFixed(2)} ${cy.toFixed(2)} c ${(cx-r).toFixed(2)} ${(cy-r*K).toFixed(2)} ${(cx-r*K).toFixed(2)} ${(cy-r).toFixed(2)} ${cx.toFixed(2)} ${(cy-r).toFixed(2)} c ${(cx+r*K).toFixed(2)} ${(cy-r).toFixed(2)} ${(cx+r).toFixed(2)} ${(cy-r*K).toFixed(2)} ${(cx+r).toFixed(2)} ${cy.toFixed(2)} c`;
  const half=(cx,cy,r,left)=>{ const s=left?-1:1; return `${cx.toFixed(2)} ${(cy+r).toFixed(2)} m ${(cx+s*r*K).toFixed(2)} ${(cy+r).toFixed(2)} ${(cx+s*r).toFixed(2)} ${(cy+r*K).toFixed(2)} ${(cx+s*r).toFixed(2)} ${cy.toFixed(2)} c ${(cx+s*r).toFixed(2)} ${(cy-r*K).toFixed(2)} ${(cx+s*r*K).toFixed(2)} ${(cy-r).toFixed(2)} ${cx.toFixed(2)} ${(cy-r).toFixed(2)} c h`; };
  const rgb=c=>c.map(v=>v.toFixed(3)).join(" ");
  const pipsW=list=>list.reduce((a,p)=>a+(p.sep?9:R*2+1.4),0);
  // draws right-aligned at xr; y is the text baseline
  const drawPips=(list,xr,yy)=>{ let x=xr-pipsW(list); const cy=yy+2.9;
    list.forEach(p=>{ if(p.sep){ txt(x+2,yy,"//",false,7,"0.5"); x+=9; return; }
      const cx=x+R;
      if(Array.isArray(p.fill[0])){ ops.push(`${rgb(p.fill[0])} rg ${half(cx,cy,R,true)} f ${rgb(p.fill[1])} rg ${half(cx,cy,R,false)} f`); }
      else ops.push(`${rgb(p.fill)} rg ${circ(cx,cy,R)} f`);
      ops.push(`0.35 G 0.35 w ${circ(cx,cy,R)} S 0 G 0 g`);
      if(p.label){ const fsz=p.label.length>1?4.6:5.6; ops.push(`0.11 0.086 0.067 rg`); txt(cx-helvW(p.label,fsz)*0.55,cy-fsz*0.36,p.label,true,fsz); ops.push("0 g"); }
      x+=R*2+1.4; }); };
  const newPage=first=>{
    if(ops.length) pages.push(ops.join("\n")); ops=[]; col=0;
    if(first){
      txt(M,H-M-14,loc,true,18);
      const cmd=deckCommanders(loc).join(" + ");
      txt(M,H-M-30,`${cmd?"Commander: "+cmd+"   ·   ":""}${total} cards   ·   Bracket ${b.level} (${b.name})${b.gc.length?"   ·   Game Changers: "+b.gc.length:""}`,false,9);
      txt(M,H-M-42,`"Own ×N" counts every copy in your collection; after it is where the other copies are (Binder = general collection).`,false,7,"0.4");
      ops.push(`0.75 G 0.6 w ${M} ${H-M-48} m ${W-M} ${H-M-48} l S 0 G`);
      top=H-M-64;
    } else { txt(M,H-M-10,loc+" (continued)",true,10); top=H-M-26; }
    y=top;
    txt(M,20,`Commander Forge · printed ${new Date().toLocaleDateString()}`,false,7,"0.4");
    txt(W-M-30,20,`Page ${pages.length+1}`,false,7,"0.4");
  };
  const header=(name)=>{ const x=M+col*(colW+gap); ops.push(`0.93 g ${x.toFixed(1)} ${(y-3.5).toFixed(1)} ${colW.toFixed(1)} ${(lead+2).toFixed(1)} re f 0 g`); txt(x+4,y,name,true,9.5); y-=lead*1.35; };
  const need=(h,cont)=>{ if(y-h<M+10){ col++; y=top; if(col>=cols){ newPage(false); } if(cont) header(cont); } };
  newPage(true);
  groups.forEach(g=>{
    need(lead*2.4);
    header(`${g.name} (${g.count})`);
    g.cards.forEach(v=>{
      need(lead,`${g.name} (continued)`); const xx=M+col*(colW+gap);
      const d=CARDDB[key(v.n)], pl=d&&d.mana&&!BASIC_NAMES.test(v.n)?pdfPips(d.mana):[];
      const note=ownNote(v.n,loc), nfs=6.8, noteW=Math.min(colW*0.4,note?helvW(note,nfs):0), noteT=note?fit(note,noteW,nfs):"";
      const pw=Math.min(pipsW(pl),colW*0.3), nameX=xx+16, pipR=xx+colW-noteW-(noteW?8:0);
      txt(xx+3,y,String(v.q),true);
      txt(nameX,y,fit(v.n,pipR-pw-6-nameX));
      if(pl.length) drawPips(pl,pipR,y);
      if(noteT) txt(xx+colW-helvW(noteT,nfs),y+0.6,noteT,false,nfs,/^Not in/.test(noteT)?"0.6":"0.35");
      ops.push(`0.9 G 0.3 w ${xx.toFixed(1)} ${(y-3.2).toFixed(1)} m ${(xx+colW).toFixed(1)} ${(y-3.2).toFixed(1)} l S 0 G`);
      y-=lead;
    });
    y-=lead*0.5;
  });
  pages.push(ops.join("\n"));
  return makePdf(pages);
}
async function printDeck(loc){
  if(!downloads){ toast("Downloads aren't available here."); return; }
  try{
    if(LIVE) await liveTry(()=>scryNames(deckEntries(loc).map(v=>v.n),null,true));
    const safe=loc.replace(/[\\/:*?"<>|]+/g," ").trim()||"decklist";
    await downloads.save({filename:`${safe} - decklist.pdf`,data:deckPdf(loc)});
    toast("Decklist saved as a PDF.");
  }catch(e){ if(e&&e.code==="declined") return; toast("Couldn't save the PDF: "+((e&&e.message)||e)); }
}

// ---------- collection & tabs events ----------

// ================= events =================
// ---------- tabs ----------
function showView(v){
  if(!["decks","collection","sync"].includes(v)) v="decks";
  $("decksView").hidden=v!=="decks"; $("collectionView").hidden=v!=="collection"; $("syncView").hidden=v!=="sync";
  $("tabDecks").setAttribute("aria-selected",String(v==="decks")); $("tabColl").setAttribute("aria-selected",String(v==="collection")); $("tabSync").setAttribute("aria-selected",String(v==="sync"));
  if(v==="collection") renderCollection();
  if(v==="decks") renderDecks();
  if(v==="sync") renderSync();
  try{ sessionStorage.setItem("cforge.view",v); }catch(e){}
}
$("tabDecks").addEventListener("click",()=>showView("decks"));
$("tabColl").addEventListener("click",()=>showView("collection"));
$("tabSync").addEventListener("click",()=>showView("sync"));

// ---------- card text anywhere ----------
document.addEventListener("click",e=>{
  const t=e.target; if(!t||!t.closest) return;
  const c=t.closest("[data-card]"); if(c){ e.preventDefault(); openCard(c.dataset.card); return; }
  if(t.closest("[data-popclose]")||(POPCARD&&!t.closest("#cardPop"))){ POPCARD=null; renderCardPop(); }
  const pa=t.closest("[data-popalt]"); if(pa&&OPENDECK){ ALTOPEN[OPENDECK]=pa.dataset.popalt; LISTVIEW[OPENDECK]="type"; POPCARD=null; renderCardPop(); renderDecks(); }
});
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&POPCARD){ POPCARD=null; renderCardPop(); } });

// ---------- deck shelf ----------
function openDeck(loc){
  OPENDECK=loc; ADDOPEN=false; renderDecks();
  if(SERVER) loadUpgradeData(loc).then(()=>renderDecks()); else loadDeckData(loc);
  const dd=$("deckDetail"); dd.scrollIntoView&&dd.scrollIntoView({behavior:"smooth",block:"start"});
}
$("deckGrid").addEventListener("click",e=>{
  if(e.target.closest("[data-adddeck]")){ ADDOPEN=!ADDOPEN; if(ADDOPEN) OPENDECK=null; renderDecks(); if(ADDOPEN) $("adName").focus(); return; }
  const t=e.target.closest("[data-deck]"); if(!t) return; const loc=t.dataset.deck;
  if(OPENDECK===loc){ OPENDECK=null; renderDecks(); return; }
  openDeck(loc);
});
$("adText").addEventListener("input",adPreview);
$("adGo").addEventListener("click",addDeckFromText);
$("adOld").addEventListener("click",e=>{ const b=e.target.closest("[data-oldb]"); if(b) addOldBuild(b.dataset.oldb); });
$("preconFilter").addEventListener("input",renderPrecons);
$("preconLoad").addEventListener("click",()=>{ const i=Number($("preconSel").value); if(!isNaN(i)&&$("preconSel").value!=="") loadPrecon(i); });
function deckCopyText(loc){
  const cmds=deckCommanders(loc), ck=new Set(cmds.map(key));
  return cmds.map(n=>"1 "+n).concat(deckEntries(loc).filter(v=>!ck.has(key(v.n))).sort((a,b)=>a.n.localeCompare(b.n)).map(v=>v.q+" "+v.n)).join("\n");
}
$("deckDetail").addEventListener("change",e=>{
  const t=e.target; if(!t.matches||!OPENDECK) return; const loc=OPENDECK;
  if(t.matches("[data-swap]")){ const set=SWAPOFF[loc]=SWAPOFF[loc]||new Set(), i=Number(t.dataset.swap); if(t.checked) set.delete(i); else set.add(i); renderDecks(); return; }
  if(t.matches("[data-swback]")){ SWAPBACK.v=t.checked; renderDecks(); return; }
  if(t.matches("[data-upo]")){ const k=t.dataset.upo, v=t.value; setMeta(loc,{upOpts:Object.assign(upOpts(loc),{[k]:k==="owned"?v:Number(v)})}); renderDecks(); return; }
  if(t.matches("[data-askch]")){ const id=loc+"|"+t.dataset.askch, set=ASKOFF[id]=ASKOFF[id]||new Set(); if(t.checked) set.delete(t.dataset.tag); else set.add(t.dataset.tag); renderDecks(); return; }
  if(t.matches("[data-dpre]")){ setMeta(loc,{precon:t.value}); renderDecks(); toast(t.value==="none"?"This deck won't be compared with a precon.":"Questions will compare with "+t.options[t.selectedIndex].text.split(" · ")[0]+"."); return; }
  if(t.matches("[data-dcmd]")){
    const cur=deckCommanders(loc).slice(); const i=Number(t.dataset.dcmd);
    if(i===0){ cur[0]=t.value; if(!t.value) cur.length=0; } else { if(t.value) cur[1]=t.value; else cur.length=Math.min(cur.length,1); }
    setMeta(loc,{commanders:cur.filter(Boolean)}); toast(cur.filter(Boolean).length?`Commander set to ${cur.filter(Boolean).join(" + ")}.`:"Commander cleared.");
    renderDecks(); if(SERVER) loadUpgradeData(loc).then(()=>renderDecks()); else loadDeckData(loc);
  }
});
$("deckDetail").addEventListener("input",e=>{
  if(!OPENDECK||!e.target.matches) return;
  if(e.target.matches("[data-ask-in]")) (DECKASK[OPENDECK]=DECKASK[OPENDECK]||{}).draft=e.target.value;
  if(e.target.matches("[data-plan-in]")) PLAND[OPENDECK]=e.target.value;
});
$("deckDetail").addEventListener("keydown",e=>{ if(e.key==="Enter"&&!e.shiftKey&&e.target.matches&&e.target.matches("[data-ask-in]")&&OPENDECK){ e.preventDefault(); askDeck(OPENDECK,e.target.value); } });
$("deckDetail").addEventListener("click",e=>{
  if(!OPENDECK) return; const loc=OPENDECK, t=e.target; if(!t.closest) return;
  const ex=t.closest("[data-ask-ex]"); if(ex){ askDeck(loc,ex.textContent); return; }
  const ap=t.closest("[data-askapply]"); if(ap){ applyAskChanges(loc,ap.dataset.askapply); return; }
  const cmpB=t.closest("[data-swcmp]"); if(cmpB){ e.preventDefault(); const k=loc+"|"+cmpB.dataset.swcmp; if(SWCMP.has(k)) SWCMP.delete(k); else SWCMP.add(k); renderDecks(); return; }
  const lk=t.closest("[data-lock],[data-noadd],[data-unlock],[data-unnoadd]");
  if(lk){ e.preventDefault(); const m=DECKMETA[loc]||{}, ds=lk.dataset;
    if(ds.lock!=null){ setMeta(loc,{locked:[...new Set([...(m.locked||[]),ds.lock])]}); dropSwaps(loc,x=>key(x.cut)===key(ds.lock)); toast(`${ds.lock} won't be suggested as a cut.`); }
    if(ds.noadd!=null){ setMeta(loc,{noadd:[...new Set([...(m.noadd||[]),ds.noadd])]}); dropSwaps(loc,x=>key(x.add)===key(ds.noadd)); toast(`${ds.noadd} won't be suggested again.`,{label:"Undo",fn:()=>{ setMeta(loc,{noadd:((DECKMETA[loc]||{}).noadd||[]).filter(n=>n!==ds.noadd)}); renderDecks(); }}); }
    if(ds.unlock!=null) setMeta(loc,{locked:(m.locked||[]).filter(n=>key(n)!==key(ds.unlock))});
    if(ds.unnoadd!=null) setMeta(loc,{noadd:(m.noadd||[]).filter(n=>n!==ds.unnoadd)});
    renderDecks(); return; }
  const ub=t.closest("[data-upb]"); if(ub){ const n=Number(ub.dataset.upb), now=deckBracket(loc).level; setMeta(loc,{upOpts:Object.assign(upOpts(loc),{bracket:n===now?0:n})}); renderDecks(); return; }
  const th=t.closest("[data-theme]"); if(th){ const p=Object.assign({},(DECKMETA[loc]||{}).plan||{}); if(p.theme===th.dataset.theme){ p.theme=""; p.themeName=""; } else { p.theme=th.dataset.theme; p.themeName=th.dataset.tname; } setMeta(loc,{plan:p}); renderDecks(); if(p.theme) themeList(loc,p.theme).then(async()=>{ const tl=themeListNow(loc); if(tl&&LIVE) await liveTry(()=>scryNames(tl.slice(0,80).map(x=>x[0]),null,true)); renderDecks(); }); return; }
  const fo=t.closest("[data-focus]"); if(fo){ suggestDeck(loc,{focus:fo.dataset.focus}); return; }
  const al=t.closest("[data-alt]"); if(al){ ALTOPEN[loc]=ALTOPEN[loc]&&key(ALTOPEN[loc])===key(al.dataset.alt)?null:al.dataset.alt; renderDecks(); if(ALTOPEN[loc]&&!edhNow(loc)&&LIVE) loadUpgradeData(loc).then(()=>renderDecks()); return; }
  const as=t.closest("[data-altswap]"); if(as){ swapOne(loc,as.dataset.altcut,as.dataset.altswap); return; }
  const pr=t.closest("[data-pickrole]"); if(pr){ PICKROLE[loc]=pr.dataset.pickrole; renderDecks(); return; }
  const ps=t.closest("[data-pickswap]"); if(ps){ const sel=[...$("deckDetail").querySelectorAll("[data-pickcut]")].find(x=>x.dataset.pickcut===ps.dataset.pickswap); swapOne(loc,sel&&sel.value,ps.dataset.pickswap); return; }
  const lv=t.closest("[data-lview]"); if(lv){ LISTVIEW[loc]=lv.dataset.lview; renderDecks(); return; }
  const b=t.closest("[data-dact]"); if(!b) return; const act=b.dataset.dact;
  if(act==="desc") return describeDeck(loc);
  if(act==="sugg") return suggestDeck(loc);
  if(act==="applysw") return applySwaps(loc);
  if(act==="print") return printDeck(loc);
  if(act==="loaddata"){ b.disabled=true; b.textContent="Looking up…"; return loadUpgradeData(loc).then(()=>renderDecks()); }
  if(act==="copy"){ const x=deckCopyText(loc); copyText(x).then(()=>toast("Copied. Paste it into Moxfield or Archidekt."),()=>showCopyBox(x)); return; }
  if(act==="plansave"){ const v=String(PLAND[loc]!=null?PLAND[loc]:"").trim().slice(0,400); setMeta(loc,{plan:Object.assign({},(DECKMETA[loc]||{}).plan||{},{text:v})}); delete PLAND[loc]; renderDecks(); toast(v?"Gameplan saved. New suggestions will aim at it.":"Gameplan cleared."); return; }
  if(act==="planclear"){ setMeta(loc,{plan:Object.assign({},(DECKMETA[loc]||{}).plan||{},{text:""})}); delete PLAND[loc]; renderDecks(); return; }
  if(act==="ask"){ const x=$("deckDetail").querySelector("[data-ask-in]"); return askDeck(loc,x&&x.value); }
  if(act==="askclear"){ setMeta(loc,{asks:[]}); renderDecks(); return; }
  if(act==="rename"){ const inp=$("deckDetail").querySelector("[data-dact-name]"); const to=(inp&&inp.value||"").trim(); if(!to||to===loc) return; if(decksList().some(d=>d.name===to)){ toast(`There's already a deck called “${to}”. Pick another name.`); return; } const undo=renameDeck(loc,to); renderCollection(); renderDecks(); toast(`Renamed to “${to}”.`,{label:"Undo",fn:()=>{ undo(); if(DECKMETA[to]){ DECKMETA[loc]=DECKMETA[to]; delete DECKMETA[to]; persistMeta(); } OPENDECK=loc; renderCollection(); renderDecks(); }}); return; }
  if(act==="move"){ const undo=moveLocation(loc,""); OPENDECK=null; renderCollection(); renderDecks(); toast(`Moved “${loc}” into your general collection.`,{label:"Undo",fn:undo}); return; }
  if(act==="delete"){ if(b.dataset.confirm!=="1"){ b.dataset.confirm="1"; b.textContent="Click again to delete it"; setTimeout(()=>{ if(b.isConnected){ b.dataset.confirm=""; b.textContent="Delete deck"; } },4000); return; } const undo=deleteLocation(loc); OPENDECK=null; renderCollection(); renderDecks(); toast(`Deleted “${loc}”.`,{label:"Undo",fn:undo}); }
});

// ---------- collection ----------
$("syncDl").addEventListener("click",downloadBackup);
$("snapRun").addEventListener("click",async()=>{ try{ await fetch("api/snapshot/run",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}); }catch(e){} snapPoll=1; renderSnap(); });
$("snapDays").addEventListener("change",async e=>{ try{ await fetch("api/snapshot/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({days:Number(e.target.value)})}); toast(Number(e.target.value)?"Snapshot schedule saved.":"Snapshots will only run when you click."); }catch(x){ toast("Couldn't save that setting."); } });
$("syncFile").addEventListener("change",e=>{ readBackupFile(e.target.files&&e.target.files[0]); e.target.value=""; });
$("syncPreview").addEventListener("click",e=>{ if(e.target.id==="syncGo") importBackup(e.target); if(e.target.id==="syncCancel"){ PENDING_BACKUP=null; $("syncPreview").innerHTML=""; } });
$("collFile").addEventListener("change",e=>{ handleFile(e.target.files&&e.target.files[0]); e.target.value=""; });
["dragenter","dragover"].forEach(t=>$("drop").addEventListener(t,e=>{ e.preventDefault(); $("drop").classList.add("over"); }));
["dragleave","drop"].forEach(t=>$("drop").addEventListener(t,e=>{ e.preventDefault(); $("drop").classList.remove("over"); }));
$("drop").addEventListener("drop",e=>{ const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0]; if(f) handleFile(f); });
$("upPreview").addEventListener("click",e=>{
  const id=e.target.id;
  if(id==="upCancel"){ pendingUpload=null; $("upPreview").innerHTML=""; }
  if(id==="upAdd"&&pendingUpload){ const d=needDest(); if(!d.ok) return; const added=pendingUpload; const undo=collAddMany(pendingUpload,"add",d.loc); pendingUpload=null; $("upPreview").innerHTML=""; afterDest(d.loc); toast(`Added ${cardCount(added)} to ${locLabel(d.loc)}.`,{label:"Undo",fn:undo}); }
  if(id==="upReplace"&&pendingUpload){
    const d=needDest(); if(!d.ok) return;
    if(e.target.dataset.confirm!=="1"){ e.target.dataset.confirm="1"; e.target.textContent=`Click again to replace the ${placeCount(d.loc).toLocaleString()} cards in ${d.loc||"General collection"}`; return; }
    const added=pendingUpload; const undo=collAddMany(pendingUpload,"replace",d.loc); pendingUpload=null; $("upPreview").innerHTML=""; afterDest(d.loc); toast(`${d.loc||"General collection"} now has ${cardCount(added)} from the file.`,{label:"Undo",fn:undo});
  }
});
$("addForm").addEventListener("submit",e=>{ e.preventDefault(); const n=cleanName($("addName").value); const q=Math.max(1,Number($("addQty").value)||1); if(!n){ $("addName").focus(); return; } const d=needDest(); if(!d.ok) return; const any=owned(n); const name=any?any.n:n; const here=COLL.get(ckey(name,d.loc)); collSet(name,(here?here.q:0)+q,d.loc); afterDest(d.loc); toast(`${name}: ${(here?here.q:0)+q} in ${d.loc||"General collection"}${owned(name).q>(here?here.q:0)+q?` (${owned(name).q} total)`:""}.`); $("addName").value=""; $("addQty").value=1; AC2.items=[]; ac2Render(); $("addName").focus(); });
$("addName").addEventListener("input",ac2Update);
$("addName").addEventListener("keydown",e=>{ const open=!$("addList").hidden&&AC2.items.length;
  if(e.key==="ArrowDown"&&open){ AC2.active=(AC2.active+1)%AC2.items.length; ac2Render(); e.preventDefault(); }
  else if(e.key==="ArrowUp"&&open){ AC2.active=(AC2.active-1+AC2.items.length)%AC2.items.length; ac2Render(); e.preventDefault(); }
  else if(e.key==="Enter"&&open&&AC2.active>=0&&fold($("addName").value.trim())!==fold(AC2.items[AC2.active])){ e.preventDefault(); ac2Pick(AC2.active); }
  else if(e.key==="Escape"){ AC2.items=[]; ac2Render(); } });
$("addList").addEventListener("mousedown",e=>{ const li=e.target.closest("li[data-i]"); if(!li) return; e.preventDefault(); ac2Pick(Number(li.dataset.i)); });
$("addName").addEventListener("blur",()=>setTimeout(()=>{ AC2.items=[]; ac2Render(); },120));
$("pasteBtn").addEventListener("click",()=>{ const list=parsePasted($("pasteList").value); if(!list.length){ $("pasteNote").textContent="Nothing to add. Put one card per line, like “4 Sol Ring”."; return; } const d=needDest(); if(!d.ok) return; const undo=collAddMany(list,"add",d.loc); $("pasteList").value=""; $("pasteNote").textContent=""; afterDest(d.loc); toast(`Added ${cardCount(list)} to ${locLabel(d.loc)}.`,{label:"Undo",fn:undo}); });
$("collSearch").addEventListener("input",()=>{ collLimit=150; renderCollection(); });
$("collSort").addEventListener("change",renderCollection);
$("collColors").addEventListener("click",e=>{ const b=e.target.closest("[data-cg]"); if(!b) return; if(b.dataset.cg==="all") COLLCF.clear(); else { const g=Number(b.dataset.cg); COLLCF.has(g)?COLLCF.delete(g):COLLCF.add(g); } collLimit=150; renderCollection(); });
$("collNote").addEventListener("click",e=>{ if(e.target.id==="collLookup"){ COLL_LOOKUP_OK=true; $("collNote").textContent="Looking up cards…"; loadCollColors([...COLL.values()]); } });
$("collTable").addEventListener("mousemove",peek);
$("collTable").addEventListener("mouseleave",()=>{ if(peekEl) peekEl.hidden=true; });
$("collTable").addEventListener("click",e=>{
  if(e.target.id==="collMore"){ collLimit+=150; renderCollection(); return; }
  const st=e.target.closest("[data-cq]"); if(st){ const v=COLL.get(st.dataset.cq); if(v) collSet(v.n, v.q+Number(st.dataset.d), v.loc); return; }
  const rm=e.target.closest("[data-crm]"); if(rm){ const v=COLL.get(rm.dataset.crm); if(v){ const undo=collMutate(()=>{ COLL.delete(rm.dataset.crm); return [rm.dataset.crm]; },true); toast(`Removed ${v.n}.`,{label:"Undo",fn:undo}); } }
});
$("collCopy").addEventListener("click",()=>{ const t=collText(); const n=t?t.split("\n").length:0; copyText(t).then(()=>toast(`Copied ${n.toLocaleString()} line${n===1?"":"s"}. Paste it anywhere.`),()=>showCopyBox(t)); });
$("collDl").addEventListener("click",async()=>{ try{ await downloads.save({filename:"my-mtg-collection.csv",data:collCSV()}); }catch(e){} });
$("collClear").addEventListener("click",e=>{
  if(!COLL.size) return;
  const b=e.target; if(b.dataset.confirm!=="1"){ b.dataset.confirm="1"; b.textContent=`Click again to delete all ${COLL.size.toLocaleString()} cards`; setTimeout(()=>{ if(b.isConnected){ b.dataset.confirm=""; b.textContent="Delete all"; } },4000); return; }
  b.dataset.confirm=""; b.textContent="Delete all";
  const undo=clearCollection(); toast("Deleted your collection.",{label:"Undo",fn:undo});
});
$("collDest").addEventListener("change",()=>{ $("collDestName").hidden=$("collDest").value!=="__new"; if(!$("collDestName").hidden) $("collDestName").focus(); if(pendingUpload&&$("upPreview").querySelector){ const b=$("upPreview").querySelector("#upAdd"); if(b) b.textContent="Add to "+destName(); } });
$("collDestName").addEventListener("input",()=>{ if(pendingUpload&&$("upPreview").querySelector){ const b=$("upPreview").querySelector("#upAdd"); if(b) b.textContent="Add to "+destName(); } });
$("collLoc").addEventListener("change",()=>{ collLimit=150; const v=$("collLoc").value; if(v!=="*"&&v!=="__gen"&&$("collSort").value==="name") $("collSort").value="type"; renderCollection(); });

// ---------- AI engine ----------
document.querySelectorAll("[data-ai]").forEach(b=>b.addEventListener("click",async()=>{ if(SERVER){ try{ await putServerAi({provider:b.dataset.ai==="claude"?"anthropic":"gemini"}); }catch(e){ toast(errMsg(e)); } applyProvider(); return; } const c=aiCfg(); c.provider=b.dataset.ai; saveAiCfg(c); applyProvider(); }));
$("gemTest").addEventListener("click",testGemini);
async function saveModelChoice(){ if(!SERVER) return; const prov=serverProvider(); const b={autoFallback:$("autoFb").checked}; b[prov==="anthropic"?"anthropicModel":"geminiModel"]=$("gemModelSel").value; b[prov==="anthropic"?"anthropicFast":"geminiFast"]=$("gemFastSel").value; try{ await putServerAi(b); toast("Saved. "+(b.autoFallback?"Busy models will fall back automatically.":"Automatic fallback is off.")); }catch(e){ toast(errMsg(e)); } applyProvider(); }
["gemModelSel","gemFastSel","autoFb"].forEach(id=>$(id).addEventListener("change",saveModelChoice));
$("gemKey").addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); testGemini(); } });

// ================= boot =================
loadCollLocal(); loadMetaLocal(); mcp=undefined; renderCollection(); renderPrecons(); renderDecks();
preconsReady.then(()=>{ renderPrecons(); renderDecks(); });
cmdsReady.then(()=>{ CMDINDEX=null; CMDSET=null; renderDecks(); });
try{ const v=(location.hash||"").replace("#","")||sessionStorage.getItem("cforge.view"); showView(v||"decks"); }catch(e){}
if (window.claude && window.claude.use){
  claudeSample=undefined;
  window.claude.use("sample").then(s=>{ claudeSample=s||null; applyProvider(); }).catch(()=>{ claudeSample=null; applyProvider(); });
  window.claude.use("downloads").then(d=>{ downloads=d; $("collDl").hidden=!d; }).catch(()=>{});
  initCollectionStore();
  window.claude.use("mcp").then(async m=>{
    mcp=m||null;
    if(m){ try{ const l=await m.listTools("host:claude_browser"); LIVE=!!(l&&l.servers&&l.servers.some(s=>s.server==="host:claude_browser")); }catch(e){ LIVE=false; } }
    renderLive(); renderDecks();
  }).catch(()=>{ mcp=null; renderLive(); });
} else {
  mcp=null; renderLive();
  fetch("api/health").then(r=>r.ok?r.json():null).then(async h=>{
    if(!h||h.mode!=="server"){ setSync("local"); return; }
    SERVER=true; LIVE=true;
    downloads={ save: async ({filename,data})=>{ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([data],{type:/\.pdf$/i.test(filename)?"application/pdf":/\.json$/i.test(filename)?"application/json":/\.csv$/i.test(filename)?"text/csv":"text/plain"})); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); } };
    $("collDl").hidden=false;
    await refreshServerAi();
    try{ const b=await fetch("api/builds").then(r=>r.json()); BUILDS={}; (b.builds||[]).forEach(x=>{ BUILDS[x.name]={t:x.t,count:x.count}; }); }catch(e){}
    await initCollectionStore();
    if(OPENDECK) loadUpgradeData(OPENDECK).then(()=>renderDecks());
  }).catch(()=>setSync("local")).finally(()=>{ renderLive(); applyProvider(); renderDecks(); });
}
})();
