import { z } from "zod";

const diagnosis = z.enum(["provisional", "reviewed"]);
const claim = z.object({ competencyId: z.string(), competencyName: z.string().optional(), description: z.string(), diagnosis });
export const reportSchema = z.object({
  stale: z.boolean(),
  diagnosis: z.enum(["provisional", "reviewed", "insufficient_evidence"]),
  strengths: z.array(claim),
  weaknesses: z.array(claim.extend({ rank: z.number(), kind: z.enum(["demonstrated_weakness", "specific_difficulty"]).optional() })),
  limitingFactor: z.object({ competencyId: z.string(), competencyName: z.string().optional(), explanation: z.string(), diagnosis }).nullable(),
  activities: z.array(z.object({ competencyId: z.string(), title: z.string(), brief: z.array(z.string()), successSignal: z.string().nullish() })),
  limitations: z.array(z.string()),
  provider: z.string().nullable(),
  model: z.string().nullable(),
});
export type CoachingReportData = z.infer<typeof reportSchema>;
