import type { 
    CompactRow, 
    Explanation, 
    Row, 
    RowItems, 
} from '../../src/domains/similarity/types';

function toRowItems(explanation: Explanation): RowItems {
    return {
        matches: explanation.matches.filter((match) => match.inRow).map((match) => ({
            display: (match.query ?? match.candidate)?.display ?? null,
            relation: match.relation?.text ?? null,
            tone: match.relation?.tone ?? 'NONE',
        })),
        facts: explanation.facts.filter((fact) => fact.inRow).map((fact) => ({
            label: fact.label,
            query: fact.query?.display ?? null,
            candidate: fact.candidate?.display ?? null,
        })),
        notes: explanation.notes.filter((note) => note.inRow).map((note) => ({ text: note.text, tone: note.tone })),
    };
}

/** Projects a full test row into compact row items while preserving scores and the patient summary. */
export function toCompactRow<T>(row: Row<T>): CompactRow<T> {
    return {
        patientId: row.patientId,
        rank: row.rank,
        label: row.label,
        S: row.S,
        C: row.C,
        rowItems: row.explanation === null ? null : toRowItems(row.explanation),
        modalities: row.modalities.map((modality) => ({
            modality: modality.modality,
            s: modality.s,
            g: modality.g,
            assessable: modality.assessable,
            step: modality.step,
            w: modality.w,
            contribution: modality.contribution,
            rowItems: toRowItems(modality.explanation),
        })),
        summary: row.summary,
    };
}
