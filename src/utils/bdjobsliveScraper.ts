import { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const BDJOBSLIVE_API_BASE = "https://admin.bdjobslive.com/api/aqaWfPzWvza4nN3z1Rw50/get-jobs";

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

function resolveLocationSlugs(location?: string): { slugs: string[]; targetCity: string | null; label: string } {
  const raw = (location || "Dhaka, Bangladesh").trim();
  const lower = raw.toLowerCase();

  if (lower.includes("dhaka")) {
    return { slugs: ["dhaka", "work-from-home"], targetCity: "dhaka", label: raw };
  }
  if (lower.includes("chattogram") || lower.includes("chittagong")) {
    return { slugs: ["chattogram", "work-from-home"], targetCity: "chattogram", label: raw };
  }
  if (lower.includes("sylhet")) {
    return { slugs: ["sylhet", "work-from-home"], targetCity: "sylhet", label: raw };
  }
  if (lower.includes("rajshahi")) {
    return { slugs: ["rajshahi", "work-from-home"], targetCity: "rajshahi", label: raw };
  }
  if (lower.includes("khulna")) {
    return { slugs: ["khulna", "work-from-home"], targetCity: "khulna", label: raw };
  }
  if (lower.includes("barishal") || lower.includes("barisal")) {
    return { slugs: ["barishal", "work-from-home"], targetCity: "barishal", label: raw };
  }
  if (lower.includes("rangpur")) {
    return { slugs: ["rangpur", "work-from-home"], targetCity: "rangpur", label: raw };
  }
  if (lower.includes("mymensingh")) {
    return { slugs: ["mymensingh", "work-from-home"], targetCity: "mymensingh", label: raw };
  }
  if (/\b(remote|work\s*from\s*home|wfh)\b/.test(lower)) {
    return { slugs: ["work-from-home"], targetCity: null, label: raw };
  }
  return { slugs: ["new-job-circular-in-bangladesh", "work-from-home"], targetCity: null, label: raw };
}

interface BDJobsLiveItem {
  id?: number | string;
  title?: string;
  slug?: string;
  company_name?: string;
  job_type_name?: string;
  job_experience_name?: string;
  functional_area_name?: string;
  city_name?: string[] | string;
  salary_from?: number | string | null;
  salary_to?: number | string | null;
  is_salary_negotiable?: boolean;
  degree_levels?: string[];
  expiry_date?: string;
  created_at?: string;
}

function getCityList(cityName: BDJobsLiveItem["city_name"]): string[] {
  if (Array.isArray(cityName)) return cityName.map((c) => String(c).trim()).filter(Boolean);
  if (typeof cityName === "string" && cityName.trim()) return [cityName.trim()];
  return [];
}

function buildRelevanceScore(item: BDJobsLiveItem, keywords: string[]): number {
  const haystack = `${item.title || ""} ${item.functional_area_name || ""} ${item.company_name || ""}`.toLowerCase();
  let score = 0;

  for (const kw of keywords) {
    const clean = kw.trim().toLowerCase();
    if (!clean) continue;
    if (haystack.includes(clean)) {
      score += 3;
    } else {
      // Check individual meaningful words inside multi-word keywords (e.g. "Full Stack Developer")
      const parts = clean.split(/[\s,/+-]+/).filter((p) => p.length >= 3);
      for (const part of parts) {
        if (haystack.includes(part)) score += 1;
      }
    }
  }

  // Soft boost for actual software/engineering roles (avoiding marketing/sales false positives)
  const titleLower = (item.title || "").toLowerCase();
  const isTechUser = keywords.some((k) =>
    /react|next|node|typescript|javascript|software|developer|engineer|full\s*stack|frontend|backend|it\b|web|python|php|laravel|flutter|devops/i.test(k)
  );
  if (
    isTechUser &&
    !/\b(marketing|sales|business development|merchandis|hr\b|accounts|teacher)\b/i.test(titleLower) &&
    /\b(software|developer|engineer|programmer|programming|web|frontend|backend|full[\s-]*stack|devops|qa|saas|data|ai|mern|next\.?js|react|node)\b/i.test(titleLower)
  ) {
    score += 3;
  }

  return score;
}

function extractJsonLdDescription(html: string): {
  description: string;
  datePosted?: string;
  companyName?: string;
  locationText?: string;
} | null {
  const matches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1]);
      const graph = Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
      for (const node of graph) {
        if (node && (node["@type"] === "JobPosting" || (Array.isArray(node["@type"]) && node["@type"].includes("JobPosting")))) {
          const address = node.jobLocation?.address || node.jobLocation?.[0]?.address;
          const locParts = [address?.addressLocality, address?.addressRegion, address?.addressCountry].filter(Boolean);
          return {
            description: stripHtml(node.description || ""),
            datePosted: typeof node.datePosted === "string" ? node.datePosted : undefined,
            companyName: node.hiringOrganization?.name || undefined,
            locationText: locParts.length > 0 ? locParts.join(", ") : undefined,
          };
        }
      }
    } catch {
      // Skip malformed JSON-LD blocks
    }
  }
  return null;
}

