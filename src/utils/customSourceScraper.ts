import puppeteer from "puppeteer";
import { CustomJobSource, isSafePublicUrl } from "./agentSettings";
import { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const JOB_PATH_REGEX =
  /(\/jobs?\/|\/careers?\/|\/vacanc|\/circular|\/openings?\/|\/positions?\/|\/details?\/|\/apply\/|\/hire\/|\/roles?\/|\/remote-jobs\/|\/job-details|\/bdjobs-details|\/opportunity)/i;

const NAV_TEXT_BLACKLIST =
  /^(home|login|log in|sign in|sign up|register|privacy|terms|about|about us|contact|contact us|post a job|post job|employers?|candidates?|pricing|faq|help|blog|menu|skip to content|read more|learn more|view all|all jobs|browse jobs|search jobs|back to jobs|cookie policy)$/i;

function decodeEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : "";
    });
}

function stripHtml(html: string): string {
  return decodeEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div|h\d|tr|section|article)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function extractMainTextFromHtml(html: string): string {
  const withoutChrome = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

  const mainMatch =
    withoutChrome.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i) ||
    withoutChrome.match(/<article[\s\S]*?>([\s\S]*?)<\/article>/i) ||
    withoutChrome.match(/<body[\s\S]*?>([\s\S]*?)<\/body>/i);

  const text = stripHtml(mainMatch ? mainMatch[1] : withoutChrome);
  return text.slice(0, 4500);
}

function extractXmlTag(xml: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
    if (match?.[1]) {
      return decodeEntities(match[1]).trim();
    }
  }
  return "";
}

function extractAtomLink(xml: string): string {
  const hrefMatch = xml.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch?.[1]) return decodeEntities(hrefMatch[1]).trim();
  return extractXmlTag(xml, ["link", "guid"]);
}

function parseRssOrAtom(
  xml: string,
  baseUrl: string,
  sourceName: string,
  keywords: string[],
  location?: string
): ScrapedJob[] {
  const isAtom = /<entry[\s>]/i.test(xml) && !/<item[\s>]/i.test(xml);
  const blocks = xml.split(isAtom ? /<entry[\s>]/i : /<item[\s>]/i);
  blocks.shift();

  const candidates: (ScrapedJob & { relevance: number })[] = [];

  for (const rawBlock of blocks) {
    const title = stripHtml(extractXmlTag(rawBlock, ["title"])).slice(0, 140);
    const rawLink = isAtom ? extractAtomLink(rawBlock) : extractXmlTag(rawBlock, ["link", "guid"]);
    const rawDesc = extractXmlTag(rawBlock, ["content:encoded", "description", "summary", "content"]);
    const description = stripHtml(rawDesc).slice(0, 4500);
    const pubDateStr = extractXmlTag(rawBlock, ["pubDate", "published", "updated", "dc:date"]);
    const author = stripHtml(extractXmlTag(rawBlock, ["author", "dc:creator", "company"])).slice(0, 80);

    if (!title || !rawLink) continue;

    let fullUrl = "";
    try {
      fullUrl = new URL(rawLink, baseUrl).toString();
    } catch {
      continue;
    }

    if (!isSafePublicUrl(fullUrl)) continue;

    const relevance = scoreRelevance(`${title} ${description}`, keywords, location);
    let postedAt: Date | null = null;
    if (pubDateStr) {
      const d = new Date(pubDateStr);
      if (!Number.isNaN(d.getTime())) postedAt = d;
    }

    candidates.push({
      title,
      company: author || sourceName,
      description: description || `${title} — View posting at ${fullUrl}`,
      url: fullUrl,
      source: sourceName,
      location: location || null,
      postedAt,
      relevance,
    });
  }

  candidates.sort((a, b) => b.relevance - a.relevance);
  const matched = candidates.filter((c) => c.relevance > 0);
  const selected = (matched.length > 0 ? matched : candidates).slice(0, 10);
  return selected.map(({ relevance: _r, ...job }) => job);
}

function extractJsonLdJobs(html: string, baseUrl: string, sourceName: string): ScrapedJob[] {
  const results: ScrapedJob[] = [];
  const seen = new Set<string>();
  const matches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );

  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1]);
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];

      while (queue.length > 0) {
        const node = queue.shift() as Record<string, unknown> | null;
        if (!node || typeof node !== "object") continue;

        if (Array.isArray(node["@graph"])) {
          queue.push(...node["@graph"]);
        }

        const type = node["@type"];
        const isJobPosting =
          type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"));
        if (!isJobPosting) continue;

        const title = typeof node.title === "string" ? stripHtml(node.title) : "";
        const rawUrl = typeof node.url === "string" ? node.url : baseUrl;
        let fullUrl = baseUrl;
        try {
          fullUrl = new URL(rawUrl, baseUrl).toString();
        } catch {
          fullUrl = baseUrl;
        }
        if (!title || seen.has(fullUrl)) continue;
        seen.add(fullUrl);

        const org = node.hiringOrganization as Record<string, unknown> | undefined;
        const company = typeof org?.name === "string" ? stripHtml(org.name) : sourceName;

        let locationText: string | null = null;
        const jobLoc = node.jobLocation;
        const firstLoc = Array.isArray(jobLoc) ? jobLoc[0] : jobLoc;
        const addr = (firstLoc as Record<string, unknown> | undefined)?.address as
          | Record<string, unknown>
          | undefined;
        if (addr && typeof addr === "object") {
          const parts = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
          if (parts.length > 0) locationText = parts.join(", ");
        } else if (node.jobLocationType === "TELECOMMUTE") {
          locationText = "Remote";
        }

        const description =
          typeof node.description === "string" ? stripHtml(node.description).slice(0, 4500) : "";

        let postedAt: Date | null = null;
        if (typeof node.datePosted === "string") {
          const d = new Date(node.datePosted);
          if (!Number.isNaN(d.getTime())) postedAt = d;
        }

        results.push({
          title,
          company,
          description: description || `${title} at ${company}\nURL: ${fullUrl}`,
          url: fullUrl,
          source: sourceName,
          location: locationText,
          postedAt,
        });
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return results;
}

