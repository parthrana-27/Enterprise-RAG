import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Play,
  Search,
  Bot,
  ShieldCheck,
  Gauge,
  FileInput,
  Zap,
  Layers,
  Database,
  Server,
  Code2,
  FileText,
  Lock,
  ChevronRight,
  MessageSquare,
  CheckCircle2,
} from "lucide-react";

// --- Sub-components ---

const FeatureCard = ({ icon: Icon, title, description, colorClass = "bg-[var(--muted)] text-[var(--foreground)]" }: { icon: any; title: string; description: string; colorClass?: string }) => (
  <div className="flex flex-col items-start p-6 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-sm transition-colors hover:border-blue-600/30">
    <div className={`flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] mb-4 ${colorClass}`}>
      <Icon className="h-5 w-5" />
    </div>
    <h3 className="text-sm font-bold tracking-tight text-[var(--foreground)] mb-2">{title}</h3>
    <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{description}</p>
  </div>
);

const StepItem = ({ number, title, description, colorClass = "bg-[var(--muted)] text-[var(--foreground)]" }: { number: string; title: string; description: string; colorClass?: string }) => (
  <div className="flex flex-col relative">
    <div className="flex items-center gap-3 mb-3">
      <div className={`flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border)] text-[10px] font-bold tabular-nums ${colorClass}`}>
        {number}
      </div>
      <h3 className="text-sm font-bold tracking-tight text-[var(--foreground)]">{title}</h3>
    </div>
    <p className="text-xs text-[var(--muted-foreground)] leading-relaxed pl-9">{description}</p>
  </div>
);

