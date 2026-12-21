import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import { parsePdf } from "@/utils/pdfParser";
import fs from "fs/promises";
import path from "path";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

export async function POST(req: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Ensure uploads directory exists
    const uploadDir = path.join(process.cwd(), "public", "uploads");
    await fs.mkdir(uploadDir, { recursive: true });

    // Clean up previous CV file if it exists
    const existingConfig = await prisma.config.findUnique({
      where: { id: "default" },
    });

    if (existingConfig?.uploadedCvPath) {
      const oldFilePath = path.join(process.cwd(), "public", existingConfig.uploadedCvPath);
      try {
        await fs.unlink(oldFilePath);
      } catch (err) {
        console.warn("Failed to delete old CV file:", err);
      }
    }

    // Generate unique name
    const extension = (path.extname(file.name) || ".pdf").toLowerCase();
    const uniqueName = `cv_${Date.now()}${extension}`;
    const filePath = path.join(uploadDir, uniqueName);

    // Save to disk
    await fs.writeFile(filePath, buffer);

    // Extract text from PDF or TXT immediately and sync to public/resume.txt
    let extractedText = "";
    if (extension === ".pdf" || extension === ".txt") {
      extractedText = await parsePdf(filePath);
      if (extractedText.trim()) {
        const resumePath = path.join(process.cwd(), "public", "resume.txt");
        await fs.mkdir(path.dirname(resumePath), { recursive: true });
        await fs.writeFile(resumePath, extractedText, "utf-8");
      }
    }

    // Update database config
    await prisma.config.upsert({
      where: { id: "default" },
      update: {
        uploadedCvPath: `/uploads/${uniqueName}`,
        uploadedCvName: file.name,
      },
      create: {
        id: "default",
        keywords: "Next.js, React, Node.js, TypeScript, Full Stack Developer",
        fbGroups: "",
        location: "Dhaka, Bangladesh",
        uploadedCvPath: `/uploads/${uniqueName}`,
        uploadedCvName: file.name,
      },
    });

    return NextResponse.json({
      success: true,
      name: file.name,
      path: `/uploads/${uniqueName}`,
      extractedText,
    });
  } catch (error) {
    console.error("[Upload API Error]:", error);
    return NextResponse.json(
      { error: "Internal server error during upload." },
      { status: 500 }
    );
  }
}
