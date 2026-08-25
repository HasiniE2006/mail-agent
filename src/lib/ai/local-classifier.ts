/**
 * Local Keyword Classifier
 * ========================
 * A deterministic, zero-API-call email classifier that mirrors the intent,
 * risk, and entity-extraction logic that the Gemini prompt defines.
 *
 * Enable with:  USE_LOCAL_CLASSIFIER=true  in .env
 *
 * Design principles
 * -----------------
 * 1. Every decision is scored — signals accumulate, the intent with the
 *    highest weighted score wins.
 * 2. Hard-override rules (bank-change fraud, credential theft) run first
 *    and immediately set high risk + suspicious, regardless of intent score.
 * 3. Ambiguity is detected when the runner-up score is within 20 % of the
 *    winner, or when the top score is below a minimum threshold.
 * 4. Confidence is derived from signal density and score margin.
 * 5. Entity extraction uses strict regexes with multiple currency/format
 *    variants (INR, ₹, USD, $, EUR, €).
 */

import type { EmailAnalysis } from "./schemas";

// ─── Types ────────────────────────────────────────────────────────────────────

type Intent = EmailAnalysis["intent"];
type Risk   = EmailAnalysis["risk"];

interface SignalHit {
  signal: string;
  weight: number;
}

interface IntentScore {
  intent: Intent;
  score: number;
  hits: SignalHit[];
}

// ─── Signal Definitions ───────────────────────────────────────────────────────

/**
 * Each rule is a list of patterns and a weight.
 * Patterns are matched against the full lowercased "subject\nbody" string.
 * A single rule fires if ANY of its patterns match.
 */
interface Rule {
  patterns: RegExp[];
  weight: number;
  signal: string; // human-readable label used in evidence / reasoning
}

