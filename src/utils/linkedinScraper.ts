import puppeteer, { Page } from "puppeteer";
import fs from "fs";
import { ScrapedJob } from "./types";

export type { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface CardCandidate {
  title: string;
  company: string;
  location: string;
  url: string;
  jobId: string;
  postedAt: string | null;
}

function normalizeJobUrl(rawUrl: string, jobId: string): string {
  if (jobId && /^\d+$/.test(jobId)) {
    return `https://www.linkedin.com/jobs/view/${jobId}`;
  }
  let url = rawUrl.trim();
  if (url.startsWith("/")) {
    url = `https://www.linkedin.com${url}`;
  }
  if (url.includes("?")) {
    url = url.split("?")[0];
  }
  return url;
}

async function saveErrorScreenshot(page: Page | undefined, log: (msg: string) => void) {
  if (!page) return;
  try {
    if (!fs.existsSync("public/uploads")) {
      fs.mkdirSync("public/uploads", { recursive: true });
    }
    await page.screenshot({ path: "public/uploads/linkedin-error.png" });
    log("[LinkedIn Scraper] Saved debug screenshot: http://localhost:3000/uploads/linkedin-error.png");
  } catch {
    // Ignore screenshot failure
  }
}

async function extractCardsFromPage(page: Page): Promise<CardCandidate[]> {
  return page.evaluate(() => {
    const cards = document.querySelectorAll(
      ".jobs-search__results-list li, .base-card, li.scaffold-layout__list-item, .job-card-container, .job-search-card"
    );
    const results: CardCandidate[] = [];

    cards.forEach((card, index) => {
      if (index >= 15) return;

      const titleEl = card.querySelector(
        [
          ".base-search-card__title",
          ".job-search-card__title",
          "a.job-card-list__title",
          ".job-card-container__link",
          ".artdeco-entity-lockup__title a",
          "h3",
        ].join(", ")
      );

      const companyEl = card.querySelector(
        [
          ".base-search-card__subtitle",
          ".job-search-card__subtitle",
          ".job-card-container__company-name",
          ".job-card-container__primary-description",
          ".artdeco-entity-lockup__subtitle",
          "h4",
        ].join(", ")
      );

      const locationEl = card.querySelector(
        [
          ".job-search-card__location",
          ".job-card-container__metadata-item",
          ".artdeco-entity-lockup__caption",
        ].join(", ")
      );

      const linkEl = card.querySelector(
        [
          "a.base-card__full-link",
          "a.job-search-card__link",
          "a.job-card-list__title",
          "a.job-card-container__link",
          ".artdeco-entity-lockup__title a",
          "a[href*='/jobs/view/']",
        ].join(", ")
      );

      const timeEl = card.querySelector("time[datetime]");

      if (!titleEl || !linkEl) return;

      const title = (titleEl.textContent || "").replace(/\s+/g, " ").trim();
      const company = (companyEl?.textContent || "Unknown Company").replace(/\s+/g, " ").trim();
      const location = (locationEl?.textContent || "").replace(/\s+/g, " ").trim();
      const rawHref = linkEl.getAttribute("href") || "";
      const urn =
        card.getAttribute("data-entity-urn") ||
        card.querySelector("[data-entity-urn]")?.getAttribute("data-entity-urn") ||
        "";
      const urnId = urn.match(/jobPosting:(\d+)/)?.[1] || "";
      const urlId = rawHref.match(/-(\d{7,})(?:\?|$|\/)/)?.[1] || rawHref.match(/\/view\/(\d+)/)?.[1] || "";
      const jobId = urnId || urlId;
      const postedAt = timeEl?.getAttribute("datetime") || null;

      if (title && (rawHref || jobId)) {
        results.push({ title, company, location, url: rawHref, jobId, postedAt });
      }
    });

    return results;
  });
}

async function fetchJobDetailInPage(page: Page, jobId: string): Promise<string> {
  if (!jobId || !/^\d+$/.test(jobId)) return "";
  try {
    const desc = await page.evaluate(async (id: string) => {
      try {
        const res = await fetch(
          `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${encodeURIComponent(id)}`
        );
        if (!res.ok) return "";
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const descEl = doc.querySelector(
          ".show-more-less-html__markup, .description__text, .jobs-description__content, #job-details"
        );
        if (!descEl) return "";
        // Preserve line breaks for readability
        descEl.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
        descEl.querySelectorAll("li").forEach((li) => {
          li.prepend("• ");
          li.append("\n");
        });
        descEl.querySelectorAll("p, h1, h2, h3, h4, ul, ol").forEach((el) => {
          el.append("\n");
        });
        return (descEl.textContent || "")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      } catch {
        return "";
      }
    }, jobId);
    return desc;
  } catch {
    return "";
  }
}

function isWelcomeOrAuthWall(url: string, title: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerTitle = title.toLowerCase();
  return (
    lowerUrl.includes("linkedin.com/login") ||
    lowerUrl.includes("linkedin.com/authwall") ||
    lowerUrl.includes("checkpoint") ||
    lowerTitle.includes("log in or sign up") ||
    lowerTitle.includes("sign in") ||
    lowerTitle.includes("security verification")
  );
}

export async function scrapeLinkedIn(
  keywords: string[],
  location?: string,
  cookieVal?: string,
  logFn?: (msg: string) => void
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  const searchKeywords = keywords.map((k) => k.trim()).filter(Boolean).slice(0, 3);
  if (searchKeywords.length === 0) return [];

  const targetLocation = (location || "Dhaka, Bangladesh").trim();
  const jobs: ScrapedJob[] = [];
  const candidateMap = new Map<string, CardCandidate>();

  let browser;
  let page: Page | undefined;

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

    page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    await page.setUserAgent(USER_AGENT);
    await page.setExtraHTTPHeaders({ "accept-language": "en-US,en;q=0.9" });
    await page.setViewport({ width: 1920, height: 1080 });

    // PRIMARY STRATEGY: Public LinkedIn Jobs Search (works without stale cookies)
    log(`[LinkedIn Scraper] Starting public job search for [${searchKeywords.join(", ")}] in "${targetLocation}"...`);

    for (const keyword of searchKeywords) {
      const searchUrl = `https://www.linkedin.com/jobs/search?keywords=${encodeURIComponent(
        keyword
      )}&location=${encodeURIComponent(targetLocation)}&f_TPR=r604800`;

      log(`[LinkedIn Scraper] Searching "${keyword}" in "${targetLocation}"...`);
      try {
        await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
      } catch {
        log(`[LinkedIn Scraper] Note: Slow navigation on "${keyword}". Checking loaded cards...`);
      }

      // Brief wait for dynamic list render
      try {
        await page.waitForSelector(
          ".jobs-search__results-list li, .base-card, .job-search-card",
          { timeout: 10000 }
        );
      } catch {
        const title = await page.title().catch(() => "");
        if (isWelcomeOrAuthWall(page.url(), title)) {
          log(`[LinkedIn Scraper] Public search hit auth/login wall on "${keyword}" (${title}).`);
          continue;
        }
        log(`[LinkedIn Scraper] No cards found for "${keyword}" in "${targetLocation}".`);
        continue;
      }

      const cards = await extractCardsFromPage(page);
      let added = 0;
      for (const card of cards) {
        const cleanUrl = normalizeJobUrl(card.url, card.jobId);
        const key = card.jobId || cleanUrl;
        if (!key || candidateMap.has(key)) continue;
        candidateMap.set(key, { ...card, url: cleanUrl });
        added++;
      }
      log(`[LinkedIn Scraper] "${keyword}": found ${cards.length} card(s), ${added} new unique.`);

      // Also fetch descriptions right away if we're already on a healthy LinkedIn page
      if (candidateMap.size >= 12) break;
    }

    // Fetch real descriptions via in-page guest API (avoids full page nav & Node 429)
    const selectedCandidates = Array.from(candidateMap.values()).slice(0, 12);
    if (selectedCandidates.length > 0) {
      log(`[LinkedIn Scraper] Fetching full descriptions for ${selectedCandidates.length} LinkedIn job(s)...`);

      for (const card of selectedCandidates) {
        let description = "";
        if (card.jobId) {
          description = await fetchJobDetailInPage(page, card.jobId);
          await new Promise((r) => setTimeout(r, 400));
        }

        const headerLines = [
          `Job Title: ${card.title}`,
          `Company: ${card.company}`,
          `Location: ${card.location || targetLocation}`,
        ];
        if (card.postedAt) {
          headerLines.push(`Posted Date: ${card.postedAt}`);
        }

        const finalDescription = description
          ? `${headerLines.join("\n")}\n\n${description}`
          : `${headerLines.join("\n")}\n\nApply on LinkedIn to view the complete job posting: ${card.url}`;

        let postedAtDate: Date | null = null;
        if (card.postedAt) {
          const d = new Date(card.postedAt);
          if (!Number.isNaN(d.getTime())) postedAtDate = d;
        }

        jobs.push({
          title: card.title,
          company: card.company,
          description: finalDescription,
          url: card.url,
          source: "LinkedIn",
          location: card.location || targetLocation,
          postedAt: postedAtDate,
        });
      }

      log(`[LinkedIn Scraper] Public search complete. Collected ${jobs.length} real LinkedIn job(s).`);
      return jobs;
    }

    // FALLBACK STRATEGY: Authenticated cookie search (only if public search found 0 cards and cookie is set)
    const linkedinCookieVal = (cookieVal || process.env.LINKEDIN_COOKIE || "").trim();
    if (linkedinCookieVal && linkedinCookieVal !== '""') {
      log("[LinkedIn Scraper] Public search returned 0 cards. Trying fallback with saved LinkedIn cookie...");
      const authPage = await browser.newPage();
      try {
        await authPage.evaluateOnNewDocument(() => {
          Object.defineProperty(navigator, "webdriver", { get: () => undefined });
        });
        await authPage.setUserAgent(USER_AGENT);
        await authPage.setViewport({ width: 1920, height: 1080 });

        if (linkedinCookieVal.includes("=")) {
          const cookies = linkedinCookieVal
            .split(";")
            .map((c) => {
              const trimmed = c.trim();
              const idx = trimmed.indexOf("=");
              if (idx === -1) return null;
              return {
                name: trimmed.substring(0, idx).trim(),
                value: trimmed.substring(idx + 1).trim(),
                domain: ".linkedin.com",
                path: "/",
                secure: true,
              };
            })
            .filter(Boolean) as Parameters<Page["setCookie"]>;
          if (cookies.length > 0) {
            await authPage.setCookie(...cookies);
          }
        } else {
          await authPage.setCookie({
            name: "li_at",
            value: linkedinCookieVal,
            domain: ".linkedin.com",
            path: "/",
            secure: true,
            httpOnly: true,
          });
        }

        const firstKw = searchKeywords[0];
        const searchUrl = `https://www.linkedin.com/jobs/search?keywords=${encodeURIComponent(
          firstKw
        )}&location=${encodeURIComponent(targetLocation)}&f_TPR=r604800`;

        await authPage.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
        await authPage.waitForSelector(
          ".jobs-search__results-list li, .base-card, li.scaffold-layout__list-item, .job-card-container",
          { timeout: 10000 }
        ).catch(() => {});

        const authTitle = await authPage.title().catch(() => "");
        if (isWelcomeOrAuthWall(authPage.url(), authTitle)) {
          log("[LinkedIn Scraper] Saved cookie appears expired (redirected to LinkedIn Welcome/Login wall). Re-sync cookie via Chrome extension if needed.");
          await saveErrorScreenshot(authPage, log);
        } else {
          const authCards = await extractCardsFromPage(authPage);
          log(`[LinkedIn Scraper] Authenticated fallback found ${authCards.length} card(s).`);
          for (const card of authCards.slice(0, 10)) {
            const cleanUrl = normalizeJobUrl(card.url, card.jobId);
            const description = card.jobId ? await fetchJobDetailInPage(authPage, card.jobId) : "";
            jobs.push({
              title: card.title,
              company: card.company,
              description: description
                ? `Job Title: ${card.title}\nCompany: ${card.company}\nLocation: ${card.location || targetLocation}\n\n${description}`
                : `Job Title: ${card.title}\nCompany: ${card.company}\nLocation: ${card.location || targetLocation}\n\nApply on LinkedIn: ${cleanUrl}`,
              url: cleanUrl,
              source: "LinkedIn",
              location: card.location || targetLocation,
              postedAt: card.postedAt ? new Date(card.postedAt) : null,
            });
          }
        }
      } finally {
        await authPage.close().catch(() => {});
      }
    } else {
      await saveErrorScreenshot(page, log);
      log("[LinkedIn Scraper] 0 jobs found from public search and no LinkedIn cookie configured.");
    }
  } catch (error) {
    await saveErrorScreenshot(page, log);
    log(`[LinkedIn Scraper] Error: ${(error as Error).message}`);
    console.error("[LinkedIn Scraper] Error:", (error as Error).message);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  return jobs;
}
