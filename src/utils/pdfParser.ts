import { PDFParse } from "pdf-parse";
import fs from "fs/promises";
import path from "path";

/**
 * Extracts text content from a PDF or TXT CV file using pdf-parse v2.
 */
export async function parsePdf(filePath: string): Promise<string> {
  let parser: PDFParse | null = null;
  try {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".txt") {
      const content = await fs.readFile(filePath, "utf-8");
      return content.trim();
    }

    const dataBuffer = await fs.readFile(filePath);
    parser = new PDFParse({ data: dataBuffer });
    const result = await parser.getText();
    const cleaned = (result.text || "")
      .replace(/\n--\s*\d+\s+of\s+\d+\s*--\n?/g, "\n\n")
      .trim();
    return cleaned;
  } catch (error) {
    console.error("Error parsing CV at:", filePath, error);
    return "";
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
}

/**
 * Extracts the candidate's display name from the top of the resume text.
 */
export function extractCandidateName(resumeText: string): string {
  if (!resumeText) return "Candidate";
  const lines = resumeText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 1 &&
        line.length <= 60 &&
        !/^--\s*\d+\s+of\s+\d+\s*--$/.test(line) &&
        !line.includes("@") &&
        !line.includes("http") &&
        !/^\+?[\d\s\-()]{7,}$/.test(line) &&
        !/^(summary|objective|resume|cv|curriculum vitae|profile|phone|email|address)\b/i.test(line)
    );

  return lines[0] || "Candidate";
}
