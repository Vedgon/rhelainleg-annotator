// Replace these draft descriptions with the exact codebook used in the research.
export const LABELS = [
    ["F", "FACT", "#FDFCDC",
        "Describes factual background, events, party conduct, evidence, procedural history, and findings of earlier proceedings."],

    ["I", "ISSUE", "#F5D300",
        "Identifies the legal or factual questions and points of controversy requiring resolution by the present court."],

    ["PtA", "PETITIONER'S ARGUMENT", "#FFBF81",
        "Presents the petitioner's or appellant's claims, submissions, evidence, legal arguments, and reliance on statutes or precedents."],

    ["RdA", "RESPONDENT'S ARGUMENT", "#ACD8AA",
        "Presents the respondent's or defendant's counterarguments, defenses, evidence, legal submissions, and reliance on statutes or precedents."],

    ["CR", "COURT'S REASONING", "#E79796",
        "Captures the present court's evaluation of facts, evidence, law, precedents, and arguments, including their application to resolve the dispute."],

    ["PA", "PRECEDENT ANALYSIS", "#90C2E7",
        "Covers the present court's substantive examination, interpretation, application, comparison, or distinction of earlier judicial decisions."],

    ["AL", "ANALYSIS OF THE LAW", "#FFD978",
        "Covers statutory quotations, interpretation of legal provisions, legislative history, and examination of legal principles and doctrines."],

    ["C", "CONCLUSION", "#031926",
        "States the present court's operative decision, final disposition, orders, directions, and reliefs granted or denied."]
];
export const labelByCode = Object.fromEntries(LABELS.map(l=>[l[0],l]));
export function valid(minor,dominant) {
 return Array.isArray(minor)&&minor.length>=1&&minor.length<=4&&new Set(minor).size===minor.length&&minor.every(l=>Object.hasOwn(labelByCode,l))&&minor.includes(dominant);
}
export const ordered = values => LABELS.map(l=>l[0]).filter(l=>values.includes(l));
