import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const auditEvents = await prisma.auditEvent.findMany({
      where: { emailId: id },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(auditEvents);
  } catch (error: any) {
    console.error("Failed to fetch email audit events:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
