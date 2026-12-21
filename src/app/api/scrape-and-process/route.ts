import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { prisma } from "@/utils/db";
import { scrapeLinkedIn } from "@/utils/linkedinScraper";
import { scrapeFacebook } from "@/utils/facebookScraper";
import { scrapeBDJobs } from "@/utils/bdjobsScraper";
import { scrapeBDJobsLive } from "@/utils/bdjobsliveScraper";
import { scrapeCustomSource } from "@/utils/customSourceScraper";
import { analyzeJobWithAI } from "@/utils/aiHandler";
import { getAgentSettings } from "@/utils/agentSettings";
import { parsePdf, extractCandidateName } from "@/utils/pdfParser";
import { filterNewUniqueJobs } from "@/utils/deduplicate";
import { sendTelegramJobAlerts } from "@/utils/telegramNotifier";
import { ScrapedJob } from "@/utils/types";
import fs from "fs/promises";
import path from "path";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

interface MatchedJobSummary {
  id: string;
  source: string;
  title: string;
  company: string | null;
  url: string;
  score: number;
  status: string;
}

async function sendAlertDigestEmail(
  recipient: string,
  candidateName: string,
  targetLocation: string,
  matchedJobs: MatchedJobSummary[],
  logFn: (msg: string) => void
) {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpHost || !smtpUser || !smtpPass) {
    logFn(
      `Alert email skipped for ${recipient}: SMTP environment variables (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured.`
    );
    return;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(smtpPort) || 587,
      secure: Number(smtpPort) === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    const lines = matchedJobs.map(
      (job, idx) =>
        `${idx + 1}. [${job.source}] ${job.title} — ${job.company || "Company"} (Match: ${job.score}/10)\n   Post Link: ${job.url}`
    );

    const htmlItems = matchedJobs
      .map(
        (job) =>
          `<li style="margin-bottom:12px;">
            <strong>[${job.source}] ${job.title}</strong> — ${job.company || "Company"}
            <span style="color:#7c3aed;font-weight:bold;">(${job.score}/10)</span><br/>
            <a href="${job.url}" target="_blank" style="color:#2563eb;">Open Job Post</a>
          </li>`
      )
      .join("");

    await transporter.sendMail({
      from: `"AI Job Agent" <${smtpUser}>`,
      to: recipient,
      subject: `${matchedJobs.length} New Matching Job(s) Found (${targetLocation})`,
      text: `Hi ${candidateName},\n\nYour AI Job Agent found ${matchedJobs.length} new matching job post(s) for ${targetLocation}:\n\n${lines.join("\n\n")}\n\nOpen your dashboard to review cover letters and apply.`,
      html: `<p>Hi ${candidateName},</p><p>Your AI Job Agent found <strong>${matchedJobs.length}</strong> new matching job post(s) for <strong>${targetLocation}</strong>:</p><ol>${htmlItems}</ol><p>Open your dashboard to review tailored cover letters and apply.</p>`,
    });

    logFn(`SUCCESS: Alert digest email sent to ${recipient} with ${matchedJobs.length} post link(s).`);
  } catch (err) {
    logFn(`WARNING: Failed to send alert email to ${recipient}: ${(err as Error).message}`);
  }
}

