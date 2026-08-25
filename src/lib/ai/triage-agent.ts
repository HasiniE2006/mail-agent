import { GoogleGenerativeAI, type GenerateContentRequest } from "@google/generative-ai";
import { z } from "zod";

const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const triageSchema = z.object({
  department: z.enum(["finance", "support", "it", "spam", "unknown"]),
  urgency: z.enum(["low", "medium", "high"]),
  reasoning: z.string(),
});

export type TriageResult = z.infer<typeof triageSchema>;

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: `You are a Triage Agent for an incoming email inbox.
Your sole job is to read the email and route it to the correct department.
Departments available:
- finance: Invoices, billing, payments, financial disputes.
- support: Product issues, damaged goods, customer service requests, shipping questions.
- it: Password resets, software access, internal technical issues.
- spam: Unsolicited marketing, phishing, irrelevant emails.
- unknown: Cannot be confidently routed to the above.

You must also determine the urgency (low, medium, high) based on the language (e.g., "URGENT", "immediately" = high).

Return ONLY a valid JSON object matching the requested schema.`,
  });
}

function localTriage(email: { subject: string; body: string }): TriageResult {
  const text = (email.subject + " " + email.body).toLowerCase();
  
  if (text.includes("password") || text.includes("software") || text.includes("login")) {
    return { department: "it", urgency: "medium", reasoning: "Local Fallback: Detected IT/software keywords." };
  }
  if (text.includes("broken") || text.includes("order") || text.includes("replacement")) {
    return { department: "support", urgency: "medium", reasoning: "Local Fallback: Detected support/shipping keywords." };
  }
  if (text.includes("reward") || text.includes("seo") || text.includes("claim") || text.includes("congratulations")) {
    return { department: "spam", urgency: "low", reasoning: "Local Fallback: Detected spam/promotional keywords." };
  }
  return { department: "finance", urgency: "medium", reasoning: "Local Fallback: Defaulting to finance." };
}

export async function triageEmail(email: {
  subject: string;
  body: string;
}): Promise<TriageResult> {
  // Always try Gemini API first, unless we strictly don't have an API key
  if (!process.env.GEMINI_API_KEY) {
    console.warn("[Triage Agent] No GEMINI_API_KEY found, using local fallback immediately.");
    return localTriage(email);
  }

  try {
    const model = getModel();
    const prompt = `Classify this email for triage and return a JSON object.

Email to Classify:
Subject: ${email.subject}
Body:
${email.body}

Expected JSON Schema:
{
  "department": "finance" | "support" | "it" | "spam" | "unknown",
  "urgency": "low" | "medium" | "high",
  "reasoning": "Brief explanation of routing decision"
}`;

    const request: GenerateContentRequest = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" },
    };

    const result = await model.generateContent(request);
    const responseText = result.response.text();
    const parsed = JSON.parse(responseText);
    return triageSchema.parse(parsed);

  } catch (error) {
    console.warn(`[Triage Agent] API Failed (${error}), instantly using local fallback.`);
    return localTriage(email);
  }
}
