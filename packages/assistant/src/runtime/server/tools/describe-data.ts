import type { ITool } from '../types';
import { getCachedSiteTotal } from '../dip/queries';
import { describeDataSchema } from './schemas';

/** Without care mode at the site, research users must not be pointed to it. */
function singlePatients(careAvailable: boolean): string {
    return careAvailable ?
        'Query views are aggregates only; single patients need the care-mode tools where they are offered, and treatment recommendations cannot be given.' :
        'Only aggregates are available; single-patient questions and treatment recommendations cannot be answered.';
}

export function createDescribeDataTool(careAvailable = false): ITool {
    return {
        name: 'describe_data',
        label: 'Datenmodell beschreiben',
        description: 'Describe the criteria, aggregate views, count units, and limitations of the selected MTB or RD data model. Call this before constructing an unfamiliar query.',
        schema: describeDataSchema,
        async run(ctx) {
            const total = getCachedSiteTotal(ctx.useCase);

            if (ctx.useCase === 'mtb') {
                return {
                    useCase: 'mtb',
                    criteria: 'diagnoses (ICD-10-GM), morphologies (ICD-O-3-M), genes (HGNC ids with SNV/CNV/Fusion details), drugs (ATC with recommended/used usage), and responses (RECIST). Lists combine with OR, different fields with AND. Gene and drug items have an explicit and/or operator.',
                    views: 'demographics counts patients; tumor-diagnostics counts diagnoses/histology codings; medication counts recommendations or therapies; gene-alterations counts variant occurrences per entity/alteration row (no overall variant total); therapy-responses counts response assessments, where one therapy can count once per supporting alteration, not patients; survival-statistics reports median days per group.',
                    limitations: `No topography, grading, TMB, MSI, or HPO criteria. Therapy responses may be empty. ${singlePatients(careAvailable)}`,
                    siteTotal: total,
                    siteTotalKnown: total !== undefined,
                };
            }

            return {
                useCase: 'rd',
                criteria: [
                    'diagnoses (ORPHA, ICD-10-GM, or Alpha-ID-SE), hpo (HPO), and variants (HGNC gene and/or cDNA, gDNA, protein changes).',
                    'Values within a category combine with OR, categories with AND, and fields inside one variant with AND.',
                    'ORPHA and ICD-10-GM diagnoses expand to all descendants and to the mapped codes of the other system',
                    '(ORPHA to the ICD-10-GM categories it lists, ICD-10-GM to the Orphanet concepts that list it):',
                    'ORPHA:558 Marfan-Syndrom matches every Q87.4 case, including Loeys-Dietz.',
                    'Such a count is a search population, not an exact prevalence of the named disease.',
                    'Alpha-ID-SE codes match exactly.',
                ].join(' '),
                views: 'demographics counts cases; diagnostics counts diagnosis or HPO code occurrences, so its percentages use coding totals rather than cases.',
                limitations: `No ACMG class/criteria, zygosity, segregation analysis, inheritance, or significance criteria. ${singlePatients(careAvailable)}`,
                siteTotal: total,
                siteTotalKnown: total !== undefined,
            };
        },
        summarize: () => 'Datenmodell beschrieben',
    };
}
