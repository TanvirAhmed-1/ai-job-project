"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "react-hot-toast";
import {
  Building2,
  Play,
  Plus,
  Trash2,
  ExternalLink,
  Search,
  Loader2,
  Settings,
  LogOut,
  Terminal,
  X,
  Link2,
  Check,
  Bell,
  Sparkles,
  Copy,
  FileText,
  MapPin,
  Briefcase,
  Globe,
  Crosshair,
} from "lucide-react";

interface TargetCompany {
  id: string;
  name: string;
  aliases: string[];
  careerUrl: string;
  category: string;
  location: string;
  enabled: boolean;
  lastScannedAt?: string | null;
}

interface CompanyJob {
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
  matchedCompanyId?: string | null;
  matchedCompanyName?: string | null;
}

interface MatchedAlertJob {
  id: string;
  source: string;
  title: string;
  company: string | null;
  url: string;
  score: number;
}

const CATEGORIES = [
  "ALL",
  "Software House",
  "Global R&D",
  "Product / SaaS",
  "FinTech",
  "EdTech",
  "Custom",
];

function getSourceStyle(source: string): string {
  switch (source) {
    case "LinkedIn":
      return "bg-blue-600/10 border-blue-500/25 text-blue-300";
    case "BDJobs":
      return "bg-amber-500/10 border-amber-500/25 text-amber-300";
    case "BDJobsLive":
      return "bg-emerald-500/10 border-emerald-500/25 text-emerald-300";
    case "CompanyRadar":
      return "bg-fuchsia-500/10 border-fuchsia-500/25 text-fuchsia-300";
    default:
      return "bg-violet-500/10 border-violet-500/25 text-violet-300";
  }
}

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<TargetCompany[]>([]);
  const [jobs, setJobs] = useState<CompanyJob[]>([]);
  const [jobCountByCompanyId, setJobCountByCompanyId] = useState<Record<string, number>>({});
  const [targetLocation, setTargetLocation] = useState("Dhaka, Bangladesh");
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [targetedOnly, setTargetedOnly] = useState(false);
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState<string | null>(null);

  // Add company form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCareerUrl, setNewCareerUrl] = useState("");
  const [newCategory, setNewCategory] = useState("Software House");
  const [newLocation, setNewLocation] = useState("Dhaka, Bangladesh");
  const [newAliases, setNewAliases] = useState("");
  const [adding, setAdding] = useState(false);

  // Scan state
  const [scanningId, setScanningId] = useState<string | null>(null); // "ALL" or company.id
  const [scanLogs, setScanLogs] = useState<string[]>([]);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [lastMatches, setLastMatches] = useState<{
    matchedJobs: MatchedAlertJob[];
    savedCount: number;
    skippedCount: number;
    scannedCount: number;
  } | null>(null);

  // Inspect job modal
  const [selectedJob, setSelectedJob] = useState<CompanyJob | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const router = useRouter();

  const fetchData = useCallback(async () => {
    try {
      const authRes = await fetch("/api/auth");
      if (!authRes.ok) {
        router.push("/login");
        return;
      }

      const res = await fetch("/api/companies");
      if (res.ok) {
        const data = await res.json();
        setCompanies(data.companies || []);
        setJobs(data.jobs || []);
        setJobCountByCompanyId(data.jobCountByCompanyId || {});
        if (data.targetLocation) setTargetLocation(data.targetLocation);
      } else {
        toast.error("Failed to load target companies.");
      }
    } catch (err) {
      console.error("Error loading companies:", err);
      toast.error("Connection error loading companies.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleToggleCompany = async (company: TargetCompany) => {
    const nextEnabled = !company.enabled;
    setCompanies((prev) =>
      prev.map((c) => (c.id === company.id ? { ...c, enabled: nextEnabled } : c))
    );

    try {
      const res = await fetch("/api/companies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: company.id, enabled: nextEnabled }),
      });
      if (!res.ok) {
        throw new Error("Update failed");
      }
      toast.success(
        nextEnabled
          ? `Targeting "${company.name}"`
          : `Stopped targeting "${company.name}"`
      );
    } catch {
      setCompanies((prev) =>
        prev.map((c) => (c.id === company.id ? { ...c, enabled: !nextEnabled } : c))
      );
      toast.error("Failed to update company target status.");
    }
  };

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error("Company name is required.");
      return;
    }

    setAdding(true);
    try {
      const res = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          careerUrl: newCareerUrl.trim(),
          category: newCategory,
          location: newLocation.trim() || targetLocation,
          aliases: newAliases.trim(),
          enabled: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.company) {
        setCompanies((prev) => [data.company, ...prev]);
        setNewName("");
        setNewCareerUrl("");
        setNewAliases("");
        setShowAddForm(false);
        toast.success(`Added "${data.company.name}" to your target radar!`);
      } else {
        toast.error(data.error || "Could not add company.");
      }
    } catch {
      toast.error("Network error while adding company.");
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteCompany = async (company: TargetCompany) => {
    try {
      const res = await fetch(`/api/companies?id=${encodeURIComponent(company.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCompanies((prev) => prev.filter((c) => c.id !== company.id));
        if (selectedCompanyFilter === company.id) setSelectedCompanyFilter(null);
        toast.success(`Removed "${company.name}"`);
      } else {
        toast.error("Failed to remove company.");
      }
    } catch {
      toast.error("Network error while removing company.");
    }
  };

  const handleScan = async (companyIds?: string[]) => {
    const label = companyIds && companyIds.length === 1 ? companyIds[0] : "ALL";
    setScanningId(label);
    setScanLogs([
      label === "ALL"
        ? "Initializing Top BD Company Radar scan for all targeted companies..."
        : "Initializing single-company scan across Career Portal, BDJobs & LinkedIn...",
    ]);
    setShowLogsModal(true);

    try {
      const res = await fetch("/api/companies/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(companyIds ? { companyIds } : {}),
      });
      const data = await res.json();

      if (res.ok) {
        setScanLogs(data.logs || ["Scan complete."]);
        setLastMatches({
          matchedJobs: data.matchedJobs || [],
          savedCount: data.savedCount || 0,
          skippedCount: data.skippedCount || 0,
          scannedCount: data.scannedCount || 0,
        });
        await fetchData();

        if ((data.matchedJobs || []).length > 0) {
          toast.success(
            `Found ${data.matchedJobs.length} new matching job(s) from targeted companies!`,
            { duration: 6000 }
          );
        } else {
          toast("Company scan complete. No new high-match openings found.");
        }
      } else {
        setScanLogs((prev) => [...prev, `ERROR: ${data.error || "Scan failed."}`]);
        toast.error(data.error || "Company scan failed.");
      }
    } catch {
      setScanLogs((prev) => [...prev, "ERROR: Connection error during company scan."]);
      toast.error("Connection error during scan.");
    } finally {
      setScanningId(null);
    }
  };

  const handleCopy = (text: string | null, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    if (key.startsWith("link-")) toast.success("Post link copied!");
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth", { method: "DELETE" });
      if (res.ok) router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-violet-500" />
          <p className="text-slate-400 text-sm">Loading Top BD Companies Radar...</p>
        </div>
      </div>
    );
  }

  const targetedCount = companies.filter((c) => c.enabled).length;

  const filteredCompanies = companies.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.aliases || []).some((a) => a.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory = categoryFilter === "ALL" || c.category === categoryFilter;
    const matchesTargeted = !targetedOnly || c.enabled;
    return matchesSearch && matchesCategory && matchesTargeted;
  });

  const selectedCompanyObj = selectedCompanyFilter
    ? companies.find((c) => c.id === selectedCompanyFilter) || null
    : null;

  const visibleJobs = selectedCompanyFilter
    ? jobs.filter((j) => j.matchedCompanyId === selectedCompanyFilter)
    : jobs;

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans selection:bg-violet-500 selection:text-white">
      <div className="absolute top-10 left-10 h-72 w-72 rounded-full bg-fuchsia-600/5 blur-[110px] pointer-events-none" />
      <div className="absolute bottom-10 right-10 h-72 w-72 rounded-full bg-violet-600/5 blur-[110px] pointer-events-none" />

      {/* Top Navbar */}
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-gradient-to-tr from-fuchsia-600 to-violet-600 shadow-md shadow-fuchsia-500/15 border border-fuchsia-400/20">
              <Building2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-extrabold text-md tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
                Top Companies Radar
              </span>
              <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-fuchsia-500/10 border border-fuchsia-500/20 text-fuchsia-300">
                {targetedCount} Targeted
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="text-xs sm:text-sm font-medium text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-slate-900 transition-colors"
            >
              Dashboard
            </Link>
            <Link
              href="/config"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-all"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Settings</span>
            </Link>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm rounded-xl bg-red-950/20 border border-red-500/10 text-red-400 hover:bg-red-950/40 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Hero / Action Bar */}
        <section className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crosshair className="h-5 w-5 text-fuchsia-400" />
              <h1 className="text-xl font-bold text-white">
                Bangladesh Top Software Companies Job Finder
              </h1>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl">
              Target your dream companies below. Scanning checks each company&apos;s{" "}
              <strong className="text-slate-200">direct career portal</strong>,{" "}
              <strong className="text-slate-200">BDJobs</strong>, and{" "}
              <strong className="text-slate-200">LinkedIn</strong>, matches openings against your CV, and sends instant alerts with direct post links (including Telegram if configured in Settings).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Company</span>
            </button>

            <button
              onClick={() => handleScan()}
              disabled={!!scanningId || targetedCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:from-fuchsia-500 hover:to-violet-500 text-white shadow-lg shadow-fuchsia-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {scanningId === "ALL" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Scanning...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  <span>Scan All Targeted ({targetedCount})</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Add Custom Target Company Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddCompany}
            className="border border-fuchsia-500/30 bg-slate-900/60 backdrop-blur-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-fuchsia-400" />
                Add a Custom Target Company
              </h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. TigerIT Bangladesh"
                  className="w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Career Page URL (Optional)
                </label>
                <input
                  type="text"
                  value={newCareerUrl}
                  onChange={(e) => setNewCareerUrl(e.target.value)}
                  placeholder="https://company.com/careers"
                  className="w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
                >
                  {CATEGORIES.filter((c) => c !== "ALL").map((cat) => (
                    <option key={cat} value={cat} className="bg-slate-900">
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Dhaka, Bangladesh"
                  className="w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Search Aliases (Optional, comma-separated)
                </label>
                <input
                  type="text"
                  value={newAliases}
                  onChange={(e) => setNewAliases(e.target.value)}
                  placeholder="e.g. bs23, brain station"
                  className="w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-800 text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer disabled:opacity-50"
              >
                {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Save Target Company</span>
              </button>
            </div>
          </form>
        )}

        {/* Post-scan Match Alert Banner */}
        {lastMatches && (
          <section
            className={`rounded-2xl border p-5 backdrop-blur-md ${
              lastMatches.matchedJobs.length > 0
                ? "bg-emerald-950/25 border-emerald-500/30"
                : "bg-slate-900/50 border-slate-800"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Bell
                    className={`h-4 w-4 ${
                      lastMatches.matchedJobs.length > 0 ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  {lastMatches.matchedJobs.length > 0
                    ? `${lastMatches.matchedJobs.length} New Matching Opening(s) Found Across ${lastMatches.scannedCount} Targeted Company/Companies!`
                    : `Scanned ${lastMatches.scannedCount} company/companies — no new high-match openings found.`}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Saved: {lastMatches.savedCount} • Duplicates skipped: {lastMatches.skippedCount}
                </p>
              </div>
              <button
                onClick={() => setLastMatches(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lastMatches.matchedJobs.length > 0 && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {lastMatches.matchedJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{job.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {job.company || "Company"} • {job.source} • Match {job.score}/10
                      </p>
                    </div>
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold"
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

        {/* Filter Controls */}
        <section className="border border-slate-900 bg-slate-900/30 backdrop-blur-md rounded-2xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
            <div className="relative w-full md:max-w-xs">
              <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search company name..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
              />
            </div>

            <button
              onClick={() => setTargetedOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                targetedOnly
                  ? "bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-300"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Targeted Only ({targetedCount})</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  categoryFilter === cat
                    ? "bg-slate-800 text-white"
                    : "bg-slate-950 text-slate-400 hover:text-white border border-slate-800/80"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {/* Companies Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCompanies.map((company) => {
            const jobCount = jobCountByCompanyId[company.id] || 0;
            const isScanningThis = scanningId === company.id;
            const isSelected = selectedCompanyFilter === company.id;

            return (
              <div
                key={company.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                  isSelected
                    ? "bg-slate-900/80 border-fuchsia-500/60"
                    : company.enabled
                    ? "bg-slate-900/50 border-violet-500/30"
                    : "bg-slate-900/25 border-slate-800/80 opacity-80 hover:opacity-100"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-white truncate">{company.name}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                          {company.category}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                          <MapPin className="h-2.5 w-2.5" />
                          {company.location}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleCompany(company)}
                      title={company.enabled ? "Stop targeting company" : "Target this company"}
                      className={`shrink-0 inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                        company.enabled ? "bg-fuchsia-600" : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          company.enabled ? "translate-x-4.5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {company.careerUrl && (
                    <a
                      href={company.careerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-violet-300 font-mono truncate max-w-full"
                    >
                      <Globe className="h-3 w-3 shrink-0" />
                      <span className="truncate">{company.careerUrl.replace(/^https?:\/\//, "")}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    </a>
                  )}

                  {company.lastScannedAt && (
                    <p className="text-[10px] text-slate-500">
                      Last scanned: {new Date(company.lastScannedAt).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCompanyFilter(isSelected ? null : company.id)
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-fuchsia-500/20 border-fuchsia-500/40 text-fuchsia-200"
                        : jobCount > 0
                        ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Briefcase className="h-3 w-3" />
                    <span>{jobCount} Job{jobCount === 1 ? "" : "s"}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!!scanningId}
                      onClick={() => handleScan([company.id])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/30 text-violet-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isScanningThis ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3 fill-current" />
                      )}
                      <span>Scan</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCompany(company)}
                      title="Remove from watchlist"
                      className="p-1.5 rounded-lg border border-slate-800 bg-slate-950 hover:bg-red-950/30 hover:border-red-500/30 text-slate-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Company Openings Table */}
        <section className="border border-slate-900 bg-slate-900/25 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-slate-900/40 border-b border-slate-900 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">
                {selectedCompanyObj
                  ? `Openings at ${selectedCompanyObj.name}`
                  : "All Openings Found from Target Companies"}
              </h2>
              <p className="text-[11px] text-slate-400">
                Showing {visibleJobs.length} saved opening(s) across Career Portals, BDJobs &amp; LinkedIn.
              </p>
            </div>
            {selectedCompanyObj && (
              <button
                onClick={() => setSelectedCompanyFilter(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                <X className="h-3 w-3" />
                <span>Show All Companies</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-900 bg-slate-900/30 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                  <th className="py-3.5 px-6">Company</th>
                  <th className="py-3.5 px-6">Role &amp; Source</th>
                  <th className="py-3.5 px-6 text-center">Match</th>
                  <th className="py-3.5 px-6 text-right">Post Link &amp; Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/60">
                {visibleJobs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-500 text-xs">
                      No openings saved yet for {selectedCompanyObj ? selectedCompanyObj.name : "your target companies"}. Click &quot;Scan&quot; on any company or &quot;Scan All Targeted&quot; above!
                    </td>
                  </tr>
                ) : (
                  visibleJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-900/30 transition-colors">
                      <td className="py-3.5 px-6 text-xs font-semibold text-slate-200">
                        {job.matchedCompanyName || job.company || "Company"}
                      </td>
                      <td className="py-3.5 px-6">
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-white hover:text-violet-300 line-clamp-1"
                        >
                          {job.title}
                        </a>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold border ${getSourceStyle(
                              job.source
                            )}`}
                          >
                            {job.source}
                          </span>
                          {job.postedAt && (
                            <span className="text-[10px] text-slate-500">
                              Posted {new Date(job.postedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-center">
                        <span
                          className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold border ${
                            job.score >= 8
                              ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
                              : job.score >= 6
                              ? "text-yellow-400 bg-yellow-500/10 border-yellow-500/25"
                              : "text-slate-400 bg-slate-500/10 border-slate-500/25"
                          }`}
                        >
                          {job.score}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/30 text-violet-200"
                          >
                            <span>Post Link</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            onClick={() => handleCopy(job.url, `link-${job.id}`)}
                            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
                            title="Copy post link"
                          >
                            {copiedKey === `link-${job.id}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Link2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => setSelectedJob(job)}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Live Logs Modal */}
      {showLogsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="border border-slate-800 bg-slate-950 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-fuchsia-400" />
                <span className="font-semibold text-slate-200">Company Radar Output</span>
              </div>
              {!scanningId && (
                <button
                  onClick={() => setShowLogsModal(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
            <div className="p-6 font-mono text-xs text-slate-300 h-96 overflow-y-auto space-y-2 bg-black select-text">
              {scanLogs.map((log, i) => (
                <div
                  key={i}
                  className={
                    log.includes("ERROR:")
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
              {scanningId && (
                <div className="flex items-center gap-2 text-fuchsia-400 pt-2 border-t border-slate-900">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Scanning Career Portals, BDJobs &amp; LinkedIn...</span>
                </div>
              )}
            </div>
            <div className="px-6 py-3 bg-slate-900 border-t border-slate-800 flex justify-end">
              <button
                disabled={!!scanningId}
                onClick={() => setShowLogsModal(false)}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Close Logs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Details Drawer Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-slate-950 border-l border-slate-900 h-full flex flex-col shadow-2xl select-text">
            <div className="p-6 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-white truncate">{selectedJob.title}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedJob.company || "Company"} • {selectedJob.source} • Match {selectedJob.score}/10
                </p>
              </div>
              <button
                onClick={() => setSelectedJob(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/40 border border-slate-800 text-xs">
                <span className="truncate font-mono text-slate-300">{selectedJob.url}</span>
                <a
                  href={selectedJob.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
                >
                  <span>Open Post</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {selectedJob.coverLetter && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/20 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-violet-400" />
                      Tailored Cover Letter
                    </span>
                    <button
                      onClick={() => handleCopy(selectedJob.coverLetter, "cover")}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {copiedKey === "cover" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedKey === "cover" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed font-sans max-h-60 overflow-y-auto">
                    {selectedJob.coverLetter}
                  </pre>
                </div>
              )}

              {selectedJob.tailoredCV && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/20 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-violet-400" />
                      Tailored CV
                    </span>
                    <button
                      onClick={() => handleCopy(selectedJob.tailoredCV, "cv")}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {copiedKey === "cv" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedKey === "cv" ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="text-xs text-slate-400 whitespace-pre-wrap font-mono max-h-60 overflow-y-auto">
                    {selectedJob.tailoredCV}
                  </pre>
                </div>
              )}

              <div className="rounded-2xl border border-slate-800 bg-slate-900/20 p-4 space-y-2">
                <h4 className="text-xs font-bold text-white">Job Description</h4>
                <div className="text-xs text-slate-400 whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto">
                  {selectedJob.description}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
