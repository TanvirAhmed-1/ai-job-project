import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { cookies } from "next/headers";
import { prisma } from "@/utils/db";
import path from "path";

export const dynamic = "force-dynamic";

async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

export async function POST(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { email, subject, body, attachUploadedCv, attachTailoredCv, tailoredCvText } = await request.json();

    if (!email || !subject || !body) {
      return NextResponse.json({ error: "Email, subject, and body are required" }, { status: 400 });
    }

    // Build attachments array
    const attachments = [];

    if (attachUploadedCv) {
      const config = await prisma.config.findUnique({
        where: { id: "default" },
      });
      if (config?.uploadedCvPath) {
        const filePath = path.join(process.cwd(), "public", config.uploadedCvPath);
        attachments.push({
          filename: config.uploadedCvName || "resume.pdf",
          path: filePath,
        });
      }
    }

    if (attachTailoredCv && tailoredCvText) {
      attachments.push({
        filename: "Tailored_Resume.txt",
        content: tailoredCvText,
      });
    }

    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = process.env.SMTP_PORT;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    if (!smtpHost || !smtpUser || !smtpPass) {
      console.warn("SMTP settings are not configured. Logging email instead:");
      console.log(`----------------------------------------`);
      console.log(`TO: ${email}`);
      console.log(`SUBJECT: ${subject}`);
      console.log(`BODY:\n${body}`);
      console.log(`ATTACHMENTS:`, attachments.map((a) => a.filename));
      console.log(`----------------------------------------`);
      
      return NextResponse.json({
        success: true,
        message: `Email simulated successfully. SMTP not configured. Attachments: ${attachments.map(a => a.filename).join(", ") || "None"}.`,
      });
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(smtpPort) || 587,
      secure: Number(smtpPort) === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: `"AI Job Agent" <${smtpUser}>`,
      to: email,
      subject: subject,
      text: body,
      attachments: attachments,
    });

    return NextResponse.json({
      success: true,
      message: "Email sent successfully with requested attachments",
    });
  } catch (error) {
    console.error("Error sending email:", error);
    return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
  }
}
