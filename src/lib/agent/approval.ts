import { prisma } from "@/src/lib/db/client";
import { recordAuditEvent } from "@/src/lib/audit";
import { getEmailProvider } from "@/src/lib/email/provider";

export async function resolveApproval(
  approvalId: string,
  resolution: "approved" | "rejected"
): Promise<void> {
  const approval = await prisma.approval.findUnique({
    where: { id: approvalId },
    include: { email: { include: { classification: true } } },
  });

  if (!approval) {
    throw new Error(`Approval record ${approvalId} not found`);
  }

  if (approval.status !== "pending") {
    throw new Error(`Approval record ${approvalId} has already been resolved as ${approval.status}`);
  }

  const emailId = approval.emailId;
  const email = approval.email;

  if (resolution === "rejected") {
    await prisma.approval.update({
      where: { id: approvalId },
      data: { status: "rejected", resolvedAt: new Date() },
    });
    await prisma.email.update({
      where: { id: emailId },
      data: { status: "completed" },
    });
    await recordAuditEvent(emailId, "APPROVAL_REJECTED", {
      reason: approval.reason,
      proposedAction: approval.proposedAction,
    });
    return;
  }

  await prisma.approval.update({
    where: { id: approvalId },
    data: { status: "approved", resolvedAt: new Date() },
  });

  await recordAuditEvent(emailId, "APPROVAL_GRANTED", {
    reason: approval.reason,
    proposedAction: approval.proposedAction,
  });

  const actionType = approval.proposedAction;

  await prisma.agentAction.create({
    data: {
      emailId,
      actionType,
      status: "pending",
      reason: "Manual human approval granted",
    },
  });

  await recordAuditEvent(emailId, "ACTION_STARTED", {
    action: actionType,
    initiatedBy: "human_approval",
  });

  try {
    const classification = email.classification;
    if (!classification) {
      throw new Error(`No classification cache found for email ${emailId}`);
    }

    const extractedData = classification.extractedData as Record<string, unknown>;

    if (actionType === "log_invoice") {
      const invoiceNumber = (extractedData.invoiceNumber as string) || `TEMP-INV-${Math.floor(1000 + Math.random() * 9000)}`;
      const amount = (extractedData.amount as number) || 0;
      const currency = (extractedData.currency as string) || "INR";
      const dueDateStr = extractedData.dueDate as string | null;

      await prisma.invoice.create({
        data: {
          number: invoiceNumber,
          amount,
          currency,
          status: "unpaid",
          dueDate: dueDateStr ? new Date(dueDateStr) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          emailId,
        },
      });

      await recordAuditEvent(emailId, "INVOICE_LOGGED", { invoiceNumber, amount });

    } else if (actionType === "create_followup" || actionType === "request_approval") {
      const invoiceNumber = (extractedData.invoiceNumber as string) || "UNKNOWN";
      const amount = extractedData.amount as number | null;

      const invoice = await prisma.invoice.findFirst({ where: { number: invoiceNumber } });

      if (invoice) {
        await prisma.dispute.create({
          data: {
            invoiceId: invoice.id,
            reason: classification.reasoning,
            amount: amount || invoice.amount,
          },
        });
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: { status: "disputed" },
        });
        await recordAuditEvent(emailId, "DISPUTE_CREATED", { invoiceNumber });
      }

      await prisma.task.create({
        data: {
          emailId,
          type: "dispute_followup",
          title: `Dispute follow-up for ${invoiceNumber}`,
          description: `Manual approval override for invoice ${invoiceNumber}.`,
          priority: "high",
          status: "pending",
        },
      });

      await recordAuditEvent(emailId, "FOLLOWUP_CREATED", {
        message: `Task created for manual follow-up of invoice ${invoiceNumber}`,
      });
    }

    if (approval.proposedReply && actionType !== "archive_spam") {
      const replyDraft = approval.proposedReply as { subject: string; body: string };

      const provider = getEmailProvider();
      const sendResult = await provider.sendEmail({
        to: email.sender,
        subject: replyDraft.subject,
        body: replyDraft.body,
        inReplyTo: email.messageId,
      });

      await prisma.reply.create({
        data: {
          emailId,
          subject: replyDraft.subject,
          body: replyDraft.body,
          status: sendResult.status === "simulated" ? "simulated" : "sent",
          provider: "mock",
        },
      });

      await recordAuditEvent(emailId, "REPLY_SENT", {
        status: sendResult.status,
        providerMessageId: sendResult.providerMessageId,
      });
    }

    await prisma.email.update({ where: { id: emailId }, data: { status: "completed" } });

    await prisma.agentAction.updateMany({
      where: { emailId, actionType, status: "pending" },
      data: { status: "completed", completedAt: new Date() },
    });

    await recordAuditEvent(emailId, "ACTION_COMPLETED", { action: actionType });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Manual approval execution failed:", error);
    await prisma.email.update({ where: { id: emailId }, data: { status: "failed" } });
    await prisma.agentAction.updateMany({
      where: { emailId, status: "pending" },
      data: { status: "failed", reason: message },
    });
    await recordAuditEvent(emailId, "ACTION_FAILED", { error: message });
  }
}
