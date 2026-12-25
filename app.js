import {configured,partialConfiguration,productionBackend,demoBackend} from "./backend.js";
import {LABELS,labelByCode,valid,ordered} from "./labels.js";
import {stateOf,exportRows,asCSV,download} from "./export.js";
const app=document.getElementById("app"), account=document.getElementById("account");
let backend, user, current=null, navBusy=false;
const el=(tag,text="",className="")=>{
 const n=document.createElement(tag);if(text!==null)n.textContent=text;if(className)n.className=className;return n;
};
const btn=(text,handler,cls="")=>{const b=el("button",text,cls);b.type="button";b.addEventListener("click",handler);return b;};
const link=(text,handler)=>{const a=el("a",text);a.href="#";a.addEventListener("click",e=>{e.preventDefault();handler();});return a;};
function select(options){const node=el("select",null);for(const [value,label] of options){const o=el("option",label);o.value=value;node.append(o);}return node;}
const showError=(node,e)=>{node.textContent=e?.message||String(e);node.className="error";};
const sortTasks=rows=>rows.sort((a,b)=>a.annotator_code.localeCompare(b.annotator_code)||a.judgment_id.localeCompare(b.judgment_id,undefined,{numeric:true}));
const iso=()=>new Date().toISOString().replace(/[:.]/g,"-");
function demoNotice(){return el("p","Demonstration mode — synthetic judgments and browser-local data. No real authentication or remote storage.","notice");}
function header(){
 account.replaceChildren();
 if(!user)return;
 account.append(el("span",user.role==="admin"?"Administrator":("Annotator "+user.annotator_code)),btn("Log out",async()=>{
  if(!await leaveCurrent())return;
  try{await backend.logout();user=null;loginPage();}catch(e){alert(e.message);}
 }));
}
async function leaveCurrent(){
 if(navBusy||current?.finalizing)return false;
 if(current?.pending.size){
  if(current.flushing) await current.flushPromise; else await flush(current);
  if(current.pending.size&&!confirm("Some changes are not confirmed by the server. Leave this judgment and retain the recovery draft on this browser?"))return false;
  if(current.pending.size&&!current.recoveryOK){alert("Local recovery is unavailable. Retry saving before leaving.");return false;}
 }
 current=null;return true;
}
function loginPage(initialError=""){
 current=null;header();app.replaceChildren();
 if(!configured){
  app.append(demoNotice());
  const panel=el("div",null,"notice");panel.append(el("p","Choose a demonstration account:"));
  const row=el("div",null,"toolbar");
  for(const code of ["A1","A2","ADMIN"])row.append(btn(code==="ADMIN"?"Demo administrator":"Demo annotator "+code,async()=>{user=await backend.demoLogin(code);await home();}));
  panel.append(row);app.append(panel,el("p","For a real deployment, fill in config.js and run the Supabase setup in README.md.","muted"));
  return;
 }
 const f=el("form",null), email=el("input",null), password=el("input",null);
 email.type="email";email.required=true;email.autocomplete="username";
 password.type="password";password.required=true;password.autocomplete="current-password";
 const eLabel=el("label","Email"),pLabel=el("label","Password");
 eLabel.append(email);pLabel.append(password);
 const submit=el("button","Log in","primary");submit.type="submit";
 const status=el("p",initialError,"error");status.setAttribute("role","alert");
 f.append(el("h3","Log in"),eLabel,pLabel,submit,status);
 f.onsubmit=async e=>{e.preventDefault();submit.disabled=true;status.textContent="Signing in…";try{user=await backend.login(email.value,password.value);await home();}catch(err){showError(status,err);}finally{submit.disabled=false;}};
 app.append(f);
}
async function home(){
 if(navBusy)return;navBusy=true;current=null;header();app.replaceChildren(el("p","Loading judgments…"));
 try{const rows=sortTasks(await backend.progress());user.role==="admin"?adminPage(rows):landingPage(rows);}
 catch(e){app.replaceChildren(el("p",e.message,"error"),btn("Retry",home));}
 finally{navBusy=false;}
}
function table(headers) {
 const wrap=el("div",null,"table-wrap"), t=el("table",null), head=el("thead",null), tr=el("tr",null), body=el("tbody",null);
 for(const h of headers){const th=el("th",h);th.scope="col";tr.append(th);}
 head.append(tr);t.append(head,body);wrap.append(t);return {wrap,body};
}
function cell(row,content,cls=""){const td=el("td",typeof content==="string"?content:null,cls);if(content instanceof Node)td.append(content);row.append(td);return td;}
function filterControls(){
 const filters=el("div",null,"toolbar"),search=el("input",null);search.type="search";search.placeholder="Find judgment";search.setAttribute("aria-label","Find judgment");
 const filter=select([["all","All statuses"],["new","Not started"],["progress","In progress"],["ready","Ready to submit"],["complete","Completed"]]);filter.setAttribute("aria-label","Filter by status");
 filters.append(search,filter);return {filters,search,filter};
}
function matching(t,search,filter){return t.judgment_id.toLowerCase().includes(search.value.trim().toLowerCase())&&(filter.value==="all"||stateOf(t)[1]===filter.value);}
function summary(rows){
 const finished=rows.filter(t=>t.finalized_at).length, total=rows.reduce((s,r)=>s+r.paragraph_count,0), done=rows.reduce((s,r)=>s+Number(r.completed_count),0);
 const d=el("div",null,"summary"), p=el("progress",null);p.value=done;p.max=total||1;p.setAttribute("aria-label","Paragraph annotation progress");
 d.append(el("p",`Judgments finalized: ${finished} / ${rows.length} · Paragraphs annotated: ${done} / ${total}`),p);return d;
}
function landingPage(rows){
 app.replaceChildren();if(!configured)app.append(demoNotice());
 app.append(summary(rows));const {filters,search,filter}=filterControls();app.append(filters);
 const {wrap,body}=table(["Judgment","Paragraphs annotated","Status"]);app.append(wrap);
 function render(){
  body.replaceChildren();
  const filtered=rows.filter(r=>matching(r,search,filter));
  for(const r of filtered){const tr=el("tr",null);const [title,cls]=stateOf(r);cell(tr,link(r.judgment_id,()=>openJudgment(r)));cell(tr,`${r.completed_count} / ${r.paragraph_count}`);cell(tr,title,"status-"+cls);body.append(tr);}
  if(!filtered.length){const r=el("tr",null),td=cell(r,"No judgments match.");td.colSpan=3;body.append(r);}
 }
 search.oninput=filter.onchange=render;render();
}
function adminPage(rows){
 app.replaceChildren();if(!configured)app.append(demoNotice());
 app.append(el("h3","Annotation progress"),summary(rows));
 const codes=[...new Map(rows.map(r=>[r.annotator_id,r.annotator_code]))];
 const perUser=el("div",null,"notice");
 for(const [id,code] of codes){const tasks=rows.filter(r=>r.annotator_id===id);perUser.append(el("div",`${code}: ${tasks.filter(r=>r.finalized_at).length}/${tasks.length} finalized; ${tasks.reduce((s,r)=>s+Number(r.completed_count),0)}/${tasks.reduce((s,r)=>s+r.paragraph_count,0)} paragraphs annotated`));}
 app.append(perUser);
 const {filters,search,filter}=filterControls();
 const person=select([["","Both annotators"],...codes]);person.setAttribute("aria-label","Annotator");
 filters.prepend(person);filters.append(btn("Refresh",home));app.append(filters);
 const out=el("div",null,"toolbar"), finalOnly=el("input",null);finalOnly.type="checkbox";finalOnly.checked=true;
 const l=el("label","");l.append(finalOnly,document.createTextNode(" Finalized judgments only"));
 const status=el("p","","muted");status.setAttribute("role","status");
 async function runExport(format){
  const buttons=[...out.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);status.textContent="Preparing export…";
  try {
   const userFilter=person.value, only=finalOnly.checked;
   // Fresh progress; export never depends on visible search or status filters.
   let data;
   if(backend.exportData) data=await backend.exportData(userFilter||null,only);
   else {const p=await backend.progress(),n=await backend.annotations(userFilter||null);data=exportRows(p.filter(t=>!userFilter||t.annotator_id===userFilter),n,{finalOnly:only});}
   const scope=userFilter?codes.find(c=>c[0]===userFilter)[1]:"all";
   const filename=`annotations_${scope}_${only?"final":"all"}_${iso()}.${format}`;
   download(filename,format==="csv"?asCSV(data):JSON.stringify(data,null,2),format==="csv"?"text/csv;charset=utf-8":"application/json");
   status.className="success";status.textContent=`Exported ${data.length} paragraph records.`;
  }catch(e){showError(status,e);}finally{buttons.forEach(b=>b.disabled=false);}
 }
 out.append(l,btn("Export CSV",()=>runExport("csv")),btn("Export JSON",()=>runExport("json")));
 app.append(out,status,el("p","Exports respect the annotator and finalized-only selectors, not the judgment search/status filters.","muted"));
 const {wrap,body}=table(["Annotator","Judgment","Paragraphs annotated","Status","Action"]);app.append(wrap);
 function render(){
  body.replaceChildren();
  for(const r of rows.filter(r=>(!person.value||r.annotator_id===person.value)&&matching(r,search,filter))){
   const tr=el("tr",null),[title,cls]=stateOf(r);
   cell(tr,r.annotator_code);cell(tr,r.judgment_id);cell(tr,`${r.completed_count} / ${r.paragraph_count}`);cell(tr,title,"status-"+cls);
   const action=cell(tr,"");
   if(r.finalized_at)action.append(btn("Unlock",async()=>{
    if(!confirm(`Unlock ${r.judgment_id} for ${r.annotator_code}? The existing work is retained.`))return;
    try{await backend.unlock(r.annotator_id,r.judgment_id);await home();}catch(e){showError(status,e);}
   }));body.append(tr);
  }
  if(!body.children.length){const r=el("tr",null),td=cell(r,"No judgments match.");td.colSpan=5;body.append(r);}
 }
 search.oninput=person.onchange=filter.onchange=render;render();
}
function guidelines(){
 const d=el("details",null),s=el("summary","Annotation guidelines"),desc=el("p","Select 1–4 minor labels and choose exactly one of them as the dominant label. Consider the whole judgment. The following short descriptions are a draft codebook; follow the researcher's supplied guidelines.");
 const dl=el("dl",null);for(const [code,name,,definition] of LABELS){dl.append(el("dt",name+" ("+code+")"),el("dd",definition));}d.append(s,desc,dl);return d;
}
function recoveryKey(j){return "rhelainleg-recovery-v2:"+(!configured?"demo:":"prod:")+user.user_id+":"+encodeURIComponent(j);}
function persist(ctx){
 try {
  if(ctx.pending.size)localStorage.setItem(ctx.key,JSON.stringify({epoch:ctx.epoch,pending:[...ctx.pending.entries()]}));
  else localStorage.removeItem(ctx.key);
  ctx.recoveryOK=true;
 }catch(e){ctx.recoveryOK=false;}
}
const same=(a,b)=>JSON.stringify(a.minor_labels)===JSON.stringify(b.minor_labels)&&a.dominant_label===b.dominant_label;
function empty(){return {minor_labels:[],dominant_label:null,revision:0};}
function recover(ctx){
 try{
  const raw=JSON.parse(localStorage.getItem(ctx.key)||"null");if(!raw)return;
  if(raw.epoch!==ctx.epoch||ctx.locked){
   ctx.warning="A recovery draft belongs to an older submission state. It was not applied; contact the administrator if needed.";
   ctx.staleRecovery=true;return;
  }
  for(const [id,p] of raw.pending){
   if(!ctx.saved.has(id)||!Array.isArray(p.minor_labels)||p.minor_labels.length>4||p.minor_labels.some(x=>!labelByCode[x])||p.dominant_label&&!p.minor_labels.includes(p.dominant_label))continue;
   const remote=ctx.saved.get(id);
   if(same(remote,p))continue;
   ctx.pending.set(id,{...p,conflict:remote.revision!==p.revision?"REVISION_CONFLICT":null});
  }
  persist(ctx);
 }catch(e){ctx.recoveryOK=false;ctx.warning="Browser recovery storage could not be read.";}
}
async function openJudgment(task){
 if(navBusy)return;navBusy=true;
 app.replaceChildren(el("p","Loading judgment…"));
 try {
  const data=await backend.open(task.judgment_id,user.user_id);
  if(data.paragraphs.length!==task.paragraph_count||data.paragraphs.some((p,i)=>p.paragraph_id!==i+1))throw Error("Paragraph manifest mismatch. Contact the administrator.");
  const ctx={id:task.judgment_id,paragraphs:data.paragraphs,epoch:data.assignment.epoch,locked:!!data.assignment.finalized_at,finalizedAt:data.assignment.finalized_at,
   saved:new Map(data.paragraphs.map(p=>[p.paragraph_id,empty()])),pending:new Map(),cards:new Map(),key:recoveryKey(task.judgment_id),recoveryOK:true,flushing:false,finalizing:false,warning:""};
  for(const a of data.annotations)ctx.saved.set(a.paragraph_id,a);
  recover(ctx);current=ctx;judgmentPage(ctx);flush(ctx);
 }catch(e){app.replaceChildren(el("p",e.message,"error"),btn("Back to judgments",home));}
 finally{navBusy=false;}
}
function displayed(ctx,id){return ctx.pending.get(id)||ctx.saved.get(id);}
function jump(ctx){
 const first=ctx.paragraphs.find(p=>!valid(displayed(ctx,p.paragraph_id).minor_labels,displayed(ctx,p.paragraph_id).dominant_label));
 if(first)ctx.cards.get(first.paragraph_id).block.scrollIntoView({behavior:"smooth",block:"start"});
 else ctx.finalButton?.scrollIntoView({behavior:"smooth",block:"center"});
}
function updateHeader(ctx){
 const saved=[...ctx.saved.values()].filter(a=>valid(a.minor_labels,a.dominant_label)).length;
 ctx.progress.textContent=`${saved} / ${ctx.paragraphs.length} paragraphs annotated (saved)`;
 ctx.progressBar.value=saved;
 ctx.sync.textContent=ctx.locked?"Finalized — read-only":ctx.pending.size?`${ctx.pending.size} unsynced paragraph(s)${ctx.flushing?" — saving…":""}`:"All changes saved";
 ctx.sync.className=ctx.locked||!ctx.pending.size?"success":"status-progress";
 ctx.retry.disabled=ctx.flushing||!ctx.pending.size||ctx.locked||ctx.finalizing;
 ctx.finalButton.disabled=ctx.locked||ctx.staleRecovery||ctx.pending.size>0||ctx.flushing||ctx.finalizing||saved!==ctx.paragraphs.length;
 ctx.exportCSV.disabled=!ctx.locked||ctx.exportBlocked;ctx.exportJSON.disabled=!ctx.locked||ctx.exportBlocked;
 ctx.jump.disabled=ctx.locked;
 ctx.recoveryWarning.textContent=ctx.warning||(!ctx.recoveryOK?"Local recovery unavailable. Keep this page open until all changes are saved.":"");
}
function updateCard(ctx,id){
 const c=ctx.cards.get(id);if(!c)return;
 const a=displayed(ctx,id),pending=ctx.pending.get(id),isValid=valid(a.minor_labels,a.dominant_label);
 // Only acknowledged, valid annotations receive a dominant-label background.
 const code=!pending&&isValid?a.dominant_label:null;
 c.block.style.background=code?labelByCode[code][2]:"#dedee3";c.block.classList.toggle("dark-label",code==="C");
 for(const [label,input] of c.checks){input.checked=a.minor_labels.includes(label);input.disabled=ctx.locked||ctx.finalizing||ctx.staleRecovery||(!input.checked&&a.minor_labels.length>=4);}
 c.minorTitle.textContent=`Minor labels (${a.minor_labels.length}/4)`;
 c.dominant.replaceChildren(...[["","Choose dominant label"],...a.minor_labels.map(l=>[l,labelByCode[l][1]])].map(([v,t])=>{const o=el("option",t);o.value=v;return o;}));
 c.dominant.value=a.dominant_label||"";c.dominant.disabled=ctx.locked||ctx.finalizing||ctx.staleRecovery||!a.minor_labels.length;
 c.state.replaceChildren();
 if(ctx.locked)c.state.textContent="Finalized";
 else if(pending){
  c.state.textContent=pending.conflict?`Not saved: ${pending.conflict}`:ctx.flushing?"Saving…":"Not synced — retry saving";
  if(pending.conflict==="REVISION_CONFLICT"){
   c.state.append(btn("Keep server version",()=>resolveConflict(ctx,id,false)),btn("Use my draft",()=>resolveConflict(ctx,id,true)));
  }
  if(pending.conflict==="STALE_ASSIGNMENT"||pending.conflict==="JUDGMENT_LOCKED")c.state.append(btn("Reload judgment",async()=>{if(await leaveCurrent())await home();}));
 }else if(isValid)c.state.textContent="Saved!";
 else if(a.minor_labels.length)c.state.textContent="Draft saved — select a dominant label";
 else c.state.textContent="Not annotated";
}
async function resolveConflict(ctx,id,useDraft){
 const p=ctx.pending.get(id);if(!p)return;
 try{
  const t=await backend.open(ctx.id,user.user_id);
  if(t.assignment.epoch!==ctx.epoch||t.assignment.finalized_at)throw Error("Submission state changed. Return to the list and reload.");
  const remote=t.annotations.find(a=>a.paragraph_id===id)||empty();
  ctx.saved.set(id,remote);
  if(useDraft){if(!confirm("Replace the newer saved annotation with your local draft?")){updateCard(ctx,id);return;}ctx.pending.set(id,{...p,revision:remote.revision,conflict:null});}
  else ctx.pending.delete(id);
  persist(ctx);updateCard(ctx,id);updateHeader(ctx);flush(ctx);
 }catch(e){ctx.warning=e.message;updateHeader(ctx);}
}
function change(ctx,id,minor,dominant){
 if(ctx.locked||ctx.finalizing||ctx.staleRecovery)return;
 const old=ctx.pending.get(id);
 ctx.pending.set(id,{minor_labels:ordered(minor),dominant_label:dominant,revision:old?.revision??ctx.saved.get(id).revision,conflict:old?.conflict||null});
 persist(ctx);updateCard(ctx,id);updateHeader(ctx);flush(ctx);
}
async function flush(ctx){
 if(ctx.flushing||ctx.locked||ctx.finalizing||current!==ctx)return;
 ctx.flushing=true;ctx.flushPromise=(async()=>{
  updateHeader(ctx);
  try{
   while(current===ctx){
    const entry=[...ctx.pending.entries()].find(([,p])=>!p.conflict);
    if(!entry)break;
    const [id,p]=entry;updateCard(ctx,id);
    try{
     const row=await backend.save(ctx.id,id,p.minor_labels,p.dominant_label,p.revision,ctx.epoch);
     ctx.saved.set(id,row);
     const latest=ctx.pending.get(id);
     if(!latest||latest===p||same(latest,row))ctx.pending.delete(id);
     else ctx.pending.set(id,{...latest,revision:row.revision,conflict:null});
     ctx.warning="";
     persist(ctx);updateCard(ctx,id);updateHeader(ctx);
    }catch(e){
     const kind=["REVISION_CONFLICT","STALE_ASSIGNMENT","JUDGMENT_LOCKED"].find(k=>e.message.includes(k));
     if(kind){const last=ctx.pending.get(id);ctx.pending.set(id,{...last,conflict:kind});persist(ctx);updateCard(ctx,id);if(kind!=="REVISION_CONFLICT"){ctx.warning="Submission state changed. Reload this judgment.";break;}continue;}
     ctx.warning="Save failed: "+e.message;persist(ctx);break;
    }
   }
  }finally{ctx.flushing=false;for(const id of ctx.pending.keys())updateCard(ctx,id);updateHeader(ctx);}
 })();
 return ctx.flushPromise;
}
function judgmentPage(ctx){
 app.replaceChildren();if(!configured)app.append(demoNotice());
 const top=el("div",null,"judgment-top"),row=el("div",null,"toolbar");
 row.append(link("← Back to judgments",async()=>{if(await leaveCurrent())await home();}),el("span","","spacer"),el("h3",ctx.id));
 ctx.progress=el("div","");ctx.progressBar=el("progress",null);ctx.progressBar.max=ctx.paragraphs.length;
 ctx.progressBar.setAttribute("aria-label","Saved paragraph progress");
 const tools=el("div",null,"toolbar");ctx.jump=btn("Jump to first unannotated",()=>jump(ctx));ctx.retry=btn("Retry saving",()=>flush(ctx));ctx.sync=el("span","");ctx.sync.setAttribute("role","status");
 tools.append(ctx.jump,ctx.retry,ctx.sync);ctx.recoveryWarning=el("div","","error");ctx.recoveryWarning.setAttribute("role","alert");
 top.append(row,ctx.progress,ctx.progressBar,tools,ctx.recoveryWarning);app.append(top,guidelines());
 if(ctx.staleRecovery){
  const stale=el("div",null,"notice");stale.append(el("p","An old recovery draft was not applied. Download it for review, then clear it before editing."));
  stale.append(btn("Download old draft",()=>download(ctx.id+"_recovery.json",localStorage.getItem(ctx.key),"application/json")),btn("Clear old draft",()=>{localStorage.removeItem(ctx.key);ctx.warning="";ctx.staleRecovery=false;stale.remove();for(const p of ctx.paragraphs)updateCard(ctx,p.paragraph_id);updateHeader(ctx);}));
  app.append(stale);
 }
 for(const p of ctx.paragraphs){
  const id=p.paragraph_id,block=el("article",null,"paragraph-block");block.id="paragraph-"+id;
  const head=el("div",null,"paragraph-head");head.append(el("span","PARAGRAPH "+id));const body=el("p",p.paragraph_text);
  const controls=el("div",null,"annotation-section"),minorTitle=el("strong",""),options=el("div",null,"minor-options"),checks=new Map();
  for(const [code,name,color] of LABELS){
   const lab=el("label",null),input=el("input",null);input.type="checkbox";input.setAttribute("aria-label",`Paragraph ${id}: ${name}`);const swatch=el("span","","swatch");swatch.style.background=color;
   lab.append(input,swatch,document.createTextNode(name));options.append(lab);checks.set(code,input);
   input.onchange=()=>{const a=displayed(ctx,id);const minor=input.checked?[...a.minor_labels,code]:a.minor_labels.filter(x=>x!==code);change(ctx,id,minor,minor.includes(a.dominant_label)?a.dominant_label:null);};
  }
  const dRow=el("div",null,"dominant-control"),dLab=el("label","Dominant label:"),dom=select([]);dom.id="dominant-"+id;dLab.htmlFor=dom.id;
  dom.onchange=()=>change(ctx,id,displayed(ctx,id).minor_labels,dom.value||null);dRow.append(dLab,dom);
  const state=el("div","","save-state");state.setAttribute("aria-live","polite");
  controls.append(minorTitle,options,dRow,state);block.append(head,body,controls);app.append(block);
  ctx.cards.set(id,{block,minorTitle,checks,dominant:dom,state});updateCard(ctx,id);
 }
 const bottom=el("div",null,"final-bar");
 ctx.finalButton=btn("Finalize judgment",async()=>{
  if(ctx.pending.size||ctx.finalizing||ctx.locked||ctx.staleRecovery)return;
  if(!confirm("Finalize this judgment? Only the administrator can unlock it after submission."))return;
  ctx.finalizing=true;updateHeader(ctx);for(const p of ctx.paragraphs)updateCard(ctx,p.paragraph_id);
  try{
   ctx.finalizedAt=await backend.finalize(ctx.id,ctx.epoch,Object.fromEntries([...ctx.saved].map(([id,a])=>[id,a.revision])));
   ctx.locked=true;ctx.epoch++;persist(ctx);
   try {const fresh=await backend.open(ctx.id,user.user_id);for(const a of fresh.annotations)ctx.saved.set(a.paragraph_id,a);}
   catch(e){ctx.exportBlocked=true;ctx.warning="Finalized, but could not reload the authoritative export. Reopen this judgment to download.";}
  }
  catch(e){ctx.warning="Could not finalize: "+e.message;}
  finally{ctx.finalizing=false;updateHeader(ctx);for(const p of ctx.paragraphs)updateCard(ctx,p.paragraph_id);}
 },"primary");
 function exportCurrent(format){
  const rows=exportRows([{annotator_id:user.user_id,annotator_code:user.annotator_code,judgment_id:ctx.id,finalized_at:ctx.finalizedAt}],[...ctx.saved.values()]);
  download(`${ctx.id}_${user.annotator_code}.${format}`,format==="csv"?asCSV(rows):JSON.stringify(rows,null,2),format==="csv"?"text/csv;charset=utf-8":"application/json");
 }
 ctx.exportCSV=btn("Download CSV",()=>exportCurrent("csv"));ctx.exportJSON=btn("Download JSON",()=>exportCurrent("json"));
 bottom.append(ctx.finalButton,ctx.exportCSV,ctx.exportJSON);app.append(bottom);updateHeader(ctx);
 window.scrollTo(0,0);
}
// Recovery is saved synchronously before each network write.
window.addEventListener("beforeunload",e=>{if(current?.pending.size){e.preventDefault();e.returnValue="";}});
window.addEventListener("online",()=>{if(current)flush(current);});
(async()=>{
 try{if(partialConfiguration)throw Error("Incomplete Supabase configuration. Set both public values in config.js.");backend=configured?await productionBackend():demoBackend();user=await backend.profile();if(user)await home();else loginPage();}
 catch(e){if(backend)loginPage(e.message);else app.replaceChildren(el("p","Could not load the database client: "+e.message,"error"),btn("Reload",()=>location.reload()));}
})();
