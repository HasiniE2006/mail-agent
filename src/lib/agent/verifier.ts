import { ReplyDraft } from "../ai/schemas";

export interface VerificationResult {
  verified: boolean;
  message: string;
  verifiedCount: number;
  failedClaims: string[];
}

export function verifyFactualClaims(
  draft: ReplyDraft,
  dbRecords: {
    invoice?: any;
    payment?: any;
    dispute?: any;
  }
): VerificationResult {
  const failedClaims: string[] = [];
  const claims = draft.factualClaims;

  if (!claims || claims.length === 0) {
    return {
      verified: true,
      message: "No factual claims to verify",
      verifiedCount: 0,
      failedClaims: [],
    };
  }

  for (const claim of claims) {
    const claimLower = claim.toLowerCase();

    // ── 1. Invoice number check ──────────────────────────────────────────────
    const invoiceMatch = claim.match(/INV-\d+/i);
    if (invoiceMatch) {
      const invNum = invoiceMatch[0].toUpperCase();
      if (!dbRecords.invoice || dbRecords.invoice.number.toUpperCase() !== invNum) {
        failedClaims.push(`Invoice ${invNum} mentioned but not found or mismatch in database`);
        continue;
      }
    }

    // ── 2. Amount check ──────────────────────────────────────────────────────
    // Only check amount when the claim clearly refers to a monetary value.
    // Require a currency symbol/word OR "amount"/"total" adjacent to the number
    // to avoid false positives from invoice IDs, years, percentages, etc.
    const hasCurrencyContext =
      /[₹$€£]/.test(claim) ||
      /\b(inr|usd|eur|gbp|amount|total|charged|billed|payment of|sum of|value of)\b/i.test(claim);

    if (hasCurrencyContext) {
      // Extract the first standalone number that is not part of INV-XXXX
      // Strip invoice-style patterns before searching for amounts
      const claimWithoutInvoiceIds = claim.replace(/INV-\d+/gi, "");
      const amountMatches = claimWithoutInvoiceIds.match(/\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\b/);

      if (amountMatches) {
        const rawNum = amountMatches[0].replace(/,/g, "");
        const claimVal = parseFloat(rawNum);

        if (dbRecords.invoice) {
          // Convert Prisma Decimal → plain number before comparison
          const invoiceAmount = Number(dbRecords.invoice.amount);
          const paymentAmount = dbRecords.payment ? Number(dbRecords.payment.amount) : null;

          const matchesInvoice = Math.abs(claimVal - invoiceAmount) < 0.01;
          const matchesPayment = paymentAmount !== null && Math.abs(claimVal - paymentAmount) < 0.01;

          if (!matchesInvoice && !matchesPayment) {
            failedClaims.push(
              `Amount ${claimVal} mentioned does not match invoice amount (${invoiceAmount})${paymentAmount !== null ? ` or payment amount (${paymentAmount})` : ""}`
            );
            continue;
          }
        }
      }
    }

    // ── 3. Date check ────────────────────────────────────────────────────────
    if (
      claimLower.includes("date") ||
      claimLower.includes("paid on") ||
      claimLower.includes("scheduled")
    ) {
      let dateMatched = false;
      const targetDates: string[] = [];

      if (dbRecords.invoice?.paymentDate) {
        targetDates.push(new Date(dbRecords.invoice.paymentDate).toISOString().split("T")[0]);
      }
      if (dbRecords.payment?.paymentDate) {
        targetDates.push(new Date(dbRecords.payment.paymentDate).toISOString().split("T")[0]);
      }
      if (dbRecords.invoice?.dueDate) {
        targetDates.push(new Date(dbRecords.invoice.dueDate).toISOString().split("T")[0]);
      }

      for (const d of targetDates) {
        if (claimLower.includes(d)) {
          dateMatched = true;
          break;
        }
        const parsedDate = new Date(d);
        const monthName = parsedDate
          .toLocaleString("en-US", { month: "long" })
          .toLowerCase();
        const shortMonthName = parsedDate
          .toLocaleString("en-US", { month: "short" })
          .toLowerCase();
        const day = parsedDate.getDate().toString();
        const year = parsedDate.getFullYear().toString();

        if (
          claimLower.includes(year) &&
          (claimLower.includes(monthName) || claimLower.includes(shortMonthName)) &&
          claimLower.includes(day)
        ) {
          dateMatched = true;
          break;
        }
      }

      if (targetDates.length > 0 && !dateMatched) {
        failedClaims.push(
          `Stated date details in claim "${claim}" cannot be matched to database records`
        );
        continue;
      }
    }

    // ── 4. Status check ──────────────────────────────────────────────────────
    if (claimLower.includes("paid") && !claimLower.includes("unpaid")) {
      if (
        dbRecords.invoice?.status !== "paid" &&
        dbRecords.payment?.status !== "paid"
      ) {
        failedClaims.push(`Claimed invoice is paid, but database status is not paid`);
        continue;
      }
    }
    if (claimLower.includes("scheduled")) {
      if (
        dbRecords.invoice?.status !== "scheduled" &&
        dbRecords.payment?.status !== "scheduled"
      ) {
        failedClaims.push(`Claimed invoice is scheduled, but database status is not scheduled`);
        continue;
      }
    }
    if (claimLower.includes("dispute")) {
      if (dbRecords.invoice?.status !== "disputed") {
        failedClaims.push(`Claimed invoice is disputed, but database status is not disputed`);
        continue;
      }
    }
  }

  const verified = failedClaims.length === 0;
  const verifiedCount = claims.length - failedClaims.length;

  return {
    verified,
    message: verified
      ? `${verifiedCount}/${claims.length} claims verified successfully`
      : `${failedClaims.length} claim(s) failed verification: ${failedClaims.join("; ")}`,
    verifiedCount,
    failedClaims,
  };
}
