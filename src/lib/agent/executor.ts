import { prisma } from "@/src/lib/db/client";
import type { Prisma } from "@/app/generated/prisma/client";
import { classifyEmail } from "@/src/lib/ai/classifier";
import { analyzeRisk } from "@/src/lib/agent/risk";
import { evaluatePolicy } from "@/src/lib/agent/policy";
import { generateReply } from "@/src/lib/ai/reply-generator";
import { verifyFactualClaims } from "@/src/lib/agent/verifier";
import { getEmailProvider } from "@/src/lib/email/provider";
import { recordAuditEvent } from "@/src/lib/audit";

export async function processSingleEmail(
  emailId: string,
  forceReprocess = false
): Promise<void> {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    include: { classification: true, approvals: true },
  });

  if (!email) throw new Error(`Email with ID ${emailId} not found`);
  if (email.status === "completed" && !forceReprocess) return;

  await prisma.email.update({ where: { id: emailId }, data: { status: "processing" } });
  await recordAuditEvent(emailId, "EMAIL_NORMALIZED", {
    message: "Normalized email subject and body text formatting",
  });

  // ── Gemini Classification ──────────────────────────────────────────────────
  let rawAnalysis;
  try {
    rawAnalysis = await classifyEmail({ subject: email.subject, body: email.body });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown Gemini error";
    console.error("Gemini classification failed:", msg);
    await recordAuditEvent(emailId, "CLASSIFICATION_FAILED", { error: msg });
    await prisma.email.update({ where: { id: emailId }, data: { status: "needs_review" } });
    await prisma.approval.create({
      data: {
        emailId,
        reason: "Automatic classification failed. Manual review required.",
        proposedAction: "request_approval",
        status: "pending",
      },
    });
    await recordAuditEvent(emailId, "APPROVAL_REQUIRED", { reason: "Gemini API failure" });
    return;
  }

  // ── Deterministic Risk Override ───────────────────────────────────────────
  const classification = analyzeRisk(email.body, email.subject, rawAnalysis);

  await prisma.classification.upsert({
    where: { emailId },
    create: {
      emailId,
      department: rawAnalysis.department,
      intent: classification.intent,
      confidence: classification.confidence,
      risk: classification.risk,
      suspicious: classification.suspicious,
      suspiciousSignals: classification.suspiciousSignals,
      ambiguous: classification.ambiguous,
      ambiguityReason: classification.ambiguityReason,
      reasoning: classification.reasoning,
      evidence: classification.evidence,
      extractedData: classification.extractedData as unknown as Prisma.InputJsonValue,
      modelProvider: "google",
      modelName: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    },
    update: {
      department: rawAnalysis.department,
      intent: classification.intent,
      confidence: classification.confidence,
      risk: classification.risk,
      suspicious: classification.suspicious,
      suspiciousSignals: classification.suspiciousSignals,
      ambiguous: classification.ambiguous,
      ambiguityReason: classification.ambiguityReason,
      reasoning: classification.reasoning,
      evidence: classification.evidence,
      extractedData: classification.extractedData as unknown as Prisma.InputJsonValue,
      modelProvider: "google",
      modelName: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    },
  });

  await recordAuditEvent(emailId, "CLASSIFIED", {
    intent: classification.intent,
    confidence: classification.confidence,
    model: "google",
    modelName: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    evidence: classification.evidence,
  });
  await recordAuditEvent(emailId, "ENTITIES_EXTRACTED", {
    extractedData: classification.extractedData as Record<string, unknown>,
  });
  await recordAuditEvent(emailId, "RISK_ASSESSED", {
    risk: classification.risk,
    suspicious: classification.suspicious,
    suspiciousSignals: classification.suspiciousSignals,
  });

  // ── Policy Engine ─────────────────────────────────────────────────────────
  const policy = evaluatePolicy(classification);
  await recordAuditEvent(emailId, "POLICY_EVALUATED", {
    decision: policy.action,
    reason: policy.reason,
  });

  // ── Approval path ─────────────────────────────────────────────────────────
  if (policy.action === "request_approval") {
    await prisma.email.update({ where: { id: emailId }, data: { status: "needs_review" } });

    let proposedReplyJson = null;
    try {
      const dbRecords = await gatherDbRecords(classification.extractedData);
      const draft = await generateReply({
        email: { sender: email.sender, subject: email.subject, body: email.body },
        intent: classification.intent,
        dbRecords,
      });
      proposedReplyJson = draft as unknown;
      await recordAuditEvent(emailId, "REPLY_GENERATED", { message: "Draft for manual review" });
    } catch { /* non-fatal — proceed without draft */ }

    // Remove any stale approval records from a previous failed run before creating a fresh one
    await prisma.approval.deleteMany({ where: { emailId, status: "pending" } });
    await prisma.approval.create({
      data: {
        emailId,
        reason: policy.reason,
        proposedAction: classification.recommendedAction,
        proposedReply: proposedReplyJson as never,
        status: "pending",
      },
    });
    await prisma.agentAction.create({
      data: { emailId, actionType: "request_approval", status: "completed", reason: policy.reason },
    });
    await recordAuditEvent(emailId, "APPROVAL_REQUIRED", { reason: policy.reason });
    return;
  }

  // ── Autonomous Execution ──────────────────────────────────────────────────
  await prisma.agentAction.create({
    data: { emailId, actionType: policy.action, status: "pending" },
  });
  await recordAuditEvent(emailId, "ACTION_STARTED", { action: policy.action });

  try {
    if (policy.action === "log_invoice") {
      const { invoiceNumber, amount, currency, dueDate } = classification.extractedData;
      const num = invoiceNumber ?? `TEMP-INV-${Math.floor(1000 + Math.random() * 9000)}`;
      const invoiceData = {
        amount: amount ?? 0,
        currency: currency ?? "INR",
        status: "unpaid",
        dueDate: dueDate ? new Date(dueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        emailId,
      };
      // Use upsert so re-processing an email that previously failed mid-way
      // doesn't crash with a unique constraint violation on the invoice number.
      const inv = await prisma.invoice.upsert({
        where: { number: num },
        create: { number: num, ...invoiceData },
        update: invoiceData,
      });
      await recordAuditEvent(emailId, "INVOICE_LOGGED", { invoiceNumber: num, amount: amount ?? 0 });
      await handleAutoReply(email, policy.action, { invoice: inv });

    } else if (policy.action === "auto_reply") {
      const { invoiceNumber } = classification.extractedData;
      if (!invoiceNumber) throw new Error("No invoice number for payment query");

      const invoice = await prisma.invoice.findUnique({
        where: { number: invoiceNumber },
        include: { payments: true },
      });

      if (!invoice) {
        await triggerApprovalFallback(email, `Invoice ${invoiceNumber} not found in database`, classification);
        return;
      }
      await handleAutoReply(email, policy.action, { invoice, payment: invoice.payments[0] ?? null });

    } else if (policy.action === "create_followup") {
      const { invoiceNumber, amount } = classification.extractedData;
      const num = invoiceNumber ?? "UNKNOWN";
      const invoice = await prisma.invoice.findFirst({ where: { number: num } });
      const dbRecords: { invoice: typeof invoice; dispute?: unknown } = { invoice };

      if (invoice) {
        const dispute = await prisma.dispute.create({
          data: { invoiceId: invoice.id, reason: classification.reasoning, amount: amount ?? invoice.amount },
        });
        dbRecords.dispute = dispute;
        await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "disputed" } });
        await recordAuditEvent(emailId, "DISPUTE_CREATED", { disputeId: dispute.id, invoiceNumber: num });
      }

      const task = await prisma.task.create({
        data: {
          emailId,
          type: "dispute_followup",
          title: `Dispute follow-up for ${num}`,
          description: `Disputed invoice ${num}. Reasoning: ${classification.reasoning}`,
          priority: "high",
          status: "pending",
        },
      });
      await recordAuditEvent(emailId, "FOLLOWUP_CREATED", { taskId: task.id });
      await handleAutoReply(email, policy.action, dbRecords);

    } else if (policy.action === "archive_spam") {
      await prisma.email.update({ where: { id: emailId }, data: { status: "completed" } });
      await prisma.agentAction.updateMany({
        where: { emailId, actionType: "archive_spam", status: "pending" },
        data: { status: "completed", completedAt: new Date() },
      });
      await recordAuditEvent(emailId, "SPAM_ARCHIVED", { message: "Archived without reply" });
      await recordAuditEvent(emailId, "ACTION_COMPLETED", { action: "archive_spam" });
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Action execution failed:", msg);
    await prisma.email.update({ where: { id: emailId }, data: { status: "failed" } });
    await prisma.agentAction.updateMany({
      where: { emailId, status: "pending" },
      data: { status: "failed", reason: msg },
    });
    await recordAuditEvent(emailId, "ACTION_FAILED", { error: msg });
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function gatherDbRecords(
  extractedData: { invoiceNumber: string | null;[k: string]: unknown }
) {
  const records: Record<string, unknown> = {};
  if (extractedData.invoiceNumber) {
    const invoice = await prisma.invoice.findUnique({
      where: { number: extractedData.invoiceNumber },
      include: { payments: true },
    });
    if (invoice) {
      records.invoice = invoice;
      if ((invoice.payments as unknown[]).length > 0) records.payment = (invoice.payments as unknown[])[0];
    }
  }
  return records;
}

async function triggerApprovalFallback(
  email: { id: string; sender: string; subject: string; body: string; messageId: string },
  reason: string,
  classification: { intent: string; recommendedAction: string; extractedData: Record<string, unknown> }
) {
  await prisma.email.update({ where: { id: email.id }, data: { status: "needs_review" } });
  await prisma.agentAction.updateMany({
    where: { emailId: email.id, status: "pending" },
    data: { status: "failed", reason },
  });

  let proposedReplyJson = null;
  try {
    const dbRecords = await gatherDbRecords(
      classification.extractedData as { invoiceNumber: string | null }
    );
    const draft = await generateReply({
      email: { sender: email.sender, subject: email.subject, body: email.body },
      intent: classification.intent,
      dbRecords,
    });
    proposedReplyJson = draft as unknown;
  } catch { /* non-fatal */ }

  await prisma.approval.create({
    data: {
      emailId: email.id,
      reason,
      proposedAction: classification.recommendedAction,
      proposedReply: proposedReplyJson as never,
      status: "pending",
    },
  });
  await recordAuditEvent(email.id, "APPROVAL_REQUIRED", { reason });
}

async function handleAutoReply(
  email: { id: string; sender: string; subject: string; body: string; messageId: string },
  action: string,
  dbRecords: Record<string, unknown>
) {
  const replyDraft = await generateReply({
    email: { sender: email.sender, subject: email.subject, body: email.body },
    intent: action,
    dbRecords,
  });

  await recordAuditEvent(email.id, "REPLY_GENERATED", {
    subject: replyDraft.subject,
    claimsCount: replyDraft.factualClaims.length,
  });

  const verification = verifyFactualClaims(replyDraft, dbRecords as never);
  await recordAuditEvent(email.id, "REPLY_VERIFIED", {
    message: verification.message,
    verified: verification.verified,
    verifiedCount: verification.verifiedCount,
    failedClaims: verification.failedClaims,
  });

  if (!verification.verified) {
    await triggerApprovalFallback(
      email,
      `Fact verification failed: ${verification.failedClaims.join("; ")}`,
      {
        intent: action,
        recommendedAction: action,
        extractedData: { invoiceNumber: null },
      }
    );
    return;
  }

  const provider = getEmailProvider();
  const sendResult = await provider.sendEmail({
    to: email.sender,
    subject: replyDraft.subject,
    body: replyDraft.body,
    inReplyTo: email.messageId,
  });

  await prisma.reply.create({
    data: {
      emailId: email.id,
      subject: replyDraft.subject,
      body: replyDraft.body,
      status: sendResult.status === "simulated" ? "simulated" : "sent",
      provider: "mock",
    },
  });

  await prisma.email.update({ where: { id: email.id }, data: { status: "completed" } });
  await prisma.agentAction.updateMany({
    where: { emailId: email.id, actionType: action, status: "pending" },
    data: { status: "completed", completedAt: new Date() },
  });

  await recordAuditEvent(email.id, "REPLY_SENT", {
    status: sendResult.status,
    providerMessageId: sendResult.providerMessageId,
  });
  await recordAuditEvent(email.id, "ACTION_COMPLETED", { action });
}
