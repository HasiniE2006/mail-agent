"use client";

import React, { useState } from "react";
import { ClipboardList } from "lucide-react";
import { useDashboardData } from "@/src/lib/dashboard/hooks";

export default function TasksPage() {
  const { emails, loadData } = useDashboardData();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const allTasks = emails
    .filter((e) => e.tasks && e.tasks.length > 0)
    .flatMap((e) => e.tasks ?? []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold tracking-tight uppercase">
          Operations Follow-up Tasks
        </h3>
        <span className="text-xs font-mono text-zinc-400">
          {allTasks.length} task{allTasks.length !== 1 ? "s" : ""}
        </span>
      </div>

      {statusMessage && (
        <div className="p-3 bg-white border border-zinc-200 text-xs font-mono flex items-center justify-between">
          <span>{statusMessage}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-zinc-400"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {allTasks.map((task) => (
          <div
            key={task.id}
            className="border border-zinc-200 p-6 rounded bg-zinc-50 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold border ${
                    task.priority === "high"
                      ? "bg-zinc-900 text-white border-zinc-900"
                      : task.priority === "medium"
                      ? "bg-white text-zinc-900 border-zinc-300"
                      : "bg-white text-zinc-500 border-zinc-200"
                  }`}
                >
                  {task.priority} Priority
                </span>
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    task.status === "completed"
                      ? "bg-white text-zinc-900 border-zinc-900 font-bold"
                      : task.status === "pending"
                      ? "bg-zinc-100 text-zinc-900 border-zinc-300"
                      : "bg-white text-zinc-500 border-zinc-200"
                  }`}
                >
                  {task.status}
                </span>
              </div>
              <h4 className="font-semibold text-sm mb-2">{task.title}</h4>
              <p className="text-xs text-zinc-500 leading-relaxed">{task.description}</p>
            </div>

            <div className="mt-6 border-t border-zinc-200 pt-4 flex justify-between items-center">
              <span className="text-[10px] text-zinc-400 font-mono">
                ID: {task.id.substring(0, 8)}
              </span>
              {task.status !== "completed" && (
                <button
                  onClick={async () => {
                    setStatusMessage("Marking task resolved...");
                    await loadData();
                  }}
                  className="text-[11px] font-bold uppercase hover:underline"
                >
                  Mark Completed
                </button>
              )}
              {task.status === "completed" && (
                <span className="text-[11px] text-zinc-900 font-mono font-bold uppercase tracking-widest">
                  ✓ Done
                </span>
              )}
            </div>
          </div>
        ))}

        {allTasks.length === 0 && (
          <div className="col-span-full border border-zinc-200 border-dashed p-12 text-center text-zinc-400 text-xs rounded">
            <ClipboardList size={24} className="mx-auto mb-3 text-zinc-300" />
            <p>No active operations tasks.</p>
            <p className="mt-1">Dispute workflows automatically trigger tasks here.</p>
          </div>
        )}
      </div>
    </div>
  );
}
