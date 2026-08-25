import { NextResponse } from "next/server";
import { z } from "zod";
import { processSingleEmail } from "@/src/lib/agent/executor";

const requestSchema = z.object({
  emailId: z.string().uuid(),
  force: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validation = requestSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: validation.error.format() },
        { status: 400 }
      );
    }

    const { emailId, force } = validation.data;
    await processSingleEmail(emailId, force);

    return NextResponse.json({ success: true, message: "Email processed successfully." });
  } catch (error: any) {
    console.error("Failed to process email:", error);
    if (error.message.includes("not found")) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json({ error: "Internal Server Error", details: error.message }, { status: 500 });
  }
}
