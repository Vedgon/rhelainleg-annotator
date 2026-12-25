import {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY} from "./config.js";
import {valid} from "./labels.js";
export const configured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
export const partialConfiguration = Boolean(SUPABASE_URL || SUPABASE_PUBLISHABLE_KEY) && !configured;
const unwrap = ({data,error}) => { if(error) throw Error(error.message); return data; };

export async function productionBackend() {
  // No build step. Fixed v2 version rather than an unpinned latest import.
  const {createClient} = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm");
  const client = createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  async function profile() {
    const {data:{session},error} = await client.auth.getSession();
    if(error) throw Error(error.message);
    if(!session) return null;
    const p = unwrap(await client.from("profiles").select("user_id,annotator_code,role").eq("user_id",session.user.id).maybeSingle());
    if(!p) { await client.auth.signOut(); throw Error("No annotation account has been configured for this user."); }
    return p;
  }
  async function listAll(build) {
    let rows=[];
    for(let offset=0;;offset+=500) {
      const page=unwrap(await build().range(offset,offset+499));
      rows.push(...page); if(page.length<500) return rows;
    }
  }
  return {
    profile,
    async login(email,password) { unwrap(await client.auth.signInWithPassword({email,password})); return profile(); },
    async logout() { unwrap(await client.auth.signOut()); },
    async progress() { return listAll(()=>client.rpc("get_progress").order("annotator_code").order("judgment_id")); },
    async open(judgment) {
      const data=unwrap(await client.rpc("open_judgment",{p_judgment:judgment}));
      if(!data)throw Error("Judgment is not assigned to this account.");
      return data;
    },
    async save(judgment,paragraph,minor,dominant,revision,epoch) {
      return unwrap(await client.rpc("save_annotation",{p_judgment:judgment,p_paragraph:paragraph,p_minor:minor,p_dominant:dominant,p_revision:revision,p_epoch:epoch}));
    },
    async finalize(judgment,epoch,revisions) { return unwrap(await client.rpc("finalize_judgment",{p_judgment:judgment,p_epoch:epoch,p_revisions:revisions})); },
    async exportData(user,finalOnly) { return unwrap(await client.rpc("export_annotations",{p_annotator:user,p_final_only:finalOnly})); },
    async unlock(user,judgment) { unwrap(await client.rpc("unlock_judgment",{p_annotator:user,p_judgment:judgment})); },
    async annotations(user) {
      return listAll(()=> {
        let q=client.from("annotations").select("*").order("annotator_id").order("judgment_id").order("paragraph_id");
        if(user) q=q.eq("annotator_id",user);
        return q;
      });
    }
  };
}

