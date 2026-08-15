"use client";

import React, { useState, useEffect } from "react";
import DashboardShell from "@/components/DashboardShell";
import {
  ShieldCheck,
  Activity,
  Users,
  FileText,
  Clock,
  Search,
  Database,
  Terminal,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  Zap,
  BarChart3,
  Filter,
} from "lucide-react";
import { toast } from "sonner";

interface AuditLogItem {
  id: number;
  action: string;
  target_type: string;
  target_id: string | null;
  details: string;
  timestamp: string;
  username: string;
}

interface UserActivityItem {
  username: string;
  role: string;
  department: string;
  queries_asked: number;
}

interface FrequentQueryItem {
  query: string;
  count: number;
}

interface EvalStats {
  total_queries: number;
  avg_precision: number;
  avg_recall: number;
  avg_faithfulness: number;
  avg_latency_ms: number;
  total_token_cost: number;
  hallucination_rate_percent: number;
}

interface DailyHistoryItem {
  date: string;
  queries: number;
  precision: number;
  recall: number;
  faithfulness: number;
  latency_ms: number;
  cost: number;
}

export default function AdminPage() {
  const [stats, setStats] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [frequentQueries, setFrequentQueries] = useState<FrequentQueryItem[]>([]);
  const [userActivity, setUserActivity] = useState<UserActivityItem[]>([]);

  // Telemetry Evaluation stats
  const [evalSummary, setEvalSummary] = useState<EvalStats | null>(null);
  const [evalHistory, setEvalHistory] = useState<DailyHistoryItem[]>([]);
  const [historyDays, setHistoryDays] = useState(7);
  const [actionFilter, setActionFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

  const getHeaders = () => {
    const token = localStorage.getItem("enterprise_rag_token");
    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const loadAdminData = async () => {
    try {
      const headers = getHeaders();

      const [statsRes, evalRes, auditRes, freqRes, actRes] = await Promise.all([
        fetch(`${API_URL}/admin/stats`, { headers }),
        fetch(`${API_URL}/evaluate/metrics?days=${historyDays}`, { headers }),
        fetch(`${API_URL}/admin/audit-logs?limit=25`, { headers }),
        fetch(`${API_URL}/admin/frequent-queries?limit=8`, { headers }),
        fetch(`${API_URL}/admin/user-activity?limit=10`, { headers }),
      ]);

      if (statsRes.ok) setStats(await statsRes.json());
      if (evalRes.ok) {
        const data = await evalRes.json();
        setEvalSummary(data.summary);
        setEvalHistory(data.history || []);
      }
      if (auditRes.ok) setAuditLogs(await auditRes.json());
      if (freqRes.ok) setFrequentQueries(await freqRes.json());
      if (actRes.ok) setUserActivity(await actRes.json());
    } catch (e: any) {
      toast.error("Could not fetch administrative metrics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
    const interval = setInterval(loadAdminData, 10000);
    return () => clearInterval(interval);
  }, [historyDays]);

  // Interactive SVG chart for daily query trend
  const renderQueryVolumeChart = () => {
    if (!evalHistory || evalHistory.length === 0) {
      return (
        <div className="h-44 flex items-center justify-center text-xs text-[var(--muted-foreground)]">
          No telemetry recorded for this timeframe.
        </div>
      );
    }

    const maxQueries = Math.max(...evalHistory.map((d) => d.queries), 4);
    const width = 500;
    const height = 140;
    const padding = 20;

    const points = evalHistory.map((item, index) => {
      const x = padding + (index / (evalHistory.length - 1 || 1)) * (width - padding * 2);
      const y = height - padding - (item.queries / maxQueries) * (height - padding * 2);
      return { x, y, queries: item.queries, date: item.date };
    });

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      pathD += ` L ${points[i].x} ${points[i].y}`;
    }

    return (
      <div className="space-y-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
          {/* Subtle Grid lines */}
          <line x1={padding} y1={padding} x2={width - padding} y2={padding} stroke="currentColor" strokeOpacity={0.1} strokeDasharray="3 3" />
          <line x1={padding} y1={height / 2} x2={width - padding} y2={height / 2} stroke="currentColor" strokeOpacity={0.1} strokeDasharray="3 3" />
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="currentColor" strokeOpacity={0.2} />

          {/* Area fill under curve */}
          <path
            d={`${pathD} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z`}
            fill="#2563eb"
            fillOpacity={0.1}
          />

          {/* Trend line */}
          <path d={pathD} fill="none" stroke="#2563eb" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

          {/* Point nodes */}
          {points.map((p, idx) => (
            <g key={idx} className="group cursor-help">
              <circle cx={p.x} cy={p.y} r={3.5} fill="#2563eb" className="hover:r-5 transition-all" />
              <title>{`${p.date}: ${p.queries} queries`}</title>
            </g>
          ))}
        </svg>

        <div className="flex justify-between text-[10px] text-[var(--muted-foreground)] font-mono tabular-nums px-2">
          <span>{evalHistory[0]?.date}</span>
          <span>Daily Query Volume</span>
          <span>{evalHistory[evalHistory.length - 1]?.date}</span>
        </div>
      </div>
    );
  };

  const filteredLogs = auditLogs.filter((log) => {
    if (actionFilter === "all") return true;
    return log.action.toUpperCase() === actionFilter.toUpperCase();
  });

  return (
    <DashboardShell>
      <div className="flex-1 flex flex-col overflow-y-auto p-6 space-y-6 bg-[var(--background)]">
        {/* Page Title & Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)] tracking-tight">
              Enterprise Telemetry & Governance
            </h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Live observability for query latency, hallucination tracking, user activity, and compliance audit trails.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={historyDays}
              onChange={(e) => setHistoryDays(Number(e.target.value))}
              className="rounded-md border border-[var(--input)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-blue-600 focus:outline-none"
            >
              <option value={7}>Last 7 Days</option>
              <option value={14}>Last 14 Days</option>
              <option value={30}>Last 30 Days</option>
            </select>

            <button
              onClick={loadAdminData}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--foreground)] transition-colors shadow-xs"
            >
              <RefreshCw className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Dense KPI Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Total Ingested Docs</span>
              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="text-xl font-bold text-[var(--foreground)] font-mono tabular-nums">
              {stats?.documents?.total ?? 0}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
              <span>{stats?.documents?.completed ?? 0} ready</span>
              <span>•</span>
              <span className="text-[var(--muted-foreground)]">{stats?.total_chunks ?? 0} chunks</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Hallucination Rate</span>
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <div className="text-xl font-bold text-[var(--foreground)] font-mono tabular-nums">
              {evalSummary?.hallucination_rate_percent ?? 0.0}%
            </div>
            <div className="text-[10px] text-[var(--muted-foreground)] mt-1">
              Faithfulness: <span className="font-mono text-blue-600 dark:text-blue-400 font-bold">{Math.round((evalSummary?.avg_faithfulness ?? 1) * 100)}%</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Avg Query Latency</span>
              <Zap className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-xl font-bold text-[var(--foreground)] font-mono tabular-nums">
              {evalSummary?.avg_latency_ms ? Math.round(evalSummary.avg_latency_ms) : 340} ms
            </div>
            <div className="text-[10px] text-[var(--muted-foreground)] mt-1 font-mono">
              Precision: {Math.round((evalSummary?.avg_precision ?? 1) * 100)}%
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Active Users</span>
              <Users className="h-4 w-4 text-purple-500" />
            </div>
            <div className="text-xl font-bold text-[var(--foreground)] font-mono tabular-nums">
              {stats?.total_users ?? 3}
            </div>
            <div className="text-[10px] text-[var(--muted-foreground)] mt-1 font-mono">
              {stats?.total_queries ?? 0} total queries logged
            </div>
          </div>
        </div>

        {/* Charts & Quality Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Query Volume Trend */}
          <div className="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-xs font-bold text-[var(--foreground)]">Query Load Observability</h3>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">
                {historyDays}-day trend
              </span>
            </div>
            {renderQueryVolumeChart()}
          </div>

          {/* Frequent Queries Ranking */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-500" />
                <h3 className="text-xs font-bold text-[var(--foreground)]">Top Inquired Topics</h3>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Frequency</span>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto max-h-44">
              {frequentQueries.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[var(--muted-foreground)]">
                  No frequent queries registered yet.
                </div>
              ) : (
                frequentQueries.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                  >
                    <span className="truncate max-w-[180px] text-[var(--foreground)]" title={item.query}>
                      {item.query}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 font-mono text-[10px] font-bold tabular-nums">
                      {item.count} {item.count === 1 ? "hit" : "hits"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* User Activity Breakdown & Audit Log Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* User Activity & RBAC Table */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs overflow-hidden">
            <div className="p-3.5 border-b border-[var(--border)] flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-xs font-bold text-[var(--foreground)]">User Activity & Roles</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--muted)] text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                    <th className="py-2 px-3">User</th>
                    <th className="py-2 px-2">Role</th>
                    <th className="py-2 px-2 text-right">Queries</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono text-[11px] tabular-nums">
                  {userActivity.map((u, i) => (
                    <tr key={i} className="hover:bg-[var(--surface-hover)]">
                      <td className="py-2.5 px-3 font-semibold text-[var(--foreground)]">
                        {u.username}
                      </td>
                      <td className="py-2.5 px-2 font-sans">
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                            u.role === "Admin"
                              ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                              : u.role === "Manager"
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right text-[var(--foreground)] font-bold">
                        {u.queries_asked}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Terminal-Style Real-time Audit Trail */}
          <div className="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs overflow-hidden flex flex-col">
            <div className="p-3.5 border-b border-[var(--border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-xs font-bold text-[var(--foreground)]">Audit Log & Compliance Trail</h3>
              </div>

              <div className="flex items-center gap-2">
                <Filter className="h-3 w-3 text-[var(--muted-foreground)]" />
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="rounded border border-[var(--input)] bg-[var(--background)] px-2 py-0.5 text-[10px] text-[var(--foreground)]"
                >
                  <option value="all">All Actions</option>
                  <option value="UPLOAD">UPLOAD</option>
                  <option value="QUERY">QUERY</option>
                  <option value="DELETE">DELETE</option>
                  <option value="LOGIN">LOGIN</option>
                </select>
              </div>
            </div>

            <div className="p-3 flex-1 overflow-y-auto max-h-72 bg-[var(--background)] font-mono text-[11px] leading-relaxed space-y-1.5 border-t border-[var(--border)]">
              {filteredLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  No audit trail events found.
                </div>
              ) : (
                filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-2 p-1.5 rounded hover:bg-[var(--surface-hover)] transition-colors border border-transparent hover:border-[var(--border)]"
                  >
                    <span className="text-[var(--muted-foreground)] tabular-nums text-[10px] flex-shrink-0">
                      [{new Date(log.timestamp).toLocaleTimeString()}]
                    </span>

                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-bold flex-shrink-0 border ${
                        log.action === "UPLOAD"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                          : log.action === "DELETE"
                          ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                          : log.action === "QUERY"
                          ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                          : "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20"
                      }`}
                    >
                      {log.action}
                    </span>

                    <span className="text-[var(--foreground)] font-semibold flex-shrink-0">
                      {log.username}:
                    </span>

                    <span className="text-[var(--muted-foreground)] truncate" title={log.details}>
                      {log.details}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
