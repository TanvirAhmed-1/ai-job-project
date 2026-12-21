import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import { getAgentSettings, saveAgentSettings } from "@/utils/agentSettings";
import { parsePdf, extractCandidateName } from "@/utils/pdfParser";
import fs from "fs/promises";
import path from "path";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

export async function GET() {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const resumePath = path.join(process.cwd(), "public", "resume.txt");
    let resumeText = "";
    try {
      resumeText = await fs.readFile(resumePath, "utf-8");
    } catch {
      console.warn("resume.txt not found, will attempt CV extraction if uploaded.");
    }

    let config = await prisma.config.findUnique({
      where: { id: "default" },
    });

    if (!config) {
      config = await prisma.config.create({
        data: {
          id: "default",
          keywords: "Next.js, React, Node.js, TypeScript, Full Stack Developer",
          fbGroups: "https://www.facebook.com/groups/reactjsbd, https://www.facebook.com/groups/webdevremote",
          location: "Dhaka, Bangladesh",
        },
      });
    }

    // Auto-extract uploaded PDF if resume.txt is empty or still contains the demo placeholder
    if ((!resumeText.trim() || resumeText.includes("John Doe")) && config.uploadedCvPath) {
      const fullCvPath = path.join(process.cwd(), "public", config.uploadedCvPath);
      const parsed = await parsePdf(fullCvPath);
      if (parsed.trim()) {
        resumeText = parsed;
        await fs.mkdir(path.dirname(resumePath), { recursive: true });
        await fs.writeFile(resumePath, parsed, "utf-8");
      }
    }

    const agentSettings = await getAgentSettings();

    return NextResponse.json({
      resume: resumeText,
      candidateName: extractCandidateName(resumeText),
      keywords: config.keywords,
      fbGroups: config.fbGroups,
      location: config.location || "Dhaka, Bangladesh",
      uploadedCvPath: config.uploadedCvPath,
      uploadedCvName: config.uploadedCvName,
      enableLocalScrapers: config.enableLocalScrapers,
      linkedinCookie: config.linkedinCookie,
      facebookCookie: config.facebookCookie,
      sources: agentSettings.sources,
      customSources: agentSettings.customSources,
      notifyEmail: agentSettings.notifyEmail,
      minAlertScore: agentSettings.minAlertScore,
      telegramBotToken: agentSettings.telegramBotToken,
      telegramChatId: agentSettings.telegramChatId,
    });
  } catch (error) {
    console.error("Config GET Error:", error);
    return NextResponse.json({ error: "Failed to load configuration" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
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
    } = body;

    // 1. Write resume to public/resume.txt
    const resumePath = path.join(process.cwd(), "public", "resume.txt");
    await fs.mkdir(path.dirname(resumePath), { recursive: true });
    await fs.writeFile(resumePath, resume || "", "utf-8");

    // 2. Save core config in database
    const config = await prisma.config.upsert({
      where: { id: "default" },
      update: {
        keywords: keywords || "",
        fbGroups: fbGroups || "",
        location: location || "Dhaka, Bangladesh",
        enableLocalScrapers: !!enableLocalScrapers,
        linkedinCookie: linkedinCookie || "",
        facebookCookie: facebookCookie || "",
      },
      create: {
        id: "default",
        keywords: keywords || "",
        fbGroups: fbGroups || "",
        location: location || "Dhaka, Bangladesh",
        enableLocalScrapers: !!enableLocalScrapers,
        linkedinCookie: linkedinCookie || "",
        facebookCookie: facebookCookie || "",
      },
    });

    // 3. Save extended source & alert preferences
    const agentSettings = await saveAgentSettings({
      sources,
      customSources,
      notifyEmail,
      minAlertScore: typeof minAlertScore === "number" ? minAlertScore : Number(minAlertScore),
      telegramBotToken,
      telegramChatId,
    });

    return NextResponse.json({
      success: true,
      config,
      sources: agentSettings.sources,
      customSources: agentSettings.customSources,
      notifyEmail: agentSettings.notifyEmail,
      minAlertScore: agentSettings.minAlertScore,
      telegramBotToken: agentSettings.telegramBotToken,
      telegramChatId: agentSettings.telegramChatId,
    });
  } catch (error) {
    console.error("Config POST Error:", error);
    return NextResponse.json({ error: "Failed to save configuration" }, { status: 500 });
  }
}