const INVOICE_SUBMISSION_RULES: Rule[] = [
  {
    signal: "Explicit invoice submission phrase",
    weight: 4,
    patterns: [
      /please\s+(find|see)\s+(attached|enclosed|below)\s+invoice/i,
      /attach(ed|ing)\s+(is\s+)?invoice/i,
      /submitt?ing\s+(this\s+)?invoice/i,
      /herewith\s+invoice/i,
      /invoice\s+for\s+your\s+(records|payment|processing)/i,
      /sending\s+(you\s+)?(the\s+)?invoice/i,
      /please\s+process\s+(this\s+)?invoice/i,
    ],
  },
  {
    signal: "Invoice reference number present",
    weight: 3,
    patterns: [/\bINV-\d+\b/i, /\binvoice\s+#?\s*\d{3,}/i, /\binv\s*#\s*\d{3,}/i],
  },
  {
    signal: "Request for payment processing",
    weight: 3,
    patterns: [
      /process\s+(it\s+)?for\s+payment/i,
      /kindly\s+process/i,
      /request\s+(you\s+to\s+)?process/i,
      /please\s+arrange\s+payment/i,
      /initiate\s+payment/i,
      /settle\s+(this\s+)?invoice/i,
      /payment\s+due/i,
    ],
  },
  {
    signal: "Invoice amount mentioned",
    weight: 2,
    patterns: [
      /[₹$€£]\s*[\d,]+/,
      /\b[\d,]+\s*(INR|USD|EUR|GBP|inr|usd|eur|gbp)\b/,
      /amount\s+(of|is|:)\s*[\d,]+/i,
      /total\s+(amount\s*)?(of\s*)?[\d,]+/i,
      /billed\s+for\s+[\d,]+/i,
    ],
  },
  {
    signal: "Due date or payment terms mentioned",
    weight: 2,
    patterns: [
      /due\s+(date|by|on)\s*:?\s*\d/i,
      /payment\s+terms?\s*:?\s*(net\s*)?\d+/i,
      /net\s+\d+\s+days?/i,
      /payable\s+(by|within)/i,
    ],
  },
  {
    signal: "Invoice-related vocabulary",
    weight: 1,
    patterns: [
      /\binvoice\b/i,
      /\bbilling\b/i,
      /\bpayable\b/i,
      /\bremittance\b/i,
      /\bstatement\b/i,
    ],
  },
];

const PAYMENT_QUERY_RULES: Rule[] = [
  {
    signal: "Explicit payment status inquiry",
    weight: 4,
    patterns: [
      /when\s+will\s+(the\s+)?payment\s+be/i,
      /payment\s+status/i,
      /status\s+of\s+(the\s+)?payment/i,
      /confirm\s+(the\s+)?payment/i,
      /has\s+(the\s+)?payment\s+(been\s+)?(processed|made|sent|cleared)/i,
      /please\s+confirm\s+(payment|remittance)/i,
      /update\s+(on\s+)?payment/i,
      /eta\s+(for\s+)?payment/i,
    ],
  },
  {
    signal: "Inquiry about invoice payment timing",
    weight: 3,
    patterns: [
      /when\s+(can\s+we|will\s+you|do\s+you)\s+(expect|process|pay|settle)/i,
      /expected\s+payment\s+date/i,
      /payment\s+timeline/i,
      /when\s+(is|was)\s+the\s+invoice\s+(due|paid)/i,
      /follow\s*-?\s*up\s+on\s+(payment|invoice)/i,
    ],
  },
  {
    signal: "Remittance advice request",
    weight: 3,
    patterns: [
      /remittance\s+advice/i,
      /proof\s+of\s+payment/i,
      /payment\s+receipt/i,
      /transaction\s+(reference|id|number)/i,
      /transfer\s+(reference|confirmation)/i,
    ],
  },
  {
    signal: "Payment account or balance inquiry",
    weight: 2,
    patterns: [
      /outstanding\s+(balance|amount|invoice)/i,
      /overdue\s+(payment|invoice|amount)/i,
      /past\s+due/i,
      /unpaid\s+(invoice|balance)/i,
    ],
  },
  {
    signal: "General payment vocabulary",
    weight: 1,
    patterns: [/\bpayment\b/i, /\bremittance\b/i, /\bsettlement\b/i],
  },
];

const DISPUTE_RULES: Rule[] = [
  {
    signal: "Explicit dispute or challenge language",
    weight: 5,
    patterns: [
      /\bwe\s+dispute\b/i,
      /\bi\s+dispute\b/i,
      /\bdisputing\b/i,
      /\bchallenge\s+(this|the)\s+(invoice|charge|amount)\b/i,
      /\bcontesting?\b/i,
      /\bformal\s+dispute\b/i,
    ],
  },
  {
    signal: "Invoice amount discrepancy claim",
    weight: 4,
    patterns: [
      /incorrect\s+(invoice|amount|charge)/i,
      /wrong\s+amount/i,
      /amount\s+(is\s+)?incorrect/i,
      /overcharg(ed|ing)/i,
      /excess(ive)?\s+(charge|amount|billing)/i,
      /charged\s+too\s+much/i,
      /amount\s+does\s+not\s+match/i,
      /differs?\s+from\s+(the\s+)?(agreed|contract(ed)?|quoted)/i,
      /discrepancy/i,
    ],
  },
  {
    signal: "Request for correction or refund",
    weight: 4,
    patterns: [
      /please\s+(correct|revise|amend|adjust)\s+(the\s+)?(invoice|billing)/i,
      /request(ing)?\s+(a\s+)?(refund|credit\s+note)/i,
      /issue\s+(a\s+)?credit\s+note/i,
      /revis(e|ed)\s+(billing|invoice)/i,
      /corrected\s+invoice/i,
      /revise\s+the\s+(billing\s+)?document/i,
    ],
  },
  {
    signal: "Agreed vs actual amount mismatch",
    weight: 3,
    patterns: [
      /agreed\s+(amount|price|rate)/i,
      /contract(ed)?\s+(amount|price|rate)/i,
      /quoted\s+(amount|price)/i,
      /should\s+(be|have\s+been)\s+[₹$€£]?\d/i,
      /original\s+(quote|estimate)/i,
    ],
  },
  {
    signal: "Dispute-related vocabulary",
    weight: 1,
    patterns: [/\bdispute\b/i, /\bincorrect\b/i, /\berror\b/i, /\brefund\b/i],
  },
];

const SPAM_RULES: Rule[] = [
  {
    signal: "Prize or reward bait",
    weight: 5,
    patterns: [
      /congratulations?[\s!]+you\s+(have\s+)?(won|been\s+selected)/i,
      /claim\s+your\s+(prize|reward|gift|winnings?)/i,
      /you\s+(are|have\s+been)\s+(selected|chosen|winner)/i,
      /lucky\s+(winner|draw)/i,
    ],
  },
  {
    signal: "Phishing / urgent action bait",
    weight: 5,
    patterns: [
      /click\s+here\s+(immediately|now|to\s+claim)/i,
      /verify\s+your\s+account\s+immediately/i,
      /your\s+account\s+(has\s+been\s+suspended|will\s+be\s+closed)/i,
      /act\s+now\s+or\s+lose/i,
      /limited\s+time\s+offer/i,
      /this\s+offer\s+expires/i,
    ],
  },
  {
    signal: "Unsolicited commercial offer",
    weight: 4,
    patterns: [
      /unsubscribe\s+from/i,
      /opt\s+out\s+from\s+future/i,
      /marketing\s+email/i,
      /promotional\s+email/i,
      /you\s+(are\s+)?receiving\s+this\s+(email\s+)?because/i,
      /\bno-reply\b/i,
    ],
  },
  {
    signal: "Investment or financial scam pattern",
    weight: 4,
    patterns: [
      /guaranteed\s+(returns?|profit|income)/i,
      /risk\s*-?\s*free\s+investment/i,
      /double\s+your\s+money/i,
      /passive\s+income/i,
      /crypto\s+(investment|opportunity)/i,
    ],
  },
  {
    signal: "Typical spam vocabulary",
    weight: 2,
    patterns: [
      /\bspam\b/i,
      /click\s+here/i,
      /\bviagra\b/i,
      /\blottery\b/i,
      /\bprize\b/i,
      /\bfree\s+gift\b/i,
      /\b(earn|make)\s+(money|cash)\s+(fast|quick|now|online)/i,
    ],
  },
];

// ─── Hard-override suspicious rules (run before intent scoring) ───────────────

interface SuspiciousRule {
  patterns: RegExp[];
  signal: string;
  riskLevel: Risk;
}

const SUSPICIOUS_OVERRIDES: SuspiciousRule[] = [
  {
    signal: "Unsolicited bank / payment destination change",
    riskLevel: "high",
    patterns: [
      /change\s+(our\s+)?(bank|payment|account)\s+details?/i,
      /new\s+bank\s+(account|details?|information)/i,
      /update\s+(our\s+)?bank(ing)?\s+(details?|information|account)/i,
      /transfer\s+to\s+(a\s+)?new\s+account/i,
      /payment\s+(to\s+be\s+)?redirected/i,
      /new\s+payment\s+destination/i,
      /routing\s+number/i,
      /wire\s+(transfer\s+)?details?/i,
      /sort\s+code\s+and\s+account\s+number/i,
      /beneficiary\s+(account|details?)/i,
    ],
  },
  {
    signal: "Credential or authentication data request",
    riskLevel: "high",
    patterns: [
      /\bpassword\b/i,
      /\bcredentials?\b/i,
      /\bauth(entication)?\s+(code|token|key)\b/i,
      /\bverification\s+code\b/i,
      /\bone\s*-?\s*time\s+(password|code|pin)\b/i,
      /\botp\b/i,
      /click\s+here\s+to\s+(login|verify|authenticate)/i,
      /\bssh\s+key\b/i,
      /\bapi\s+key\b/i,
    ],
  },
  {
    signal: "Impersonation or social-engineering language",
    riskLevel: "medium",
    patterns: [
      /this\s+is\s+urgent(ly)?(\s+required)?/i,
      /must\s+be\s+completed\s+today/i,
      /do\s+not\s+ignore\s+this/i,
      /failure\s+to\s+comply/i,
      /legal\s+action\s+will\s+be\s+taken/i,
      /ceo\s+(has\s+)?requested/i,
      /management\s+(has\s+)?instructed/i,
    ],
  },
];

// ─── Entity Extraction ────────────────────────────────────────────────────────

function extractInvoiceNumber(text: string): string | null {
  const patterns = [
    /\bINV[-\s]?\d{3,}\b/i,
    /\binvoice\s+#?\s*(\d{3,})\b/i,
    /\binv\s*#\s*(\d{3,})\b/i,
    /\b(INV\d{3,})\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return (m[1] ?? m[0]).toUpperCase().replace(/\s/g, "-");
  }
  return null;
}

function extractAmount(text: string): { amount: number; currency: string } | null {
  // Order matters — try the most specific formats first
  const patterns: Array<[RegExp, string]> = [
    [/₹\s*([\d,]+(?:\.\d{1,2})?)/g,                          "INR"],
    [/\bINR\s*([\d,]+(?:\.\d{1,2})?)/gi,                     "INR"],
    [/([\d,]+(?:\.\d{1,2})?)\s*\bINR\b/gi,                   "INR"],
    [/\$\s*([\d,]+(?:\.\d{1,2})?)/g,                         "USD"],
    [/\bUSD\s*([\d,]+(?:\.\d{1,2})?)/gi,                     "USD"],
    [/€\s*([\d,]+(?:\.\d{1,2})?)/g,                          "EUR"],
    [/\bEUR\s*([\d,]+(?:\.\d{1,2})?)/gi,                     "EUR"],
    [/£\s*([\d,]+(?:\.\d{1,2})?)/g,                          "GBP"],
    [/\bGBP\s*([\d,]+(?:\.\d{1,2})?)/gi,                     "GBP"],
    // Plain number preceded by "amount", "total", "for", "of" — no currency symbol
    [/(?:amount|total|for|of)\s+(?:rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)/gi, "INR"],
  ];

  let bestAmount = 0;
  let bestCurrency = "INR";

  for (const [pattern, currency] of patterns) {
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      const raw = m[1].replace(/,/g, "");
      const val = parseFloat(raw);
      if (!isNaN(val) && val > bestAmount) {
        bestAmount = val;
        bestCurrency = currency;
      }
    }
  }

  return bestAmount > 0 ? { amount: bestAmount, currency: bestCurrency } : null;
}

