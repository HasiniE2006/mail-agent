import { GoogleGenerativeAI, type GenerateContentRequest } from "@google/generative-ai";
import { replySchema, ReplyDraft } from "@/src/lib/ai/schemas";

const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: `You are a professional customer support assistant writing email replies on behalf of a finance team.
Write replies based ONLY on the provided database context. Do not invent or assume any facts not explicitly in the provided data.
If required information is missing, draft a polite response acknowledging receipt and stating you will follow up.
Return a JSON object with: subject (string), body (string), purpose (string), factualClaims (string[]).
factualClaims must be an array of every testable factual statement you made. Examples: "Invoice INV-2041 exists", "Payment scheduled for 2026-09-12".
Keep replies professional, concise, and formal.`,
  });
}

export async function generateReply(params: {
  email: { sender: string; subject: string; body: string };
  intent: string;
  dbRecords: Record<string, unknown>;
}): Promise<ReplyDraft> {
  const model = getModel();

  const prompt = `Write a reply email for the following message.

Original Email:
From: ${params.email.sender}
Subject: ${params.email.subject}
Body:
${params.email.body}

Intent Category: ${params.intent}

Database context (ONLY use this data for factual statements — do not hallucinate):
${JSON.stringify(params.dbRecords, null, 2)}

Return a JSON object with fields: subject, body, purpose, factualClaims.`;

  const request: GenerateContentRequest = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json" },
  };
  const result = await model.generateContent(request);

  const responseText = result.response.text();
  const parsed = JSON.parse(responseText);
  return replySchema.parse(parsed);
}
