import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const email = await prisma.email.findUnique({
      where: { id },
      include: {
        classification: true,
        actions: { orderBy: { createdAt: "asc" } },
        replies: { orderBy: { sentAt: "asc" } },
        approvals: { orderBy: { createdAt: "desc" } },
        tasks: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!email) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    return NextResponse.json(email);
  } catch (error: any) {
    console.error("Failed to fetch email details:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