// Explicit, synthetic, browser-local demonstration. Never selected if configured.
const DEMO_KEY="rhelainleg-demo-v2";
const synth = {
 "1950_example": [
  "The following text is synthetic and is included only to demonstrate how the annotation tool works.",
  "The appellant challenged the order of the lower court, alleging that the relevant notice was not served.",
  "The question for determination is whether the notice requirement was mandatory in these circumstances.",
  "Counsel for the respondent submitted that the appellant had received actual notice and suffered no prejudice.",
  "Having considered the purpose of the statutory requirement, the court concludes that the objection cannot succeed."
 ],
 "2001_example": [
  "The dispute arose from a disagreement concerning the terms of an agreement.",
  "The parties relied on competing interpretations of the agreement and on earlier decisions.",
  "For the reasons set out above, the appeal is dismissed."
 ],
 "2020_example": [
  "The applicant sought review of the earlier order.",
  "The court considered whether the grounds advanced disclosed an error apparent on the record.",
  "The review application is accordingly disposed of."
 ]
};
const demos = [{user_id:"demo-A1",annotator_code:"A1",role:"annotator"},{user_id:"demo-A2",annotator_code:"A2",role:"annotator"},{user_id:"demo-admin",annotator_code:"ADMIN",role:"admin"}];
function fresh() {
 return {assignments:demos.slice(0,2).flatMap(p=>Object.keys(synth).map(j=>({annotator_id:p.user_id,judgment_id:j,epoch:0,finalized_at:null}))),annotations:[]};
}
export function demoBackend() {
 let current=null;
 const read=()=>JSON.parse(localStorage.getItem(DEMO_KEY)||"null")||fresh();
 const write=db=>localStorage.setItem(DEMO_KEY,JSON.stringify(db));
 const assignment=(db,j,u)=>db.assignments.find(a=>a.judgment_id===j&&a.annotator_id===u);
 function requireUser(){if(!current)throw Error("Sign in first");}
 function checkOwner(user){requireUser();if(current.user_id!==user&&current.role!=="admin")throw Error("Not authorized");}
 return {
  async profile(){return current;},
  async demoLogin(code){current=demos.find(p=>p.annotator_code===code);return current;},
  async logout(){current=null;},
  async progress(){
   requireUser();const db=read();
   return db.assignments.filter(a=>current.role==="admin"||a.annotator_id===current.user_id).map(a=>{
    const n=db.annotations.filter(x=>x.annotator_id===a.annotator_id&&x.judgment_id===a.judgment_id);
    return {...a,annotator_code:demos.find(p=>p.user_id===a.annotator_id).annotator_code,paragraph_count:synth[a.judgment_id].length,completed_count:n.filter(x=>valid(x.minor_labels,x.dominant_label)).length,started_count:n.filter(x=>x.minor_labels.length).length};
   });
  },
  async open(j,u){checkOwner(u);const db=read();const a=assignment(db,j,u);if(!a)throw Error("Not assigned");return {paragraphs:synth[j].map((text,i)=>({paragraph_id:i+1,paragraph_text:text})),annotations:db.annotations.filter(x=>x.annotator_id===u&&x.judgment_id===j),assignment:a};},
  async save(j,p,minor,dominant,rev,epoch){
   requireUser();const db=read();const a=assignment(db,j,current.user_id);
   if(!a||current.role!=="annotator")throw Error("Not assigned");
   if(a.finalized_at)throw Error("JUDGMENT_LOCKED");
   if(a.epoch!==epoch)throw Error("STALE_ASSIGNMENT");
   if(minor.length>4||new Set(minor).size!==minor.length|| (dominant&&!minor.includes(dominant)))throw Error("Invalid annotation");
   const i=db.annotations.findIndex(x=>x.annotator_id===current.user_id&&x.judgment_id===j&&x.paragraph_id===p);
   const old=db.annotations[i];
   if(old&&JSON.stringify(old.minor_labels)===JSON.stringify(minor)&&old.dominant_label===dominant)return old;
   if((old?.revision||0)!==rev)throw Error("REVISION_CONFLICT");
   const row={annotator_id:current.user_id,judgment_id:j,paragraph_id:p,minor_labels:minor,dominant_label:dominant,revision:rev+1,updated_at:new Date().toISOString()};
   if(i>=0)db.annotations[i]=row;else db.annotations.push(row);
   write(db);return row;
  },
  async finalize(j,epoch,revisions){
   requireUser();const db=read();const a=assignment(db,j,current.user_id);if(!a)throw Error("Not assigned");
   if(a.finalized_at)return a.finalized_at;
   if(a.epoch!==epoch)throw Error("STALE_ASSIGNMENT");
   if(db.annotations.filter(x=>x.annotator_id===current.user_id&&x.judgment_id===j&&valid(x.minor_labels,x.dominant_label)).length!==synth[j].length)throw Error("Incomplete");
   if(db.annotations.some(x=>x.annotator_id===current.user_id&&x.judgment_id===j&&revisions[x.paragraph_id]!==x.revision))throw Error("REVISION_CONFLICT: reload judgment");
   a.finalized_at=new Date().toISOString();a.epoch++;write(db);return a.finalized_at;
  },
  async unlock(u,j){requireUser();if(current.role!=="admin")throw Error("Not authorized");const db=read();const a=assignment(db,j,u);if(!a?.finalized_at)throw Error("Not finalized");a.finalized_at=null;a.epoch++;write(db);},
  async annotations(u){requireUser();if(current.role!=="admin")u=current.user_id;return read().annotations.filter(x=>!u||x.annotator_id===u);}
 };
}
