import { prisma } from "@/src/lib/db/client";
import type { Prisma } from "@/app/generated/prisma/client";

export type AuditEventType =
  | "EMAIL_RECEIVED"
  | "EMAIL_NORMALIZED"
  | "CLASSIFIED"
  | "ENTITIES_EXTRACTED"
  | "RISK_ASSESSED"
  | "POLICY_EVALUATED"
  | "ACTION_STARTED"
  | "ACTION_COMPLETED"
  | "ACTION_FAILED"
  | "REPLY_GENERATED"
  | "REPLY_VERIFIED"
  | "REPLY_SENT"
  | "APPROVAL_REQUIRED"
  | "APPROVAL_GRANTED"
  | "APPROVAL_REJECTED"
  | "APPROVAL_RESET"
  | "SPAM_ARCHIVED"
  | "DISPUTE_CREATED"
  | "INVOICE_LOGGED"
  | "FOLLOWUP_CREATED"
  | "CLASSIFICATION_FAILED";

export async function recordAuditEvent(
  emailId: string,
  eventType: AuditEventType,
  metadata: Record<string, unknown>
) {
  try {
    return await prisma.auditEvent.create({
      data: {
        emailId,
        eventType,
        metadata: metadata as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    console.error(`Failed to record audit event ${eventType} for email ${emailId}:`, error);
  }
}
