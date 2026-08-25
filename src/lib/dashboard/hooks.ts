"use client";

import { useState, useEffect, useCallback } from "react";
import type { Email, Stats, AgentState } from "./types";

export interface DashboardData {
  emails: Email[];
  stats: Stats;
  agentState: AgentState;
  isLoading: boolean;
  loadData: () => Promise<void>;
  updateEmailOptimistically: (emailId: string, updater: (email: Email) => Email) => void;
}

export function useDashboardData(): DashboardData {
  const [emails, setEmails] = useState<Email[]>([]);
  const [stats, setStats] = useState<Stats>({
    processed: 0,
    autoHandled: 0,
    needsApproval: 0,
    highRisk: 0,
    failed: 0,
    history: [],
  });
  const [agentState, setAgentState] = useState<AgentState>("IDLE");
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [statsRes, emailsRes] = await Promise.all([
        fetch("/api/dashboard/stats"),
        fetch("/api/emails"),
      ]);

      if (!statsRes.ok || !emailsRes.ok) {
        throw new Error(`API returned ${statsRes.status} / ${emailsRes.status}`);
      }

      const contentTypeStats = statsRes.headers.get("content-type");
      const contentTypeEmails = emailsRes.headers.get("content-type");

      if (!contentTypeStats?.includes("application/json") || !contentTypeEmails?.includes("application/json")) {
         throw new Error("API returned non-JSON response (likely a dev server HMR overlay)");
      }

      const statsData: Stats = await statsRes.json();
      const emailsData: any = await emailsRes.json();

      if (!Array.isArray(emailsData)) {
        throw new Error(emailsData.error || "Failed to fetch emails");
      }

      setStats(statsData);
      setEmails(emailsData);
      setAgentState(statsData.needsApproval > 0 ? "WAITING_APPROVAL" : "IDLE");
    } catch (error) {
      console.warn("Dashboard data poll skipped this tick:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 4000);
    return () => clearInterval(interval);
  }, [loadData]);

  const updateEmailOptimistically = useCallback((emailId: string, updater: (email: Email) => Email) => {
    setEmails((current) =>
      current.map((e) => (e.id === emailId ? updater(e) : e))
    );
  }, []);

  return { emails, stats, agentState, isLoading, loadData, updateEmailOptimistically };
}