export async function POST() {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const logs: string[] = [];
  const addLog = (msg: string) => {
    const formatted = `[${new Date().toLocaleTimeString()}] ${msg}`;
    console.log(formatted);
    logs.push(formatted);
  };

  addLog("Starting AI Job Agent scan cycle...");

  try {
    // Step 1: Load DB config and extended agent settings
    let config = await prisma.config.findUnique({
      where: { id: "default" },
    });

    if (!config) {
      addLog("No config found. Creating default Bangladesh configuration.");
      config = await prisma.config.create({
        data: {
          id: "default",
          keywords: "Next.js, React, Node.js, TypeScript, Full Stack Developer",
          fbGroups:
            "https://www.facebook.com/groups/reactjsbd, https://www.facebook.com/groups/webdevremote",
          location: "Dhaka, Bangladesh",
        },
      });
    }

    const agentSettings = await getAgentSettings();

    // Step 2: Load CV text (prioritize uploaded CV PDF parsed via pdf-parse v2)
    let resumeText = "";
    if (config.uploadedCvPath) {
      const fullCvPath = path.join(process.cwd(), "public", config.uploadedCvPath);
      addLog(`Parsing uploaded CV: ${config.uploadedCvName || config.uploadedCvPath}...`);
      resumeText = await parsePdf(fullCvPath);
      if (resumeText.trim()) {
        addLog(`SUCCESS: Parsed ${resumeText.length} characters from uploaded CV.`);
        // Keep public/resume.txt in sync
        const resumePath = path.join(process.cwd(), "public", "resume.txt");
        await fs.mkdir(path.dirname(resumePath), { recursive: true });
        await fs.writeFile(resumePath, resumeText, "utf-8").catch(() => {});
      } else {
        addLog("WARNING: Uploaded CV returned empty text. Falling back to public/resume.txt.");
      }
    }

    if (!resumeText.trim()) {
      const resumePath = path.join(process.cwd(), "public", "resume.txt");
      try {
        resumeText = await fs.readFile(resumePath, "utf-8");
        addLog(`Loaded resume.txt (${resumeText.length} characters).`);
      } catch {
        addLog("WARNING: No CV text found. Using minimal fallback profile.");
        resumeText = "Full Stack Developer, React, Next.js, Node.js, TypeScript.";
      }
    }

    const candidateName = extractCandidateName(resumeText);
    const keywords = config.keywords
      .split(",")
      .map((k) => k.trim())
      .filter((k) => k.length > 0);
    const fbGroups = config.fbGroups
      .split(",")
      .map((g) => g.trim())
      .filter((g) => g.length > 0);
    const targetLocation = config.location?.trim() || "Dhaka, Bangladesh";

    addLog(`Candidate: ${candidateName}`);
    addLog(`Target Location: ${targetLocation}`);
    addLog(`Keywords: ${keywords.join(", ")}`);
    const enabledList = Object.entries(agentSettings.sources)
      .filter(([, enabled]) => enabled)
      .map(([name]) => name);
    const enabledCustomSources = agentSettings.customSources.filter((s) => s.enabled);
    for (const cs of enabledCustomSources) {
      enabledList.push(cs.name);
    }
    addLog(`Enabled Sources: ${enabledList.join(", ") || "None"}`);

    // Step 3: Run fast API scrapers in parallel (BDJobs, BDJobsLive)
    const allScrapedJobs: ScrapedJob[] = [];
    const apiTasks: Promise<ScrapedJob[]>[] = [];

    if (agentSettings.sources.bdjobs) {
      apiTasks.push(
        scrapeBDJobs(keywords, targetLocation, addLog).catch((e) => {
          addLog(`BDJobs Scraper Error: ${(e as Error).message}`);
          return [];
        })
      );
    }

    if (agentSettings.sources.bdjobslive) {
      apiTasks.push(
        scrapeBDJobsLive(keywords, targetLocation, addLog).catch((e) => {
          addLog(`BDJobsLive Scraper Error: ${(e as Error).message}`);
          return [];
        })
      );
    }

    if (apiTasks.length > 0) {
      const apiResults = await Promise.all(apiTasks);
      for (const batch of apiResults) {
        allScrapedJobs.push(...batch);
      }
    }

    // Run enabled user-added custom sources (parallel for <=3, sequential for larger lists)
    if (enabledCustomSources.length > 0) {
      addLog(`Scanning ${enabledCustomSources.length} custom job website(s)...`);
      if (enabledCustomSources.length <= 3) {
        const customResults = await Promise.all(
          enabledCustomSources.map((customSrc) =>
            scrapeCustomSource(customSrc, keywords, targetLocation, addLog).catch((e) => {
              addLog(`Custom Source (${customSrc.name}) Error: ${(e as Error).message}`);
              return [];
            })
          )
        );
        for (const batch of customResults) {
          allScrapedJobs.push(...batch);
        }
      } else {
        for (const customSrc of enabledCustomSources) {
          const batch = await scrapeCustomSource(
            customSrc,
            keywords,
            targetLocation,
            addLog
          ).catch((e) => {
            addLog(`Custom Source (${customSrc.name}) Error: ${(e as Error).message}`);
            return [];
          });
          allScrapedJobs.push(...batch);
        }
      }
    }

    // Step 4: Run LinkedIn independently (BrowserAct only if API key configured; otherwise direct Puppeteer)
    if (agentSettings.sources.linkedin) {
      const browserActKey = (process.env.BROWSERACT_API_KEY || "").trim();
      let linkedinHandled = false;

      if (browserActKey && browserActKey !== "YOUR_BROWSERACT_API_KEY_HERE") {
        addLog("Attempting BrowserAct cloud scraper for LinkedIn...");
        try {
          const { scrapeWithBrowserAct } = await import("@/utils/browserActApi");
          const browserActJobs = await scrapeWithBrowserAct(keywords, targetLocation);
          if (browserActJobs.length > 0) {
            allScrapedJobs.push(...browserActJobs);
            addLog(`SUCCESS: BrowserAct retrieved ${browserActJobs.length} LinkedIn job(s).`);
            linkedinHandled = true;
          } else {
            addLog("BrowserAct returned 0 jobs. Falling back to local LinkedIn scraper...");
          }
        } catch (err) {
          addLog(`BrowserAct unavailable (${(err as Error).message}). Using local LinkedIn scraper...`);
        }
      }

      if (!linkedinHandled) {
        const linkedInJobs = await scrapeLinkedIn(
          keywords,
          targetLocation,
          config.linkedinCookie || undefined,
          addLog
        ).catch((e) => {
          addLog(`LinkedIn Scraper Error: ${(e as Error).message}`);
          return [];
        });
        allScrapedJobs.push(...linkedInJobs);
      }
    }

    // Step 5: Run Facebook independently (sequentially after LinkedIn to keep local RAM usage safe)
    if (agentSettings.sources.facebook) {
      if (fbGroups.length > 0) {
        const facebookJobs = await scrapeFacebook(
          fbGroups,
          config.facebookCookie || undefined,
          addLog,
          keywords,
          targetLocation
        ).catch((e) => {
          addLog(`Facebook Scraper Error: ${(e as Error).message}`);
          return [];
        });
        allScrapedJobs.push(...facebookJobs);
      } else {
        addLog("[Facebook Scraper] Skipped: No Facebook group URLs configured in Settings.");
      }
    }

    addLog(`Scraping complete. Found ${allScrapedJobs.length} total raw job post(s).`);

    // Step 6: Deduplicate against existing database jobs (URL, title+company, and description fingerprints)
    let savedCount = 0;
    const processedJobs: MatchedJobSummary[] = [];

    const existingJobs = await prisma.job.findMany({
      select: {
        url: true,
        title: true,
        company: true,
        description: true,
      },
    });

    const { uniqueJobs: deduplicatedJobs, duplicateCount: skippedCount } = filterNewUniqueJobs(
      allScrapedJobs,
      existingJobs
    );

    addLog(
      `Deduplication done. ${skippedCount} duplicate(s) skipped, ${deduplicatedJobs.length} new job(s) to analyze.`
    );

    // Step 7: Analyze with Gemini AI in bounded batches of 4
    const BATCH_SIZE = 4;
    for (let i = 0; i < deduplicatedJobs.length; i += BATCH_SIZE) {
      const batch = deduplicatedJobs.slice(i, i + BATCH_SIZE);
      addLog(`Analyzing batch ${Math.floor(i / BATCH_SIZE) + 1} (${batch.length} job(s))...`);

      const batchResults = await Promise.all(
        batch.map(async (scrapedJob) => {
          try {
            const aiResult = await analyzeJobWithAI(
              scrapedJob.description,
              resumeText,
              scrapedJob.title,
              scrapedJob.company,
              targetLocation,
              scrapedJob.location,
              candidateName
            );

            addLog(
              `[${scrapedJob.source}] "${aiResult.extractedTitle || scrapedJob.title}" -> Match: ${aiResult.score}/10`
            );

            const status = aiResult.score >= 7 ? "REVIEW" : "PENDING";

            const savedJob = await prisma.job.create({
              data: {
                source: scrapedJob.source,
                title: aiResult.extractedTitle || scrapedJob.title,
                company: aiResult.extractedCompany || scrapedJob.company,
                description: scrapedJob.description,
                url: scrapedJob.url,
                score: aiResult.score,
                coverLetter: aiResult.coverLetter,
                tailoredCV: aiResult.tailoredCV,
                extractedEmail: aiResult.extractedEmail,
                status,
                postedAt: scrapedJob.postedAt || null,
              },
            });

            return savedJob;
          } catch (err) {
            addLog(`Error saving "${scrapedJob.title}": ${(err as Error).message}`);
            return null;
          }
        })
      );

      for (const saved of batchResults) {
        if (saved) {
          savedCount++;
          processedJobs.push({
            id: saved.id,
            source: saved.source,
            title: saved.title,
            company: saved.company,
            url: saved.url,
            score: saved.score,
            status: saved.status,
          });
        }
      }
    }

    const matchedJobs = processedJobs
      .filter((job) => job.score >= agentSettings.minAlertScore)
      .sort((a, b) => b.score - a.score);

    if (matchedJobs.length > 0) {
      addLog(
        `SUCCESS: Found ${matchedJobs.length} new matching job post(s) (score >= ${agentSettings.minAlertScore}/10) for ${targetLocation}!`
      );
      if (agentSettings.telegramBotToken && agentSettings.telegramChatId) {
        await sendTelegramJobAlerts(
          agentSettings.telegramBotToken,
          agentSettings.telegramChatId,
          `${matchedJobs.length} New Matching Job(s) Found (${targetLocation})`,
          matchedJobs,
          addLog
        );
      }
      if (agentSettings.notifyEmail) {
        await sendAlertDigestEmail(
          agentSettings.notifyEmail,
          candidateName,
          targetLocation,
          matchedJobs,
          addLog
        );
      }
    } else {
      addLog(
        `Scan finished. Saved: ${savedCount}, Duplicates skipped: ${skippedCount}. No new jobs scored >= ${agentSettings.minAlertScore}/10.`
      );
    }

    return NextResponse.json({
      success: true,
      savedCount,
      skippedCount,
      matchedCount: matchedJobs.length,
      minAlertScore: agentSettings.minAlertScore,
      targetLocation,
      matchedJobs,
      logs,
      jobs: processedJobs,
    });
  } catch (error) {
    addLog(`CRITICAL ERROR: ${(error as Error).message}`);
    console.error("Execution error in agent:", error);
    return NextResponse.json(
      {
        success: false,
        error: (error as Error).message,
        logs,
      },
      { status: 500 }
    );
  }
}
