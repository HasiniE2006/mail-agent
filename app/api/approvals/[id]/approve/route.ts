import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveApproval } from "@/src/lib/agent/approval";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rawParams = await params;
    const validation = paramsSchema.safeParse(rawParams);

    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid approval ID format", details: validation.error.format() },
        { status: 400 }
      );
    }

    await resolveApproval(validation.data.id, "approved");

    return NextResponse.json({ success: true, message: "Action approved and executed successfully." });
  } catch (error: any) {
    console.error("Failed to approve:", error);
    if (error.message.includes("already been resolved")) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error.message.includes("not found")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json({ error: "Internal Server Error", details: error.message }, { status: 500 });
  }
}
