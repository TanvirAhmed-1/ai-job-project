import { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DHAKA_AREAS = [
  "dhaka",
  "uttara",
  "mirpur",
  "gulshan",
  "banani",
  "dhanmondi",
  "motijheel",
  "mohakhali",
  "aftabnagar",
  "badda",
  "tejgaon",
  "bashundhara",
  "karwan",
  "kawran",
  "farmgate",
  "baridhara",
  "niketan",
  "mohammadpur",
  "ashulia",
  "savar",
  "gazipur",
  "narayanganj",
  "dohs",
  "rampura",
  "khilgaon",
  "malibagh",
  "paltan",
  "panthapath",
  "shyamoli",
  "kalabagan",
  "eskaton",
];

function stripHtml(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div|h\d|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function parseLocationFilter(location?: string): {
  cityToken: string | null;
  isRemoteOnly: boolean;
  label: string;
} {
  const raw = (location || "Dhaka, Bangladesh").trim();
  const lower = raw.toLowerCase();

  if (/\b(remote|work\s*from\s*home|wfh)\b/.test(lower) && !/dhaka|chattogram|chittagong|sylhet|rajshahi|khulna|barishal|barisal|rangpur|mymensingh/.test(lower)) {
    return { cityToken: null, isRemoteOnly: true, label: raw };
  }
  if (lower.includes("dhaka")) return { cityToken: "Dhaka", isRemoteOnly: false, label: raw };
  if (lower.includes("chattogram") || lower.includes("chittagong")) {
    return { cityToken: "Chattogram", isRemoteOnly: false, label: raw };
  }
  if (lower.includes("sylhet")) return { cityToken: "Sylhet", isRemoteOnly: false, label: raw };
  if (lower.includes("rajshahi")) return { cityToken: "Rajshahi", isRemoteOnly: false, label: raw };
  if (lower.includes("khulna")) return { cityToken: "Khulna", isRemoteOnly: false, label: raw };
  if (lower.includes("barishal") || lower.includes("barisal")) {
    return { cityToken: "Barishal", isRemoteOnly: false, label: raw };
  }
  if (lower.includes("rangpur")) return { cityToken: "Rangpur", isRemoteOnly: false, label: raw };
  if (lower.includes("mymensingh")) return { cityToken: "Mymensingh", isRemoteOnly: false, label: raw };

  return { cityToken: null, isRemoteOnly: false, label: raw };
}

function matchesLocation(
  jobLocation: string,
  workPlace: string,
  cityToken: string | null,
  isRemoteOnly: boolean
): boolean {
  const loc = (jobLocation || "").toLowerCase();
  const wp = (workPlace || "").toLowerCase();
  const combined = `${loc} ${wp}`;

  const isRemoteJob =
    combined.includes("remote") ||
    combined.includes("work from home") ||
    combined.includes("wfh");

  if (isRemoteOnly) {
    return isRemoteJob || combined.includes("anywhere in bangladesh");
  }

  if (!cityToken) return true; // Nationwide Bangladesh

  if (isRemoteJob || combined.includes("anywhere in bangladesh")) {
    return true;
  }

  const cityLower = cityToken.toLowerCase();
  if (cityLower === "dhaka") {
    return DHAKA_AREAS.some((area) => loc.includes(area));
  }
  if (cityLower === "chattogram") {
    return loc.includes("chattogram") || loc.includes("chittagong");
  }
  if (cityLower === "barishal") {
    return loc.includes("barishal") || loc.includes("barisal");
  }
  return loc.includes(cityLower);
}

interface BDJobsSearchItem {
  Jobid?: string | number;
  jobTitle?: string;
  companyName?: string;
  deadline?: string;
  publishDate?: string;
  eduRec?: string;
  experience?: string;
  location?: string;
  jobDescription?: string;
  JobType?: string;
  Salary?: string;
  WorkPlace?: string;
}

interface BDJobsDetailItem {
  JobId?: string;
  JobTitle?: string;
  CompnayName?: string;
  CompanyNameENG?: string;
  PostedOn?: string;
  Deadline?: string;
  JobDescription?: string;
  JobNature?: string;
  JobWorkPlace?: string;
  EducationRequirements?: string;
  SkillsRequired?: string;
  AdditionJobRequirements?: string;
  experience?: string;
  JobLocation?: string;
  JobSalaryRangeText?: string;
  ApplyEmail?: string;
  JobAppliedEmail?: string;
  ApplyInstruction?: string;
}

export async function scrapeBDJobs(
  keywords: string[],
  location?: string,
  logFn?: (msg: string) => void
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  const searchKeywords = keywords.map((k) => k.trim()).filter(Boolean).slice(0, 4);
  if (searchKeywords.length === 0) {
    searchKeywords.push("Developer");
  }

  const { cityToken, isRemoteOnly, label } = parseLocationFilter(location);
  log(`[BDJobs] Searching bdjobs.com for [${searchKeywords.join(", ")}] (Location: ${label})...`);

  const uniqueItems = new Map<string, BDJobsSearchItem>();

  for (const kw of searchKeywords) {
    try {
      const params = new URLSearchParams({
        isPro: "1",
        rpp: "15",
        pg: "1",
        keyword: kw,
      });
      if (cityToken) {
        params.set("location", cityToken);
      }

      const url = `https://api.bdjobs.com/Jobs/api/JobSearch/GetJobSearch?${params.toString()}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          Origin: "https://bdjobs.com",
          Referer: "https://bdjobs.com/",
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        log(`[BDJobs] Search warning for "${kw}": HTTP ${res.status}`);
        continue;
      }

      const json = (await res.json()) as { data?: BDJobsSearchItem[] };
      const items = Array.isArray(json.data) ? json.data : [];
      let added = 0;

      for (const item of items) {
        const id = String(item.Jobid || "").trim();
        if (!id || uniqueItems.has(id)) continue;

        if (!matchesLocation(item.location || "", item.WorkPlace || "", cityToken, isRemoteOnly)) {
          continue;
        }

        uniqueItems.set(id, item);
        added++;
      }

      log(`[BDJobs] Keyword "${kw}": ${items.length} raw, ${added} new location-matched.`);
    } catch (err) {
      log(`[BDJobs] Error searching "${kw}": ${(err as Error).message}`);
    }
  }

  const selectedItems = Array.from(uniqueItems.entries()).slice(0, 12);
  log(`[BDJobs] Fetching full details for ${selectedItems.length} job(s)...`);

  const jobs: ScrapedJob[] = [];

  for (const [jobId, item] of selectedItems) {
    let detail: BDJobsDetailItem | null = null;
    try {
      const detailRes = await fetch(
        `https://api.bdjobs.com/Jobs/api/JobSubsystem/jobDetails?jobId=${encodeURIComponent(jobId)}`,
        {
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
            Origin: "https://bdjobs.com",
            Referer: `https://bdjobs.com/h/details/${jobId}`,
          },
          signal: AbortSignal.timeout(12000),
        }
      );

      if (detailRes.ok) {
        const detailJson = (await detailRes.json()) as { data?: BDJobsDetailItem[] };
        if (Array.isArray(detailJson.data) && detailJson.data.length > 0) {
          detail = detailJson.data[0];
        }
      }
    } catch {
      // Graceful fallback to search summary below
    }

    const title = (detail?.JobTitle || item.jobTitle || "BDJobs Opportunity").trim();
    const company = (
      detail?.CompnayName ||
      detail?.CompanyNameENG ||
      item.companyName ||
      "Bangladesh Employer"
    ).trim();
    const jobLocation = stripHtml(detail?.JobLocation || item.location || label);
    const workPlace = stripHtml(detail?.JobWorkPlace || item.WorkPlace || "");
    const salary = stripHtml(detail?.JobSalaryRangeText || item.Salary || "");
    const experience = stripHtml(detail?.experience || item.experience || "");
    const deadline = stripHtml(detail?.Deadline || item.deadline || "");
    const education = stripHtml(detail?.EducationRequirements || item.eduRec || "");
    const skills = stripHtml(detail?.SkillsRequired || "");
    const rawDesc = stripHtml(detail?.JobDescription || item.jobDescription || "");
    const addReq = stripHtml(detail?.AdditionJobRequirements || "");
    const applyEmail = (detail?.ApplyEmail || detail?.JobAppliedEmail || "").trim();
    const applyInstruction = stripHtml(detail?.ApplyInstruction || "");

    const sections: string[] = [
      `Job Title: ${title}`,
      `Company: ${company}`,
      `Location: ${jobLocation || label}`,
    ];
    if (workPlace) sections.push(`Workplace: ${workPlace}`);
    if (experience) sections.push(`Experience: ${experience}`);
    if (salary && salary !== "--") sections.push(`Salary: ${salary}`);
    if (deadline) sections.push(`Deadline: ${deadline}`);
    if (applyEmail) sections.push(`Contact Email: ${applyEmail}`);
    if (skills) sections.push(`\nSkills Required:\n${skills}`);
    if (rawDesc) sections.push(`\nJob Description:\n${rawDesc}`);
    if (addReq) sections.push(`\nAdditional Requirements:\n${addReq}`);
    if (education) sections.push(`\nEducation:\n${education}`);
    if (applyInstruction) sections.push(`\nApply Instructions:\n${applyInstruction}`);

    let postedAt: Date | null = null;
    if (item.publishDate) {
      const d = new Date(item.publishDate);
      if (!Number.isNaN(d.getTime())) postedAt = d;
    } else if (detail?.PostedOn) {
      const d = new Date(detail.PostedOn);
      if (!Number.isNaN(d.getTime())) postedAt = d;
    }

    jobs.push({
      title,
      company,
      description: sections.join("\n"),
      url: `https://bdjobs.com/h/details/${jobId}`,
      source: "BDJobs",
      location: jobLocation || label,
      postedAt,
    });
  }

  log(`[BDJobs] Completed. Collected ${jobs.length} real job(s) from bdjobs.com.`);
  return jobs;
}
