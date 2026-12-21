import { NextResponse } from "next/server";
import { prisma } from "@/utils/db";
import {
  getTargetCompanies,
  addTargetCompany,
  updateTargetCompany,
  deleteTargetCompany,
  matchesCompanyName,
} from "@/utils/companyWatchlist";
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
    const [companies, config, allJobs] = await Promise.all([
      getTargetCompanies(),
      prisma.config.findUnique({ where: { id: "default" } }),
      prisma.job.findMany({ orderBy: { createdAt: "desc" } }),
    ]);

    const jobCountByCompanyId: Record<string, number> = {};
    const matchedJobIds = new Set<string>();
    const companyJobs = allJobs
      .map((job) => {
        const matchedCompany = companies.find(
          (c) => matchesCompanyName(job.company, c) || matchesCompanyName(job.title, c)
        );
        if (matchedCompany) {
          jobCountByCompanyId[matchedCompany.id] =
            (jobCountByCompanyId[matchedCompany.id] || 0) + 1;
          matchedJobIds.add(job.id);
          return { ...job, matchedCompanyId: matchedCompany.id, matchedCompanyName: matchedCompany.name };
        }
        if (job.source === "CompanyRadar") {
          matchedJobIds.add(job.id);
          return { ...job, matchedCompanyId: null, matchedCompanyName: job.company };
        }
        return null;
      })
      .filter(Boolean);

    return NextResponse.json({
      success: true,
      companies,
      jobs: companyJobs,
      jobCountByCompanyId,
      targetLocation: config?.location || "Dhaka, Bangladesh",
    });
  } catch (error) {
    console.error("Companies GET error:", error);
    return NextResponse.json({ error: "Failed to load target companies" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const company = await addTargetCompany({
      name: body.name,
      careerUrl: body.careerUrl,
      category: body.category,
      location: body.location,
      aliases: body.aliases,
      enabled: body.enabled,
    });
    return NextResponse.json({ success: true, company });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || "Failed to add target company" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: "Company ID is required" }, { status: 400 });
    }
    const company = await updateTargetCompany(body.id, {
      name: body.name,
      careerUrl: body.careerUrl,
      category: body.category,
      location: body.location,
      aliases: body.aliases,
      enabled: body.enabled,
    });
    return NextResponse.json({ success: true, company });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || "Failed to update target company" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Company ID is required" }, { status: 400 });
    }

    const removed = await deleteTargetCompany(id);
    if (!removed) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || "Failed to delete company" },
      { status: 500 }
    );
  }
}
