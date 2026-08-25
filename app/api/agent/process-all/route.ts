import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/db/client";
import { processSingleEmail } from "@/src/lib/agent/executor";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const unprocessedEmails = await prisma.email.findMany({
      where: { status: "unprocessed" },
      orderBy: { receivedAt: "asc" },
    });

    if (unprocessedEmails.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No unprocessed emails to handle.",
        processedCount: 0,
      });
    }

    const processedIds: string[] = [];
    for (const email of unprocessedEmails) {
      try {
        await processSingleEmail(email.id);
        processedIds.push(email.id);
      } catch (err) {
        console.error(`Error processing email ${email.id}:`, err);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Successfully processed ${processedIds.length} email(s).`,
      processedCount: processedIds.length,
      processedIds,
    });
  } catch (error: any) {
    console.error("Failed to process all emails:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
