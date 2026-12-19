import { z } from 'zod';

const codedSchema = z.object({ code: z.string(), display: z.string() });
const diagnosisSystemSchema = z.enum(['ORPHANET', 'ICD10GM', 'ALPHA_ID_SE']);
const ageBandSchema = z.enum(['0-1', '1-5', '6-12', '13-17', '18-39', '40+']);

const diagnosisCodeSchema = z.object({
    system: diagnosisSystemSchema,
    code: z.string(),
    display: z.string(),
});

const statusCountsSchema = z.object({
    confirmed: z.number().int(),
    partial: z.number().int(),
    provisional: z.number().int(),
    unconfirmed: z.number().int(),
});
const codeCountSchema = z.object({ code: codedSchema, count: z.number().int() });
const geneCountSchema = z.object({ gene: z.string(), count: z.number().int() });
export const rdSimilaritySummarySchema = z.object({
    ageYears: z.null(),
    ageBand: ageBandSchema.nullable(),
    sex: codedSchema,
    vitalStatus: codedSchema,
    managingSite: z.string().nullable(),
    mainDiagnosis: z.null(),
    diagnoses: z.array(diagnosisCodeSchema).nullable(),
    verificationStatus: codedSchema.nullable(),
    lastRecommendation: z.null(),
    bestResponse: z.null(),
    genes: z.array(z.string()).nullable(),
});
export const rdSimilarityOverviewSchema = z.object({
    hits: z.number().int(),
    withRecommendation: z.null(),
    therapyStarted: z.null(),
    evaluable: z.null(),
    responders: z.null(),
    bestResponse: z.null(),
    byVerificationStatus: statusCountsSchema.nullable(),
    topDiagnoses: z.array(codeCountSchema).nullable(),
    topGenes: z.array(geneCountSchema).nullable(),
});
