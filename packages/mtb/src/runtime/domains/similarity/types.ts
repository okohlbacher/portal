import type { z } from 'zod';
import type { mtbSimilarityOverviewSchema, mtbSimilaritySummarySchema } from './schemas';

export type MtbSimilaritySummary = z.infer<typeof mtbSimilaritySummarySchema>;
export type MtbSimilarityOverview = z.infer<typeof mtbSimilarityOverviewSchema>;
