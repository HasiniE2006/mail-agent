"use client";

import React, { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  Check,
  CircleAlert,
  Clock,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from "lucide-react";
import { useDashboardData } from "@/src/lib/dashboard/hooks";
import { processEmail, resolveApproval } from "@/src/lib/dashboard/actions";
import type { Email } from "@/src/lib/dashboard/types";

export default function InboxContent() {
  const { emails, isLoading, loadData, updateEmailOptimistically } = useDashboardData();
  const searchParams = useSearchParams();
  const router = useRouter();

  const emailIdParam = searchParams.get("email");
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [emailAudit, setEmailAudit] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Sync selected email from URL param
  useEffect(() => {
    if (emailIdParam && emails.length > 0) {
      const found = emails.find((e) => e.id === emailIdParam);
      if (found) setSelectedEmail(found);
    } else if (!emailIdParam) {
      setSelectedEmail(null);
    }
  }, [emailIdParam, emails]);

  // Re-sync the selected email whenever data refreshes
  useEffect(() => {
    if (selectedEmail) {
      const updated = emails.find((e) => e.id === selectedEmail.id);
      if (updated) setSelectedEmail(updated);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emails]);

  // Fetch audit trail for open email
  useEffect(() => {
    if (selectedEmail) {
      fetch(`/api/emails/${selectedEmail.id}/audit`)
        .then((r) => r.json())
        .then(setEmailAudit)
        .catch(console.error);
    } else {
      setEmailAudit([]);
    }
  }, [selectedEmail]);

  const openEmail = (email: Email) => router.push(`/inbox?email=${email.id}`);
  const closeEmail = () => router.push("/inbox");

  const handleProcessSingle = async (emailId: string) => {
    try {
      setProcessingId(emailId);
      updateEmailOptimistically(emailId, (e) => ({ ...e, status: "processing" }));
      setStatusMessage("Starting AI analysis...");
      const msg = await processEmail(emailId);
      setStatusMessage(msg);
      await loadData();
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    } finally {
      setProcessingId(null);
    }
  };

  const handleResolveApproval = async (
    approvalId: string,
    resolution: "approved" | "rejected"
  ) => {
    try {
      if (selectedEmail) {
        updateEmailOptimistically(selectedEmail.id, (e) => ({
          ...e,
          approvals: e.approvals?.map(a => a.id === approvalId ? { ...a, status: resolution } : a) || []
        }));
      }

      setStatusMessage(
        `${resolution === "approved" ? "Approving & sending" : "Rejecting"} action...`
      );
      const msg = await resolveApproval(approvalId, resolution);
      setStatusMessage(msg);
      await loadData();
    } catch (err: any) {
      setStatusMessage(`Resolution error: ${err.message}`);
    }
  };

  const filteredEmails = emails.filter((email) => {
    const q = searchQuery.toLowerCase();
    return (
      email.sender.toLowerCase().includes(q) ||
      email.subject.toLowerCase().includes(q) ||
      email.body.toLowerCase().includes(q)
    );
  });

  // ── Detail view ────────────────────────────────────────────────────────────
  if (selectedEmail) {
    return (
      <div className="flex flex-col xl:flex-row gap-6 h-[calc(100vh-8rem)]">
        {/* Left Panel: Original Email */}
        <div className="flex-1 flex flex-col border border-zinc-200 rounded bg-white shadow-sm overflow-hidden">
          {/* Header */}
          <div className="p-6 border-b border-zinc-200 bg-white shrink-0">
            <button
              onClick={closeEmail}
              className="text-[10px] uppercase tracking-widest font-mono text-zinc-500 mb-4 hover:text-black transition-colors"
            >
              ← Back to inbox
            </button>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono text-zinc-400 bg-zinc-100 px-2 py-1 rounded">
                Message-ID: {selectedEmail.messageId}
              </span>
              <span className="text-xs font-mono text-zinc-400">
                {new Date(selectedEmail.receivedAt).toLocaleString()}
              </span>
            </div>
            <h3 className="text-xl font-light tracking-tight text-zinc-900">{selectedEmail.subject}</h3>
            
            <div className="mt-6 flex flex-col gap-2 text-xs border border-zinc-100 rounded p-3 bg-zinc-50/50">
              <div className="flex gap-4">
                <span className="font-mono text-zinc-400 w-12">From:</span>
                <span className="font-medium text-zinc-900">{selectedEmail.sender}</span>
              </div>
              <div className="flex gap-4">
                <span className="font-mono text-zinc-400 w-12">To:</span>
                <span className="text-zinc-600">{selectedEmail.recipient}</span>
              </div>
            </div>
          </div>

          {/* Email Body Area */}
          <div className="p-6 overflow-y-auto flex-1 bg-white">
            <div className="text-sm whitespace-pre-wrap leading-relaxed text-zinc-700 font-serif max-w-3xl">
              {selectedEmail.body}
            </div>

            {/* Outgoing Reply */}
            {selectedEmail.replies && selectedEmail.replies.length > 0 && (
              <div className="mt-12 border border-zinc-200 p-6 rounded bg-zinc-50 space-y-4 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-zinc-900"></div>
                <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                  <span className="text-xs font-bold uppercase font-mono flex items-center gap-2 text-zinc-900">
                    <Check size={14} />
                    Agent Reply Sent
                  </span>
                  <span className="text-xs font-mono text-zinc-400">
                    {new Date(selectedEmail.replies[0].sentAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="text-xs font-mono text-zinc-500">
                  Subject: <span className="text-zinc-900 font-medium">{selectedEmail.replies[0].subject}</span>
                </div>
                <div className="text-sm whitespace-pre-wrap leading-relaxed bg-white border border-zinc-200 rounded p-4 text-zinc-700">
                  {selectedEmail.replies[0].body}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: AI Context & Audit */}
        <div className="w-full xl:w-[480px] flex flex-col border border-zinc-200 rounded bg-zinc-50 shadow-sm overflow-hidden">
          
          {/* Status Message (if any) */}
          {statusMessage && (
            <div className="p-3 bg-zinc-900 text-white text-xs font-mono flex items-center justify-between shrink-0">
              <span>{statusMessage}</span>
              <button
                onClick={() => setStatusMessage(null)}
                className="text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {/* Scrollable Right Content */}
          <div className="p-6 overflow-y-auto flex-1 space-y-8">


          {/* AI Understanding */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 border-b border-zinc-200 pb-2">
              AI Understanding
            </h4>
            {selectedEmail.classification ? (
              <div className="space-y-4 text-xs">
                <div className="bg-zinc-100 p-3 rounded border border-zinc-200 mb-4">
                  <span className="text-zinc-500 block mb-2 text-[10px] uppercase font-bold tracking-widest">Multi-Agent Orchestration Flow</span>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-1 bg-white border border-zinc-300 rounded shadow-sm font-semibold">Triage Agent</span>
                    <span className="text-zinc-400">➔</span>
                    {selectedEmail.classification.department === "spam" ? (
                       <span className="px-2 py-1 bg-zinc-200 border border-zinc-300 rounded text-zinc-500">Terminated (Spam)</span>
                    ) : selectedEmail.classification.department === "finance" ? (
                       <span className="px-2 py-1 bg-white border border-zinc-900 text-zinc-900 rounded shadow-sm font-semibold">Finance Specialist Agent</span>
                    ) : (
                       <span className="px-2 py-1 bg-white border border-zinc-300 rounded shadow-sm text-zinc-500">{selectedEmail.classification.department} Routing (Unspecialized)</span>
                    )}
                  </div>
                </div>
                
                <div>
                  <span className="text-zinc-400 block mb-1">Routed Department</span>
                  <span className="font-mono uppercase bg-white border border-zinc-200 px-2 py-0.5 rounded font-bold">
                    {selectedEmail.classification.department || "unknown"}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block mb-1">Intent Category</span>
                  <span className="font-mono uppercase bg-white border border-zinc-200 px-2 py-0.5 rounded font-bold">
                    {selectedEmail.classification.intent}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block mb-1">Confidence Score</span>
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-full bg-zinc-200 rounded overflow-hidden">
                      <div
                        className="h-full bg-black"
                        style={{ width: `${selectedEmail.classification.confidence * 100}%` }}
                      />
                    </div>
                    <span className="font-mono font-bold">
                      {Math.round(selectedEmail.classification.confidence * 100)}%
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-zinc-400 block mb-1">Risk Level</span>
                  <span
                    className={`font-mono px-2 py-0.5 border rounded uppercase ${
                      selectedEmail.classification.risk === "high"
                        ? "border-black font-bold bg-white"
                        : "border-zinc-200 text-zinc-500"
                    }`}
                  >
                    {selectedEmail.classification.risk} Risk
                  </span>
                </div>
                {selectedEmail.classification.suspicious && (
                  <div className="p-3 border border-black bg-white space-y-2">
                    <div className="flex items-center gap-1 font-bold text-xs uppercase font-mono">
                      <ShieldAlert size={14} />
                      <span>Suspicious Activity Flagged</span>
                    </div>
                    <ul className="list-disc list-inside text-[11px] space-y-1 text-zinc-600">
                      {selectedEmail.classification.suspiciousSignals.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <span className="text-zinc-400 block mb-1">Reasoning</span>
                  <p className="leading-relaxed text-zinc-600">
                    {selectedEmail.classification.reasoning}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-400 block mb-1">Extracted Entities</span>
                  <div className="border border-zinc-200 rounded bg-white p-3 space-y-2">
                    {Object.entries(selectedEmail.classification.extractedData).map(([key, val]) => (
                      <div key={key} className="flex justify-between border-b border-zinc-100 pb-1 last:border-0">
                        <span className="text-zinc-400 font-mono capitalize">
                          {key.replace(/([A-Z])/g, " $1")}
                        </span>
                        <span className="font-mono font-semibold">{val ? String(val) : "-"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-zinc-400 text-xs italic">Email not yet processed by AI.</div>
            )}
          </div>

          {/* Approval Workflow */}
          {selectedEmail.approvals?.[0] && (
            <div
              className={`p-4 space-y-4 rounded border-2 ${
                selectedEmail.approvals[0].status === "pending"
                  ? "border-zinc-300 bg-zinc-50"
                  : selectedEmail.approvals[0].status === "approved"
                  ? "border-zinc-900 bg-white"
                  : "border-zinc-300 bg-white"
              }`}
            >
              <h4
                className={`text-xs font-bold uppercase tracking-wider font-mono flex items-center gap-1.5 ${
                  selectedEmail.approvals[0].status === "pending"
                    ? "text-zinc-900"
                    : selectedEmail.approvals[0].status === "approved"
                    ? "text-zinc-900"
                    : "text-zinc-500"
                }`}
              >
                {selectedEmail.approvals[0].status === "pending" && <ShieldAlert size={14} />}
                {selectedEmail.approvals[0].status === "approved" && <CheckCircle2 size={14} />}
                {selectedEmail.approvals[0].status === "rejected" && <XCircle size={14} />}
                {selectedEmail.approvals[0].status === "pending"
                  ? "Human Approval Required"
                  : selectedEmail.approvals[0].status === "approved"
                  ? "Approved — Reply Sent"
                  : "Rejected — No Reply Sent"}
              </h4>
              <p className="text-[11px] text-zinc-600 leading-normal">
                Reason:{" "}
                <span className="font-semibold text-black">
                  {selectedEmail.approvals[0].reason}
                </span>
              </p>
              {selectedEmail.approvals[0].proposedReply && (
                <div className="space-y-2">
                  <span className="text-[10px] text-zinc-500 uppercase tracking-wider block">
                    Proposed Reply:
                  </span>
                  <div className="border border-zinc-200 p-3 bg-white rounded text-[11px] font-mono whitespace-pre-wrap max-h-36 overflow-y-auto">
                    {selectedEmail.approvals[0].proposedReply.body}
                  </div>
                </div>
              )}
              {selectedEmail.approvals[0].status === "pending" && (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    onClick={() => handleResolveApproval(selectedEmail.approvals![0].id, "rejected")}
                    className="py-2 inline-flex items-center justify-center gap-1.5 border border-zinc-300 text-zinc-900 text-[11px] uppercase tracking-widest font-mono font-semibold rounded shadow-sm"
                  >
                    <XCircle size={12} />
                    Reject
                  </button>
                  <button
                    onClick={() => handleResolveApproval(selectedEmail.approvals![0].id, "approved")}
                    className="py-2 inline-flex items-center justify-center gap-1.5 bg-zinc-900 text-white text-[11px] uppercase tracking-widest font-mono font-semibold rounded shadow-sm"
                  >
                    <CheckCircle2 size={12} />
                    Approve
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Audit Timeline */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-4 border-b border-zinc-200 pb-2">
              Audit Timeline
            </h4>
            <div className="space-y-4 relative before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[1px] before:bg-zinc-200">
              {emailAudit.map((event, idx) => (
                <div key={idx} className="flex gap-4 relative text-xs">
                  <div className="w-4 h-4 bg-zinc-200 border border-zinc-300 rounded-full flex items-center justify-center shrink-0 z-10 font-mono text-[8px] font-bold">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-mono font-bold block">{event.eventType}</span>
                    <span className="text-zinc-400 font-mono text-[10px]">
                      {new Date(event.createdAt).toLocaleTimeString()}
                    </span>
                    {event.metadata && (
                      <p className="text-[11px] text-zinc-500 mt-1 leading-normal">
                        {event.metadata.message ||
                          event.metadata.reason ||
                          event.metadata.error ||
                          JSON.stringify(event.metadata)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {emailAudit.length === 0 && (
                <p className="text-[11px] text-zinc-400 italic pl-6">No audit events yet.</p>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  // ── List view ──────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      {statusMessage && (
        <div className="p-3 bg-zinc-50 border border-zinc-200 text-xs font-mono flex items-center justify-between">
          <span>{statusMessage}</span>
          <button onClick={() => setStatusMessage(null)} className="text-zinc-400">✕</button>
        </div>
      )}

      {/* Search */}
      <div className="flex items-center gap-3 border border-zinc-200 px-3 py-2 rounded">
        <Search size={16} className="text-zinc-400" />
        <input
          type="text"
          placeholder="Search sender, subject, content..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 bg-transparent border-none outline-none text-xs placeholder:text-zinc-400"
        />
      </div>

      {/* Table */}
      <div className="border border-zinc-200 rounded overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-zinc-50 border-b border-zinc-200 uppercase tracking-wider text-zinc-500 font-mono">
              <th className="p-4 font-semibold">Sender</th>
              <th className="p-4 font-semibold">Subject</th>
              <th className="p-4 font-semibold">Department</th>
              <th className="p-4 font-semibold">Intent</th>
              <th className="p-4 font-semibold">Confidence</th>
              <th className="p-4 font-semibold">Risk</th>
              <th className="p-4 font-semibold">Status</th>
              <th className="p-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="p-16 text-center">
                  <div className="flex flex-col items-center justify-center text-zinc-400 gap-3">
                    <RefreshCw className="animate-spin text-zinc-300" size={24} />
                    <span className="text-xs uppercase tracking-widest font-mono">Loading Inbox...</span>
                  </div>
                </td>
              </tr>
            ) : filteredEmails.map((email) => (
              <tr
                key={email.id}
                onClick={() => openEmail(email)}
                className="cursor-pointer"
              >
                <td className="p-4 font-medium max-w-[200px] truncate">{email.sender}</td>
                <td className="p-4 max-w-[300px] truncate">{email.subject}</td>
                <td className="p-4">
                  <span className="font-mono uppercase px-2 py-0.5 bg-zinc-100 border border-zinc-200 rounded">
                    {email.classification?.department || "-"}
                  </span>
                </td>
                <td className="p-4">
                  <span className="font-mono uppercase px-2 py-0.5 bg-zinc-100 border border-zinc-200 rounded">
                    {email.classification?.intent || "unclassified"}
                  </span>
                </td>
                <td className="p-4 font-mono">
                  {email.classification
                    ? `${Math.round(email.classification.confidence * 100)}%`
                    : "-"}
                </td>
                <td className="p-4 uppercase tracking-wider">
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 border rounded ${
                      email.classification?.risk === "high"
                        ? "border-red-200 text-red-700 bg-red-50 font-bold"
                        : "border-zinc-200 text-zinc-400"
                    }`}
                  >
                    {email.classification?.risk || "-"}
                  </span>
                </td>
                <td className="p-4">
                  <span className={`flex items-center gap-1.5 capitalize font-mono text-[11px] ${
                    email.status === "completed" ? "text-emerald-600" :
                    email.status === "needs_review" ? "text-amber-600" :
                    email.status === "failed" ? "text-red-600" :
                    "text-zinc-500"
                  }`}>
                    {email.status === "completed" && <Check size={14} />}
                    {email.status === "needs_review" && <CircleAlert size={14} />}
                    {email.status === "processing" && <Clock size={14} className="animate-spin" />}
                    {email.status === "failed" && <AlertTriangle size={14} />}
                    <span>{email.status.replace("_", " ")}</span>
                  </span>
                </td>
                <td className="p-4 text-right" onClick={(e) => e.stopPropagation()}>
                  {email.status === "unprocessed" && (
                    <button
                      onClick={() => handleProcessSingle(email.id)}
                      disabled={processingId === email.id}
                      className="px-3 py-1 bg-zinc-900 text-white rounded text-[11px] font-mono font-medium disabled:opacity-50 inline-flex items-center gap-1 uppercase"
                    >
                      {processingId === email.id && <RefreshCw size={10} className="animate-spin" />}
                      Process
                    </button>
                  )}
                  {email.status === "needs_review" &&
                    email.approvals?.[0]?.status === "pending" && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleResolveApproval(email.approvals![0].id, "rejected")}
                          title="Reject — no reply will be sent"
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 text-[10px] uppercase font-mono font-semibold rounded shadow-sm transition-colors"
                        >
                          <XCircle size={10} />
                          Reject
                        </button>
                        <button
                          onClick={() => handleResolveApproval(email.approvals![0].id, "approved")}
                          title="Approve — agent will auto-send the reply"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-[10px] uppercase font-mono font-semibold rounded shadow-sm transition-colors"
                        >
                          <CheckCircle2 size={10} />
                          Approve
                        </button>
                      </div>
                    )}
                  {email.status === "needs_review" &&
                    email.approvals?.[0]?.status !== "pending" && (
                      <span className="text-[10px] font-mono text-zinc-400 capitalize">
                        {email.approvals?.[0]?.status || "needs review"}
                      </span>
                    )}
                  {email.status === "completed" && (
                    <span className="text-zinc-400 font-mono text-[11px]">Processed</span>
                  )}
                </td>
              </tr>
            ))}
            {!isLoading && filteredEmails.length === 0 && (
              <tr>
                <td colSpan={8} className="p-8 text-center text-zinc-400">
                  No matching emails found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