function extractHtmlJobLinks(
  html: string,
  baseUrl: string
): { title: string; url: string }[] {
  const results: { title: string; url: string }[] = [];
  const seen = new Set<string>();
  const baseNormalized = baseUrl.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();

  let baseHost = "";
  try {
    baseHost = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return results;
  }

  const anchorRegex = /<a\s+[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = decodeEntities(match[1]).trim();
    const innerHtml = match[2];
    const fullText = stripHtml(innerHtml);
    const headingMatch = innerHtml.match(/<h[1-5][^>]*>([\s\S]*?)<\/h[1-5]>/i);
    const preferredTitle = headingMatch
      ? stripHtml(headingMatch[1]).replace(/\s+/g, " ").trim()
      : fullText.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length >= 6) || fullText;
    const rawText = preferredTitle.replace(/\s+/g, " ").trim().slice(0, 140);

    if (!rawHref || /^(javascript:|mailto:|tel:)/i.test(rawHref)) continue;
    if (rawText.length < 6 || fullText.length > 900) continue;
    if (NAV_TEXT_BLACKLIST.test(rawText)) continue;

    let absUrl: URL;
    try {
      absUrl = new URL(rawHref, baseUrl);
    } catch {
      continue;
    }

    if (absUrl.protocol !== "http:" && absUrl.protocol !== "https:") continue;
    const cleanUrl = absUrl.toString().split("#")[0];
    const norm = cleanUrl.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (norm === baseNormalized || seen.has(norm)) continue;

    // Prefer same domain or job-specific paths
    const sameSite = absUrl.hostname.toLowerCase() === baseHost || absUrl.hostname.toLowerCase().endsWith(`.${baseHost.replace(/^www\./, "")}`);
    if (!sameSite) continue;

    if (!JOB_PATH_REGEX.test(absUrl.pathname)) continue;
    // Skip shallow category listing pages like /jobs or /careers
    if (/^\/(jobs?|careers?|vacancies|circulars?)\/?$/i.test(absUrl.pathname)) continue;

    seen.add(norm);
    results.push({ title: rawText, url: cleanUrl });
  }

  return results;
}

function scoreRelevance(text: string, keywords: string[], location?: string): number {
  const lower = text.toLowerCase();
  let score = 0;

  for (const kw of keywords) {
    const clean = kw.trim().toLowerCase();
    if (!clean) continue;
    if (lower.includes(clean)) {
      score += 4;
    } else {
      const tokens = clean.split(/[\s,/+-]+/).filter((t) => t.length >= 3);
      for (const t of tokens) {
        if (lower.includes(t)) score += 1;
      }
    }
  }

  if (location) {
    const city = location.split(",")[0].trim().toLowerCase();
    if (city.length >= 3 && lower.includes(city)) {
      score += 2;
    }
  }

  if (/\b(remote|work from home|wfh)\b/.test(lower)) {
    score += 1;
  }

  return score;
}

async function fetchDetailPage(
  url: string,
  sourceName: string
): Promise<{ description: string; company?: string; location?: string | null; postedAt?: Date | null }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return { description: "" };
    }

    const html = await res.text();
    const ldJobs = extractJsonLdJobs(html, url, sourceName);
    if (ldJobs.length > 0 && ldJobs[0].description.length > 60) {
      return {
        description: ldJobs[0].description,
        company: ldJobs[0].company || undefined,
        location: ldJobs[0].location,
        postedAt: ldJobs[0].postedAt,
      };
    }

    return { description: extractMainTextFromHtml(html) };
  } catch {
    return { description: "" };
  }
}

