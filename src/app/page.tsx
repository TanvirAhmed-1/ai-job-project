"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "react-hot-toast";
import {
  Play,
  Settings,
  LogOut,
  Mail,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  ChevronRight,
  Loader2,
  Bot,
  Search,
  Filter,
  Info,
  Send,
  Sparkles,
  Terminal,
  X,
  FileText,
  Briefcase,
  Globe,
  Bell,
  BellOff,
  Clock,
  Link2,
  Building2,
} from "lucide-react";

const Linkedin = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect x="2" y="9" width="4" height="12" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const Facebook = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const AlertTriangle = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

interface Job {
  id: string;
  source: string;
  title: string;
  company: string | null;
  description: string;
  url: string;
  score: number;
  coverLetter: string | null;
  tailoredCV: string | null;
  extractedEmail: string | null;
  status: string;
  postedAt: string | null;
  createdAt: string;
}

interface MatchedAlertJob {
  id: string;
  source: string;
  title: string;
  company: string | null;
  url: string;
  score: number;
}

interface LastScanResult {
  matchedJobs: MatchedAlertJob[];
  savedCount: number;
  skippedCount: number;
  minAlertScore: number;
  targetLocation: string;
  scannedAt: string;
}

const BUILTIN_SOURCES = ["ALL", "LinkedIn", "Facebook", "BDJobs", "BDJobsLive"];

function renderSourceIcon(source: string, sizeClass = "h-4 w-4") {
  switch (source) {
    case "LinkedIn":
      return <Linkedin className={`${sizeClass} text-blue-400`} />;
    case "Facebook":
      return <Facebook className={`${sizeClass} text-[#1877F2]`} />;
    case "BDJobs":
      return <Briefcase className={`${sizeClass} text-amber-400`} />;
    case "BDJobsLive":
      return <Briefcase className={`${sizeClass} text-emerald-400`} />;
    case "CompanyRadar":
      return <Building2 className={`${sizeClass} text-fuchsia-400`} />;
    default:
      return <Globe className={`${sizeClass} text-violet-400`} />;
  }
}

function getSourceBadgeBox(source: string): string {
  switch (source) {
    case "LinkedIn":
      return "bg-blue-600/10 border-blue-500/20 text-blue-400";
    case "Facebook":
      return "bg-[#1877F2]/10 border-[#1877F2]/20 text-[#1877F2]";
    case "BDJobs":
      return "bg-amber-500/10 border-amber-500/25 text-amber-400";
    case "BDJobsLive":
      return "bg-emerald-500/10 border-emerald-500/25 text-emerald-400";
    case "CompanyRadar":
      return "bg-fuchsia-500/10 border-fuchsia-500/25 text-fuchsia-300";
    default:
      return "bg-violet-500/10 border-violet-500/25 text-violet-300";
  }
}

