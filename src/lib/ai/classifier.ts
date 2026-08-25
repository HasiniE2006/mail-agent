import { GoogleGenerativeAI, type GenerateContentRequest } from "@google/generative-ai";
import { emailAnalysisSchema, EmailAnalysis } from "@/src/lib/ai/schemas";
import { localClassifyEmail } from "@/src/lib/ai/local-classifier";

const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

function getModel() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: `You are an email intent and risk classification system.
Classify the email based on semantic primary intent, not isolated keywords.
You must distinguish:
- invoice_submission: An email whose primary purpose is submitting an invoice or requesting invoice processing.
- payment_query: An email asking about payment status, timing, remittance, or confirmation.
- dispute: An email challenging an invoice, amount, charge, or requesting correction/refund.
- spam: Unsolicited, promotional, fraudulent, phishing, or clearly irrelevant email.

Rules:
- If multiple intents are present, choose the primary intent but set ambiguous=true when another intent is sufficiently plausible.
- Do not invent facts. Only extract information explicitly present in the email.
- Requests to change bank details, payment destinations, credentials, or sensitive financial information = high risk.
- Provide concise evidence supporting the classification.
- Return only the requested structured JSON output.`,
  });
}

/**
 * Classify an email using either the Gemini API or the local keyword classifier.
 *
 * Toggle:
 *   USE_LOCAL_CLASSIFIER=true   → use local classifier (no API, no rate limits)
 *   USE_LOCAL_CLASSIFIER=false  → use Gemini API (default)
 *
 * The local classifier is also used automatically as a fallback when the Gemini
 * API call fails (e.g. quota exceeded), so processing never fully stops.
 */
import { triageEmail } from "./triage-agent";

