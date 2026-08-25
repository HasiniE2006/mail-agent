"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Mail, ChevronRight } from "lucide-react";
import { useDashboardData } from "@/src/lib/dashboard/hooks";
import { AnalyticsChart } from "@/src/components/AnalyticsChart";

export default function OverviewPage() {
  const { emails, stats } = useDashboardData();

  return (
    <div className="space-y-8">
      <AnalyticsChart stats={stats} />

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Processed", value: stats.processed, color: "text-black" },
          { label: "Auto-Handled", value: stats.autoHandled, color: "text-emerald-600" },
          { label: "Needs Approval", value: stats.needsApproval, color: "text-amber-600" },
          { label: "High Risk", value: stats.highRisk, color: "text-red-600" },
          { label: "Failed", value: stats.failed, color: "text-red-600" },
        ].map(({ label, value, color }) => (
          <div key={label} className="border border-zinc-200 p-6 rounded bg-zinc-50 flex flex-col">
            <span className="text-xs text-zinc-400 uppercase tracking-wider block mb-2">
              {label}
            </span>
            <span className={`text-3xl font-mono font-medium ${color}`}>{value}</span>
          </div>
        ))}
      </div>

      {/* Recent Operations Feed */}
      <div className="border border-zinc-200 rounded">
        <div className="p-6 border-b border-zinc-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold tracking-tight uppercase">
            Recent Operations Feed
          </h3>
          <Link
            href="/inbox"
            className="text-xs font-medium text-zinc-400 hover:text-black flex items-center gap-1"
          >
            <span>View Inbox</span>
            <ArrowRight size={12} />
          </Link>
        </div>
        <div className="divide-y divide-zinc-200 max-h-96 overflow-y-auto">
          {emails.slice(0, 5).map((email) => (
            <Link
              key={email.id}
              href={`/inbox?email=${email.id}`}
              className="p-4 hover:bg-zinc-50 cursor-pointer transition-colors flex items-center justify-between text-xs"
            >
              <div className="flex items-center gap-4">
                <Mail size={16} className="text-zinc-400" />
                <div>
                  <span className="font-semibold block">{email.sender}</span>
                  <span className="text-zinc-400">{email.subject}</span>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono uppercase px-2 py-0.5 border border-zinc-200 rounded bg-zinc-100 text-zinc-600">
                  {email.classification?.intent || "unclassified"}
                </span>
                <span className="text-zinc-400 font-mono">
                  {new Date(email.receivedAt).toLocaleTimeString()}
                </span>
                <ChevronRight size={14} className="text-zinc-300" />
              </div>
            </Link>
          ))}
          {emails.length === 0 && (
            <div className="p-8 text-center text-zinc-400 text-xs">
              No emails processed yet. Click &ldquo;Process Inbox&rdquo; to seed pipeline.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
