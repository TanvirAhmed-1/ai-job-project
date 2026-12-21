import puppeteer, { Page } from "puppeteer";
import { TargetCompany, matchesCompanyName } from "./companyWatchlist";
import { scrapeCustomSource } from "./customSourceScraper";
import { normalizeUrl } from "./deduplicate";
import { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

async function fetchBDJobsForCompany(
  company: TargetCompany,
  log: (msg: string) => void
): Promise<ScrapedJob[]> {
  const results: ScrapedJob[] = [];
  const searchTerms = [company.name];
  if (company.aliases && company.aliases.length > 0) {
    const firstAlias = company.aliases[0];
    if (firstAlias.length >= 3 && firstAlias.toLowerCase() !== company.name.toLowerCase()) {
      searchTerms.push(firstAlias);
    }
  }

  const seenIds = new Set<string>();

  for (const term of searchTerms.slice(0, 2)) {
    try {
      const url = `https://api.bdjobs.com/Jobs/api/JobSearch/GetJobSearch?isPro=1&rpp=15&pg=1&keyword=${encodeURIComponent(
        term
      )}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          Origin: "https://bdjobs.com",
          Referer: "https://bdjobs.com/",
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;

      const json = (await res.json()) as {
        data?: {
          Jobid?: string | number;
          jobTitle?: string;
          companyName?: string;
          location?: string;
          publishDate?: string;
          deadline?: string;
          experience?: string;
          Salary?: string;
          WorkPlace?: string;
          jobDescription?: string;
        }[];
      };

      const items = Array.isArray(json.data) ? json.data : [];
      const matched = items.filter((item) => matchesCompanyName(item.companyName, company));

      for (const item of matched) {
        const jobId = String(item.Jobid || "").trim();
        if (!jobId || seenIds.has(jobId)) continue;
        seenIds.add(jobId);

        let description = stripHtml(item.jobDescription || "");
        let jobLocation = stripHtml(item.location || company.location);
        let title = (item.jobTitle || `${company.name} Opening`).trim();
        let employer = (item.companyName || company.name).trim();
        let postedAt: Date | null = item.publishDate ? new Date(item.publishDate) : null;
        if (postedAt && Number.isNaN(postedAt.getTime())) postedAt = null;

        // Enrich with full detail endpoint
        try {
          const detailRes = await fetch(
            `https://api.bdjobs.com/Jobs/api/JobSubsystem/jobDetails?jobId=${encodeURIComponent(
              jobId
            )}`,
            {
              headers: {
                "User-Agent": USER_AGENT,
                Accept: "application/json",
                Origin: "https://bdjobs.com",
                Referer: `https://bdjobs.com/h/details/${jobId}`,
              },
              signal: AbortSignal.timeout(10000),
            }
          );

          if (detailRes.ok) {
            const detailJson = (await detailRes.json()) as {
              data?: {
                JobTitle?: string;
                CompnayName?: string;
                JobLocation?: string;
                JobWorkPlace?: string;
                experience?: string;
                JobSalaryRangeText?: string;
                Deadline?: string;
                SkillsRequired?: string;
                EducationRequirements?: string;
                JobDescription?: string;
                ApplyEmail?: string;
              }[];
            };
            const d = detailJson.data?.[0];
            if (d) {
              title = (d.JobTitle || title).trim();
              employer = (d.CompnayName || employer).trim();
              jobLocation = stripHtml(d.JobLocation || jobLocation);
              const parts = [
                `Job Title: ${title}`,
                `Company: ${employer}`,
                `Location: ${jobLocation}`,
              ];
              if (d.JobWorkPlace) parts.push(`Workplace: ${stripHtml(d.JobWorkPlace)}`);
              if (d.experience) parts.push(`Experience: ${stripHtml(d.experience)}`);
              if (d.JobSalaryRangeText && d.JobSalaryRangeText !== "--") {
                parts.push(`Salary: ${stripHtml(d.JobSalaryRangeText)}`);
              }
              if (d.Deadline) parts.push(`Deadline: ${stripHtml(d.Deadline)}`);
              if (d.ApplyEmail) parts.push(`Contact Email: ${d.ApplyEmail.trim()}`);
              if (d.SkillsRequired) parts.push(`\nSkills Required:\n${stripHtml(d.SkillsRequired)}`);
              if (d.JobDescription) parts.push(`\nJob Description:\n${stripHtml(d.JobDescription)}`);
              if (d.EducationRequirements) {
                parts.push(`\nEducation:\n${stripHtml(d.EducationRequirements)}`);
              }
              description = parts.join("\n");
            }
          }
        } catch {
          // Keep summary description
        }

        results.push({
          title,
          company: employer,
          description: description || `Job Title: ${title}\nCompany: ${employer}\nLocation: ${jobLocation}`,
          url: `https://bdjobs.com/h/details/${jobId}`,
          source: "BDJobs",
          location: jobLocation,
          postedAt,
        });

        if (results.length >= 6) break;
      }
    } catch (err) {
      log(`[Company: ${company.name}] BDJobs check error: ${(err as Error).message}`);
    }
    if (results.length >= 6) break;
  }

  if (results.length > 0) {
    log(`[Company: ${company.name}] Found ${results.length} matching job(s) on BDJobs.`);
  }
  return results;
}

