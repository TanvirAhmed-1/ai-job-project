import puppeteer, { Page } from "puppeteer";
import fs from "fs";
import { ScrapedJob } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const HIRING_SIGNAL_REGEX =
  /\b(hiring|we are hiring|job|vacancy|vacancies|opening|position|career|apply|send\s*(your\s*)?(cv|resume)|drop\s*(your\s*)?(cv|resume)|looking for|developer|engineer|intern|remote|full[\s-]*time|part[\s-]*time|salary|bdt|tk\b|urgent|recruit)/i;

function matchesKeywordsOrHiring(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  const hasKeyword = keywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length >= 2 && lower.includes(clean);
  });
  const hasHiringSignal = HIRING_SIGNAL_REGEX.test(text);
  return hasKeyword || hasHiringSignal;
}

export async function scrapeFacebook(
  groupUrls: string[],
  cookieVal?: string,
  logFn?: (msg: string) => void,
  keywords: string[] = [],
  location?: string
): Promise<ScrapedJob[]> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  const cleanGroups = groupUrls.map((g) => g.trim()).filter(Boolean);
  if (cleanGroups.length === 0) return [];

  const jobs: ScrapedJob[] = [];
  const seenUrls = new Set<string>();

  log(`[Facebook Scraper] Scanning ${cleanGroups.length} Facebook group(s)...`);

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
        "--window-size=1366,900",
      ],
    });

    page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });
    await page.setUserAgent(USER_AGENT);
    await page.setExtraHTTPHeaders({ "accept-language": "en-US,en;q=0.9" });
    await page.setViewport({ width: 1366, height: 900 });

    const facebookCookieVal = (cookieVal || process.env.FACEBOOK_COOKIE || "").trim();
    if (facebookCookieVal && facebookCookieVal !== '""') {
      log("[Facebook Scraper] Injecting saved Facebook session cookies...");
      const cookies = facebookCookieVal
        .split(";")
        .map((c) => {
          const trimmed = c.trim();
          const idx = trimmed.indexOf("=");
          if (idx === -1) return null;
          const name = trimmed.substring(0, idx).trim();
          const value = trimmed.substring(idx + 1).trim();
          if (!name || !value) return null;
          return {
            name,
            value,
            domain: ".facebook.com",
            path: "/",
            secure: true,
          };
        })
        .filter(Boolean) as Parameters<Page["setCookie"]>;

      if (cookies.length > 0) {
        await page.setCookie(...cookies);
      }
    } else {
      log("[Facebook Scraper] Note: No Facebook cookie saved. Private groups may require syncing cookies via Chrome Extension.");
    }

    for (const cleanUrl of cleanGroups) {
      log(`[Facebook Scraper] Checking group: ${cleanUrl}`);

      try {
        await page.goto(cleanUrl, { waitUntil: "domcontentloaded", timeout: 22000 });
      } catch {
        log(`[Facebook Scraper] Note: Slow load on ${cleanUrl}. Parsing available content...`);
      }

      const currentUrl = page.url();
      if (currentUrl.includes("facebook.com/login") || currentUrl.includes("checkpoint")) {
        log(
          `[Facebook Scraper] Blocked by Facebook Login/Checkpoint on ${cleanUrl}. Sync your Facebook cookie via Chrome Extension or Settings.`
        );
        break;
      }

      try {
        await page.waitForSelector('div[role="article"], div[role="feed"], div[data-ad-preview="message"]', {
          timeout: 10000,
        });
      } catch {
        const afterUrl = page.url();
        if (
          afterUrl.includes("facebook.com/login") ||
          afterUrl.includes("checkpoint") ||
          afterUrl === "https://www.facebook.com/" ||
          afterUrl === "https://www.facebook.com"
        ) {
          log(
            "[Facebook Scraper] Redirected to Facebook login wall. Please sync a fresh Facebook cookie in Settings or Chrome Extension."
          );
          break;
        }
        log(`[Facebook Scraper] No visible posts found in ${cleanUrl}.`);
        continue;
      }

      // Scroll down twice to load recent posts
      for (let i = 0; i < 2; i++) {
        await page.evaluate(() => window.scrollBy(0, 1200)).catch(() => {});
        await new Promise((r) => setTimeout(r, 1500));
      }

      const posts = await page.evaluate(() => {
        const results: { text: string; url: string }[] = [];
        // Exclude nested comment articles inside a parent post article
        const articles = Array.from(document.querySelectorAll('div[role="article"]')).filter(
          (el) => !el.parentElement?.closest('div[role="article"]')
        );

        for (const article of articles.slice(0, 15)) {
          const textContainers = Array.from(article.querySelectorAll('div[dir="auto"]'));
          let postText = "";
          for (const container of textContainers) {
            const txt = (container.textContent || "").trim();
            if (
              txt.length > postText.length &&
              txt !== "Like" &&
              txt !== "Comment" &&
              txt !== "Share" &&
              !txt.includes("Write a comment") &&
              !txt.includes("Active now")
            ) {
              postText = txt;
            }
          }

          if (postText.length < 40) continue;

          let postUrl = window.location.href.split("?")[0];
          const anchors = Array.from(article.querySelectorAll("a[href]"));
          const permalink = anchors.find((a) => {
            const href = a.getAttribute("href") || "";
            return (
              href.includes("/posts/") ||
              href.includes("/permalink/") ||
              href.includes("/multi_permalinks/")
            );
          });

          if (permalink) {
            const href = permalink.getAttribute("href") || "";
            if (href.startsWith("http")) {
              postUrl = href.split("?")[0];
            } else if (href.startsWith("/")) {
              postUrl = `https://www.facebook.com${href.split("?")[0]}`;
            }
          }

          results.push({ text: postText, url: postUrl });
        }

        return results;
      });

      let matchedCount = 0;
      for (const post of posts) {
        if (post.url.includes("/user/")) continue;
        if (seenUrls.has(post.url)) continue;
        if (!matchesKeywordsOrHiring(post.text, keywords)) continue;

        seenUrls.add(post.url);
        matchedCount++;

        const firstLine = post.text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 5) || "Facebook Group Job Post";

        const metaPrefix = [
          `Source Group: ${cleanUrl}`,
          location ? `Target Location Context: ${location}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        jobs.push({
          title: firstLine.slice(0, 90),
          company: "Facebook Community Post",
          description: `${metaPrefix}\n\n${post.text}`,
          url: post.url,
          source: "Facebook",
          location: location || null,
          postedAt: null,
        });
      }

      log(`[Facebook Scraper] Group ${cleanUrl}: ${posts.length} posts read, ${matchedCount} hiring/matching post(s).`);
    }
  } catch (error) {
    if (page) {
      try {
        if (!fs.existsSync("public/uploads")) {
          fs.mkdirSync("public/uploads", { recursive: true });
        }
        await page.screenshot({ path: "public/uploads/facebook-error.png" });
        log(
          `[Facebook Scraper] Failed: ${(error as Error).message}. Screenshot: http://localhost:3000/uploads/facebook-error.png`
        );
      } catch {
        log(`[Facebook Scraper] Failed: ${(error as Error).message}`);
      }
    } else {
      log(`[Facebook Scraper] Failed: ${(error as Error).message}`);
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  log(`[Facebook Scraper] Completed. Collected ${jobs.length} post(s) from Facebook.`);
  return jobs;
}