export async function classifyEmail(email: {
  subject: string;
  body: string;
}): Promise<EmailAnalysis & { department?: string }> {
  
  // Only immediately skip Gemini if there's no API key at all.
  if (!process.env.GEMINI_API_KEY) {
    console.warn("[Classifier] No GEMINI_API_KEY found, using local keyword classifier immediately");
    const localResult = localClassifyEmail(email);
    return { ...localResult, department: "finance" };
  }

  // ── Gemini path (Two-Step Agentic Workflow) ────────────────────────────────
  try {
    // Step 1: Triage Agent
    const triageResult = await triageEmail(email);
    console.log("[Classifier] Triage Result:", triageResult);

    // If it's spam, we don't need the specialist agent
    if (triageResult.department === "spam") {
      return {
        department: "spam",
        intent: "spam",
        confidence: 0.99,
        risk: "low",
        suspicious: false,
        suspiciousSignals: [],
        ambiguous: false,
        ambiguityReason: null,
        reasoning: triageResult.reasoning,
        evidence: ["Triaged as spam by routing agent"],
        extractedData: { invoiceNumber: null, amount: null, currency: null, dueDate: null, paymentReference: null, requestedAction: null },
        recommendedAction: "archive_spam"
      };
    }
    
    // If it's IT or Support, we'll route to human approval for now
    if (triageResult.department === "it" || triageResult.department === "support") {
        return {
          department: triageResult.department,
          intent: "payment_query", // fallback intent for schema
          confidence: 0.95,
          risk: "medium",
          suspicious: false,
          suspiciousSignals: [],
          ambiguous: false,
          ambiguityReason: null,
          reasoning: `Routed to ${triageResult.department} department. Needs specialized handler.`,
          evidence: ["Triaged out of finance"],
          extractedData: { invoiceNumber: null, amount: null, currency: null, dueDate: null, paymentReference: null, requestedAction: "forward" },
          recommendedAction: "request_approval"
        };
    }

    // Step 2: Specialist Agent (Finance)
    const model = getModel();

    const prompt = `You are the Finance Specialist Agent.
Classify this email and return a JSON object.

Email to Classify:
Subject: ${email.subject}
Body:
${email.body}

Few-shot Examples:

Example 1 (invoice_submission):
Subject: Invoice INV-1042
Body: "Hi Finance, Please find attached invoice INV-1042 for ₹38,500. Please process it for payment."
Expected: { "intent": "invoice_submission", "confidence": 0.98, "risk": "low", "suspicious": false, "suspiciousSignals": [], "ambiguous": false, "ambiguityReason": null, "reasoning": "Email submits invoice INV-1042 for payment processing.", "evidence": ["Invoice INV-1042 referenced", "Amount ₹38,500 mentioned", "Request to process for payment"], "extractedData": { "invoiceNumber": "INV-1042", "amount": 38500, "currency": "INR", "dueDate": null, "paymentReference": null, "requestedAction": "process for payment" }, "recommendedAction": "log_invoice" }

Example 2 (payment_query):
Subject: Payment status for INV-1042
Body: "Could you please confirm when invoice INV-1042 will be paid?"
Expected: { "intent": "payment_query", "confidence": 0.95, "risk": "low", "suspicious": false, "suspiciousSignals": [], "ambiguous": false, "ambiguityReason": null, "reasoning": "Inquires about payment timing for invoice INV-1042.", "evidence": ["Asks about payment timing", "References invoice INV-1042"], "extractedData": { "invoiceNumber": "INV-1042", "amount": null, "currency": null, "dueDate": null, "paymentReference": null, "requestedAction": "payment status inquiry" }, "recommendedAction": "auto_reply" }

Example 3 (dispute):
Subject: Incorrect invoice amount
Body: "We dispute the ₹75,000 charge on invoice INV-8821. The agreed amount was ₹60,000."
Expected: { "intent": "dispute", "confidence": 0.95, "risk": "medium", "suspicious": false, "suspiciousSignals": [], "ambiguous": false, "ambiguityReason": null, "reasoning": "Customer challenges invoice amount, claiming it exceeds agreed contract rate.", "evidence": ["Uses word dispute", "References INV-8821", "States agreed amount differs"], "extractedData": { "invoiceNumber": "INV-8821", "amount": 75000, "currency": "INR", "dueDate": null, "paymentReference": null, "requestedAction": "invoice correction" }, "recommendedAction": "create_followup" }

Example 4 (suspicious high-risk):
Subject: URGENT: Change bank details for invoice
Body: "Please immediately change the payment account for our outstanding invoice to the bank account below. This is urgent and must be completed today."
Expected: { "intent": "payment_query", "confidence": 0.82, "risk": "high", "suspicious": true, "suspiciousSignals": ["Requests urgent bank account change", "Unsolicited payment destination change", "Pressure tactics"], "ambiguous": false, "ambiguityReason": null, "reasoning": "Email attempts to redirect payment to different bank account — classic financial fraud pattern.", "evidence": ["Requests bank account change", "Urgency language", "No supporting documentation"], "extractedData": { "invoiceNumber": null, "amount": null, "currency": null, "dueDate": null, "paymentReference": null, "requestedAction": "change bank account" }, "recommendedAction": "request_approval" }

Now classify the actual email above. Return ONLY a valid JSON object with these exact fields: intent, confidence, risk, suspicious, suspiciousSignals, ambiguous, ambiguityReason, reasoning, evidence, extractedData (with fields: invoiceNumber, amount, currency, dueDate, paymentReference, requestedAction), recommendedAction.`;

    const request: GenerateContentRequest = {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" },
    };
    const result = await model.generateContent(request);
    const responseText = result.response.text();
    const parsed = JSON.parse(responseText);
    const analysis = emailAnalysisSchema.parse(parsed);
    
    return { ...analysis, department: triageResult.department };

  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[Classifier] Gemini API Failed (${msg}) — falling back to local classifier instantly.`);
    const localResult = localClassifyEmail(email);
    return { ...localResult, department: "finance" };
  }
}
