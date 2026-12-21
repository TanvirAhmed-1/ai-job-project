import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import { cookies } from "next/headers";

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
    const { platform } = await request.json(); // "linkedin" or "facebook"

    const config = await prisma.config.findUnique({
      where: { id: "default" },
    });

    if (!config) {
      return NextResponse.json({ error: "No configuration found" }, { status: 404 });
    }

    if (platform === "linkedin") {
      const cookie = config.linkedinCookie;
      if (!cookie) {
        return NextResponse.json({ valid: false, message: "LinkedIn cookie is empty" });
      }

      try {
        const testRes = await fetch("https://www.linkedin.com/feed/", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Cookie": cookie.includes("=") ? cookie.trim() : `li_at=${cookie.trim()}`,
          },
          redirect: "manual",
        });

        const status = testRes.status;
        const locationHeader = testRes.headers.get("location") || "";

        // If redirected to login page, it's expired
        if (status === 302 && (locationHeader.includes("linkedin.com/login") || locationHeader.includes("/checkpoint/"))) {
          return NextResponse.json({ valid: false, message: "LinkedIn session has expired or is invalid." });
        }

        return NextResponse.json({ valid: true, message: "LinkedIn connection active! Session is valid." });
      } catch (err) {
        return NextResponse.json({ valid: false, message: `Validation check failed: ${(err as Error).message}` });
      }
    }

    if (platform === "facebook") {
      const cookie = config.facebookCookie;
      if (!cookie) {
        return NextResponse.json({ valid: false, message: "Facebook cookie is empty" });
      }

      try {
        const testRes = await fetch("https://www.facebook.com/", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Cookie": cookie.trim(),
          },
          redirect: "manual",
        });

        const status = testRes.status;
        const locationHeader = testRes.headers.get("location") || "";

        if (status === 302 && (locationHeader.includes("facebook.com/login") || locationHeader.includes("checkpoint"))) {
          return NextResponse.json({ valid: false, message: "Facebook session has expired or is invalid." });
        }

        return NextResponse.json({ valid: true, message: "Facebook connection active! Session is valid." });
      } catch (err) {
        return NextResponse.json({ valid: false, message: `Validation check failed: ${(err as Error).message}` });
      }
    }

    return NextResponse.json({ error: "Invalid platform specified" }, { status: 400 });
  } catch (error) {
    console.error("Check cookie error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
