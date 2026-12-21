import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

// Helper to verify session in API routes
async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-password",
    },
  });
}

export async function POST(request: Request) {
  // CORS preflight and setup
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-admin-password",
  };

  if (!(await checkAuth())) {
    // If not authenticated via standard cookies, check for custom admin header for extension simplicity
    const authHeader = request.headers.get("x-admin-password");
    if (authHeader !== process.env.ADMIN_PASSWORD) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
    }
  }

  try {
    const { linkedinCookie, facebookCookie } = await request.json();

    const updateData: any = {};
    if (linkedinCookie !== undefined) updateData.linkedinCookie = linkedinCookie;
    if (facebookCookie !== undefined) updateData.facebookCookie = facebookCookie;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "No cookie data provided" }, { status: 400, headers: corsHeaders });
    }

    const config = await prisma.config.upsert({
      where: { id: "default" },
      update: updateData,
      create: {
        id: "default",
        keywords: "Next.js, React, Node.js, TypeScript, Full Stack Developer",
        fbGroups: "",
        ...updateData,
      },
    });

    return NextResponse.json({
      success: true,
      config: {
        id: config.id,
        linkedinCookie: !!config.linkedinCookie,
        facebookCookie: !!config.facebookCookie,
      },
    }, { headers: corsHeaders });
  } catch (error) {
    console.error("Sync cookies error:", error);
    return NextResponse.json({ error: "Failed to sync cookies" }, { status: 500, headers: corsHeaders });
  }
}