async function renderWithPuppeteerFallback(
  url: string,
  log: (msg: string) => void
): Promise<string> {
  let browser;
  try {
    log(`[Custom Source] Rendering SPA page with headless browser: ${url}`);
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--window-size=1366,900",
      ],
    });
    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 22000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2500));
    return await page.content();
  } catch (err) {
    log(`[Custom Source] Puppeteer fallback error: ${(err as Error).message}`);
    return "";
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

function expandUrlPlaceholders(
  rawUrl: string,
  keywords: string[],
  location?: string
): string[] {
  const hasKw = rawUrl.includes("{keyword}");
  const hasLoc = rawUrl.includes("{location}");
  const locValue = encodeURIComponent((location || "Bangladesh").trim());

  if (!hasKw && !hasLoc) return [rawUrl];

  const kws = hasKw
    ? keywords.map((k) => k.trim()).filter(Boolean).slice(0, 2)
    : [""];

  if (kws.length === 0) kws.push("Developer");

  return kws.map((kw) =>
    rawUrl
      .replaceAll("{keyword}", encodeURIComponent(kw))
      .replaceAll("{location}", locValue)
  );
}

export async function scrapeCustomSource(
  source: CustomJobSource,
  keywords: string[],
  location?: string,
  logFn?: (msg: string) => void
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  if (!isSafePublicUrl(source.url)) {
    log(`[Custom: ${source.name}] Skipped unsafe or invalid URL: ${source.url}`);
    return [];
  }

  const targetUrls = expandUrlPlaceholders(source.url, keywords, location);
  log(`[Custom: ${source.name}] Scanning ${targetUrls.length} URL(s)...`);

  const jobMap = new Map<string, ScrapedJob>();
  const linkMap = new Map<string, { title: string; url: string }>();

  for (const targetUrl of targetUrls) {
    try {
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        log(`[Custom: ${source.name}] HTTP ${res.status} on ${targetUrl}`);
        continue;
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const body = await res.text();
      const trimmed = body.trimStart();

      // 1. Check for RSS / Atom feed
      if (
        contentType.includes("xml") ||
        contentType.includes("rss") ||
        contentType.includes("atom") ||
        trimmed.startsWith("<?xml") ||
        trimmed.startsWith("<rss") ||
        trimmed.startsWith("<feed")
      ) {
        const feedJobs = parseRssOrAtom(body, targetUrl, source.name, keywords, location);
        log(`[Custom: ${source.name}] Parsed ${feedJobs.length} job(s) from RSS/Atom feed.`);
        for (const job of feedJobs) {
          if (!jobMap.has(job.url)) jobMap.set(job.url, job);
        }
        continue;
      }

      // 2. Check for JSON-LD JobPosting schema
      let ldJobs = extractJsonLdJobs(body, targetUrl, source.name);
      let htmlLinks = extractHtmlJobLinks(body, targetUrl);

      // 3. SPA fallback if SSR HTML gave almost nothing
      if (ldJobs.length === 0 && htmlLinks.length < 3) {
        const renderedHtml = await renderWithPuppeteerFallback(targetUrl, log);
        if (renderedHtml) {
          ldJobs = extractJsonLdJobs(renderedHtml, targetUrl, source.name);
          htmlLinks = extractHtmlJobLinks(renderedHtml, targetUrl);
        }
      }

      if (ldJobs.length > 0) {
        log(`[Custom: ${source.name}] Found ${ldJobs.length} structured JobPosting item(s).`);
        for (const job of ldJobs) {
          if (!jobMap.has(job.url)) jobMap.set(job.url, job);
        }
      }

      for (const link of htmlLinks) {
        if (!jobMap.has(link.url) && !linkMap.has(link.url)) {
          linkMap.set(link.url, link);
        }
      }

      log(`[Custom: ${source.name}] Discovered ${htmlLinks.length} job link(s) on page.`);
    } catch (err) {
      log(`[Custom: ${source.name}] Error fetching ${targetUrl}: ${(err as Error).message}`);
    }
  }

  // If we only found links (no/few full JobPosting items), rank and fetch detail pages
  if (jobMap.size < 8 && linkMap.size > 0) {
    const rankedLinks = Array.from(linkMap.values())
      .map((l) => ({ ...l, relevance: scoreRelevance(l.title, keywords, location) }))
      .sort((a, b) => b.relevance - a.relevance);

    const matched = rankedLinks.filter((l) => l.relevance > 0);
    const toFetch = (matched.length > 0 ? matched : rankedLinks).slice(0, Math.max(0, 8 - jobMap.size));

    log(`[Custom: ${source.name}] Fetching details for ${toFetch.length} job link(s)...`);

    for (const item of toFetch) {
      const detail = await fetchDetailPage(item.url, source.name);
      const description =
        detail.description && detail.description.length > 40
          ? `Job Title: ${item.title}\nSource: ${source.name}\n\n${detail.description}`
          : `Job Title: ${item.title}\nSource: ${source.name}\nLocation Context: ${location || "Bangladesh"}\nURL: ${item.url}`;

      jobMap.set(item.url, {
        title: item.title,
        company: detail.company || source.name,
        description,
        url: item.url,
        source: source.name,
        location: detail.location || location || null,
        postedAt: detail.postedAt || null,
      });
    }
  }

  const finalJobs = Array.from(jobMap.values()).slice(0, 12);
  log(`[Custom: ${source.name}] Completed. Collected ${finalJobs.length} job(s).`);
  return finalJobs;
}