async function fetchLinkedInJobsWithPage(
  page: Page,
  company: TargetCompany,
  targetLocation: string,
  log: (msg: string) => void
): Promise<ScrapedJob[]> {
  const results: ScrapedJob[] = [];
  const loc = (company.location || targetLocation || "Bangladesh").trim();
  const searchUrl = `https://www.linkedin.com/jobs/search?keywords=${encodeURIComponent(
    company.name
  )}&location=${encodeURIComponent(loc)}&f_TPR=r2592000`;

  try {
    await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 20000 }).catch(() => {});
    await page
      .waitForSelector(".jobs-search__results-list li, .base-card, .job-search-card", {
        timeout: 9000,
      })
      .catch(() => {});

    const pageTitle = await page.title().catch(() => "");
    if (/log in or sign up|security verification/i.test(pageTitle)) {
      log(`[Company: ${company.name}] LinkedIn public check hit auth wall (${pageTitle}).`);
      return [];
    }

    const cards = await page.evaluate(() => {
      const nodes = document.querySelectorAll(
        ".jobs-search__results-list li, .base-card, .job-search-card"
      );
      const list: {
        title: string;
        company: string;
        location: string;
        url: string;
        jobId: string;
        postedAt: string | null;
      }[] = [];

      nodes.forEach((card, index) => {
        if (index >= 15) return;
        const titleEl = card.querySelector(".base-search-card__title, .job-search-card__title, h3");
        const compEl = card.querySelector(".base-search-card__subtitle, .job-search-card__subtitle, h4");
        const locEl = card.querySelector(".job-search-card__location");
        const linkEl = card.querySelector("a.base-card__full-link, a[href*='/jobs/view/']");
        const timeEl = card.querySelector("time[datetime]");

        if (!titleEl || !linkEl) return;
        const title = (titleEl.textContent || "").replace(/\s+/g, " ").trim();
        const companyName = (compEl?.textContent || "").replace(/\s+/g, " ").trim();
        const location = (locEl?.textContent || "").replace(/\s+/g, " ").trim();
        const rawHref = linkEl.getAttribute("href") || "";
        const urn =
          card.getAttribute("data-entity-urn") ||
          card.querySelector("[data-entity-urn]")?.getAttribute("data-entity-urn") ||
          "";
        const urnId = urn.match(/jobPosting:(\d+)/)?.[1] || "";
        const urlId =
          rawHref.match(/-(\d{7,})(?:\?|$|\/)/)?.[1] ||
          rawHref.match(/\/view\/(\d+)/)?.[1] ||
          "";
        const jobId = urnId || urlId;
        const postedAt = timeEl?.getAttribute("datetime") || null;

        if (title && (jobId || rawHref)) {
          list.push({ title, company: companyName, location, url: rawHref, jobId, postedAt });
        }
      });

      return list;
    });

    const matchedCards = cards.filter((c) => matchesCompanyName(c.company, company)).slice(0, 6);

    for (const card of matchedCards) {
      let description = "";
      if (card.jobId && /^\d+$/.test(card.jobId)) {
        description = await page.evaluate(async (id: string) => {
          try {
            const res = await fetch(
              `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${encodeURIComponent(id)}`
            );
            if (!res.ok) return "";
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, "text/html");
            const descEl = doc.querySelector(
              ".show-more-less-html__markup, .description__text, .jobs-description__content"
            );
            if (!descEl) return "";
            descEl.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
            descEl.querySelectorAll("li").forEach((li) => {
              li.prepend("• ");
              li.append("\n");
            });
            descEl.querySelectorAll("p, h1, h2, h3, h4, ul, ol").forEach((el) => el.append("\n"));
            return (descEl.textContent || "")
              .replace(/[ \t]+\n/g, "\n")
              .replace(/\n{3,}/g, "\n\n")
              .trim();
          } catch {
            return "";
          }
        }, card.jobId);
        await new Promise((r) => setTimeout(r, 350));
      }

      const cleanUrl =
        card.jobId && /^\d+$/.test(card.jobId)
          ? `https://www.linkedin.com/jobs/view/${card.jobId}`
          : normalizeUrl(card.url);

      let postedAt: Date | null = card.postedAt ? new Date(card.postedAt) : null;
      if (postedAt && Number.isNaN(postedAt.getTime())) postedAt = null;

      results.push({
        title: card.title,
        company: card.company || company.name,
        description: description
          ? `Job Title: ${card.title}\nCompany: ${card.company || company.name}\nLocation: ${card.location || loc}\n\n${description}`
          : `Job Title: ${card.title}\nCompany: ${card.company || company.name}\nLocation: ${card.location || loc}\n\nView posting on LinkedIn: ${cleanUrl}`,
        url: cleanUrl,
        source: "LinkedIn",
        location: card.location || loc,
        postedAt,
      });
    }

    if (results.length > 0) {
      log(`[Company: ${company.name}] Found ${results.length} matching job(s) on LinkedIn.`);
    }
  } catch (err) {
    log(`[Company: ${company.name}] LinkedIn check error: ${(err as Error).message}`);
  }

  return results;
}