// --- Main Page Component ---

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] font-sans antialiased selection:bg-blue-600/30">
      {/* 1. Navbar (Sticky) */}
      <header className="sticky top-0 z-50 w-full border-b border-[var(--border)] bg-[var(--background)]/80 backdrop-blur-md">
        <div className="container mx-auto px-4 md:px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <div className="flex h-7 w-7 items-center justify-center rounded bg-blue-600 text-white shadow-sm">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">Enterprise-RAG</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[var(--muted-foreground)]">
            <a href="#features" className="hover:text-[var(--foreground)] transition-colors">Features</a>
            <a href="#security" className="hover:text-[var(--foreground)] transition-colors">Security</a>
            <a href="#how-it-works" className="hover:text-[var(--foreground)] transition-colors">How it Works</a>
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="https://github.com/parthrana-27/Enterprise-RAG"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
            >
              Documentation
            </a>
            <Link
              href="/login"
              className="inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors"
            >
              Access Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 2. Hero Section */}
        <section className="container mx-auto px-4 md:px-6 pt-20 pb-16 md:pt-32 md:pb-24">
          <div className="flex flex-col items-center text-center space-y-6 max-w-4xl mx-auto">
            <div className="inline-flex items-center rounded-full border border-blue-600/20 bg-blue-600/5 px-3 py-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              <span>Production-Grade v1.0 is live</span>
              <ChevronRight className="h-3 w-3 ml-1" />
            </div>
            <h1 className="text-4xl md:text-6xl font-bold tracking-tighter text-[var(--foreground)] leading-[1.1]">
              Ground your enterprise knowledge.<br className="hidden sm:block" />{" "}
              <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent dark:from-blue-400 dark:to-indigo-400">
                Eliminate AI hallucination.
              </span>
            </h1>
            <p className="max-w-[42rem] text-sm md:text-base text-[var(--muted-foreground)] leading-relaxed">
              A secure, multi-agent RAG platform that grounds every LLM response in your company's verified internal documents. With role-based access control and hybrid search, your teams get accurate answers—instantly.
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-4">
              <Link
                href="/login"
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-600 px-6 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors w-full sm:w-auto"
              >
                Get Started
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <a
                href="#demo"
                className="inline-flex h-10 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--card)] px-6 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors w-full sm:w-auto"
              >
                <Play className="mr-2 h-4 w-4 text-[var(--muted-foreground)]" />
                View Live Demo
              </a>
            </div>
          </div>

          {/* Hero Visual - Chat Mockup */}
          <div className="mt-16 mx-auto max-w-5xl rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-2xl shadow-black/5 overflow-hidden flex flex-col">
            <div className="h-10 border-b border-[var(--border)] bg-[var(--muted)]/50 flex items-center px-4 gap-2">
              <div className="flex gap-1.5">
                <div className="h-2.5 w-2.5 rounded-full bg-red-500/80 border border-red-500/20" />
                <div className="h-2.5 w-2.5 rounded-full bg-amber-500/80 border border-amber-500/20" />
                <div className="h-2.5 w-2.5 rounded-full bg-emerald-500/80 border border-emerald-500/20" />
              </div>
              <div className="mx-auto rounded-md bg-[var(--background)] border border-[var(--border)] px-24 py-1 text-[10px] font-mono text-[var(--muted-foreground)] shadow-sm">
                enterprise-rag.internal/chat
              </div>
            </div>
            <div className="flex h-[400px]">
              {/* Chat Area */}
              <div className="flex-1 flex flex-col p-6 bg-[var(--background)]">
                <div className="flex gap-4 justify-end mb-6">
                  <div className="rounded-lg p-3 text-xs bg-blue-600 text-white shadow-sm max-w-[80%]">
                    What is our remote work policy?
                  </div>
                  <div className="h-7 w-7 rounded bg-[var(--muted)] border border-[var(--border)] flex items-center justify-center flex-shrink-0 text-[10px] font-bold">
                    U
                  </div>
                </div>
                <div className="flex gap-4">
                  <div className="h-7 w-7 rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-600/20 flex items-center justify-center flex-shrink-0 text-[10px] font-bold">
                    AI
                  </div>
                  <div className="rounded-lg p-4 text-xs bg-[var(--card)] border border-[var(--border)] shadow-sm max-w-[85%] text-[var(--foreground)] leading-relaxed">
                    According to the updated guidelines, employees are eligible for up to 3 days of remote work per week{" "}
                    <span className="inline-flex items-center px-1 py-0.5 rounded-sm bg-blue-600/10 border border-blue-600/20 text-[9px] font-bold text-blue-600 dark:text-blue-400 mx-0.5 cursor-pointer hover:bg-blue-600/20">
                      [HR_Handbook_2026.pdf]
                    </span>
                    . Requests for fully remote schedules must be approved by department heads and reviewed quarterly{" "}
                    <span className="inline-flex items-center px-1 py-0.5 rounded-sm bg-blue-600/10 border border-blue-600/20 text-[9px] font-bold text-blue-600 dark:text-blue-400 mx-0.5 cursor-pointer hover:bg-blue-600/20">
                      [Remote_Work_Addendum.pdf]
                    </span>
                    .
                  </div>
                </div>
              </div>
              {/* Citations Panel */}
              <div className="w-64 border-l border-[var(--border)] bg-[var(--sidebar-bg)] p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] mb-2">
                  <FileText className="h-3 w-3" />
                  Sources Cited
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] font-semibold truncate" title="HR_Handbook_2026.pdf">HR_Handbook_2026.pdf</span>
                    <span className="text-[9px] font-mono font-bold text-blue-600 dark:text-blue-400">92%</span>
                  </div>
                  <div className="text-[9px] text-[var(--muted-foreground)] leading-tight italic line-clamp-3">
                    "Standard eligible employees may elect to work remotely up to three (3) days per standard five-day work week..."
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] font-semibold truncate" title="Remote_Work_Addendum.pdf">Remote_Work_Addendum...</span>
                    <span className="text-[9px] font-mono font-bold text-blue-600 dark:text-blue-400">88%</span>
                  </div>
                  <div className="text-[9px] text-[var(--muted-foreground)] leading-tight italic line-clamp-3">
                    "Any exception requesting 100% remote allocation requires explicit written sign-off from the Department VP..."
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Trust/Tech Bar */}
        <section className="border-y border-[var(--border)] bg-[var(--muted)]/30 py-8">
          <div className="container mx-auto px-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted-foreground)] mb-6">
              Built for enterprise scale
            </p>
            <div className="flex flex-wrap justify-center gap-8 md:gap-16 opacity-60 grayscale hover:grayscale-0 transition-all duration-500">
              <div className="flex items-center gap-2 text-sm font-bold font-mono tracking-tight"><Server className="h-5 w-5" /> FastAPI</div>
              <div className="flex items-center gap-2 text-sm font-bold font-mono tracking-tight"><Database className="h-5 w-5" /> PostgreSQL</div>
              <div className="flex items-center gap-2 text-sm font-bold font-mono tracking-tight"><Layers className="h-5 w-5" /> pgvector</div>
              <div className="flex items-center gap-2 text-sm font-bold tracking-tight"><Code2 className="h-5 w-5" /> Next.js</div>
              <div className="flex items-center gap-2 text-sm font-bold tracking-tight"><Bot className="h-5 w-5" /> OpenAI / Gemini</div>
            </div>
          </div>
        </section>

        {/* 4. Core Features Grid */}
        <section id="features" className="container mx-auto px-4 md:px-6 py-20 md:py-32">
          <div className="text-center mb-16 max-w-2xl mx-auto">
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-3">Architected for precision</h2>
            <p className="text-sm text-[var(--muted-foreground)]">Everything you need to deploy a trustworthy, production-ready AI assistant without the typical RAG pitfalls.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <FeatureCard
              icon={Search}
              title="Hybrid Search"
              description="Combines BM25 keyword exactness with pgvector semantic search for unmatched retrieval accuracy."
              colorClass="bg-blue-600/10 text-blue-600 border-blue-600/20 dark:text-blue-400"
            />
            <FeatureCard
              icon={Bot}
              title="Multi-Agent Reasoning"
              description="A loop of AI agents handle query refinement, retrieval, reranking, and response synthesis autonomously."
              colorClass="bg-indigo-600/10 text-indigo-600 border-indigo-600/20 dark:text-indigo-400"
            />
            <FeatureCard
              icon={ShieldCheck}
              title="Role-Based Access Control"
              description="Strict JWT-based hierarchy ensures employees only see insights derived from documents they are authorized to view."
              colorClass="bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-500"
            />
            <FeatureCard
              icon={Gauge}
              title="Automated Evaluation"
              description="Built-in scoring for Context Precision, Recall, and Faithfulness on every response to guarantee quality."
              colorClass="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-500"
            />
            <FeatureCard
              icon={FileInput}
              title="Secure Ingestion"
              description="Upload PDFs, DOCX, XLSX. Background tasks handle chunking, embedding, and indexing seamlessly."
              colorClass="bg-purple-600/10 text-purple-600 border-purple-600/20 dark:text-purple-400"
            />
            <FeatureCard
              icon={Zap}
              title="Streaming Responses"
              description="Server-Sent Events (SSE) deliver token-by-token answers to the browser with near-zero latency."
              colorClass="bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-500"
            />
          </div>
        </section>

        {/* 5. How It Works (Horizontal Stepper) */}
        <section id="how-it-works" className="border-t border-[var(--border)] bg-[var(--muted)]/10 py-20 md:py-32">
          <div className="container mx-auto px-4 md:px-6">
            <div className="text-center mb-16 max-w-2xl mx-auto">
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight mb-3">From raw files to verified answers</h2>
              <p className="text-sm text-[var(--muted-foreground)]">A streamlined workflow designed for minimal friction and maximum data governance.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
              {/* Connector line (hidden on mobile) */}
              <div className="hidden md:block absolute top-[11px] left-[10%] right-[10%] h-[1px] bg-[var(--border)]" />
              
              <StepItem
                number="01"
                title="Ingest Documents"
                description="Upload your unstructured data. The system automatically chunks, embeds, and stores it in pgvector with your applied security clearance level."
                colorClass="bg-blue-600/10 text-blue-600 border-blue-600/20 dark:text-blue-400"
              />
              <StepItem
                number="02"
                title="Ask Questions"
                description="Users interact via a natural chat interface. Our multi-agent router refines the intent and executes hybrid search against authorized documents only."
                colorClass="bg-indigo-600/10 text-indigo-600 border-indigo-600/20 dark:text-indigo-400"
              />
              <StepItem
                number="03"
                title="Get Cited Answers"
                description="The generator agent synthesizes a comprehensive answer, appending inline citations that map directly to the exact source chunks for verification."
                colorClass="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-500"
              />
            </div>
          </div>
        </section>

        {/* 6. Security & RBAC Section */}
        <section id="security" className="border-t border-[var(--border)] py-20 md:py-32">
          <div className="container mx-auto px-4 md:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
              <div className="space-y-6 max-w-lg">
                <div className="inline-flex items-center gap-2 rounded-md border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
                  <Lock className="h-3 w-3" />
                  Security by Design
                </div>
                <h2 className="text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  Data privacy is paramount.
                </h2>
                <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
                  Enterprise LLMs shouldn't expose executive summaries to interns. Enterprise-RAG enforces rigorous Role-Based Access Control (RBAC) at the vector search layer.
                </p>
                <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
                  The retrieval agent pre-filters semantic search results based on the user's JWT role clearance. The generator LLM never even sees documents outside the user's authorization tier.
                </p>
                <ul className="space-y-3 pt-2">
                  {[
                    "Zero data leakage across clearance levels",
                    "Deterministic retrieval filtering",
                    "Comprehensive audit logs for every query",
                  ].map((item, i) => (
                    <li key={i} className="flex items-center gap-3 text-sm font-medium">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              
              {/* Dense Table Mockup */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg overflow-hidden flex flex-col">
                <div className="h-10 border-b border-[var(--border)] bg-[var(--muted)]/50 flex items-center px-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Clearance Matrix</span>
                </div>
                <div className="p-0 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] bg-[var(--background)]">
                        <th className="py-3 px-4">Role Tier</th>
                        <th className="py-3 px-4">Document Access</th>
                        <th className="py-3 px-4 text-center">Ingestion Rights</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                      <tr className="hover:bg-[var(--surface-hover)] transition-colors">
                        <td className="py-4 px-4 font-sans font-semibold text-[var(--foreground)]">
                          <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20">Admin</span>
                        </td>
                        <td className="py-4 px-4 text-[var(--muted-foreground)]">Global (All Documents)</td>
                        <td className="py-4 px-4 text-center text-[var(--foreground)]">Yes</td>
                      </tr>
                      <tr className="hover:bg-[var(--surface-hover)] transition-colors">
                        <td className="py-4 px-4 font-sans font-semibold text-[var(--foreground)]">
                          <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20">Manager</span>
                        </td>
                        <td className="py-4 px-4 text-[var(--muted-foreground)]">Departmental + Public</td>
                        <td className="py-4 px-4 text-center text-[var(--foreground)]">Yes</td>
                      </tr>
                      <tr className="hover:bg-[var(--surface-hover)] transition-colors">
                        <td className="py-4 px-4 font-sans font-semibold text-[var(--foreground)]">
                          <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20">Employee</span>
                        </td>
                        <td className="py-4 px-4 text-[var(--muted-foreground)]">Public / General Only</td>
                        <td className="py-4 px-4 text-center text-[var(--muted-foreground)]">No</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 7. Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--background)] py-8 mt-auto">
        <div className="container mx-auto px-4 md:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="flex h-5 w-5 items-center justify-center rounded bg-[var(--muted)] text-[var(--muted-foreground)] border border-[var(--border)]">
              <Layers className="h-3 w-3" />
            </div>
            <span className="text-xs font-bold tracking-tight text-[var(--foreground)]">Enterprise-RAG</span>
            <span className="text-[10px] text-[var(--muted-foreground)] ml-2">© {new Date().getFullYear()}</span>
          </div>
          <div className="flex gap-6 text-[10px] font-medium text-[var(--muted-foreground)]">
            <a href="#" className="hover:text-[var(--foreground)] transition-colors">Privacy Policy</a>
            <a href="#" className="hover:text-[var(--foreground)] transition-colors">Terms of Service</a>
            <a href="https://github.com/parthrana-27/Enterprise-RAG" target="_blank" rel="noreferrer" className="hover:text-[var(--foreground)] transition-colors">GitHub Repository</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
