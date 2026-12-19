import { z } from 'zod';

const codedSchema = z.object({ code: z.string(), display: z.string() });

const lastRecommendationSchema = z.object({
    issuedOn: z.string(),
    medications: z.array(codedSchema),
    levelOfEvidence: z.string().nullable(),
});
const bestResponseSchema = z.object({ response: codedSchema, date: z.string() });
const responseCountsSchema = z.object({
    CR: z.number().int(),
    PR: z.number().int(),
    MR: z.number().int(),
    SD: z.number().int(),
    PD: z.number().int(),
});

export const mtbSimilaritySummarySchema = z.object({
    ageYears: z.number().int().nullable(),
    ageBand: z.null(),
    sex: codedSchema,
    vitalStatus: codedSchema,
    managingSite: z.string().nullable(),
    mainDiagnosis: codedSchema.nullable(),
    diagnoses: z.null(),
    verificationStatus: z.null(),
    lastRecommendation: lastRecommendationSchema.nullable(),
    bestResponse: bestResponseSchema.nullable(),
    genes: z.null(),
});
export const mtbSimilarityOverviewSchema = z.object({
    hits: z.number().int(),
    withRecommendation: z.number().int().nullable(),
    therapyStarted: z.number().int().nullable(),
    evaluable: z.number().int().nullable(),
    responders: z.number().int().nullable(),
    bestResponse: responseCountsSchema.nullable(),
    byVerificationStatus: z.null(),
    topDiagnoses: z.null(),
    topGenes: z.null(),
});
