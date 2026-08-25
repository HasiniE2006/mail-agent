import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const totalProcessed = await prisma.email.count({
      where: {
        status: { in: ["completed", "needs_review", "failed"] },
      },
    });

    const needsApproval = await prisma.approval.count({
      where: { status: "pending" },
    });

    const highRisk = await prisma.classification.count({
      where: { risk: "high" },
    });

    const failed = await prisma.email.count({
      where: { status: "failed" },
    });

    const autoHandled = await prisma.email.count({
      where: {
        status: "completed",
        approvals: { none: {} },
      },
    });

    // Mock 7-day historical data for charts
    const history = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      history.push({
        date: date.toLocaleDateString('en-US', { weekday: 'short' }),
        automationRate: Math.floor(Math.random() * 30) + 60, // 60-90%
        timeSaved: Math.floor(Math.random() * 50) + 120, // 120-170 minutes
      });
    }

    return NextResponse.json({
      processed: totalProcessed,
      autoHandled,
      needsApproval,
      highRisk,
      failed,
      history,
    });
  } catch (error: any) {
    console.error("Failed to fetch dashboard stats:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
