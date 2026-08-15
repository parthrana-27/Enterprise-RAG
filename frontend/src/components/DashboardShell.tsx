"use client";

import React, { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  MessageSquare,
  FolderArchive,
  ShieldCheck,
  LogOut,
  Sun,
  Moon,
  Database,
  Search,
  Activity,
  Layers,
} from "lucide-react";
import { toast } from "sonner";

interface DashboardShellProps {
  children: React.ReactNode;
}

export default function DashboardShell({ children }: DashboardShellProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<{ username: string; role: string; department?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(true);

  // Initialize theme and auth
  useEffect(() => {
    // Theme initialization
    const savedTheme = localStorage.getItem("enterprise_rag_theme");
    if (savedTheme === "dark") {
      setIsDarkMode(true);
      document.documentElement.classList.add("dark");
    } else {
      setIsDarkMode(false);
      document.documentElement.classList.remove("dark");
    }

    // Auth initialization
    const token = localStorage.getItem("enterprise_rag_token");
    const storedUser = localStorage.getItem("enterprise_rag_user");

    if (!token || !storedUser) {
      localStorage.removeItem("enterprise_rag_token");
      localStorage.removeItem("enterprise_rag_user");
      router.replace("/login");
      return;
    }

    try {
      setUser(JSON.parse(storedUser));
    } catch (e) {
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const toggleTheme = () => {
    const nextMode = !isDarkMode;
    setIsDarkMode(nextMode);
    if (nextMode) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("enterprise_rag_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("enterprise_rag_theme", "light");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("enterprise_rag_token");
    localStorage.removeItem("enterprise_rag_user");
    toast.success("Signed out successfully");
    router.replace("/login");
  };

  // Skeleton loading screen during auth check
  if (loading) {
    return (
      <div className="flex h-screen w-screen bg-[var(--background)] text-[var(--foreground)] font-sans antialiased">
        {/* Sidebar skeleton */}
        <aside className="w-64 flex-shrink-0 border-r border-[var(--border)] bg-[var(--sidebar-bg)] p-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="h-7 w-7 rounded bg-[var(--muted)] animate-pulse" />
              <div className="space-y-1.5 flex-1">
                <div className="h-3.5 w-24 bg-[var(--muted)] rounded animate-pulse" />
                <div className="h-2.5 w-16 bg-[var(--muted)] rounded animate-pulse" />
              </div>
            </div>
            <div className="h-16 rounded-lg bg-[var(--muted)] animate-pulse" />
            <div className="space-y-2 pt-2">
              <div className="h-9 rounded-md bg-[var(--muted)] animate-pulse" />
              <div className="h-9 rounded-md bg-[var(--muted)] animate-pulse" />
              <div className="h-9 rounded-md bg-[var(--muted)] animate-pulse" />
            </div>
          </div>
          <div className="h-9 rounded-md bg-[var(--muted)] animate-pulse" />
        </aside>

        {/* Main skeleton */}
        <main className="flex-1 flex flex-col">
          <header className="h-13 border-b border-[var(--border)] bg-[var(--card)] px-6 flex items-center justify-between">
            <div className="h-4 w-32 bg-[var(--muted)] rounded animate-pulse" />
            <div className="h-7 w-48 bg-[var(--muted)] rounded animate-pulse" />
          </header>
          <div className="flex-1 p-6 space-y-4">
            <div className="h-6 w-48 bg-[var(--muted)] rounded animate-pulse" />
            <div className="h-32 rounded-lg bg-[var(--muted)] animate-pulse" />
            <div className="h-64 rounded-lg bg-[var(--muted)] animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  const roleStyles: Record<string, { badge: string; dot: string }> = {
    Admin: {
      badge: "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20",
      dot: "bg-red-500",
    },
    Manager: {
      badge: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20",
      dot: "bg-amber-500",
    },
    Employee: {
      badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
      dot: "bg-emerald-500",
    },
  };

  const currentRole = user?.role || "Employee";
  const roleStyle = roleStyles[currentRole] || roleStyles.Employee;

  const navItems = [
    {
      name: "Research Assistant",
      path: "/chat",
      icon: MessageSquare,
      description: "Multi-agent RAG queries & citations",
    },
    {
      name: "Document Library",
      path: "/documents",
      icon: FolderArchive,
      description: "Knowledge ingestion & vectorization",
    },
    {
      name: "Telemetry & Admin",
      path: "/admin",
      icon: ShieldCheck,
      description: "Audit logs, RBAC & system metrics",
      adminOnly: true,
    },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)] font-sans antialiased">
      {/* Solid Enterprise Sidebar */}
      <aside className="w-64 flex-shrink-0 flex flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] select-none">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--sidebar-border)]">
          <button 
            onClick={() => router.push("/")}
            className="flex items-center gap-3 text-left hover:opacity-80 transition-opacity"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-white font-bold shadow-sm">
              <Layers className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent dark:from-blue-400 dark:to-indigo-400">Enterprise RAG</h1>
              <p className="text-xs text-[var(--muted-foreground)] font-medium">Knowledge Platform</p>
            </div>
          </button>
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
        </div>

        {/* User Card */}
        {user && (
          <div className="mx-3 my-3 p-3 rounded-lg border border-[var(--border)] bg-gradient-to-br from-[var(--card)] to-blue-50/50 dark:to-blue-900/10 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded bg-blue-600/10 dark:bg-blue-500/15 flex items-center justify-center text-sm font-semibold text-blue-600 dark:text-blue-400 border border-blue-600/20">
                {user.username.substring(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[var(--foreground)] truncate">{user.username}</p>
                <p className="text-xs text-[var(--muted-foreground)] truncate">
                  {user.department ? `${user.department} Dept` : "Enterprise"}
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between pt-2 border-t border-[var(--border)]">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider rounded ${roleStyle.badge}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${roleStyle.dot}`} />
                {user.role}
              </span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">v1.0.0</span>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 px-3 space-y-1 py-1 overflow-y-auto">
          <div className="px-2 pb-1.5 pt-1 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
            Workspace
          </div>
          {navItems.map((item) => {
            if (item.adminOnly && user?.role !== "Admin") {
              return null;
            }

            const active = pathname === item.path;
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                onClick={() => router.push(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left ${
                  active
                    ? "bg-gradient-to-r from-blue-600/10 to-transparent text-blue-600 dark:text-blue-400 font-semibold border-l-2 border-blue-600"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] border-l-2 border-transparent"
                }`}
              >
                <Icon className={`h-4 w-4 flex-shrink-0 ${active ? "text-blue-600 dark:text-blue-400" : ""}`} />
                <div className="flex-1 min-w-0">
                  <p className="truncate">{item.name}</p>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Theme & Actions Footer */}
        <div className="p-3 border-t border-[var(--sidebar-border)] space-y-2">
          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-hover)] text-sm font-medium text-[var(--foreground)] transition-colors"
          >
            <span className="flex items-center gap-2">
              {isDarkMode ? <Moon className="h-4 w-4 text-blue-400" /> : <Sun className="h-4 w-4 text-amber-500" />}
              <span>{isDarkMode ? "Dark Mode" : "Light Mode"}</span>
            </span>
            <span className="text-xs text-[var(--muted-foreground)] uppercase font-mono font-bold">
              {isDarkMode ? "DARK" : "LIGHT"}
            </span>
          </button>

          {/* Logout Button */}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border border-[var(--border)] hover:border-red-500/30 hover:bg-red-500/5 text-sm font-medium text-[var(--muted-foreground)] hover:text-red-500 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[var(--background)]">
        {/* Top Header Bar */}
        <header className="h-12 border-b border-[var(--border)] bg-[var(--card)] px-6 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--muted-foreground)]">
            <span>Enterprise Workspace</span>
            <span>/</span>
            <span className="text-[var(--foreground)] font-semibold capitalize">
              {pathname.replace("/", "") || "Home"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Keyboard shortcut indicator */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--muted)] text-[11px] text-[var(--muted-foreground)] font-mono">
              <Search className="h-3 w-3" />
              <span>Query focus</span>
              <kbd className="px-1 py-0.2 bg-[var(--card)] border border-[var(--border)] rounded text-[9px] font-bold">
                ⌘K
              </kbd>
            </div>

            {/* Live Database status pill */}
            <div className="flex items-center gap-2 px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-[11px] text-[var(--foreground)]">
              <Database className="h-3 w-3 text-blue-500" />
              <span className="hidden md:inline text-[var(--muted-foreground)]">Vector Engine:</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">pgvector ready</span>
            </div>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
