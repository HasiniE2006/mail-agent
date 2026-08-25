import { z } from "zod";

export const emailAnalysisSchema = z.object({
  intent: z.enum([
    "invoice_submission",
    "payment_query",
    "dispute",
    "spam"
  ]),

  confidence: z.number().min(0).max(1),

  risk: z.enum([
    "low",
    "medium",
    "high"
  ]),

  suspicious: z.boolean(),

  suspiciousSignals: z.array(z.string()),

  ambiguous: z.boolean(),

  ambiguityReason: z.string().nullable(),

  reasoning: z.string(),

  evidence: z.array(z.string()),

  extractedData: z.object({
    invoiceNumber: z.string().nullable(),
    amount: z.number().nullable(),
    currency: z.string().nullable(),
    dueDate: z.string().nullable(),
    paymentReference: z.string().nullable(),
    requestedAction: z.string().nullable()
  }),

  recommendedAction: z.enum([
    "log_invoice",
    "auto_reply",
    "create_followup",
    "archive_spam",
    "request_approval"
  ])
});

export type EmailAnalysis = z.infer<typeof emailAnalysisSchema>;

export const replySchema = z.object({
  subject: z.string(),
  body: z.string(),
  purpose: z.string(),
  factualClaims: z.array(z.string())
});

export type ReplyDraft = z.infer<typeof replySchema>;
