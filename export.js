import {valid} from "./labels.js";
export function stateOf(row) {
 if(row.finalized_at) return ["Completed","complete"];
 if(Number(row.completed_count)===row.paragraph_count) return ["Ready to submit","ready"];
 if(Number(row.started_count)>0) return ["In progress","progress"];
 return ["Not started","new"];
}
export function exportRows(tasks, annotations, {finalOnly=false}={}) {
 const map=new Map(tasks.map(t=>[JSON.stringify([t.annotator_id,t.judgment_id]),t]));
 return annotations.flatMap(a=>{
  const t=map.get(JSON.stringify([a.annotator_id,a.judgment_id]));
  if(!t||(finalOnly&&!t.finalized_at))return [];
  return [{
   judgment_id:a.judgment_id,annotator_id:t.annotator_code,paragraph_id:a.paragraph_id,
   minor_labels:a.minor_labels,dominant_label:a.dominant_label,
   annotation_complete:valid(a.minor_labels,a.dominant_label),
   finalized_at:t.finalized_at,updated_at:a.updated_at,revision:a.revision
  }];
 }).sort((a,b)=>a.annotator_id.localeCompare(b.annotator_id)||a.judgment_id.localeCompare(b.judgment_id,undefined,{numeric:true})||a.paragraph_id-b.paragraph_id);
}
export const COLUMNS=["judgment_id","annotator_id","paragraph_id","minor_labels","dominant_label","annotation_complete","finalized_at","updated_at","revision"];
function csvCell(value) {
 let s=value==null?"":Array.isArray(value)?JSON.stringify(value):String(value);
 // Prevent spreadsheet formula injection if an arbitrary source filename starts with a formula character.
 if(/^[=+@\-\t\r]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
export function asCSV(rows) {return [COLUMNS.join(","),...rows.map(row=>COLUMNS.map(c=>csvCell(row[c])).join(","))].join("\r\n")+"\r\n";}
export function download(filename,content,type) {
 const url=URL.createObjectURL(new Blob([content],{type}));
 const a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
