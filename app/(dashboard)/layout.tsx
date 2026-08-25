"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Mail,
  ShieldAlert,
  ClipboardList,
  RefreshCw,
  Play,
} from "lucide-react";
import { useDashboardData } from "@/src/lib/dashboard/hooks";
import { processAllEmails } from "@/src/lib/dashboard/actions";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { emails, stats, agentState, loadData } = useDashboardData();
  const [processing, setProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState({
    total: 0,
    current: 0,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const totalTasks = emails
    .filter((e) => e.tasks && e.tasks.length > 0)
    .reduce((acc, e) => acc + (e.tasks?.length ?? 0), 0);

  const navItems = [
    { href: "/", label: "Overview", icon: Activity },
    {
      href: "/inbox",
      label: "Inbox",
      icon: Mail,
      badge: emails.length || undefined,
    },
    {
      href: "/approvals",
      label: "Needs Approval",
      icon: ShieldAlert,
      badge: stats.needsApproval > 0 ? stats.needsApproval : undefined,
      badgeHighlight: true,
    },
    {
      href: "/tasks",
      label: "Tasks",
      icon: ClipboardList,
      badge: totalTasks || undefined,
    },
  ];

  const handleProcessAll = async () => {
    try {
      const unprocessed = emails.filter((e) => e.status === "unprocessed");
      setProcessing(true);
      setProcessingProgress({ total: unprocessed.length, current: 0 });
      setStatusMessage(`Processing ${unprocessed.length} emails...`);
      const result = await processAllEmails(unprocessed.length);
      setProcessingProgress({
        total: unprocessed.length,
        current: result.processedCount,
      });
      setStatusMessage(result.message);
      await loadData();
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flex flex-1 min-h-screen bg-white text-zinc-900 font-sans selection:bg-zinc-900 selection:text-white">
      {/* Sidebar */}
      <aside className="w-64 border-r border-zinc-200 flex-col justify-between hidden md:flex bg-zinc-50">
        <div className="p-6">
          <Link
            href="/"
            className="flex items-center gap-3 mb-8 hover:opacity-80 transition-opacity"
          >
            <div className="w-3 h-3 bg-black rounded-full" />
            <span className="font-semibold text-sm tracking-wider uppercase">
              Email Agent
            </span>
          </Link>

          <nav className="space-y-1">
            {navItems.map(({ href, label, icon: Icon, badge, badgeHighlight }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between ${
                    isActive
                      ? "bg-zinc-200 text-zinc-900 font-medium"
                      : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon size={16} />
                    <span>{label}</span>
                  </div>
                  {badge !== undefined && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 font-mono ${
                        badgeHighlight
                          ? "bg-zinc-900 text-white"
                          : "bg-zinc-200 text-zinc-600"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-6 border-t border-zinc-200 bg-white">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 uppercase tracking-widest">
            <span>Agent</span>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold">
                {agentState}
              </span>
              <div
                className={`w-2 h-2 rounded-full ${
                  agentState === "IDLE"
                    ? "bg-zinc-300"
                    : agentState === "WAITING_APPROVAL"
                    ? "bg-zinc-800 animate-pulse"
                    : "bg-zinc-500"
                }`}
              />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Header */}
        <header className="h-16 border-b border-zinc-200 px-8 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-semibold tracking-tight uppercase">
              Autonomous Email Agent
            </h2>
            <p className="text-xs text-zinc-400">
              Verify, act, and communicate autonomously
            </p>
          </div>

          <div className="flex items-center gap-4">
            {processing ? (
              <div className="flex items-center gap-3 text-xs text-zinc-600 font-mono">
                <div className="relative w-4 h-4">
                  <svg className="w-4 h-4 -rotate-90" viewBox="0 0 16 16">
                    <circle
                      cx="8"
                      cy="8"
                      r="6"
                      fill="none"
                      className="stroke-zinc-200"
                      strokeWidth="2"
                    />
                    <circle
                      cx="8"
                      cy="8"
                      r="6"
                      fill="none"
                      className="stroke-zinc-800 transition-all duration-300 ease-out"
                      strokeWidth="2"
                      strokeDasharray="37.7"
                      strokeDashoffset={37.7 - (processingProgress.current / Math.max(1, processingProgress.total)) * 37.7}
                    />
                  </svg>
                </div>
                <span>
                  {processingProgress.current} / {processingProgress.total}
                </span>
              </div>
            ) : (
              <button
                onClick={handleProcessAll}
                className="h-8 px-4 bg-zinc-900 text-white hover:bg-zinc-700 transition-colors text-xs font-medium flex items-center gap-2"
              >
                <Play size={10} fill="currentColor" />
                <span className="uppercase tracking-wider text-[10px]">Process Inbox</span>
              </button>
            )}

            <button
              onClick={loadData}
              className="p-1.5 hover:bg-zinc-100 transition-colors border border-zinc-200 text-zinc-400 hover:text-zinc-800"
              title="Sync Data"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </header>

        {/* Status banner */}
        {statusMessage && (
          <div className="mx-8 mt-4 p-3 bg-zinc-50 border border-zinc-200 text-xs font-mono flex items-center justify-between">
            <span>{statusMessage}</span>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-zinc-400 hover:text-black ml-4"
            >
              ✕
            </button>
          </div>
        )}

        {/* Page content */}
        <div className="flex-1 overflow-auto p-8">{children}</div>
      </main>
    </div>
  );
}