export default function Dashboard() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [configuredCustomSources, setConfiguredCustomSources] = useState<string[]>([]);
  const [candidateName, setCandidateName] = useState("Candidate");
  const [targetLocation, setTargetLocation] = useState("Dhaka, Bangladesh");
  const [loading, setLoading] = useState(true);
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentLogs, setAgentLogs] = useState<string[]>([]);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [lastScanResult, setLastScanResult] = useState<LastScanResult | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [routerCheckComplete, setRouterCheckComplete] = useState(false);

  // Auto-monitor state
  const [autoCheckMinutes, setAutoCheckMinutes] = useState<number>(0);
  const [desktopNotifyEnabled, setDesktopNotifyEnabled] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);
  const agentRunningRef = useRef(false);

  // Active Job Review Modal State
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [copiedType, setCopiedType] = useState<"cover" | "cv" | string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [attachUploadedCv, setAttachUploadedCv] = useState(true);
  const [attachTailoredCv, setAttachTailoredCv] = useState(false);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [emailForm, setEmailForm] = useState({
    subject: "",
    email: "",
    body: "",
  });

  const router = useRouter();

  const fetchDashboardData = useCallback(async () => {
    try {
      const authRes = await fetch("/api/auth");
      if (!authRes.ok) {
        router.push("/login");
        return;
      }
      setRouterCheckComplete(true);

      const [jobsRes, configRes] = await Promise.all([
        fetch("/api/jobs"),
        fetch("/api/config"),
      ]);

      if (jobsRes.ok) {
        const data = await jobsRes.json();
        setJobs(data.jobs || []);
      }

      if (configRes.ok) {
        const cfg = await configRes.json();
        if (cfg.candidateName) setCandidateName(cfg.candidateName);
        if (cfg.location) setTargetLocation(cfg.location);
        if (Array.isArray(cfg.customSources)) {
          setConfiguredCustomSources(
            cfg.customSources
              .map((s: { name?: string }) => (typeof s?.name === "string" ? s.name.trim() : ""))
              .filter(Boolean)
          );
        }
      }
    } catch (err) {
      console.error("Error loading dashboard:", err);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    if (selectedJob) {
      setEmailForm({
        email: selectedJob.extractedEmail || "",
        subject: `Application for ${selectedJob.title} - ${candidateName}`,
        body: selectedJob.coverLetter || "",
      });
      setAttachUploadedCv(true);
      setAttachTailoredCv(false);
    }
  }, [selectedJob, candidateName]);

  const handleToggleDesktopNotify = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.error("Your browser does not support desktop notifications.");
      return;
    }

    if (desktopNotifyEnabled) {
      setDesktopNotifyEnabled(false);
      toast("Desktop notifications paused.");
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      setDesktopNotifyEnabled(true);
      toast.success("Desktop notifications enabled!");
    } else {
      toast.error("Notification permission denied by browser.");
    }
  };

  const handleRunAgent = useCallback(
    async (silent = false) => {
      if (agentRunningRef.current) return;
      agentRunningRef.current = true;
      setAgentRunning(true);
      if (!silent) {
        setAgentLogs([
          "Initializing AI Job Agent...",
          "Parsing CV and checking enabled sources (LinkedIn, Facebook, BDJobs, BDJobsLive)...",
        ]);
        setShowLogsModal(true);
      }

      try {
        const res = await fetch("/api/scrape-and-process", { method: "POST" });
        const data = await res.json();

        if (res.ok) {
          setAgentLogs(data.logs || ["Done."]);
          const matchedJobs: MatchedAlertJob[] = data.matchedJobs || [];
          setLastScanResult({
            matchedJobs,
            savedCount: data.savedCount || 0,
            skippedCount: data.skippedCount || 0,
            minAlertScore: data.minAlertScore || 6,
            targetLocation: data.targetLocation || targetLocation,
            scannedAt: new Date().toLocaleTimeString(),
          });

          await fetchDashboardData();

          if (matchedJobs.length > 0) {
            toast.success(
              `${matchedJobs.length} new matching job(s) found for ${data.targetLocation || targetLocation}!`,
              { duration: 6000 }
            );
            if (
              desktopNotifyEnabled &&
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              const top = matchedJobs[0];
              const notification = new Notification(
                `${matchedJobs.length} New Matching Job(s) Found!`,
                {
                  body: `[${top.source}] ${top.title} (${top.score}/10) — Click to open post link`,
                }
              );
              notification.onclick = () => {
                window.open(top.url, "_blank", "noopener,noreferrer");
              };
            }
          } else if (!silent) {
            toast("Scan complete. No new high-match posts found.");
          }
        } else {
          setAgentLogs((prev) => [...prev, `Error: ${data.error || "Scraping failed."}`]);
          if (!silent) toast.error(data.error || "Agent scan failed.");
        }
      } catch {
        setAgentLogs((prev) => [...prev, "Connection error during agent execution."]);
        if (!silent) toast.error("Connection error during scan.");
      } finally {
        agentRunningRef.current = false;
        setAgentRunning(false);
      }
    },
    [desktopNotifyEnabled, fetchDashboardData, targetLocation]
  );

  // Periodic Auto-Check timer
  useEffect(() => {
    if (!autoCheckMinutes || autoCheckMinutes <= 0) return;
    const ms = autoCheckMinutes * 60 * 1000;
    const timer = setInterval(() => {
      handleRunAgent(true);
    }, ms);
    return () => clearInterval(timer);
  }, [autoCheckMinutes, handleRunAgent]);

  const handleStatusChange = async (jobId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });

      if (res.ok) {
        setJobs((prev) =>
          prev.map((job) => (job.id === jobId ? { ...job, status: newStatus } : job))
        );
        if (selectedJob?.id === jobId) {
          setSelectedJob((prev) => (prev ? { ...prev, status: newStatus } : null));
        }
        toast.success(`Status updated to ${newStatus}`);
      } else {
        toast.error("Failed to update job status.");
      }
    } catch (err) {
      console.error("Error updating status:", err);
      toast.error("Error updating job status.");
    }
  };

  const confirmDelete = async () => {
    if (!deletingJobId) return;

    try {
      const res = await fetch(`/api/jobs/${deletingJobId}`, { method: "DELETE" });
      if (res.ok) {
        setJobs((prev) => prev.filter((job) => job.id !== deletingJobId));
        if (selectedJob?.id === deletingJobId) setSelectedJob(null);
        toast.success("Job deleted successfully");
      } else {
        toast.error("Failed to delete job.");
      }
    } catch (err) {
      console.error("Error deleting job:", err);
      toast.error("Error deleting job.");
    } finally {
      setDeletingJobId(null);
    }
  };

  const handleRemoveDuplicates = async () => {
    setDeduplicating(true);
    try {
      const res = await fetch("/api/jobs/deduplicate", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        if (data.removedCount > 0) {
          toast.success(`Removed ${data.removedCount} duplicate job(s)!`);
          await fetchDashboardData();
        } else {
          toast.success("No duplicate jobs found!");
        }
      } else {
        toast.error(data.error || "Failed to remove duplicates.");
      }
    } catch {
      toast.error("Connection error while removing duplicates.");
    } finally {
      setDeduplicating(false);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setSendingEmail(true);

    try {
      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailForm.email,
          subject: emailForm.subject,
          body: emailForm.body,
          attachUploadedCv,
          attachTailoredCv,
          tailoredCvText: selectedJob.tailoredCV || "",
        }),
      });

      if (res.ok) {
        toast.success("Email sent successfully!");
        handleStatusChange(selectedJob.id, "APPLIED");
      } else {
        const data = await res.json();
        toast.error(`Failed to send email: ${data.error}`);
      }
    } catch {
      toast.error("Error sending email connection.");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleCopy = (text: string | null, type: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    if (type.startsWith("link-")) toast.success("Post link copied!");
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth", { method: "DELETE" });
      if (res.ok) router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  if (loading || !routerCheckComplete) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-violet-500" />
          <p className="text-slate-400 text-sm">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const totalCount = jobs.length;
  const reviewCount = jobs.filter((j) => j.status === "REVIEW").length;
  const appliedCount = jobs.filter((j) => j.status === "APPLIED").length;
  const pendingCount = jobs.filter((j) => j.status === "PENDING").length;

  const sourceOptions = Array.from(
    new Set([
      ...BUILTIN_SOURCES,
      ...configuredCustomSources,
      ...jobs.map((j) => j.source).filter(Boolean),
    ])
  );

  const filteredJobs = jobs.filter((job) => {
    const matchesSearch =
      job.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (job.company && job.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
      job.description.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === "ALL" || job.status === statusFilter;
    const matchesSource = sourceFilter === "ALL" || job.source === sourceFilter;

    return matchesSearch && matchesStatus && matchesSource;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans selection:bg-violet-500 selection:text-white">
      <div className="absolute top-10 left-10 h-72 w-72 rounded-full bg-violet-600/5 blur-[100px] pointer-events-none" />
      <div className="absolute bottom-10 right-10 h-72 w-72 rounded-full bg-indigo-600/5 blur-[100px] pointer-events-none" />

      {/* Top Navbar */}
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 shadow-md shadow-violet-500/10 border border-violet-400/20">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-extrabold text-md tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
                Job Agent
              </span>
              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                {targetLocation}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Auto-Check Selector */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={autoCheckMinutes}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setAutoCheckMinutes(val);
                  if (val > 0) toast.success(`Auto-Check enabled: every ${val} min`);
                  else toast("Auto-Check turned off");
                }}
                className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
                title="Automatically scan websites periodically while this tab is open"
              >
                <option value={0} className="bg-slate-900">Auto: Off</option>
                <option value={15} className="bg-slate-900">Auto: 15m</option>
                <option value={30} className="bg-slate-900">Auto: 30m</option>
                <option value={60} className="bg-slate-900">Auto: 60m</option>
              </select>
            </div>

            {/* Desktop Alert Toggle */}
            <button
              onClick={handleToggleDesktopNotify}
              title={desktopNotifyEnabled ? "Desktop alerts active" : "Enable browser notifications for matching jobs"}
              className={`p-2 rounded-xl border transition-all cursor-pointer ${
                desktopNotifyEnabled
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              {desktopNotifyEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            <button
              onClick={() => handleRunAgent(false)}
              disabled={agentRunning}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-500/20 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              {agentRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Scanning...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  <span>Run Agent Now</span>
                </>
              )}
            </button>

            <Link
              href="/companies"
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl bg-fuchsia-950/30 border border-fuchsia-500/20 text-fuchsia-300 hover:text-white hover:bg-fuchsia-900/40 transition-all"
            >
              <Building2 className="h-4 w-4" />
              <span className="hidden sm:inline">Companies</span>
            </Link>

            <Link
              href="/config"
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-all"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Settings</span>
            </Link>

            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-xl bg-red-950/20 border border-red-500/10 text-red-400 hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {/* New Matching Jobs Alert Banner */}
        {lastScanResult && (
          <section
            className={`mb-6 rounded-2xl border p-5 backdrop-blur-md ${
              lastScanResult.matchedJobs.length > 0
                ? "bg-emerald-950/25 border-emerald-500/30"
                : "bg-slate-900/50 border-slate-800"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Bell
                    className={`h-4 w-4 ${
                      lastScanResult.matchedJobs.length > 0 ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  <h2 className="text-sm font-bold text-white">
                    {lastScanResult.matchedJobs.length > 0
                      ? `${lastScanResult.matchedJobs.length} New Matching Job Post(s) Found for Your CV & ${lastScanResult.targetLocation}!`
                      : `No new matching job posts found (score >= ${lastScanResult.minAlertScore}/10) in this scan.`}
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Last checked at {lastScanResult.scannedAt} • Saved: {lastScanResult.savedCount} • Duplicates skipped: {lastScanResult.skippedCount}
                </p>
              </div>
              <button
                onClick={() => setLastScanResult(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lastScanResult.matchedJobs.length > 0 && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {lastScanResult.matchedJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className={`shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-lg border ${getSourceBadgeBox(
                          job.source
                        )}`}
                      >
                        {renderSourceIcon(job.source, "h-3.5 w-3.5")}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{job.title}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {job.source} • {job.company || "Employer"} • Match {job.score}/10
                        </p>
                      </div>
                    </div>
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold transition-all"
                    >
                      <span>Open Post</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Statistics Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 relative overflow-hidden">
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Scraped Base
            </span>
            <span className="text-3xl font-extrabold tracking-tight">{totalCount}</span>
            <div className="absolute right-4 bottom-4 h-10 w-10 rounded-full bg-slate-800/20 flex items-center justify-center text-slate-500 text-sm">
              All
            </div>
          </div>

          <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 relative overflow-hidden">
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Review Needed
            </span>
            <span className="text-3xl font-extrabold tracking-tight text-yellow-500">{reviewCount}</span>
            <div className="absolute right-4 bottom-4 h-10 w-10 rounded-full bg-yellow-500/10 flex items-center justify-center text-yellow-500 text-sm font-semibold">
              ≥7
            </div>
          </div>

          <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 relative overflow-hidden">
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Applied Opportunities
            </span>
            <span className="text-3xl font-extrabold tracking-tight text-emerald-500">{appliedCount}</span>
            <div className="absolute right-4 bottom-4 h-10 w-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-500 text-sm">
              ✓
            </div>
          </div>

          <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-5 relative overflow-hidden">
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Pending Evaluation
            </span>
            <span className="text-3xl font-extrabold tracking-tight text-slate-400">{pendingCount}</span>
            <div className="absolute right-4 bottom-4 h-10 w-10 rounded-full bg-slate-800/40 flex items-center justify-center text-slate-400 text-sm">
              ⌛
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="border border-slate-900 bg-slate-900/30 backdrop-blur-md rounded-2xl p-5 mb-6 space-y-4">
          <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:max-w-xs">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-500" />
              </div>
              <input
                type="text"
                placeholder="Search title, company, description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white placeholder-slate-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <div className="flex flex-wrap rounded-lg bg-slate-950 p-1 border border-slate-800 text-xs">
                {["ALL", "REVIEW", "PENDING", "APPLIED", "REJECTED"].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                      statusFilter === st ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-950 p-1 border border-slate-800 text-xs w-fit">
              {sourceOptions.map((src) => (
                <button
                  key={src}
                  onClick={() => setSourceFilter(src)}
                  className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                    sourceFilter === src ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>

            <button
              onClick={handleRemoveDuplicates}
              disabled={deduplicating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 hover:text-amber-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
              title="Identify and delete duplicate job posts"
            >
              {deduplicating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>{deduplicating ? "Checking..." : "Remove Duplicates"}</span>
            </button>
          </div>
        </section>

        {/* Jobs Table */}
        <section className="border border-slate-900 bg-slate-900/20 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-900 bg-slate-900/40 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                  <th className="py-4 px-6">Source</th>
                  <th className="py-4 px-6">Job Details</th>
                  <th className="py-4 px-6 text-center">Match Score</th>
                  <th className="py-4 px-6">Status</th>
                  <th className="py-4 px-6 text-right">Post Link & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/60">
                {filteredJobs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-500">
                      No jobs match the current criteria. Click &quot;Run Agent Now&quot; to scan LinkedIn, Facebook, BDJobs, and BDJobsLive!
                    </td>
                  </tr>
                ) : (
                  filteredJobs.map((job) => {
                    const scoreColor =
                      job.score >= 8
                        ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
                        : job.score >= 6
                        ? "text-yellow-400 bg-yellow-500/10 border-yellow-500/25"
                        : "text-slate-400 bg-slate-500/10 border-slate-500/25";

                    const statusBadge =
                      job.status === "REVIEW"
                        ? "bg-yellow-950/30 text-yellow-400 border border-yellow-500/20"
                        : job.status === "APPLIED"
                        ? "bg-emerald-950/30 text-emerald-400 border border-emerald-500/20"
                        : job.status === "REJECTED"
                        ? "bg-red-950/30 text-red-400 border border-red-500/20"
                        : "bg-slate-900 text-slate-400 border border-slate-800";

                    return (
                      <tr key={job.id} className="hover:bg-slate-900/30 transition-colors group">
                        <td className="py-4 px-6">
                          <div className="flex items-center">
                            <div
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border ${getSourceBadgeBox(
                                job.source
                              )}`}
                            >
                              {renderSourceIcon(job.source)}
                            </div>
                            <span className="ml-2.5 text-xs font-semibold text-slate-300 truncate max-w-[95px]">
                              {job.source}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-6 max-w-sm sm:max-w-md">
                          <div className="flex flex-col">
                            <a
                              href={job.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-slate-100 hover:text-violet-300 line-clamp-1 transition-colors"
                            >
                              {job.title}
                            </a>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                              <span>{job.company || "Unknown Company"}</span>
                              {job.postedAt && (
                                <>
                                  <span className="text-slate-700">•</span>
                                  <span className="text-[10px] text-slate-500">
                                    Posted:{" "}
                                    {new Date(job.postedAt).toLocaleDateString(undefined, {
                                      month: "short",
                                      day: "numeric",
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-6 text-center">
                          <span
                            className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold border ${scoreColor}`}
                          >
                            {job.score}
                          </span>
                        </td>

                        <td className="py-4 px-6">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge}`}>
                            {job.status}
                          </span>
                        </td>

                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <a
                              href={job.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600/15 hover:bg-violet-600/30 border border-violet-500/30 text-violet-300 hover:text-white transition-all"
                              title="Open original job post link"
                            >
                              <span>Post Link</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>

                            <button
                              onClick={() => handleCopy(job.url, `link-${job.id}`)}
                              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900/50 hover:bg-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
                              title="Copy job post link"
                            >
                              {copiedType === `link-${job.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Link2 className="h-3.5 w-3.5" />
                              )}
                            </button>

                            <button
                              onClick={() => setSelectedJob(job)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 hover:text-white transition-all cursor-pointer"
                            >
                              <span>Review</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>

                            <button
                              onClick={() => setDeletingJobId(job.id)}
                              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900/50 hover:bg-red-950/20 hover:border-red-950 hover:text-red-400 text-slate-500 transition-all cursor-pointer"
                              title="Delete record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Terminal Log Console Modal */}
      {showLogsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="border border-slate-800 bg-slate-950 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-violet-500" />
                <span className="font-semibold text-slate-200">Agent Action Output</span>
              </div>
              {!agentRunning && (
                <button
                  onClick={() => setShowLogsModal(false)}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="p-6 font-mono text-xs text-slate-300 h-96 overflow-y-auto space-y-2.5 bg-black scrollbar-thin select-text">
              {agentLogs.map((log, i) => (
                <div
                  key={i}
                  className={
                    log.includes("ERROR:") || log.includes("Error:")
                      ? "text-red-400"
                      : log.includes("SUCCESS:")
                      ? "text-emerald-400"
                      : log.includes("WARNING:")
                      ? "text-yellow-400"
                      : "text-slate-300"
                  }
                >
                  {log}
                </div>
              ))}
              {agentRunning && (
                <div className="flex items-center gap-2 text-violet-400 pt-2 border-t border-slate-900">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Agent is scanning LinkedIn, Facebook, BDJobs, and BDJobsLive...</span>
                </div>
              )}
            </div>

            <div className="px-6 py-3 bg-slate-900 border-t border-slate-800 flex justify-end">
              <button
                disabled={agentRunning}
                onClick={() => setShowLogsModal(false)}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Close Logs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Review Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-3xl bg-slate-950 border-l border-slate-900 h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-250 select-text">
            <div className="p-6 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`h-9 w-9 rounded-lg border flex items-center justify-center ${getSourceBadgeBox(
                    selectedJob.source
                  )}`}
                >
                  {renderSourceIcon(selectedJob.source, "h-4.5 w-4.5")}
                </div>
                <div>
                  <h3 className="font-semibold text-slate-100 line-clamp-1">{selectedJob.title}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{selectedJob.source}</span>
                    <span className="text-slate-700">•</span>
                    <span>{selectedJob.company || "Unknown Company"}</span>
                    {selectedJob.postedAt && (
                      <>
                        <span className="text-slate-700">•</span>
                        <span>
                          Posted:{" "}
                          {new Date(selectedJob.postedAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedJob(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-thin">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-900/50 border border-slate-900 rounded-2xl flex flex-col items-center justify-center">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">
                    Match Score
                  </span>
                  <div className="flex items-baseline">
                    <span className="text-4xl font-extrabold text-violet-400">{selectedJob.score}</span>
                    <span className="text-sm text-slate-500">/10</span>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1">CV + Location Match</span>
                </div>

                <div className="p-4 bg-slate-900/50 border border-slate-900 rounded-2xl flex flex-col justify-between md:col-span-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                      Status Workflow
                    </span>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Move the status along based on your progress.
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 mt-2 bg-black/40 p-1 border border-slate-900 rounded-xl text-[10px] font-bold">
                    {["PENDING", "REVIEW", "APPLIED", "REJECTED"].map((st) => (
                      <button
                        key={st}
                        onClick={() => handleStatusChange(selectedJob.id, st)}
                        className={`py-1.5 rounded-lg text-center transition-all cursor-pointer ${
                          selectedJob.status === st
                            ? st === "APPLIED"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : st === "REJECTED"
                              ? "bg-red-500/10 text-red-400 border border-red-500/20"
                              : "bg-violet-500/10 text-violet-400 border border-violet-500/20"
                            : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 bg-slate-900/30 border border-slate-900 rounded-xl text-xs gap-3">
                <div className="truncate text-slate-400">
                  Post URL: <span className="font-mono text-slate-300">{selectedJob.url}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleCopy(selectedJob.url, "modal-link")}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                  >
                    {copiedType === "modal-link" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Link2 className="h-3 w-3" />
                    )}
                    <span>Copy</span>
                  </button>
                  <a
                    href={selectedJob.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
                  >
                    <span>Open Post</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {selectedJob.score >= 6 ? (
                <div className="space-y-6">
                  {selectedJob.coverLetter && (
                    <div className="border border-slate-900 bg-slate-900/20 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-3.5">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4.5 w-4.5 text-violet-400" />
                          <h4 className="font-semibold text-sm">Tailored Cover Letter</h4>
                        </div>
                        <button
                          onClick={() => handleCopy(selectedJob.coverLetter, "cover")}
                          className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-slate-800 hover:bg-slate-900 text-slate-400 hover:text-white transition-all cursor-pointer"
                        >
                          {copiedType === "cover" ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Letter</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="bg-slate-950/80 border border-slate-900 p-4 rounded-xl text-xs font-sans text-slate-300 whitespace-pre-wrap leading-relaxed select-text scrollbar-thin max-h-60 overflow-y-auto">
                        {selectedJob.coverLetter}
                      </pre>
                    </div>
                  )}

                  {selectedJob.tailoredCV && (
                    <div className="border border-slate-900 bg-slate-900/20 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-3.5">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4.5 w-4.5 text-violet-400" />
                          <h4 className="font-semibold text-sm">Tailored CV Content</h4>
                        </div>
                        <button
                          onClick={() => handleCopy(selectedJob.tailoredCV, "cv")}
                          className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-slate-800 hover:bg-slate-900 text-slate-400 hover:text-white transition-all cursor-pointer"
                        >
                          {copiedType === "cv" ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy CV Text</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="bg-slate-950/80 border border-slate-900 p-4 rounded-xl text-xs font-mono text-slate-400 whitespace-pre-wrap select-text scrollbar-thin max-h-60 overflow-y-auto">
                        {selectedJob.tailoredCV}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 bg-slate-900/20 border border-slate-900 rounded-xl text-xs text-slate-500 flex items-start gap-2">
                  <Info className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    No tailored CV or cover letter was generated because the match score was below 6.
                  </span>
                </div>
              )}

              {selectedJob.extractedEmail ? (
                <div className="border border-emerald-500/10 bg-emerald-500/2 rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-emerald-400 mb-4">
                    <Mail className="h-4.5 w-4.5" />
                    <h4 className="font-semibold text-sm">Send Application Email</h4>
                  </div>

                  <form onSubmit={handleSendEmail} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1.5">
                          Recipient Email
                        </label>
                        <input
                          type="email"
                          required
                          value={emailForm.email}
                          onChange={(e) => setEmailForm({ ...emailForm, email: e.target.value })}
                          className="block w-full py-1.5 px-3 text-xs bg-slate-950/80 border border-slate-800 rounded-lg text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1.5">
                          Subject Line
                        </label>
                        <input
                          type="text"
                          required
                          value={emailForm.subject}
                          onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
                          className="block w-full py-1.5 px-3 text-xs bg-slate-950/80 border border-slate-800 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1.5">
                        Email Message Body
                      </label>
                      <textarea
                        required
                        value={emailForm.body}
                        onChange={(e) => setEmailForm({ ...emailForm, body: e.target.value })}
                        rows={6}
                        className="block w-full py-2 px-3 text-xs bg-slate-950/80 border border-slate-800 rounded-lg text-slate-300 font-sans leading-relaxed"
                      />
                    </div>

                    <div className="space-y-3 p-3.5 bg-slate-950/60 rounded-xl border border-slate-900">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Attachment Options
                      </span>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white">
                          <input
                            type="checkbox"
                            checked={attachUploadedCv}
                            onChange={(e) => setAttachUploadedCv(e.target.checked)}
                            className="rounded border-slate-800 text-violet-600 focus:ring-violet-500 bg-slate-950 h-4 w-4 cursor-pointer"
                          />
                          <span>Attach Uploaded CV PDF (from settings)</span>
                        </label>
                        {selectedJob.tailoredCV && (
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white">
                            <input
                              type="checkbox"
                              checked={attachTailoredCv}
                              onChange={(e) => setAttachTailoredCv(e.target.checked)}
                              className="rounded border-slate-800 text-violet-600 focus:ring-violet-500 bg-slate-950 h-4 w-4 cursor-pointer"
                            />
                            <span>Attach AI Tailored CV Text (Tailored_Resume.txt)</span>
                          </label>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={sendingEmail}
                      className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                    >
                      {sendingEmail ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Dispatching Mail...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3 w-3" />
                          <span>Send Mail via Nodemailer</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="p-4 bg-slate-900/20 border border-slate-900 rounded-xl text-xs text-slate-400 space-y-3">
                  <div className="flex items-start gap-2">
                    <Mail className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-semibold text-slate-300 block">
                        No Email Address Extracted
                      </span>
                      <p className="text-slate-500 leading-relaxed">
                        Apply directly using the official job post link below.
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-900/60 flex justify-end">
                    <a
                      href={selectedJob.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-500 text-white"
                    >
                      <span>Apply on Official Website</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )}

              <div className="border border-slate-900 bg-slate-900/20 rounded-2xl p-5">
                <h4 className="font-semibold text-sm mb-3">Raw Job Description</h4>
                <div className="bg-slate-950/50 border border-slate-900 p-4 rounded-xl text-xs text-slate-400 whitespace-pre-wrap select-text max-h-80 overflow-y-auto leading-relaxed scrollbar-thin">
                  {selectedJob.description}
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
              <button
                onClick={() => setDeletingJobId(selectedJob.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-red-500/20 bg-red-950/20 hover:bg-red-950/40 text-red-400 transition-all cursor-pointer font-semibold"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Post</span>
              </button>

              <button
                onClick={() => setSelectedJob(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Close Review
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingJobId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md border border-slate-900 bg-slate-950 rounded-2xl overflow-hidden shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 className="text-lg font-bold text-slate-200">Confirm Deletion</h3>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Are you sure you want to delete this job record?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setDeletingJobId(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-500 text-white cursor-pointer"
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
