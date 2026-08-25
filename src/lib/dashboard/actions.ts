/**
 * Shared async action helpers used by dashboard route pages.
 * Each function returns a status message string on success/failure.
 */

export async function processEmail(emailId: string): Promise<string> {
  const res = await fetch("/api/agent/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ emailId, force: true }),
  });
  if (!res.ok) {
    let errMessage = "Failed to process email";
    try {
      const err = await res.json();
      if (err.error) errMessage = err.error;
    } catch {
      errMessage = `Server error (${res.status})`;
    }
    throw new Error(errMessage);
  }
  return "Email processing complete.";
}

export async function processAllEmails(
  unprocessedCount: number
): Promise<{ message: string; processedCount: number }> {
  if (unprocessedCount === 0) {
    throw new Error("No unprocessed emails found.");
  }
  const res = await fetch("/api/agent/process-all", { method: "POST" });
  if (!res.ok) {
    let errMessage = "Failed bulk processing";
    try {
      const err = await res.json();
      if (err.error) errMessage = err.error;
    } catch {
      errMessage = `Server error (${res.status})`;
    }
    throw new Error(errMessage);
  }
  const result = await res.json();
  return {
    message: `Successfully processed ${result.processedCount} email(s).`,
    processedCount: result.processedCount ?? unprocessedCount,
  };
}

export async function resolveApproval(
  approvalId: string,
  resolution: "approved" | "rejected"
): Promise<string> {
  const endpoint = resolution === "approved" ? "approve" : "reject";
  const res = await fetch(`/api/approvals/${approvalId}/${endpoint}`, {
    method: "POST",
  });
  if (!res.ok) {
    let errMessage = "Failed resolving approval";
    try {
      const err = await res.json();
      if (err.error) errMessage = err.error;
    } catch {
      errMessage = `Server error (${res.status})`;
    }
    throw new Error(errMessage);
  }
  return `Action resolved: ${resolution}`;
}

export async function resetApproval(approvalId: string): Promise<string> {
  const res = await fetch(`/api/approvals/${approvalId}/reset`, {
    method: "POST",
  });
  if (!res.ok) {
    let errMessage = "Failed resetting approval";
    try {
      const err = await res.json();
      if (err.error) errMessage = err.error;
    } catch {
      errMessage = `Server error (${res.status})`;
    }
    throw new Error(errMessage);
  }
  return "Approval reset — you can now approve or reject.";
}

