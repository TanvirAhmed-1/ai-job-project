import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { prisma } from "@/utils/db";
import { getTargetCompanies, markCompaniesScanned } from "@/utils/companyWatchlist";
import { scrapeTargetCompaniesBatch } from "@/utils/companyScraper";
import { filterNewUniqueJobs } from "@/utils/deduplicate";
import { analyzeJobWithAI } from "@/utils/aiHandler";
import { getAgentSettings } from "@/utils/agentSettings";
import { parsePdf, extractCandidateName } from "@/utils/pdfParser";
import { sendTelegramJobAlerts } from "@/utils/telegramNotifier";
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

async function sendAlertEmail(
  recipient: string,
  candidateName: string,
  header: string,
  matchedJobs: MatchedJobSummary[],
  logFn: (msg: string) => void
) {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpHost || !smtpUser || !smtpPass) return;

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(smtpPort) || 587,
      secure: Number(smtpPort) === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    const htmlItems = matchedJobs
      .map(
        (job) =>
          `<li style="margin-bottom:10px;"><strong>${job.company || "Company"} — ${job.title}</strong> [${job.source}] (${job.score}/10)<br/><a href="${job.url}" target="_blank">Open Job Post</a></li>`
      )
      .join("");

    await transporter.sendMail({
      from: `"AI Job Agent" <${smtpUser}>`,
      to: recipient,
      subject: header,
      text: `${header}\n\n${matchedJobs
        .map((j, i) => `${i + 1}. ${j.company || "Company"} - ${j.title} [${j.source}] (${j.score}/10)\n   ${j.url}`)
        .join("\n\n")}`,
      html: `<p>Hi ${candidateName},</p><p><strong>${header}</strong></p><ol>${htmlItems}</ol>`,
    });

    logFn(`SUCCESS: Email alert sent to ${recipient}.`);
  } catch (err) {
    logFn(`WARNING: Email alert failed: ${(err as Error).message}`);
  }
}

export async function POST(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const logs: string[] = [];
  const addLog = (msg: string) => {
    const formatted = `[${new Date().toLocaleTimeString()}] ${msg}`;
    console.log(formatted);
    logs.push(formatted);
  };

  try {
    let body: { companyIds?: string[] } = {};
    try {
      const text = await request.text();
      if (text.trim()) body = JSON.parse(text);
    } catch {
      body = {};
    }

    const allCompanies = await getTargetCompanies();
    const requestedIds = Array.isArray(body.companyIds) ? body.companyIds : [];
    const selectedCompanies =
      requestedIds.length > 0
        ? allCompanies.filter((c) => requestedIds.includes(c.id))
        : allCompanies.filter((c) => c.enabled);

    if (selectedCompanies.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "No target companies selected or enabled. Toggle at least one company to scan.",
          logs,
        },
        { status: 400 }
      );
    }

    const config = await prisma.config.findUnique({ where: { id: "default" } });
    const agentSettings = await getAgentSettings();

    let resumeText = "";
    if (config?.uploadedCvPath) {
      const fullCvPath = path.join(process.cwd(), "public", config.uploadedCvPath);
      resumeText = await parsePdf(fullCvPath);
    }
    if (!resumeText.trim()) {
      const resumePath = path.join(process.cwd(), "public", "resume.txt");
      resumeText = await fs.readFile(resumePath, "utf-8").catch(() => "");
    }

    const candidateName = extractCandidateName(resumeText);
    const keywords = (config?.keywords || "Next.js, React, Node.js, TypeScript, Full Stack Developer")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    const targetLocation = config?.location?.trim() || "Dhaka, Bangladesh";

    addLog(
      `Starting Company Radar scan for ${selectedCompanies.length} company/companies: ${selectedCompanies
        .map((c) => c.name)
        .join(", ")}`
    );

    const scrapedJobs = await scrapeTargetCompaniesBatch(
      selectedCompanies,
      keywords,
      targetLocation,
      addLog
    );

    const existingJobs = await prisma.job.findMany({
      select: { url: true, title: true, company: true, description: true },
    });

    const { uniqueJobs: deduplicatedJobs, duplicateCount: skippedCount } = filterNewUniqueJobs(
      scrapedJobs,
      existingJobs
    );

    addLog(
      `Deduplication done. ${skippedCount} duplicate(s) skipped, ${deduplicatedJobs.length} new job(s) to evaluate.`
    );

    let savedCount = 0;
    const processedJobs: MatchedJobSummary[] = [];

    const BATCH_SIZE = 4;
    for (let i = 0; i < deduplicatedJobs.length; i += BATCH_SIZE) {
      const batch = deduplicatedJobs.slice(i, i + BATCH_SIZE);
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
              `[${scrapedJob.source}] ${scrapedJob.company || "Company"} — "${
                aiResult.extractedTitle || scrapedJob.title
              }" -> Match: ${aiResult.score}/10`
            );

            const saved = await prisma.job.create({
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
                status: aiResult.score >= 7 ? "REVIEW" : "PENDING",
                postedAt: scrapedJob.postedAt || null,
              },
            });
            return saved;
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

    await markCompaniesScanned(selectedCompanies.map((c) => c.id));

    const matchedJobs = processedJobs
      .filter((j) => j.score >= agentSettings.minAlertScore)
      .sort((a, b) => b.score - a.score);

    if (matchedJobs.length > 0) {
      const header = `Top BD Company Radar: ${matchedJobs.length} New Matching Job(s)!`;
      addLog(`SUCCESS: ${header}`);

      if (agentSettings.telegramBotToken && agentSettings.telegramChatId) {
        await sendTelegramJobAlerts(
          agentSettings.telegramBotToken,
          agentSettings.telegramChatId,
          header,
          matchedJobs,
          addLog
        );
      }

      if (agentSettings.notifyEmail) {
        await sendAlertEmail(agentSettings.notifyEmail, candidateName, header, matchedJobs, addLog);
      }
    } else {
      addLog(
        `Scan complete. Saved: ${savedCount}, Duplicates skipped: ${skippedCount}. No new jobs scored >= ${agentSettings.minAlertScore}/10.`
      );
    }

    return NextResponse.json({
      success: true,
      scannedCount: selectedCompanies.length,
      savedCount,
      skippedCount,
      matchedCount: matchedJobs.length,
      minAlertScore: agentSettings.minAlertScore,
      matchedJobs,
      logs,
    });
  } catch (error) {
    addLog(`CRITICAL ERROR: ${(error as Error).message}`);
    return NextResponse.json(
      { success: false, error: (error as Error).message, logs },
      { status: 500 }
    );
  }
}
