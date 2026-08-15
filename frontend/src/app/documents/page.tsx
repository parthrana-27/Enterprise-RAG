"use client";

import React, { useState, useEffect, useRef } from "react";
import DashboardShell from "@/components/DashboardShell";
import {
  UploadCloud,
  FileText,
  Trash2,
  Lock,
  CheckCircle,
  Clock,
  AlertCircle,
  RefreshCw,
  Search,
  Filter,
  Shield,
  Building,
  FileSpreadsheet,
  FileCheck2,
  FileCode,
  Layers,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

interface DocumentItem {
  id: number;
  filename: string;
  file_type: string;
  upload_date: string;
  department: string | null;
  version: number;
  security_level: string;
  status: string;
  error_message: string | null;
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const [userRole, setUserRole] = useState("Employee");
  const [userDept, setUserDept] = useState("");

  // Upload state
  const [file, setFile] = useState<File | null>(null);
  const [securityLevel, setSecurityLevel] = useState("Employee");
  const [department, setDepartment] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

  const getHeaders = () => {
    const token = localStorage.getItem("enterprise_rag_token");
    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const fetchDocuments = async () => {
    try {
      const response = await fetch(`${API_URL}/documents/list`, {
        headers: getHeaders(),
      });
      if (response.ok) {
        const data = await response.json();
        setDocuments(data);
      }
    } catch (e) {
      console.error("Failed to load documents catalog", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
    const storedUser = localStorage.getItem("enterprise_rag_user");
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setUserRole(u.role || "Employee");
        setUserDept(u.department || "");
        if (u.department) setDepartment(u.department);
      } catch (e) {}
    }

    // Live background polling for ingestion status updates
    const interval = setInterval(fetchDocuments, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const dropped = e.dataTransfer.files[0];
      setFile(dropped);
      toast.info(`Selected "${dropped.name}"`);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      setFile(selected);
      toast.info(`Selected "${selected.name}"`);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast.error("Please drag or select a document first.");
      return;
    }

    setIsUploading(true);
    const toastId = toast.loading(`Uploading "${file.name}"...`);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("security_level", securityLevel);
    if (department.trim()) {
      formData.append("department", department.trim());
    }

    try {
      const token = localStorage.getItem("enterprise_rag_token");
      const response = await fetch(`${API_URL}/documents/upload`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Ingestion request failed.");
      }

      toast.success(`"${file.name}" queued for background vector indexing.`, { id: toastId });
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || "Failed to upload document", { id: toastId });
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (docId: number, filename: string) => {
    if (!confirm(`Are you sure you want to permanently delete "${filename}"? All associated vectors and chunk indices will be removed.`)) {
      return;
    }

    const toastId = toast.loading(`Removing "${filename}"...`);
    try {
      const token = localStorage.getItem("enterprise_rag_token");
      const response = await fetch(`${API_URL}/documents/delete/${docId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        toast.success(`"${filename}" deleted successfully`, { id: toastId });
        fetchDocuments();
      } else {
        const data = await response.json();
        throw new Error(data.detail || "Deletion failed");
      }
    } catch (err: any) {
      toast.error(err.message || "Could not delete document", { id: toastId });
    }
  };

  const getFileIcon = (fileType: string) => {
    const ext = fileType.toLowerCase();
    if (ext.includes("pdf")) return <FileText className="h-4 w-4 text-red-500" />;
    if (ext.includes("sheet") || ext.includes("xls") || ext.includes("csv"))
      return <FileSpreadsheet className="h-4 w-4 text-emerald-500" />;
    if (ext.includes("doc")) return <FileCheck2 className="h-4 w-4 text-blue-500" />;
    return <FileCode className="h-4 w-4 text-amber-500" />;
  };

  const roleHierarchy: Record<string, number> = {
    Admin: 3,
    Manager: 2,
    Employee: 1,
  };

  const formatTimeAgo = (dateStr: string) => {
    if (!dateStr) return "N/A";
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  };

  const filteredDocs = documents.filter((doc) => {
    const matchesSearch = doc.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (doc.department && doc.department.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesRole = roleFilter === "all" || doc.security_level === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <DashboardShell>
      <div className="flex-1 flex flex-col overflow-y-auto p-6 space-y-6 bg-[var(--background)]">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)] tracking-tight">
              Knowledge Ingestion & Document Library
            </h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Secure document management system with real-time vectorization, chunking, and RBAC governance.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchDocuments}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--foreground)] transition-colors shadow-xs"
            >
              <RefreshCw className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              <span>Refresh Catalog</span>
            </button>
          </div>
        </div>

        {/* Drag-and-Drop Ingestion Zone (For Managers & Admins) */}
        {(userRole === "Admin" || userRole === "Manager") ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] mb-4">
              <div className="flex items-center gap-2">
                <UploadCloud className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-xs font-bold text-[var(--foreground)]">Ingest New Document</h3>
              </div>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">
                Supported: PDF, DOCX, PPTX, XLSX, TXT (Max 50MB)
              </span>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? "border-blue-600 bg-blue-600/5"
                    : "border-[var(--border)] hover:border-blue-500/50 bg-[var(--background)]"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileSelect}
                  accept=".pdf,.docx,.doc,.pptx,.xlsx,.xls,.txt,.csv"
                  className="hidden"
                />

                <div className="flex flex-col items-center justify-center space-y-2">
                  <div className="h-9 w-9 rounded-full bg-[var(--muted)] flex items-center justify-center text-blue-600">
                    <UploadCloud className="h-4.5 w-4.5" />
                  </div>
                  {file ? (
                    <div>
                      <p className="text-xs font-bold text-blue-600 dark:text-blue-400">{file.name}</p>
                      <p className="text-[10px] text-[var(--muted-foreground)] tabular-nums font-mono mt-0.5">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB • Ready to ingest
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-xs font-medium text-[var(--foreground)]">
                        Drag and drop your document here, or <span className="text-blue-600 dark:text-blue-400 font-semibold underline">browse files</span>
                      </p>
                      <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5">
                        Documents will be recursively parsed, chunked, and stored in pgvector.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Ingestion Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                    Security Clearance
                  </label>
                  <select
                    value={securityLevel}
                    onChange={(e) => setSecurityLevel(e.target.value)}
                    className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Employee">Employee (General Clearance)</option>
                    <option value="Manager">Manager (Departmental Clearance)</option>
                    <option value="Admin">Admin (Confidential Clearance)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                    Department Tag
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. HR, Engineering, Finance"
                    className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={isUploading || !file}
                    className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50 disabled:pointer-events-none"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isUploading ? "Chunking & Vectorizing..." : "Start Ingestion"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3.5 flex items-center gap-3 text-xs text-[var(--muted-foreground)] shadow-xs">
            <Lock className="h-4 w-4 text-amber-500 flex-shrink-0" />
            <span>
              You are signed in as an <strong>Employee</strong>. Document ingestion is restricted to Managers and Administrators. You have search clearance across all Employee-tier documents.
            </span>
          </div>
        )}

        {/* DMS Catalog Data Table */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs overflow-hidden">
          {/* Table Toolbar */}
          <div className="p-4 border-b border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter documents by name or department..."
                className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] pl-8 pr-3 py-1.5 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Filter className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-md border border-[var(--input)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-blue-600 focus:outline-none"
              >
                <option value="all">All Clearance Levels</option>
                <option value="Employee">Employee Level</option>
                <option value="Manager">Manager Level</option>
                <option value="Admin">Admin Level</option>
              </select>
            </div>
          </div>

          {/* Dense Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--muted)] text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                  <th className="py-2.5 px-4">Document</th>
                  <th className="py-2.5 px-3">Format</th>
                  <th className="py-2.5 px-3">Clearance</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Uploaded</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {loading ? (
                  /* Skeleton Table Rows */
                  [...Array(4)].map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3 px-4"><div className="h-4 w-36 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-12 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-16 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-16 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-16 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-16 bg-[var(--muted)] rounded" /></td>
                      <td className="py-3 px-4 text-right"><div className="h-4 w-8 bg-[var(--muted)] rounded ml-auto" /></td>
                    </tr>
                  ))
                ) : filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                      No documents found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((doc) => {
                    const userPrivilege = roleHierarchy[userRole] || 1;
                    const docRequiredPrivilege = roleHierarchy[doc.security_level] || 1;
                    const isRestricted = userPrivilege < docRequiredPrivilege;

                    return (
                      <tr
                        key={doc.id}
                        className="hover:bg-[var(--surface-hover)] transition-colors group"
                      >
                        {/* Filename & RBAC icon */}
                        <td className="py-3 px-4 font-medium text-[var(--foreground)]">
                          <div className="flex items-center gap-2">
                            {getFileIcon(doc.file_type || doc.filename)}
                            <span className="truncate max-w-[220px]" title={doc.filename}>
                              {doc.filename}
                            </span>
                            {isRestricted && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                <Lock className="h-2.5 w-2.5" />
                                Restricted
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Format */}
                        <td className="py-3 px-3 font-mono text-[11px] text-[var(--muted-foreground)] uppercase">
                          {doc.file_type ? doc.file_type.split("/").pop() : "DOC"}
                        </td>

                        {/* Security Level */}
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              doc.security_level === "Admin"
                                ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                                : doc.security_level === "Manager"
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                            }`}
                          >
                            {doc.security_level}
                          </span>
                        </td>

                        {/* Department */}
                        <td className="py-3 px-3 text-[var(--muted-foreground)]">
                          {doc.department || "Enterprise"}
                        </td>

                        {/* Status badge with pulsing processing indicator */}
                        <td className="py-3 px-3">
                          {doc.status === "completed" ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              <CheckCircle className="h-3 w-3" />
                              Ready
                            </span>
                          ) : doc.status === "failed" ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 cursor-help"
                              title={doc.error_message || "Ingestion parsing error"}
                            >
                              <AlertCircle className="h-3 w-3" />
                              Failed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 animate-pulse">
                              <RefreshCw className="h-3 w-3 animate-spin" />
                              Indexing...
                            </span>
                          )}
                        </td>

                        {/* Uploaded date tabular */}
                        <td className="py-3 px-3 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                          {formatTimeAgo(doc.upload_date)}
                        </td>

                        {/* Action buttons */}
                        <td className="py-3 px-4 text-right">
                          {(userRole === "Admin" || userRole === "Manager") && (
                            <button
                              onClick={() => handleDelete(doc.id, doc.filename)}
                              title="Delete document and search chunks"
                              className="p-1 rounded text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
