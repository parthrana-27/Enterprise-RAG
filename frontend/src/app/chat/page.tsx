"use client";

import React, { useState, useEffect, useRef } from "react";
import DashboardShell from "@/components/DashboardShell";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Search,
  Brain,
  FileText,
  Send,
  Square,
  ThumbsUp,
  ThumbsDown,
  Plus,
  Clock,
  Sparkles,
  ExternalLink,
  Check,
  Copy,
  ChevronRight,
  ShieldAlert,
  Percent,
  Sliders,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";

interface Citation {
  document_id: number;
  filename: string;
  chunk_index: number;
  text_snippet: string;
  score: number;
}

interface Message {
  id?: number;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  eval_precision?: number;
  eval_recall?: number;
  eval_faithfulness?: number;
  created_at?: string;
  isStreaming?: boolean;
  feedback?: "up" | "down" | null;
}

interface SessionItem {
  session_id: string;
  preview: string;
  created_at: string;
}

export default function ChatPage() {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);

  // Multi-agent status timeline
  const [agentLogs, setAgentLogs] = useState<string[]>([]);
  const [currentAgent, setCurrentAgent] = useState<string>("");
  const [agentStatusMsg, setAgentStatusMsg] = useState<string>("");

  // Streaming & Abort
  const [isSending, setIsSending] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Active Citations & Quality Inspector (Side panel)
  const [activeCitations, setActiveCitations] = useState<Citation[]>([]);
  const [activeMetrics, setActiveMetrics] = useState<{
    precision?: number;
    recall?: number;
    faithfulness?: number;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

  const getHeaders = () => {
    const token = localStorage.getItem("enterprise_rag_token");
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  };

  // Keyboard shortcut: Cmd+K / Ctrl+K focus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Fetch all user sessions
  const fetchSessions = async () => {
    try {
      const response = await fetch(`${API_URL}/chat/sessions`, {
        headers: getHeaders(),
      });
      if (response.ok) {
        const data = await response.json();
        setSessions(data);
      }
    } catch (e) {
      console.error("Failed to load chat sessions", e);
    }
  };

  // Load chat messages for selected session
  const loadSessionHistory = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    setHistoryLoading(true);
    setAgentLogs([]);
    setCurrentAgent("");
    setAgentStatusMsg("");
    setActiveCitations([]);
    setActiveMetrics(null);

    try {
      const response = await fetch(`${API_URL}/chat/history/${sessionId}`, {
        headers: getHeaders(),
      });
      if (response.ok) {
        const data = await response.json();
        const formatted: Message[] = data.map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          citations: m.citations,
          eval_precision: m.eval_precision,
          eval_recall: m.eval_recall,
          eval_faithfulness: m.eval_faithfulness,
          created_at: m.created_at,
          feedback: null,
        }));
        setMessages(formatted);

        const assistantMsgs = formatted.filter((m) => m.role === "assistant");
        if (assistantMsgs.length > 0) {
          const lastAssistant = assistantMsgs[assistantMsgs.length - 1];
          setActiveCitations(lastAssistant.citations || []);
          setActiveMetrics({
            precision: lastAssistant.eval_precision,
            recall: lastAssistant.eval_recall,
            faithfulness: lastAssistant.eval_faithfulness,
          });
        }
      }
    } catch (e) {
      toast.error("Failed to load session history");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, agentStatusMsg, agentLogs]);

  const startNewChat = () => {
    if (isSending) handleStopGenerating();
    setActiveSessionId(null);
    setMessages([]);
    setAgentLogs([]);
    setCurrentAgent("");
    setAgentStatusMsg("");
    setActiveCitations([]);
    setActiveMetrics(null);
    textareaRef.current?.focus();
  };

  // Abort generating
  const handleStopGenerating = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsSending(false);
    setCurrentAgent("");
    setAgentStatusMsg("");
    setMessages((prev) => {
      const list = [...prev];
      const last = list[list.length - 1];
      if (last && last.role === "assistant" && last.isStreaming) {
        last.isStreaming = false;
        last.content += " [Stream terminated by user]";
      }
      return list;
    });
    toast.info("Generation stopped");
  };

  // SSE Stream Sender
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isSending) return;

    const userQuery = input.trim();
    setInput("");
    setIsSending(true);
    setAgentLogs([]);
    setCurrentAgent("QueryAgent");
    setAgentStatusMsg("Analyzing query intent & security permissions...");
    setActiveCitations([]);
    setActiveMetrics(null);

    const userMessage: Message = {
      role: "user",
      content: userQuery,
      created_at: new Date().toISOString(),
    };

    const assistantMessagePlaceholder: Message = {
      role: "assistant",
      content: "",
      isStreaming: true,
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage, assistantMessagePlaceholder]);

    const token = localStorage.getItem("enterprise_rag_token");
    let url = `${API_URL}/chat/message`;
    if (activeSessionId) {
      url += `?session_id=${activeSessionId}`;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content: userQuery }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Chat service error (${response.status})`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;

      let assistantText = "";
      let isDone = false;

      while (!isDone) {
        const { value, done } = await reader.read();
        if (done) break;

        const rawText = decoder.decode(value);
        const events = rawText.split("\n\n");

        for (const rawEvent of events) {
          const eventLine = rawEvent.trim();
          if (!eventLine) continue;

          try {
            let jsonString = eventLine;
            if (eventLine.startsWith("data:")) {
              jsonString = eventLine.replace("data:", "").trim();
            }

            const data = JSON.parse(jsonString);

            if (data.type === "agent") {
              setCurrentAgent(data.name);
              setAgentStatusMsg(data.message);
            } else if (data.type === "status") {
              setAgentLogs(data.logs || []);
            } else if (data.type === "token") {
              assistantText += data.content;
              setMessages((prev) => {
                const list = [...prev];
                const last = list[list.length - 1];
                if (last && last.role === "assistant") {
                  last.content = assistantText;
                }
                return list;
              });
            } else if (data.type === "citations") {
              const cites: Citation[] = data.content || [];
              setActiveCitations(cites);
              setMessages((prev) => {
                const list = [...prev];
                const last = list[list.length - 1];
                if (last && last.role === "assistant") {
                  last.citations = cites;
                }
                return list;
              });
            } else if (data.type === "evaluation") {
              setActiveMetrics(data.content);
              setMessages((prev) => {
                const list = [...prev];
                const last = list[list.length - 1];
                if (last && last.role === "assistant") {
                  last.eval_precision = data.content.precision;
                  last.eval_recall = data.content.recall;
                  last.eval_faithfulness = data.content.faithfulness;
                }
                return list;
              });
            } else if (data.type === "done") {
              isDone = true;
              if (!activeSessionId) {
                setActiveSessionId(data.session_id);
              }
              setMessages((prev) => {
                const list = [...prev];
                const last = list[list.length - 1];
                if (last && last.role === "assistant") {
                  last.isStreaming = false;
                }
                return list;
              });
            }
          } catch (err) {
            // chunk boundary parsing
          }
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        return;
      }
      console.error("SSE Streaming error", err);
      setMessages((prev) => {
        const list = [...prev];
        const last = list[list.length - 1];
        if (last && last.role === "assistant") {
          last.content = `⚠️ System Notice: Unable to retrieve answer. ${err.message || "Ensure backend server is running."}`;
          last.isStreaming = false;
        }
        return list;
      });
      toast.error("Query synthesis failed");
    } finally {
      setIsSending(false);
      setCurrentAgent("");
      setAgentStatusMsg("");
      abortControllerRef.current = null;
      fetchSessions();
    }
  };

  // Feedback action handler
  const handleFeedback = (messageIndex: number, type: "up" | "down") => {
    setMessages((prev) => {
      const list = [...prev];
      if (list[messageIndex]) {
        list[messageIndex].feedback = list[messageIndex].feedback === type ? null : type;
      }
      return list;
    });
    toast.success(type === "up" ? "Helpful feedback recorded" : "Feedback flagged for evaluation");
  };

  // Copy citation snippet to clipboard
  const handleCopySnippet = (snippet: string, id: number) => {
    navigator.clipboard.writeText(snippet);
    setCopiedId(id);
    toast.success("Citation excerpt copied");
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Format relative timestamp
  const formatTimeAgo = (dateStr?: string) => {
    if (!dateStr) return "Just now";
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  };

  // Agent Pipeline step configuration for visual status
  const getAgentStepIcon = (agent: string) => {
    switch (agent) {
      case "QueryAgent":
        return <Search className="h-3.5 w-3.5 text-blue-500 animate-spin" />;
      case "RetrievalAgent":
        return <Brain className="h-3.5 w-3.5 text-amber-500 animate-pulse" />;
      case "RerankerAgent":
        return <Sliders className="h-3.5 w-3.5 text-purple-500 animate-pulse" />;
      case "ResponseAgent":
        return <Sparkles className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />;
      default:
        return <Sparkles className="h-3.5 w-3.5 text-blue-500 animate-pulse" />;
    }
  };

  return (
    <DashboardShell>
      <div className="flex-1 flex overflow-hidden bg-[var(--background)]">
        {/* Sessions History Sidebar */}
        <div className="w-56 border-r border-[var(--border)] bg-[var(--sidebar-bg)] flex flex-col flex-shrink-0">
          <div className="p-3 border-b border-[var(--border)]">
            <button
              onClick={startNewChat}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-xs transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Research Chat</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5 select-none">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
              <span>Research History</span>
              <Clock className="h-3 w-3" />
            </div>

            {sessions.length === 0 ? (
              <div className="p-3 text-center text-xs text-[var(--muted-foreground)]">
                No active conversations
              </div>
            ) : (
              sessions.map((s) => {
                const active = activeSessionId === s.session_id;
                return (
                  <button
                    key={s.session_id}
                    onClick={() => loadSessionHistory(s.session_id)}
                    className={`w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors group flex flex-col ${
                      active
                        ? "bg-blue-600/10 text-blue-600 dark:text-blue-400 font-semibold border-l-2 border-blue-600"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] border-l-2 border-transparent"
                    }`}
                  >
                    <span className="truncate w-full">{s.preview || "Untitled query"}</span>
                    <span className="text-[9px] text-[var(--muted-foreground)] font-mono tabular-nums mt-0.5">
                      {formatTimeAgo(s.created_at)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Core Chat Console */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--background)]">
          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {historyLoading ? (
              /* Skeleton Loader */
              <div className="space-y-4 max-w-3xl mx-auto">
                <div className="flex gap-3 justify-end">
                  <div className="h-10 w-48 bg-[var(--muted)] rounded-lg animate-pulse" />
                </div>
                <div className="flex gap-3">
                  <div className="h-8 w-8 rounded bg-[var(--muted)] animate-pulse flex-shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-full bg-[var(--muted)] rounded animate-pulse" />
                    <div className="h-4 w-5/6 bg-[var(--muted)] rounded animate-pulse" />
                    <div className="h-4 w-2/3 bg-[var(--muted)] rounded animate-pulse" />
                  </div>
                </div>
              </div>
            ) : messages.length === 0 ? (
              /* Empty State */
              <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-12">
                <div className="h-12 w-12 rounded-lg border border-[var(--border)] bg-[var(--card)] flex items-center justify-center text-blue-600 mb-4 shadow-xs">
                  <Brain className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-[var(--foreground)] tracking-tight">
                  Enterprise Research Assistant
                </h2>
                <p className="text-xs text-[var(--muted-foreground)] mt-1.5 leading-relaxed max-w-md">
                  Query verified organizational handbooks, financial reports, technical documentation, and spreadsheets with RBAC enforcement and verifiable citations.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full mt-6">
                  {[
                    "What is the company leave & holiday policy?",
                    "What are the expense reimbursement limits?",
                    "Summarize employee onboarding prerequisites",
                    "What are the core engineering standards?",
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setInput(preset);
                        textareaRef.current?.focus();
                      }}
                      className="p-3 text-left rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-hover)] text-xs text-[var(--foreground)] transition-colors flex items-start justify-between group shadow-xs"
                    >
                      <span className="line-clamp-2">{preset}</span>
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--muted-foreground)] group-hover:text-blue-600 transition-colors flex-shrink-0 ml-1 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex gap-3 max-w-3xl mx-auto ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {m.role === "assistant" && (
                    <div className="h-7 w-7 rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-600/20 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">
                      AI
                    </div>
                  )}

                  <div className={`flex flex-col space-y-1.5 max-w-[85%] ${m.role === "user" ? "items-end" : "items-start"}`}>
                    <div
                      className={`rounded-lg p-4 text-xs ${
                        m.role === "user"
                          ? "bg-blue-600 text-white font-medium shadow-xs"
                          : "bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] shadow-xs"
                      }`}
                    >
                      {m.role === "user" ? (
                        <p className="whitespace-pre-wrap">{m.content}</p>
                      ) : (
                        <div className="markdown-body">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {m.content}
                          </ReactMarkdown>

                          {m.isStreaming && (
                            <span className="inline-block h-3.5 w-1 bg-blue-600 animate-pulse ml-1" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Assistant message footer: citations badges, evaluation scores, feedback buttons */}
                    {m.role === "assistant" && !m.isStreaming && m.content && (
                      <div className="flex items-center gap-3 px-1 text-[11px] text-[var(--muted-foreground)]">
                        {m.citations && m.citations.length > 0 && (
                          <button
                            onClick={() => setActiveCitations(m.citations || [])}
                            className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <FileText className="h-3 w-3" />
                            <span>{m.citations.length} Verified {m.citations.length === 1 ? "Source" : "Sources"}</span>
                          </button>
                        )}

                        {m.eval_faithfulness !== undefined && m.eval_faithfulness !== null && (
                          <span className="font-mono text-[10px] tabular-nums bg-[var(--muted)] px-1.5 py-0.5 rounded border border-[var(--border)]">
                            Faithfulness: {Math.round((m.eval_faithfulness || 0) * 100)}%
                          </span>
                        )}

                        <div className="flex items-center gap-1 ml-auto">
                          <button
                            onClick={() => handleFeedback(idx, "up")}
                            title="Helpful grounded answer"
                            className={`p-1 rounded hover:bg-[var(--surface-hover)] transition-colors ${
                              m.feedback === "up" ? "text-emerald-500 font-bold" : "text-[var(--muted-foreground)]"
                            }`}
                          >
                            <ThumbsUp className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => handleFeedback(idx, "down")}
                            title="Inaccurate or missing context"
                            className={`p-1 rounded hover:bg-[var(--surface-hover)] transition-colors ${
                              m.feedback === "down" ? "text-red-500 font-bold" : "text-[var(--muted-foreground)]"
                            }`}
                          >
                            <ThumbsDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {m.role === "user" && (
                    <div className="h-7 w-7 rounded bg-[var(--muted)] text-[var(--foreground)] border border-[var(--border)] flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">
                      U
                    </div>
                  )}
                </div>
              ))
            )}

            {/* Multi-Agent Live Thinking / Status Progress Indicator */}
            {isSending && (
              <div className="max-w-3xl mx-auto pl-10">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getAgentStepIcon(currentAgent)}
                      <span className="text-xs font-bold text-[var(--foreground)]">
                        {currentAgent ? `Agent Pipeline: ${currentAgent}` : "Initializing Multi-Agent Loop..."}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider">
                      Live Telemetry
                    </span>
                  </div>

                  <p className="text-xs text-[var(--muted-foreground)] italic">
                    "{agentStatusMsg || "Orchestrating agents..."}"
                  </p>

                  {agentLogs.length > 0 && (
                    <div className="border-t border-[var(--border)] pt-2 space-y-1 max-h-24 overflow-y-auto">
                      {agentLogs.map((log, i) => (
                        <div key={i} className="flex items-start gap-2 text-[10px] font-mono text-[var(--muted-foreground)] tabular-nums">
                          <span className="text-[var(--foreground)] font-bold">[{i + 1}]</span>
                          <span>{log}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Action Input Area */}
          <div className="p-4 border-t border-[var(--border)] bg-[var(--card)] flex-shrink-0">
            <form onSubmit={handleSendMessage} className="max-w-3xl mx-auto relative">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                disabled={isSending}
                rows={2}
                className="w-full rounded-lg border border-[var(--input)] bg-[var(--background)] px-3.5 py-2.5 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none transition-colors resize-none disabled:opacity-50 pr-24"
                placeholder="Ask a question across internal knowledge... (Enter to send, Shift+Enter for new line)"
              />

              <div className="absolute right-2.5 bottom-3.5 flex items-center gap-1.5">
                {isSending ? (
                  <button
                    type="button"
                    onClick={handleStopGenerating}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Side-by-Side Citations & Verification Drawer */}
        <div className="w-80 border-l border-[var(--border)] bg-[var(--sidebar-bg)] flex flex-col flex-shrink-0 overflow-y-auto p-4 space-y-5">
          {/* Quality Telemetry Gauges */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                Evaluation Telemetry
              </h3>
              <Percent className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            </div>

            {activeMetrics ? (
              <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs">
                {[
                  { name: "Faithfulness", val: activeMetrics.faithfulness ?? 1, desc: "Factual alignment to source document" },
                  { name: "Context Precision", val: activeMetrics.precision ?? 1, desc: "Signal-to-noise ratio in retrieved chunks" },
                  { name: "Context Recall", val: activeMetrics.recall ?? 1, desc: "Completeness of answer context" },
                ].map((item) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium tabular-nums">
                      <span className="text-[var(--foreground)]">{item.name}</span>
                      <span className="text-blue-600 dark:text-blue-400 font-bold">
                        {Math.round((item.val || 0) * 100)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--muted)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all duration-300"
                        style={{ width: `${Math.round((item.val || 0) * 100)}%` }}
                      />
                    </div>
                    <p className="text-[9px] text-[var(--muted-foreground)]">{item.desc}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-center text-xs text-[var(--muted-foreground)] shadow-xs">
                Run a query to inspect answer metrics.
              </div>
            )}
          </div>

          {/* Citations List Drawer */}
          <div className="flex-1 flex flex-col border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                Source Citations ({activeCitations.length})
              </h3>
              <FileText className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            </div>

            {activeCitations.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-center text-xs text-[var(--muted-foreground)] shadow-xs">
                No citations cited in current view.
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto">
                {activeCitations.map((c, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] text-left flex flex-col space-y-2 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--foreground)] truncate max-w-[160px]" title={c.filename}>
                        {c.filename}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 font-mono text-[10px] font-bold tabular-nums">
                        {Math.round((c.score || 0) * 100)}% match
                      </span>
                    </div>

                    <p className="text-xs text-[var(--muted-foreground)] leading-relaxed italic line-clamp-4 bg-[var(--muted)] p-2 rounded border border-[var(--border)]">
                      "{c.text_snippet}"
                    </p>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-[var(--muted-foreground)] font-mono tabular-nums">
                      <span>Chunk #{c.chunk_index}</span>
                      <button
                        onClick={() => handleCopySnippet(c.text_snippet, i)}
                        className="inline-flex items-center gap-1 hover:text-[var(--foreground)] transition-colors"
                      >
                        {copiedId === i ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedId === i ? "Copied" : "Copy excerpt"}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