function extractDueDate(text: string): string | null {
  const patterns = [
    // ISO  2024-08-30
    /\b(\d{4}-\d{2}-\d{2})\b/,
    // DD/MM/YYYY or DD-MM-YYYY
    /\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/,
    // "25 August 2024" / "August 25, 2024"
    /\b(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i,
    /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4})\b/i,
    // Relative: "30 days", "net 30"
    /\bnet\s+(\d+)\b/i,
    /\bdue\s+in\s+(\d+)\s+days?\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return null;
}

function extractPaymentReference(text: string): string | null {
  const patterns = [
    /\bref(?:erence)?\s*#?\s*([A-Z0-9\-]{5,})\b/i,
    /\btransaction\s+(?:id|ref|number)\s*:?\s*([A-Z0-9\-]{5,})\b/i,
    /\buttr?\b\s*:?\s*([A-Z0-9]{6,})\b/i,
    /\bneft\s+ref\b\s*:?\s*([A-Z0-9]{6,})\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return null;
}

// ─── Scoring engine ───────────────────────────────────────────────────────────

function scoreIntent(text: string, rules: Rule[]): { score: number; hits: SignalHit[] } {
  let score = 0;
  const hits: SignalHit[] = [];
  for (const rule of rules) {
    if (rule.patterns.some((p) => p.test(text))) {
      score += rule.weight;
      hits.push({ signal: rule.signal, weight: rule.weight });
    }
  }
  return { score, hits };
}

function deriveConfidence(winnerScore: number, runnerScore: number, hitCount: number): number {
  // Base confidence from winner score
  const base = Math.min(0.98, 0.55 + winnerScore * 0.04);
  // Margin bonus: larger gap from runner-up = more confident
  const margin = winnerScore > 0 ? (winnerScore - runnerScore) / winnerScore : 0;
  const marginBonus = margin * 0.15;
  // Hit density bonus
  const hitBonus = Math.min(0.05, hitCount * 0.01);
  return Math.min(0.98, Math.round((base + marginBonus + hitBonus) * 100) / 100);
}

// ─── Main classifier ──────────────────────────────────────────────────────────

export function localClassifyEmail(email: { subject: string; body: string }): EmailAnalysis {
  const combined = `${email.subject}\n${email.body}`;
  const lower = combined.toLowerCase();

  // ── Step 1: Hard-override suspicious checks ──────────────────────────────
  const suspiciousSignals: string[] = [];
  let forcedRisk: Risk = "low";
  let isSuspicious = false;

  for (const override of SUSPICIOUS_OVERRIDES) {
    if (override.patterns.some((p) => p.test(combined))) {
      suspiciousSignals.push(override.signal);
      isSuspicious = true;
      if (override.riskLevel === "high") forcedRisk = "high";
      else if (override.riskLevel === "medium" && forcedRisk !== "high") forcedRisk = "medium";
    }
  }

  // ── Step 2: Score all intents ────────────────────────────────────────────
  const scores: IntentScore[] = [
    { intent: "invoice_submission" as Intent, ...scoreIntent(combined, INVOICE_SUBMISSION_RULES) },
    { intent: "payment_query"      as Intent, ...scoreIntent(combined, PAYMENT_QUERY_RULES) },
    { intent: "dispute"            as Intent, ...scoreIntent(combined, DISPUTE_RULES) },
    { intent: "spam"               as Intent, ...scoreIntent(combined, SPAM_RULES) },
  ].sort((a, b) => b.score - a.score);

  const winner     = scores[0];
  const runnerUp   = scores[1];
  const MINIMUM_SCORE = 3; // below this we're not confident about any intent

  // ── Step 3: Ambiguity detection ──────────────────────────────────────────
  let ambiguous = false;
  let ambiguityReason: string | null = null;

  if (winner.score < MINIMUM_SCORE) {
    ambiguous = true;
    ambiguityReason = "Insufficient signals to confidently classify this email";
  } else if (
    runnerUp.score > 0 &&
    (winner.score - runnerUp.score) / winner.score < 0.20
  ) {
    ambiguous = true;
    ambiguityReason = `Both ${winner.intent} (${winner.score}) and ${runnerUp.intent} (${runnerUp.score}) are plausible`;
  }

  // ── Step 4: Risk assessment (base from winner intent) ────────────────────
  let risk: Risk = forcedRisk;
  if (!isSuspicious) {
    if (winner.intent === "dispute") risk = "medium";
    else if (winner.intent === "spam") risk = "low";
    else risk = "low";
  }

  // ── Step 5: Recommended action ───────────────────────────────────────────
  let recommendedAction: EmailAnalysis["recommendedAction"] = "request_approval";
  if (!isSuspicious && !ambiguous && winner.score >= MINIMUM_SCORE) {
    if (winner.intent === "invoice_submission") recommendedAction = "log_invoice";
    else if (winner.intent === "payment_query")  recommendedAction = "auto_reply";
    else if (winner.intent === "dispute")        recommendedAction = "create_followup";
    else if (winner.intent === "spam")           recommendedAction = "archive_spam";
  }

  // ── Step 6: Entity extraction ─────────────────────────────────────────────
  const invoiceNumber    = extractInvoiceNumber(combined);
  const amountData       = extractAmount(combined);
  const dueDate          = extractDueDate(combined);
  const paymentReference = extractPaymentReference(combined);

  // Derive requestedAction from dominant intent signals
  const requestedActionMap: Record<Intent, string> = {
    invoice_submission: "process for payment",
    payment_query:      "payment status inquiry",
    dispute:            "invoice correction",
    spam:               "none",
  };
  const requestedAction = winner.score >= MINIMUM_SCORE
    ? requestedActionMap[winner.intent]
    : null;

  // ── Step 7: Build evidence list ───────────────────────────────────────────
  const evidence: string[] = winner.hits
    .sort((a, b) => b.weight - a.weight)
    .map((h) => h.signal);

  if (invoiceNumber) evidence.push(`Invoice reference extracted: ${invoiceNumber}`);
  if (amountData)    evidence.push(`Amount extracted: ${amountData.currency} ${amountData.amount.toLocaleString()}`);
  if (isSuspicious)  evidence.push(...suspiciousSignals.map((s) => `⚠ ${s}`));

  // ── Step 8: Confidence ────────────────────────────────────────────────────
  const confidence =
    winner.score < MINIMUM_SCORE
      ? 0.45 // below threshold — signal too weak
      : isSuspicious
      ? 0.88 // high-risk override — very confident it's suspicious
      : deriveConfidence(winner.score, runnerUp.score, winner.hits.length);

  // ── Step 9: Reasoning ─────────────────────────────────────────────────────
  const reasoningParts: string[] = [];
  if (winner.score >= MINIMUM_SCORE) {
    reasoningParts.push(
      `Classified as ${winner.intent.replace("_", " ")} based on ${winner.hits.length} signal(s) (score: ${winner.score}).`
    );
  } else {
    reasoningParts.push("No dominant intent detected; insufficient signals.");
  }
  if (isSuspicious) {
    reasoningParts.push(`Flagged suspicious: ${suspiciousSignals.join("; ")}.`);
  }
  if (ambiguous && ambiguityReason) {
    reasoningParts.push(`Ambiguity: ${ambiguityReason}.`);
  }
  if (invoiceNumber) reasoningParts.push(`Invoice ${invoiceNumber} referenced.`);
  if (amountData)    reasoningParts.push(`Amount ${amountData.currency} ${amountData.amount.toLocaleString()} extracted.`);

  const reasoning = reasoningParts.join(" ");

  return {
    intent: winner.score >= MINIMUM_SCORE ? winner.intent : "spam", // safest fallback for unclassified
    confidence,
    risk,
    suspicious: isSuspicious,
    suspiciousSignals,
    ambiguous,
    ambiguityReason,
    reasoning,
    evidence,
    extractedData: {
      invoiceNumber,
      amount:           amountData?.amount ?? null,
      currency:         amountData?.currency ?? null,
      dueDate,
      paymentReference,
      requestedAction,
    },
    recommendedAction,
  };
}
