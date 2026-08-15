"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Shield, Lock, User, Building, ArrowRight, Layers, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
  const router = useRouter();
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Employee");
  const [department, setDepartment] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

  useEffect(() => {
    const token = localStorage.getItem("enterprise_rag_token");
    if (token) {
      router.push("/chat");
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (!username.trim() || !password.trim()) {
      setError("Please provide both username and password.");
      setLoading(false);
      return;
    }

    try {
      if (isRegister) {
        const response = await fetch(`${API_URL}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.trim(),
            password: password.trim(),
            role,
            department: department.trim() || null,
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Registration failed.");
        }

        toast.success("Account created successfully. Please sign in.");
        setIsRegister(false);
        setPassword("");
      } else {
        const response = await fetch(`${API_URL}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.trim(),
            password: password.trim(),
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Authentication failed. Please verify credentials.");
        }

        localStorage.setItem("enterprise_rag_token", data.access_token);

        const meResponse = await fetch(`${API_URL}/auth/me`, {
          headers: {
            Authorization: `Bearer ${data.access_token}`,
          },
        });
        const meData = await meResponse.json();

        if (meResponse.ok) {
          localStorage.setItem("enterprise_rag_user", JSON.stringify(meData));
          toast.success(`Welcome back, ${meData.username}`);
          router.push("/chat");
        } else {
          throw new Error("Failed to load user profile.");
        }
      }
    } catch (err: any) {
      const msg = err.message || "An unexpected network error occurred.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-screen items-center justify-center bg-[var(--background)] p-4 font-sans text-[var(--foreground)] antialiased">
      <div className="w-full max-w-md">
        {/* Enterprise Brand Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-[var(--foreground)]">
            Enterprise Knowledge Assistant
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            Secure, Role-Grounded RAG Platform for Internal Workspaces
          </p>
        </div>

        {/* Solid Enterprise Auth Card */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 mb-5">
            <div>
              <h2 className="text-sm font-bold text-[var(--foreground)]">
                {isRegister ? "Create Workspace Account" : "Sign In to Workspace"}
              </h2>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {isRegister
                  ? "Select your organizational role & security clearance"
                  : "Enter your enterprise credentials"}
              </p>
            </div>
            <Shield className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>

          {error && (
            <div className="mb-4 rounded-md bg-red-500/10 border border-red-500/20 p-3 text-xs text-red-600 dark:text-red-400 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] pl-9 pr-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none transition-colors"
                  placeholder="e.g. admin or employee_name"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] pl-9 pr-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none transition-colors"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            {isRegister && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                    Security Clearance Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:border-blue-600 focus:outline-none transition-colors"
                  >
                    <option value="Employee">Employee (Search company documents)</option>
                    <option value="Manager">Manager (Upload & manage departmental docs)</option>
                    <option value="Admin">Admin (Full administrative & audit clearance)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
                    Department (Optional)
                  </label>
                  <div className="relative">
                    <Building className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-md border border-[var(--input)] bg-[var(--background)] pl-9 pr-3 py-2 text-xs text-[var(--foreground)] placeholder-[var(--muted-foreground)] focus:border-blue-600 focus:outline-none transition-colors"
                      placeholder="e.g. Engineering, Legal, HR"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-md bg-blue-600 hover:bg-blue-700 py-2.5 text-xs font-semibold text-white shadow-xs focus:outline-none transition-colors disabled:opacity-50 disabled:pointer-events-none mt-4"
            >
              {loading ? (
                <span>Authenticating...</span>
              ) : isRegister ? (
                <>
                  <span>Create Account</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>

          {/* Seed demo credential reminder */}
          <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--muted)] p-2.5 text-[11px] text-[var(--muted-foreground)]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--foreground)] mb-1">
              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
              <span>Default Demo Accounts</span>
            </div>
            <div className="grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums">
              <div><span className="font-semibold">admin</span> / admin123</div>
              <div><span className="font-semibold">manager</span> / manager123</div>
              <div><span className="font-semibold">employee</span> / employee123</div>
            </div>
          </div>

          <div className="mt-5 text-center text-xs text-[var(--muted-foreground)] border-t border-[var(--border)] pt-4">
            {isRegister ? (
              <p>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => setIsRegister(false)}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                >
                  Sign In
                </button>
              </p>
            ) : (
              <p>
                Need to create a new account?{" "}
                <button
                  type="button"
                  onClick={() => setIsRegister(true)}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                >
                  Register
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
