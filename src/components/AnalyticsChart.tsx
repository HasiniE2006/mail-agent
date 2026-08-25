"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Stats } from "@/src/lib/dashboard/types";

interface AnalyticsChartProps {
  stats: Stats;
}

export function AnalyticsChart({ stats }: AnalyticsChartProps) {
  if (!stats.history || stats.history.length === 0) {
    return <div className="h-64 w-full flex items-center justify-center text-zinc-500">Loading analytics...</div>;
  }

  return (
    <div className="bg-white border border-zinc-200 p-6 shadow-sm mb-8">
      <div className="mb-4">
        <h2 className="text-sm font-medium text-zinc-500 tracking-wide uppercase">Agent Performance</h2>
        <div className="flex gap-8 mt-2">
          <div>
            <p className="text-3xl font-light text-zinc-900">{stats.history[6].automationRate}%</p>
            <p className="text-xs text-zinc-500">Automation Rate</p>
          </div>
          <div>
            <p className="text-3xl font-light text-zinc-900">{stats.history[6].timeSaved}m</p>
            <p className="text-xs text-zinc-500">Time Saved Today</p>
          </div>
        </div>
      </div>
      
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={stats.history} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
            <XAxis 
              dataKey="date" 
              axisLine={false} 
              tickLine={false} 
              tick={{ fontSize: 12, fill: "#71717a" }}
              dy={10}
            />
            <YAxis 
              yAxisId="left"
              axisLine={false} 
              tickLine={false} 
              tick={{ fontSize: 12, fill: "#71717a" }}
              dx={-10}
            />
            <YAxis 
              yAxisId="right" 
              orientation="right" 
              axisLine={false} 
              tickLine={false} 
              tick={{ fontSize: 12, fill: "#71717a" }}
              dx={10}
            />
            <Tooltip
              contentStyle={{ backgroundColor: "#18181b", border: "none", color: "#fff", borderRadius: "4px" }}
              itemStyle={{ color: "#fff" }}
              labelStyle={{ color: "#a1a1aa", marginBottom: "4px" }}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: "12px", color: "#71717a", paddingTop: "10px" }} />
            <Line 
              yAxisId="left"
              type="monotone" 
              dataKey="automationRate" 
              name="Automation Rate (%)"
              stroke="#18181b" 
              strokeWidth={2}
              dot={{ r: 4, fill: "#18181b" }}
              activeDot={{ r: 6 }}
            />
            <Line 
              yAxisId="right"
              type="monotone" 
              dataKey="timeSaved" 
              name="Time Saved (mins)"
              stroke="#a1a1aa" 
              strokeWidth={2}
              dot={{ r: 4, fill: "#a1a1aa" }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
