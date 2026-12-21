import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import { findDuplicateJobIds } from "@/utils/deduplicate";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

async function checkAuth() {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  return session && session.value === "authorized";
}

export async function POST() {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const jobs = await prisma.job.findMany({
      select: {
        id: true,
        url: true,
        title: true,
        company: true,
        description: true,
        score: true,
        status: true,
        createdAt: true,
      },
    });

    const { duplicateIds } = findDuplicateJobIds(jobs);

    if (duplicateIds.length > 0) {
      await prisma.job.deleteMany({
        where: {
          id: { in: duplicateIds },
        },
      });
    }

    return NextResponse.json({
      success: true,
      removedCount: duplicateIds.length,
      remainingCount: jobs.length - duplicateIds.length,
    });
  } catch (error) {
    console.error("Error deduplicating jobs:", error);
    return NextResponse.json({ error: "Failed to remove duplicate jobs" }, { status: 500 });
  }
}
