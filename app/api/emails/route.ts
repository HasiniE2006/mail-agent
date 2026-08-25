import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const emails = await prisma.email.findMany({
      include: {
        classification: true,
        actions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        replies: { take: 1 },
        approvals: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { receivedAt: "desc" },
    });
    return NextResponse.json(emails);
  } catch (error: any) {
    console.error("Failed to fetch emails:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
