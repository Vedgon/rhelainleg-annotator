// Replace these draft descriptions with the exact codebook used in the research.
export const LABELS = [
 ["F","FACT","#FDFCDC","Facts, events and procedural history of the dispute."],
 ["I","ISSUE","#F5D300","The legal or factual question that the court must resolve."],
 ["PtA","PETITIONER'S ARGUMENT","#FFBF81","Submissions or arguments on behalf of the petitioner/appellant."],
 ["RdA","RESPONDENT'S ARGUMENT","#ACD8AA","Submissions or arguments on behalf of the respondent."],
 ["CR","COURT'S REASONING","#E79796","The court's own reasoning, evaluation and application to the case."],
 ["PA","PRECEDENT ANALYSIS","#90C2E7","Discussion, comparison or interpretation of earlier judicial decisions."],
 ["AL","ANALYSIS OF THE LAW","#FFD978","Discussion or interpretation of statutory or other legal principles."],
 ["C","CONCLUSION","#031926","The decision, disposition, relief or concluding directions."]
];
export const labelByCode = Object.fromEntries(LABELS.map(l=>[l[0],l]));
export function valid(minor,dominant) {
 return Array.isArray(minor)&&minor.length>=1&&minor.length<=4&&new Set(minor).size===minor.length&&minor.every(l=>Object.hasOwn(labelByCode,l))&&minor.includes(dominant);
}
export const ordered = values => LABELS.map(l=>l[0]).filter(l=>values.includes(l));
