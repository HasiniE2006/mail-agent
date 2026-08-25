import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const approvals = await prisma.approval.findMany({
      where: { status: "pending" },
      include: {
        email: { include: { classification: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(approvals);
  } catch (error: any) {
    console.error("Failed to fetch approvals:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