export async function scrapeTargetCompaniesBatch(
  companies: TargetCompany[],
  keywords: string[],
  targetLocation: string,
  logFn?: (msg: string) => void
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  if (companies.length === 0) return [];

  log(`[Company Radar] Scanning ${companies.length} targeted company/companies across Career Portals, BDJobs & LinkedIn...`);

  const allJobs: ScrapedJob[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (job: ScrapedJob) => {
    const key = normalizeUrl(job.url);
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    allJobs.push({ ...job, url: key });
  };

  // Channels 1 & 2: Direct career portal + BDJobs company search
  for (const company of companies) {
    log(`[Company: ${company.name}] Checking BDJobs & career portal...`);

    const bdjobsList = await fetchBDJobsForCompany(company, log);
    for (const j of bdjobsList) pushUnique(j);

    if (company.careerUrl) {
      try {
        const portalJobs = await scrapeCustomSource(
          {
            id: company.id,
            name: "CompanyRadar",
            url: company.careerUrl,
            enabled: true,
          },
          keywords,
          company.location || targetLocation,
          (msg) => log(`[Company: ${company.name}] ${msg}`)
        );
        for (const pj of portalJobs) {
          pushUnique({
            ...pj,
            source: "CompanyRadar",
            company: company.name,
          });
        }
      } catch (err) {
        log(`[Company: ${company.name}] Career portal error: ${(err as Error).message}`);
      }
    }
  }

  // Channel 3: LinkedIn company search reusing a single Puppeteer browser instance
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-blink-features=AutomationControlled",
        "--disable-features=IsolateOrigins,site-per-process",
        "--disable-gpu",
        "--window-size=1920,1080",
      ],
    });

    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    await page.setUserAgent(USER_AGENT);
    await page.setExtraHTTPHeaders({ "accept-language": "en-US,en;q=0.9" });
    await page.setViewport({ width: 1920, height: 1080 });

    for (const company of companies) {
      const liJobs = await fetchLinkedInJobsWithPage(page, company, targetLocation, log);
      for (const lj of liJobs) pushUnique(lj);
    }
  } catch (err) {
    log(`[Company Radar] LinkedIn browser error: ${(err as Error).message}`);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  log(`[Company Radar] Finished. Collected ${allJobs.length} unique company job posting(s).`);
  return allJobs;
}
