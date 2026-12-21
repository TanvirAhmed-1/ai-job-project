import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractCandidateName } from "./pdfParser";

export interface AIResult {
  score: number;
  extractedTitle: string;
  extractedCompany: string | null;
  extractedEmail: string | null;
  coverLetter: string | null;
  tailoredCV: string | null;
}

const MODEL_CANDIDATES = ["gemini-flash-latest", "gemini-2.0-flash", "gemini-1.5-flash"];

function computeFallbackResult(
  jobDescription: string,
  resumeText: string,
  scrapedTitle: string,
  scrapedCompany: string | null,
  targetLocation?: string,
  jobLocation?: string | null,
  candidateName?: string
): AIResult {
  const emailMatch = jobDescription.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const extractedEmail = emailMatch ? emailMatch[0] : null;
  const resolvedName = candidateName || extractCandidateName(resumeText);

  const lowerJob = `${scrapedTitle} ${jobDescription}`.toLowerCase();
  const lowerResume = resumeText.toLowerCase();

  const skillTokens = [
    "react",
    "next.js",
    "nextjs",
    "node.js",
    "nodejs",
    "typescript",
    "javascript",
    "express",
    "prisma",
    "postgresql",
    "postgres",
    "mongodb",
    "mysql",
    "tailwind",
    "redux",
    "rest",
    "api",
    "saas",
    "erp",
    "docker",
    "python",
    "full stack",
    "full-stack",
    "frontend",
    "backend",
    "software engineer",
    "developer",
    "web",
  ];

  const resumeSkills = skillTokens.filter((s) => lowerResume.includes(s));
  const matchedSkills = resumeSkills.filter((s) => lowerJob.includes(s));

  let score = 3 + Math.min(5, matchedSkills.length);

  // Location compatibility adjustment
  const targetLocLower = (targetLocation || "").toLowerCase();
  const jobLocLower = `${jobLocation || ""} ${jobDescription.slice(0, 400)}`.toLowerCase();
  const isRemote = /\b(remote|work from home|wfh|anywhere in bangladesh)\b/.test(jobLocLower);

  if (targetLocLower && (isRemote || jobLocLower.includes(targetLocLower.split(",")[0].trim()))) {
    score = Math.min(10, score + 1);
  }

  score = Math.max(1, Math.min(10, score));

  const coverLetter =
    score >= 6
      ? `Dear Hiring Team,\n\nI am writing to express my strong interest in the ${scrapedTitle || "Software Developer"} position at ${scrapedCompany || "your organization"}. Based on my experience${matchedSkills.length > 0 ? ` with ${matchedSkills.slice(0, 5).join(", ")}` : ""}, I am confident I can contribute effectively to your team.\n\nBest regards,\n${resolvedName}`
      : null;

  const tailoredCV =
    score >= 6
      ? `${resumeText}\n\n[Matched Skills for ${scrapedTitle}: ${matchedSkills.join(", ") || "General Full Stack Development"}]`
      : null;

  return {
    score,
    extractedTitle: scrapedTitle || "Job Opportunity",
    extractedCompany: scrapedCompany || "Unknown Company",
    extractedEmail,
    coverLetter,
    tailoredCV,
  };
}

export async function analyzeJobWithAI(
  jobDescription: string,
  resumeText: string,
  scrapedTitle: string,
  scrapedCompany: string | null,
  targetLocation?: string,
  jobLocation?: string | null,
  candidateName?: string
): Promise<AIResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  const resolvedName = candidateName || extractCandidateName(resumeText);

  if (!apiKey || apiKey === "YOUR_GEMINI_API_KEY_HERE") {
    console.warn("GEMINI_API_KEY is not configured. Using deterministic keyword+location scoring.");
    return computeFallbackResult(
      jobDescription,
      resumeText,
      scrapedTitle,
      scrapedCompany,
      targetLocation,
      jobLocation,
      resolvedName
    );
  }

  const prompt = `
You are an expert AI Job Agent assisting candidate "${resolvedName}".
Analyze the following Job Posting and compare it carefully with the candidate's CV/Resume and target location.

Candidate Name: ${resolvedName}
Target Location Preference: ${targetLocation || "Dhaka, Bangladesh"}
Scraped Job Location: ${jobLocation || "Not specified"}

Candidate Resume:
---
${resumeText}
---

Job Title (scraped): ${scrapedTitle}
Company Name (scraped): ${scrapedCompany || "Unknown"}
Job Description:
---
${jobDescription}
---

Scoring criteria:
1. Technical skills, tools, and project experience match against the candidate's CV.
2. Location compatibility: Jobs in "${targetLocation || "Dhaka, Bangladesh"}", nearby areas, "Anywhere in Bangladesh", Hybrid, or Remote should score higher. Strict onsite roles in an unrelated country or far city should get a lower score.

Your response MUST be valid JSON matching the exact schema below:
{
  "score": number (integer from 0 to 10 combining skill/CV match and location compatibility),
  "extractedTitle": "string" (refined clean job title),
  "extractedCompany": "string" (company name extracted from description if scraped value is unknown/generic, otherwise the scraped value),
  "extractedEmail": "string | null" (any recruiter/application email found in the job description, or null if none),
  "coverLetter": "string | null" (ONLY if score >= 6: Write a concise, compelling, unique cover letter signed as "${resolvedName}" highlighting real matching projects and tech stack from the CV. Keep under 280 words. If score < 6, return null),
  "tailoredCV": "string | null" (ONLY if score >= 6: Return the candidate's complete resume text rephrased slightly to emphasize keywords and matching projects for this job while keeping all facts, dates, names, and titles accurate. If score < 6, return null)
}
`;

  const genAI = new GoogleGenerativeAI(apiKey);
  let lastError: Error | null = null;

  for (const modelName of MODEL_CANDIDATES) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
        },
      });
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      const parsed = JSON.parse(text) as AIResult;

      return {
        score:
          typeof parsed.score === "number" && Number.isFinite(parsed.score)
            ? Math.max(0, Math.min(10, Math.round(parsed.score)))
            : 5,
        extractedTitle: parsed.extractedTitle || scrapedTitle,
        extractedCompany: parsed.extractedCompany || scrapedCompany,
        extractedEmail: parsed.extractedEmail || null,
        coverLetter: parsed.coverLetter || null,
        tailoredCV: parsed.tailoredCV || null,
      };
    } catch (err) {
      lastError = err as Error;
    }
  }

  console.error("All Gemini models failed, using deterministic fallback:", lastError?.message);
  return computeFallbackResult(
    jobDescription,
    resumeText,
    scrapedTitle,
    scrapedCompany,
    targetLocation,
    jobLocation,
    resolvedName
  );
}
