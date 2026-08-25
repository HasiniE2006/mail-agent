import { EmailAnalysis } from "../ai/schemas";

export function analyzeRisk(
  emailBody: string,
  emailSubject: string,
  analysis: EmailAnalysis
): EmailAnalysis {
  const escalatedSignals: string[] = [];
  let escalatedRisk = analysis.risk;
  let escalatedSuspicious = analysis.suspicious;

  const textToAnalyze = `${emailSubject}\n${emailBody}`.toLowerCase();

  const financialChangeKeywords = [
    "change bank",
    "change bank details",
    "payment account",
    "bank account",
    "payment destination",
    "new bank info",
    "routing number",
    "wire details",
    "new bank account",
    "update banking",
  ];

  const credentialsKeywords = [
    "credential",
    "password",
    "auth code",
    "login details",
    "verification code",
    "click here to login",
  ];

  // Hard override check: bank or account destination changes
  const hasFinancialChange = financialChangeKeywords.some((kw) =>
    textToAnalyze.includes(kw)
  );

  // Hard override check: credentials/auth codes
  const hasCredentialRequest = credentialsKeywords.some((kw) =>
    textToAnalyze.includes(kw)
  );

  if (hasFinancialChange) {
    escalatedRisk = "high";
    escalatedSuspicious = true;
    escalatedSignals.push("Urgent bank/payment account change requested (Deterministic Override)");
  }

  if (hasCredentialRequest) {
    escalatedRisk = "high";
    escalatedSuspicious = true;
    escalatedSignals.push("Sensitive credential access requested (Deterministic Override)");
  }

  // Combine and deduplicate signals
  const combinedSignals = Array.from(
    new Set([...analysis.suspiciousSignals, ...escalatedSignals])
  );

  return {
    ...analysis,
    risk: escalatedRisk === "high" || analysis.risk === "high" ? "high" : escalatedRisk === "medium" || analysis.risk === "medium" ? "medium" : "low",
    suspicious: escalatedSuspicious || analysis.suspicious,
    suspiciousSignals: combinedSignals,
  };
}
