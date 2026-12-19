import type { z } from 'zod';
import type { rdSimilarityOverviewSchema, rdSimilaritySummarySchema } from './schemas';

export type RdSimilaritySummary = z.infer<typeof rdSimilaritySummarySchema>;
export type RdSimilarityOverview = z.infer<typeof rdSimilarityOverviewSchema>;
