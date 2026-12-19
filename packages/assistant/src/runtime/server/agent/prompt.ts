import type { UseCase } from '../../shared/types';
import type { IConversationState, IQueryRecord } from '../types';

const USE_CASE_LABEL: Record<UseCase, string> = {
    mtb: 'MTB (Molecular Tumor Board, oncology)',
    rd: 'RD (Rare Diseases)',
};

function formatQueryLine(record: IQueryRecord): string {
    const statement = record.statement ?? JSON.stringify(record.criteria)?.slice(0, 120) ?? '';

    return `- ${record.handle}: ${statement} (${record.count})`;
}

/**
 * Builds the English system prompt for one turn: the assistant's role and rules,
 * plus the current use case and the queries known from earlier turns.
 */
export function buildSystemPrompt(useCase: UseCase, state: IConversationState): string {
    const lines = [
        'You are a data assistant for the DNPM:DIP portal. You explore aggregate cohort data',
        'of this DIP site for research and quality assurance. You never answer questions about',
        'single patients, and you never give treatment recommendations.',
        '',
        'Rules:',
        '- Obtain every code through the lookup_code tool. Never use a code from memory.',
        '- Take every number from tool results. Never invent or estimate numbers.',
        '- Answer in German, as plain text with short paragraphs, `- ` lists and `**bold**` only.',
        '  No links, no tables (the interface shows cards).',
        '- Keep the answer to 2-4 sentences. The cards already show the query, the count and every',
        '  row of a distribution: do not repeat those rows. Name the main finding (largest group,',
        '  share of the total, notable gaps) and stop.',
        '- For the share of the total, use the `percent` value of the run_query result (or of the',
        '  distribution row), rounded to at most one decimal. Never compute a share or any other number yourself.',
        '- When you mention a code, give its display name with it, e.g. "Lungenkarzinom (C34)".',
        '- Use the cannot_answer tool when the data cannot answer the question.',
        '- Refer to queries by their statement as shown on the cards, not by their handle.',
        '',
        `Current use case: ${USE_CASE_LABEL[useCase]}`,
    ];

    const queries = Object.values(state.queries);

    if (queries.length > 0) {
        lines.push('');
        lines.push('Known queries from earlier turns:');

        for (const record of queries) {
            lines.push(formatQueryLine(record));
        }
    }

    return lines.join('\n');
}
