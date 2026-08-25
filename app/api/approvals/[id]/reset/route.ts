import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";
import { recordAuditEvent } from "@/src/lib/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/approvals/[id]/reset
 *
 * Fixes an approval that is stuck in an inconsistent state:
 * - approval.status = "rejected" or "approved"
 * - email.status  = "needs_review"  (should have been updated, but wasn't)
 *
 * Resets the approval back to "pending" so the user can act on it again.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const approval = await prisma.approval.findUnique({
      where: { id },
      include: { email: true },
    });

    if (!approval) {
      return NextResponse.json({ error: "Approval not found" }, { status: 404 });
    }

    // Make sure the email is genuinely stuck (still needs_review despite resolved approval)
    if (approval.email.status !== "needs_review") {
      return NextResponse.json(
        { error: "Email is not in needs_review state — no reset needed" },
        { status: 400 }
      );
    }

    // Reset approval back to pending so it can be resolved again
    await prisma.approval.update({
      where: { id },
      data: { status: "pending", resolvedAt: null },
    });

    await recordAuditEvent(approval.emailId, "APPROVAL_RESET", {
      message: `Approval reset from '${approval.status}' back to pending for re-review`,
    });

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Failed to reset approval:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
