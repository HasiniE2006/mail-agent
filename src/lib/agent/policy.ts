import { EmailAnalysis } from "@/src/lib/ai/schemas";

export type PolicyAction =
  | "request_approval"
  | "log_invoice"
  | "auto_reply"
  | "create_followup"
  | "archive_spam";

export interface PolicyDecision {
  action: PolicyAction;
  reason: string;
}

export function evaluatePolicy(classification: EmailAnalysis): PolicyDecision {
  // Rule 1: Suspicious → always block
  if (classification.suspicious) {
    return {
      action: "request_approval",
      reason: "Suspicious indicators detected in email contents",
    };
  }

  // Rule 2: High risk → always block
  if (classification.risk === "high") {
    return {
      action: "request_approval",
      reason: "High risk classification requires human intervention",
    };
  }

  // Rule 3: Ambiguous → block
  if (classification.ambiguous) {
    return {
      action: "request_approval",
      reason: "Classification is ambiguous — multiple intents detected",
    };
  }

  // Rule 4: Low confidence → block
  if (classification.confidence < 0.75) {
    return {
      action: "request_approval",
      reason: `Confidence score (${Math.round(classification.confidence * 100)}%) is below the 75% threshold`,
    };
  }

  // At this point risk is guaranteed "low" | "medium", not "high", not suspicious, not ambiguous, confidence >= 0.75

  // Rule 5: Safe invoice submission
  if (
    classification.intent === "invoice_submission" &&
    classification.risk === "low" &&
    classification.confidence >= 0.75
  ) {
    return {
      action: "log_invoice",
      reason: "Low-risk invoice submission meeting automatic confidence threshold",
    };
  }

  // Rule 6: Safe payment query
  if (
    classification.intent === "payment_query" &&
    classification.risk === "low" &&
    classification.confidence >= 0.75
  ) {
    return {
      action: "auto_reply",
      reason: "Low-risk payment query meeting automatic confidence threshold",
    };
  }

  // Rule 7: Dispute (risk is not high — already guaranteed above, so omit redundant check)
  if (
    classification.intent === "dispute" &&
    classification.confidence >= 0.80
  ) {
    return {
      action: "create_followup",
      reason: "Dispute meeting automatic confidence threshold of 80%",
    };
  }

  // Rule 8: Spam (risk is not high — already guaranteed above)
  if (classification.intent === "spam") {
    return {
      action: "archive_spam",
      reason: "Irrelevant or promotional email classified as spam",
    };
  }

  // Catch-all: anything unhandled → approval
  return {
    action: "request_approval",
    reason: "Did not match any safe automatic processing policy rule",
  };
}