export async function scrapeBDJobsLive(
  keywords: string[],
  location?: string,
  logFn?: (msg: string) => void
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  const cleanKeywords = keywords.map((k) => k.trim()).filter(Boolean);
  const { slugs, targetCity, label } = resolveLocationSlugs(location);
  log(`[BDJobsLive] Fetching bdjobslive.com jobs for [${slugs.join(", ")}] (Location: ${label})...`);

  const collected = new Map<string, { item: BDJobsLiveItem; sourceSlug: string }>();

  const fetchEndpoint = async (url: string, sourceSlug: string, tag: string) => {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          Origin: "https://www.bdjobslive.com",
          Referer: "https://www.bdjobslive.com/",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        log(`[BDJobsLive] Warning (${tag}): HTTP ${res.status}`);
        return;
      }
      const json = (await res.json()) as {
        status?: boolean;
        data?: { jobs?: { data?: BDJobsLiveItem[] } | BDJobsLiveItem[] };
      };
      const rawJobs = json.data?.jobs;
      const list = Array.isArray(rawJobs)
        ? rawJobs
        : Array.isArray(rawJobs?.data)
        ? rawJobs.data
        : [];

      let added = 0;
      for (const item of list) {
        const slug = String(item.slug || "").trim();
        if (!slug || collected.has(slug)) continue;

        // If fetched from nationwide keyword search, respect target city (unless remote)
        if (targetCity && sourceSlug === "new-job-circular-in-bangladesh") {
          const cities = getCityList(item.city_name).map((c) => c.toLowerCase());
          const cityOk =
            cities.length === 0 ||
            cities.some((c) => c.includes(targetCity) || c.includes("anywhere") || c.includes("remote") || c.includes("work from home"));
          if (!cityOk) continue;
        }

        collected.set(slug, { item, sourceSlug });
        added++;
      }
      log(`[BDJobsLive] ${tag}: ${list.length} raw, ${added} new unique job(s).`);
    } catch (err) {
      log(`[BDJobsLive] Error (${tag}): ${(err as Error).message}`);
    }
  };

  // 1. Fetch location-specific feeds
  for (const slug of slugs) {
    await fetchEndpoint(`${BDJOBSLIVE_API_BASE}/${encodeURIComponent(slug)}`, slug, `feed:${slug}`);
  }

  // 2. Also search top 3 keywords in target feed (or nationwide) using BDJobsLive's ?search= param
  const searchSlug = targetCity || "new-job-circular-in-bangladesh";
  for (const kw of cleanKeywords.slice(0, 3)) {
    const url = `${BDJOBSLIVE_API_BASE}/${encodeURIComponent(searchSlug)}?search=${encodeURIComponent(kw)}`;
    await fetchEndpoint(url, searchSlug, `search:${kw}`);
  }

  // Rank candidates by keyword relevance first, then recency
  const ranked = Array.from(collected.values())
    .map((entry) => ({
      ...entry,
      relevance: buildRelevanceScore(entry.item, cleanKeywords),
    }))
    .sort((a, b) => {
      if (b.relevance !== a.relevance) return b.relevance - a.relevance;
      const ta = a.item.created_at ? new Date(a.item.created_at).getTime() : 0;
      const tb = b.item.created_at ? new Date(b.item.created_at).getTime() : 0;
      return tb - ta;
    });

  const relevantOnly = ranked.filter((r) => r.relevance > 0);
  const selected = (relevantOnly.length > 0 ? relevantOnly : ranked).slice(0, 12);

  log(
    `[BDJobsLive] Selected ${selected.length} job(s) (${relevantOnly.length} keyword-matched) out of ${collected.size} unique. Fetching full descriptions...`
  );

  const jobs: ScrapedJob[] = [];

  for (const { item, sourceSlug } of selected) {
    const slug = String(item.slug || "").trim();
    const detailUrl = `https://www.bdjobslive.com/bdjobs-details/${slug}`;
    let ldInfo: ReturnType<typeof extractJsonLdDescription> = null;

    try {
      const dr = await fetch(detailUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (dr.ok) {
        const html = await dr.text();
        ldInfo = extractJsonLdDescription(html);
      }
    } catch {
      // Fallback to listing metadata below
    }

    const cities = getCityList(item.city_name);
    const jobLocation =
      sourceSlug === "work-from-home"
        ? "Work From Home / Remote (Bangladesh)"
        : cities.length > 0
        ? `${cities.join(", ")}, Bangladesh`
        : ldInfo?.locationText || label;

    const salaryText = item.is_salary_negotiable
      ? "Negotiable"
      : item.salary_from || item.salary_to
      ? `${item.salary_from || "?"} - ${item.salary_to || "?"} BDT`
      : "";

    const title = (item.title || "BDJobsLive Job Opportunity").trim();
    const company = (ldInfo?.companyName || item.company_name || "Bangladesh Employer").trim();

    const sections: string[] = [
      `Job Title: ${title}`,
      `Company: ${company}`,
      `Location: ${jobLocation}`,
    ];
    if (item.functional_area_name) sections.push(`Category: ${item.functional_area_name}`);
    if (item.job_type_name) sections.push(`Job Type: ${item.job_type_name}`);
    if (item.job_experience_name && item.job_experience_name !== "0") {
      sections.push(`Experience: ${item.job_experience_name}`);
    }
    if (salaryText) sections.push(`Salary: ${salaryText}`);
    if (item.degree_levels && item.degree_levels.length > 0) {
      sections.push(`Education: ${item.degree_levels.join(", ")}`);
    }
    if (item.expiry_date) sections.push(`Deadline: ${item.expiry_date.split(" ")[0]}`);
    if (ldInfo?.description) sections.push(`\nJob Description:\n${ldInfo.description}`);

    let postedAt: Date | null = null;
    const rawDate = ldInfo?.datePosted || item.created_at;
    if (rawDate) {
      const d = new Date(rawDate);
      if (!Number.isNaN(d.getTime())) postedAt = d;
    }

    jobs.push({
      title,
      company,
      description: sections.join("\n"),
      url: detailUrl,
      source: "BDJobsLive",
      location: jobLocation,
      postedAt,
    });
  }

  log(`[BDJobsLive] Completed. Collected ${jobs.length} real job(s) from bdjobslive.com.`);
  return jobs;
}
