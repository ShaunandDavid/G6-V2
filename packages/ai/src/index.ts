import { triageAssessmentSchema } from "@xenteck/core";
import { z } from "zod";

const aiMetadataSchema = z.object({
  version: z.string().min(1),
  modelName: z.string().min(1),
  createdAt: z.string().datetime(),
  sourceTextReference: z.string().min(1),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1)
});

export const transcriptSummarySchema = z.object({
  metadata: aiMetadataSchema,
  summary: z.string().min(20),
  urgencySignals: z.array(z.string()),
  nextStepSuggestions: z.array(z.string())
});

export const fieldExtractionSchema = z.object({
  metadata: aiMetadataSchema,
  extractedFields: triageAssessmentSchema.pick({
    urgencyScore: true,
    statuteConcern: true,
    category: true,
    summary: true,
    factors: true
  })
});

export const nextStepSuggestionSchema = z.object({
  metadata: aiMetadataSchema,
  suggestedAction: z.enum(["call_now", "send_intake_packet", "schedule_consult", "escalate_to_attorney", "request_more_information"]),
  reason: z.string().min(10)
});

export const complianceCopyReviewSchema = z.object({
  metadata: aiMetadataSchema,
  approved: z.boolean(),
  flaggedPhrases: z.array(z.string()),
  replacementSuggestions: z.array(z.string())
});

export function createDeterministicAiStub(sourceTextReference: string) {
  return transcriptSummarySchema.parse({
    metadata: {
      version: "2026-03-22",
      modelName: "local-deterministic-review",
      createdAt: new Date().toISOString(),
      sourceTextReference,
      confidence: 0.41,
      rationale: "Local development stub for typed AI pipelines. Replace with production model binding."
    },
    summary: "Caller described a potentially serious personal injury matter with time-sensitive follow-up needs.",
    urgencySignals: ["possible ER transport", "caller requested immediate callback"],
    nextStepSuggestions: ["Call within five minutes", "Send secure intake packet after live contact"]
  });
}
