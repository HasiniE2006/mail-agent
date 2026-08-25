"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldAlert, CheckCircle2, XCircle, CircleAlert, RefreshCw } from "lucide-react";
import { useDashboardData } from "@/src/lib/dashboard/hooks";
import { resolveApproval, resetApproval } from "@/src/lib/dashboard/actions";

export default function ApprovalsPage() {
  const { emails, loadData, updateEmailOptimistically } = useDashboardData();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  const pendingEmails = emails.filter((e) => e.status === "needs_review");

  const handleResolve = async (
    emailId: string,
    approvalId: string,
    resolution: "approved" | "rejected"
  ) => {
    try {
      // Optimistic update
      updateEmailOptimistically(emailId, (e) => ({
        ...e,
        approvals: e.approvals?.map(a => a.id === approvalId ? { ...a, status: resolution } : a) || []
      }));

      setStatusMessage(
        `${resolution === "approved" ? "Approving & sending" : "Rejecting"} action...`
      );
      const msg = await resolveApproval(approvalId, resolution);
      setStatusMessage(msg);
      await loadData();
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    }
  };

  /**
   * The approval record is stuck (status = "rejected"/"approved" but email is
   * still needs_review). Reset it back to "pending" so buttons appear.
   */
  const handleReset = async (approvalId: string) => {
    try {
      setResettingId(approvalId);
      setStatusMessage("Resetting approval...");
      const msg = await resetApproval(approvalId);
      setStatusMessage(msg);
      await loadData();
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    } finally {
      setResettingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold tracking-tight uppercase">
          Pending Human Approvals
        </h3>
        <span className="text-xs font-mono text-zinc-400">
          {pendingEmails.length} email{pendingEmails.length !== 1 ? "s" : ""} awaiting review
        </span>
      </div>

      {statusMessage && (
        <div className="p-3 bg-white border border-zinc-200 text-xs font-mono flex items-center justify-between">
          <span>{statusMessage}</span>
          <button onClick={() => setStatusMessage(null)} className="text-zinc-400">✕</button>
        </div>
      )}

      {pendingEmails.length === 0 ? (
        <div className="border border-zinc-200 border-dashed p-16 text-center text-zinc-400 text-xs rounded">
          <ShieldAlert size={24} className="mx-auto mb-3 text-zinc-300" />
          <p className="font-medium">No emails awaiting approval.</p>
          <p className="mt-1 text-zinc-300">The agent handles everything autonomously when possible.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingEmails.map((email) => {
            const approval = email.approvals?.[0];
            const approvalStatus = approval?.status;

            /**
             * "stuck" = approval record was previously resolved (rejected/approved)
             * but the email is still needs_review — data inconsistency that needs fixing.
             */
            const isStuck =
              approval && approvalStatus !== "pending";

            /** truly pending = approval record says "pending" OR no approval record yet */
            const isPending = !approval || approvalStatus === "pending";

            return (
              <div
                key={email.id}
                className={`border rounded p-6 space-y-4 ${
                  isPending
                    ? "border-amber-200 bg-amber-50/30"
                    : approvalStatus === "approved"
                    ? "border-emerald-200 bg-emerald-50/30"
                    : "border-red-200 bg-red-50/30"
                }`}
              >
                {/* Email header */}
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      {isPending && <CircleAlert size={14} className="text-amber-600 shrink-0" />}
                      {approvalStatus === "approved" && <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
                      {isStuck && <RefreshCw size={14} className="text-zinc-500 shrink-0" />}
                      <span
                        className={`text-[10px] font-mono font-bold uppercase ${
                          isPending ? "text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded" :
                          approvalStatus === "approved" ? "text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded" :
                          "text-zinc-500"
                        }`}
                      >
                        {isPending ? "Awaiting Your Decision" :
                         approvalStatus === "approved" ? "Approved — Reply Sent" :
                         "Previously resolved — click Reset to re-review"}
                      </span>
                    </div>
                    <h4 className="font-semibold text-sm truncate">{email.subject}</h4>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      From: <span className="font-medium text-black">{email.sender}</span>
                      <span className="mx-2 text-zinc-300">·</span>
                      {new Date(email.receivedAt).toLocaleString()}
                    </p>
                  </div>
                  <Link
                    href={`/inbox?email=${email.id}`}
                    className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono shrink-0"
                  >
                    View email →
                  </Link>
                </div>

                {/* Details card */}
                <div className="bg-white border border-zinc-200 rounded p-4 space-y-4">
                  {approval?.reason && (
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-zinc-400 block mb-1">
                        Reason for Review
                      </span>
                      <p className="text-xs text-zinc-700 leading-relaxed">{approval.reason}</p>
                    </div>
                  )}

                  {approval?.proposedReply && (
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-zinc-400 block mb-1">
                        Proposed Reply {isPending ? "(will be sent on Approve)" : ""}
                      </span>
                      <div className="border border-zinc-100 bg-zinc-50 rounded p-3 text-[11px] font-mono whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed">
                        {approval.proposedReply.body}
                      </div>
                    </div>
                  )}

                  {/* ── APPROVE / REJECT buttons (normal pending state) ── */}
                  {isPending && approval && (
                    <div className="flex gap-3 pt-1">
                      <button
                        onClick={() => handleResolve(email.id, approval.id, "rejected")}
                        className="flex-1 py-3 inline-flex items-center justify-center gap-2 border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 text-xs font-semibold font-mono uppercase tracking-widest rounded shadow-sm transition-colors"
                      >
                        <XCircle size={14} />
                        Reject — No Reply
                      </button>
                      <button
                        onClick={() => handleResolve(email.id, approval.id, "approved")}
                        className="flex-1 py-3 inline-flex items-center justify-center gap-2 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold font-mono uppercase tracking-widest rounded shadow-sm transition-colors"
                      >
                        <CheckCircle2 size={14} />
                        Approve &amp; Send
                      </button>
                    </div>
                  )}

                  {/* ── No approval record yet ── */}
                  {!approval && (
                    <p className="text-[11px] text-amber-700 italic">
                      Approval details loading…{" "}
                      <Link href={`/inbox?email=${email.id}`} className="underline font-semibold">
                        Open email to review manually
                      </Link>
                    </p>
                  )}

                  {/* ── STUCK: approval was resolved but email is still needs_review ── */}
                  {isStuck && (
                    <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50 space-y-3">
                      <p className="text-xs text-zinc-600">
                        This approval was previously marked as{" "}
                        <span className="font-semibold font-mono">{approvalStatus}</span> but
                        the email is still pending. Reset it to re-enable approve/reject.
                      </p>
                      <button
                        onClick={() => handleReset(approval!.id)}
                        disabled={resettingId === approval!.id}
                        className="w-full py-3 inline-flex items-center justify-center gap-2 bg-zinc-900 text-white text-xs font-semibold font-mono uppercase tracking-widest rounded shadow-sm disabled:opacity-60"
                      >
                        {resettingId === approval!.id ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <RefreshCw size={14} />
                        )}
                        Reset &amp; Re-review
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
