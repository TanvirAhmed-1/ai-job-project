"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "react-hot-toast";
import {
  FileText,
  Sliders,
  ArrowLeft,
  Save,
  LogOut,
  Sparkles,
  Loader2,
  Tag,
  CheckCircle,
  AlertCircle,
  Globe,
  Bell,
  Briefcase,
  Mail,
  Upload,
  MapPin,
  Plus,
  Trash2,
  ExternalLink,
} from "lucide-react";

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

interface SourceToggles {
  linkedin: boolean;
  facebook: boolean;
  bdjobs: boolean;
  bdjobslive: boolean;
}

interface CustomJobSource {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
}

const QUICK_ADD_SOURCES: { name: string; url: string }[] = [
  { name: "Skill.jobs", url: "https://skill.jobs/jobs" },
  { name: "NextJobz", url: "https://nextjobz.com.bd/jobs" },
  { name: "Shomvob", url: "https://shomvob.com/" },
  { name: "RemoteOK", url: "https://remoteok.com/remote-dev-jobs" },
];

const DEFAULT_SOURCES: SourceToggles = {
  linkedin: true,
  facebook: true,
  bdjobs: true,
  bdjobslive: true,
};

export default function ConfigPage() {
  const [resume, setResume] = useState("");
  const [keywords, setKeywords] = useState("");
  const [fbGroups, setFbGroups] = useState("");
  const [location, setLocation] = useState("Dhaka, Bangladesh");
  const [uploadedCvName, setUploadedCvName] = useState<string | null>(null);
  const [enableLocalScrapers, setEnableLocalScrapers] = useState(true);
  const [linkedinCookie, setLinkedinCookie] = useState("");
  const [facebookCookie, setFacebookCookie] = useState("");
  const [sources, setSources] = useState<SourceToggles>(DEFAULT_SOURCES);
  const [customSources, setCustomSources] = useState<CustomJobSource[]>([]);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [notifyEmail, setNotifyEmail] = useState("");
  const [minAlertScore, setMinAlertScore] = useState(6);
  const [telegramBotToken, setTelegramBotToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [checkingLinkedin, setCheckingLinkedin] = useState(false);
  const [checkingFacebook, setCheckingFacebook] = useState(false);
  const [linkedinStatus, setLinkedinStatus] = useState<"idle" | "valid" | "expired">("idle");
  const [facebookStatus, setFacebookStatus] = useState<"idle" | "valid" | "expired">("idle");
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const router = useRouter();

  useEffect(() => {
    async function checkAuthAndFetchData() {
      try {
        const authRes = await fetch("/api/auth");
        if (!authRes.ok) {
          router.push("/login");
          return;
        }

        const configRes = await fetch("/api/config");
        if (configRes.ok) {
          const data = await configRes.json();
          setResume(data.resume || "");
          setKeywords(data.keywords || "");
          setFbGroups(data.fbGroups || "");
          setLocation(data.location || "Dhaka, Bangladesh");
          setUploadedCvName(data.uploadedCvName || null);
          setEnableLocalScrapers(data.enableLocalScrapers ?? true);
          setLinkedinCookie(data.linkedinCookie || "");
          setFacebookCookie(data.facebookCookie || "");
          if (data.sources) {
            setSources({
              linkedin: data.sources.linkedin ?? true,
              facebook: data.sources.facebook ?? true,
              bdjobs: data.sources.bdjobs ?? true,
              bdjobslive: data.sources.bdjobslive ?? true,
            });
          }
          if (Array.isArray(data.customSources)) {
            setCustomSources(data.customSources);
          }
          setNotifyEmail(data.notifyEmail || "");
          setMinAlertScore(typeof data.minAlertScore === "number" ? data.minAlertScore : 6);
          setTelegramBotToken(data.telegramBotToken || "");
          setTelegramChatId(data.telegramChatId || "");
        }
      } catch (err) {
        console.error("Error loading config page:", err);
      } finally {
        setLoading(false);
      }
    }

    checkAuthAndFetchData();
  }, [router]);

  const handleCvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setMessage(null);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/config/upload-cv", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setUploadedCvName(data.name);
        if (data.extractedText && data.extractedText.trim()) {
          setResume(data.extractedText);
          setMessage({
            type: "success",
            text: `CV "${data.name}" uploaded & text extracted automatically! Your Master Resume below is now updated.`,
          });
          toast.success(`CV "${data.name}" uploaded & text extracted!`);
        } else {
          setMessage({
            type: "success",
            text: `CV "${data.name}" uploaded! If it's a scanned image PDF or .docx, please paste the text in the editor below.`,
          });
          toast.success(`CV "${data.name}" uploaded!`);
        }
      } else {
        const data = await res.json();
        setMessage({ type: "error", text: data.error || "Failed to upload CV file." });
        toast.error(data.error || "Failed to upload CV file.");
      }
    } catch {
      setMessage({ type: "error", text: "Connection error during upload. Please try again." });
      toast.error("Connection error during upload.");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resume,
          keywords,
          fbGroups,
          location,
          enableLocalScrapers,
          linkedinCookie,
          facebookCookie,
          sources,
          customSources,
          notifyEmail,
          minAlertScore,
          telegramBotToken,
          telegramChatId,
        }),
      });

      if (res.ok) {
        setMessage({ type: "success", text: "Settings, job sources, and CV updated successfully!" });
        toast.success("Settings saved successfully!");
      } else {
        const data = await res.json();
        setMessage({ type: "error", text: data.error || "Failed to save settings." });
        toast.error(data.error || "Failed to save settings.");
      }
    } catch {
      setMessage({ type: "error", text: "Connection error. Please try again." });
      toast.error("Connection error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const checkCookieConnection = async (platform: "linkedin" | "facebook") => {
    if (platform === "linkedin") {
      setCheckingLinkedin(true);
      setLinkedinStatus("idle");
    } else {
      setCheckingFacebook(true);
      setFacebookStatus("idle");
    }

    try {
      const res = await fetch("/api/config/check-cookies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.valid) {
          if (platform === "linkedin") setLinkedinStatus("valid");
          else setFacebookStatus("valid");
          toast.success(data.message);
        } else {
          if (platform === "linkedin") setLinkedinStatus("expired");
          else setFacebookStatus("expired");
          toast.error(data.message);
        }
      } else {
        toast.error("Failed to perform validation check.");
      }
    } catch {
      toast.error("Network error during cookie validation.");
    } finally {
      if (platform === "linkedin") setCheckingLinkedin(false);
      else setCheckingFacebook(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth", { method: "DELETE" });
      if (res.ok) router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  const toggleSource = (key: keyof SourceToggles) => {
    setSources((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const addCustomSource = (rawName: string, rawUrl: string) => {
    const name = rawName.trim();
    let url = rawUrl.trim();

    if (!name) {
      toast.error("Please enter a website name.");
      return false;
    }
    if (!url) {
      toast.error("Please enter a jobs/careers/RSS URL.");
      return false;
    }
    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        toast.error("URL must start with http:// or https://");
        return false;
      }
    } catch {
      toast.error("Please enter a valid website URL.");
      return false;
    }

    const normUrl = url.split("#")[0].replace(/\/+$/, "").toLowerCase();
    const exists = customSources.some(
      (s) =>
        s.url.split("#")[0].replace(/\/+$/, "").toLowerCase() === normUrl ||
        s.name.toLowerCase() === name.toLowerCase()
    );
    if (exists) {
      toast.error("This source name or URL is already added.");
      return false;
    }

    setCustomSources((prev) => [
      ...prev,
      {
        id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.slice(0, 50),
        url,
        enabled: true,
      },
    ]);
    toast.success(`Added "${name}"! Click "Save Agent Config" to persist.`);
    return true;
  };

  const handleAddCustomSourceClick = () => {
    if (addCustomSource(newSourceName, newSourceUrl)) {
      setNewSourceName("");
      setNewSourceUrl("");
    }
  };

  const toggleCustomSource = (id: string) => {
    setCustomSources((prev) =>
      prev.map((src) => (src.id === id ? { ...src, enabled: !src.enabled } : src))
    );
  };

  const removeCustomSource = (id: string) => {
    setCustomSources((prev) => prev.filter((src) => src.id !== id));
    toast("Custom source removed. Click Save to persist.");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-violet-500" />
          <p className="text-slate-400 text-sm">Loading agent configuration...</p>
        </div>
      </div>
    );
  }

  const keywordBadges = keywords
    .split(",")
    .map((k) => k.trim())
    .filter((k) => k.length > 0);

  const groupBadges = fbGroups
    .split(",")
    .map((g) => g.trim())
    .filter((g) => g.length > 0);

  const sourceList: { key: keyof SourceToggles; name: string; desc: string; badge: string }[] = [
    {
      key: "linkedin",
      name: "LinkedIn",
      desc: "Location-based public job search (works even without cookies)",
      badge: "text-blue-400 bg-blue-500/10 border-blue-500/20",
    },
    {
      key: "bdjobs",
      name: "BDJobs (bdjobs.com)",
      desc: "Bangladesh's largest job portal API with full job descriptions",
      badge: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
    {
      key: "bdjobslive",
      name: "BDJobsLive (bdjobslive.com)",
      desc: "Bangladesh division & WFH live circulars with Schema.org details",
      badge: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      key: "facebook",
      name: "Facebook Groups",
      desc: "Scans configured groups for hiring posts matching your skills",
      badge: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans selection:bg-violet-500 selection:text-white">
      <header className="border-b border-slate-900 bg-slate-950/80 backdrop-blur-md sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="flex items-center justify-center p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-violet-500" />
              <span className="font-semibold text-lg">Agent Parameters</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Link href="/companies" className="text-sm font-medium text-fuchsia-300 hover:text-white transition-colors">
              Top Companies
            </Link>
            <Link href="/" className="text-sm font-medium text-slate-400 hover:text-white transition-colors">
              Dashboard
            </Link>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg bg-red-950/30 border border-red-500/20 text-red-400 hover:bg-red-950/50 hover:text-red-300 transition-all cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left / Middle */}
          <div className="lg:col-span-2 space-y-6">
            {message && (
              <div
                className={`flex items-start gap-3 p-4 rounded-xl border ${
                  message.type === "success"
                    ? "bg-emerald-950/30 border-emerald-500/20 text-emerald-400"
                    : "bg-red-950/30 border-red-500/20 text-red-400"
                } transition-all`}
              >
                {message.type === "success" ? (
                  <CheckCircle className="h-5 w-5 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-semibold block">
                    {message.type === "success" ? "Success" : "Error"}
                  </span>
                  <span className="text-sm text-slate-300">{message.text}</span>
                </div>
              </div>
            )}

            {/* CV PDF Upload Section */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <Upload className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">Upload CV File (PDF / TXT / DOCX)</h2>
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Your uploaded CV powers <strong className="text-slate-200">both</strong> AI job matching (automatically extracting text from PDF/TXT into your Master Resume below) <strong className="text-slate-200">and</strong> email attachments when applying to recruiters.
              </p>
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 hover:bg-slate-950/60 transition-colors">
                <label className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-semibold cursor-pointer text-violet-400 hover:text-violet-300 transition-all shrink-0">
                  <span>Choose CV File</span>
                  <input type="file" accept=".pdf,.txt,.doc,.docx" onChange={handleCvUpload} className="hidden" />
                </label>
                <div className="text-xs text-slate-400 truncate w-full text-center sm:text-left">
                  {uploading ? (
                    <span className="text-violet-400 flex items-center gap-1.5 justify-center sm:justify-start">
                      <Loader2 className="h-3.5 w-3.5 animate-spin inline" /> Uploading & parsing CV...
                    </span>
                  ) : uploadedCvName ? (
                    <span className="text-emerald-400 flex items-center gap-1.5 justify-center sm:justify-start font-medium">
                      <CheckCircle className="h-4 w-4 inline shrink-0" /> {uploadedCvName}
                    </span>
                  ) : (
                    <span>No file uploaded yet. Supported: .pdf (auto-extracted), .txt, .docx</span>
                  )}
                </div>
              </div>
            </div>

            {/* Job Sources (Bangladesh & Global) */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <Globe className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">Job Sources (Bangladesh & Global)</h2>
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Choose which websites the AI Job Agent scans for your location and CV match.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sourceList.map((src) => {
                  const enabled = sources[src.key];
                  return (
                    <button
                      type="button"
                      key={src.key}
                      onClick={() => toggleSource(src.key)}
                      className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        enabled
                          ? "bg-slate-950/80 border-violet-500/40"
                          : "bg-slate-950/30 border-slate-800/70 opacity-60 hover:opacity-90"
                      }`}
                    >
                      <div className="space-y-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${src.badge}`}>
                          <Briefcase className="h-3 w-3" />
                          {src.name}
                        </span>
                        <p className="text-[11px] text-slate-400 leading-snug">{src.desc}</p>
                      </div>
                      <span
                        className={`mt-1 shrink-0 inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          enabled ? "bg-violet-600" : "bg-slate-700"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            enabled ? "translate-x-4.5" : "translate-x-1"
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Websites (User-Added) */}
              <div className="mt-6 pt-5 border-t border-slate-800/80 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Custom Websites (Add Your Own)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Add any Bangladesh or Global job board, company <code className="text-violet-300">/careers</code> page, or RSS feed. Optional placeholders: <code className="text-violet-300">{"{keyword}"}</code> &amp; <code className="text-violet-300">{"{location}"}</code>.
                    </p>
                  </div>
                </div>

                {/* Quick Add Popular Sources */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 mr-1">
                    Quick Add:
                  </span>
                  {QUICK_ADD_SOURCES.map((preset) => {
                    const alreadyAdded = customSources.some(
                      (s) => s.url.toLowerCase().replace(/\/+$/, "") === preset.url.toLowerCase().replace(/\/+$/, "")
                    );
                    return (
                      <button
                        type="button"
                        key={preset.name}
                        disabled={alreadyAdded}
                        onClick={() => addCustomSource(preset.name, preset.url)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                          alreadyAdded
                            ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400 opacity-70 cursor-default"
                            : "bg-slate-950/70 hover:bg-violet-500/15 border-slate-800 hover:border-violet-500/40 text-slate-300 hover:text-white cursor-pointer"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Add Custom Source Inline Form */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                    placeholder="Site Name (e.g. Skill.jobs)"
                    className="sm:col-span-4 px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 text-white"
                  />
                  <input
                    type="text"
                    value={newSourceUrl}
                    onChange={(e) => setNewSourceUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomSourceClick();
                      }
                    }}
                    placeholder="https://example.com/jobs or search URL"
                    className="sm:col-span-6 px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSourceClick}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-500 text-white transition-all cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {/* Added Custom Sources List */}
                {customSources.length > 0 ? (
                  <div className="space-y-2">
                    {customSources.map((src) => (
                      <div
                        key={src.id}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                          src.enabled
                            ? "bg-slate-950/80 border-violet-500/30"
                            : "bg-slate-950/30 border-slate-800/70 opacity-60"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border text-violet-300 bg-violet-500/10 border-violet-500/20">
                              <Globe className="h-3 w-3" />
                              {src.name}
                            </span>
                          </div>
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-violet-300 truncate max-w-full font-mono"
                          >
                            <span className="truncate">{src.url}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleCustomSource(src.id)}
                            title={src.enabled ? "Disable source" : "Enable source"}
                            className={`inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                              src.enabled ? "bg-violet-600" : "bg-slate-700"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                src.enabled ? "translate-x-4.5" : "translate-x-1"
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => removeCustomSource(src.id)}
                            title="Remove custom source"
                            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-red-950/30 hover:border-red-500/30 text-slate-400 hover:text-red-400 transition-all cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 italic">
                    No custom job websites added yet. Use Quick Add or paste any URL above, then click Save Agent Config.
                  </p>
                )}
              </div>
            </div>

            {/* Master Resume Editor */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <FileText className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">Master Resume Text (CV)</h2>
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Extracted automatically from your uploaded PDF CV. Gemini AI compares every job post from LinkedIn, Facebook, BDJobs, and BDJobsLive against this CV and your target location.
              </p>
              <textarea
                value={resume}
                onChange={(e) => setResume(e.target.value)}
                placeholder="Paste your raw text CV here or upload a PDF above..."
                rows={18}
                className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-sm font-mono text-slate-300 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all scrollbar-thin"
              />
            </div>
          </div>

          {/* Right Panel */}
          <div className="space-y-6">
            {/* Agent Directives */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Sparkles className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">Agent Directives</h2>
              </div>

              {/* Keywords */}
              <div className="space-y-3 mb-6">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Target Keywords
                </label>
                <div className="relative">
                  <div className="absolute top-3 left-3 flex items-center pointer-events-none">
                    <Tag className="h-4 w-4 text-slate-500" />
                  </div>
                  <input
                    type="text"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder="Next.js, React, Node.js, Full Stack Developer..."
                    className="block w-full pl-10 pr-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Comma separated. Used across LinkedIn, BDJobs, BDJobsLive, and Facebook matching.
                </p>
                {keywordBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {keywordBadges.map((kw, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-violet-500/10 border border-violet-500/20 text-violet-400"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Target Location */}
              <div className="space-y-3 mb-6">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Target Location
                </label>
                <div className="relative">
                  <div className="absolute top-3 left-3 flex items-center pointer-events-none">
                    <MapPin className="h-4 w-4 text-slate-500" />
                  </div>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Dhaka, Bangladesh"
                    className="block w-full pl-10 pr-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  e.g. &quot;Dhaka, Bangladesh&quot;, &quot;Chattogram, Bangladesh&quot;, &quot;Sylhet, Bangladesh&quot;, &quot;Bangladesh&quot;, or &quot;Remote&quot;. Filters LinkedIn, BDJobs, BDJobsLive, and AI scoring.
                </p>
              </div>

              {/* FB Groups */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Facebook Groups
                </label>
                <div className="relative">
                  <div className="absolute top-3 left-3 flex items-center pointer-events-none">
                    <Facebook className="h-4 w-4 text-slate-500" />
                  </div>
                  <textarea
                    value={fbGroups}
                    onChange={(e) => setFbGroups(e.target.value)}
                    placeholder="https://www.facebook.com/groups/reactjsbd, https://..."
                    rows={4}
                    className="block w-full pl-10 pr-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Comma separated Facebook group URLs to scan for hiring posts.
                </p>
                {groupBadges.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {groupBadges.map((g, i) => (
                      <div
                        key={i}
                        className="text-[10px] text-slate-400 bg-slate-950/50 border border-slate-800 p-1.5 rounded-lg truncate"
                        title={g}
                      >
                        {g}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Job Alert Notifications */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <Bell className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">Job Alert Notifications</h2>
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Get notified with direct post links whenever new matching jobs are discovered.
              </p>

              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Minimum Match Score
                    </label>
                    <span className="text-xs font-bold text-violet-400">{minAlertScore}/10</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={minAlertScore}
                    onChange={(e) => setMinAlertScore(Number(e.target.value))}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <p className="text-[10px] text-slate-500">
                    Jobs scoring at or above {minAlertScore}/10 trigger the dashboard alert banner, desktop notification, and email digest.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Alert Digest Email (Optional)
                  </label>
                  <div className="relative">
                    <div className="absolute top-2.5 left-3 flex items-center pointer-events-none">
                      <Mail className="h-4 w-4 text-slate-500" />
                    </div>
                    <input
                      type="email"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="block w-full pl-10 pr-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Requires SMTP_HOST, SMTP_USER, and SMTP_PASS in .env to email direct post links automatically.
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Telegram Bot Alert (Optional)
                  </label>
                  <input
                    type="password"
                    value={telegramBotToken}
                    onChange={(e) => setTelegramBotToken(e.target.value)}
                    placeholder="Telegram Bot Token (from @BotFather)"
                    className="block w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 text-white font-mono"
                  />
                  <input
                    type="text"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="Telegram Chat ID (e.g. 123456789)"
                    className="block w-full px-3 py-2 text-xs bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 text-white font-mono"
                  />
                  <p className="text-[10px] text-slate-500">
                    Create a bot with <code className="text-violet-300">@BotFather</code>, send it a message, and paste your Bot Token + Chat ID to receive instant phone alerts with direct job links.
                  </p>
                </div>
              </div>
            </div>

            {/* LinkedIn & Facebook Auth */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <Sliders className="h-5 w-5 text-violet-500" />
                <h2 className="text-lg font-semibold">LinkedIn & Facebook Auth</h2>
              </div>
              <p className="text-xs text-slate-400 mb-4">
                LinkedIn works publicly without cookies. Facebook private groups need an active session cookie (use the Chrome Extension for 1-click sync).
              </p>

              {/* LinkedIn Cookie */}
              <div className="space-y-2 mb-5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    LinkedIn Cookie (Optional Fallback)
                  </label>
                  {linkedinCookie ? (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium ${
                        linkedinStatus === "valid"
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : linkedinStatus === "expired"
                          ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                    >
                      {linkedinStatus === "valid" ? "Active" : linkedinStatus === "expired" ? "Expired" : "Saved"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                      Optional
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={linkedinCookie}
                    onChange={(e) => setLinkedinCookie(e.target.value)}
                    placeholder="Paste li_at cookie value..."
                    className="block w-full px-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white font-mono"
                  />
                  {linkedinCookie && (
                    <button
                      type="button"
                      onClick={() => checkCookieConnection("linkedin")}
                      disabled={checkingLinkedin}
                      className="px-3 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-semibold rounded-xl text-slate-300 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {checkingLinkedin ? <Loader2 className="h-3 w-3 animate-spin" /> : "Test"}
                    </button>
                  )}
                </div>
              </div>

              {/* Facebook Cookie */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Facebook Cookie String
                  </label>
                  {facebookCookie ? (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium ${
                        facebookStatus === "valid"
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : facebookStatus === "expired"
                          ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                    >
                      {facebookStatus === "valid" ? "Active" : facebookStatus === "expired" ? "Expired" : "Saved"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                      Not Configured
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <textarea
                    value={facebookCookie}
                    onChange={(e) => setFacebookCookie(e.target.value)}
                    placeholder="c_user=xxxx; xs=yyyy;..."
                    rows={2}
                    className="block w-full px-3 py-2 text-sm bg-slate-950/80 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-white font-mono"
                  />
                  {facebookCookie && (
                    <button
                      type="button"
                      onClick={() => checkCookieConnection("facebook")}
                      disabled={checkingFacebook}
                      className="px-3 py-2 bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-semibold rounded-xl text-slate-300 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {checkingFacebook ? <Loader2 className="h-3 w-3 animate-spin" /> : "Test"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Save Action Card */}
            <div className="border border-slate-900 bg-slate-900/40 backdrop-blur-md rounded-2xl p-6 sticky top-24">
              <h3 className="font-semibold text-slate-200 mb-2">Commit Changes</h3>
              <p className="text-xs text-slate-400 mb-4">
                Saved sources, CV text, location, and alert thresholds apply immediately on the next Agent scan.
              </p>
              <button
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-medium rounded-xl shadow-lg shadow-violet-500/20 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving configurations...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save Agent Config</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
