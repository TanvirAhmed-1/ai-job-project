export function normalizeUrl(url: string): string {
  const raw = (url || "").trim();
  if (!raw) return "";

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    let pathname = parsed.pathname.replace(/\/+$/, "");

    // Normalize LinkedIn job URLs across regional subdomains & slugs
    if (host.endsWith("linkedin.com") && pathname.includes("/jobs/view/")) {
      const idMatch =
        pathname.match(/\/jobs\/view\/(\d+)/) ||
        pathname.match(/-(\d{7,})$/);
      if (idMatch?.[1]) {
        return `https://www.linkedin.com/jobs/view/${idMatch[1]}`;
      }
    }

    return `${parsed.protocol}//${host}${pathname}`;
  } catch {
    return raw.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();
  }
}

export function normalizeText(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractCoreDescription(desc: string): string {
  if (!desc) return "";
  const lines = desc
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !/^(source group|target location context|job title|company|location|posted date|category|job type|workplace|experience|salary|deadline|contact email):/i.test(
          line
        )
    );
  return normalizeText(lines.join(" ")).slice(0, 160);
}

export function getJobFingerprints(job: {
  url?: string | null;
  title?: string | null;
  company?: string | null;
  description?: string | null;
}): string[] {
  const fingerprints: string[] = [];

  const normUrl = normalizeUrl(job.url || "");
  if (normUrl) {
    fingerprints.push(`url:${normUrl}`);
  }

  const normTitle = normalizeText(job.title);
  const normCompany = normalizeText(job.company);
  if (normTitle.length >= 12) {
    fingerprints.push(`tc:${normTitle}::${normCompany}`);
  }

  const coreDesc = extractCoreDescription(job.description || "");
  if (coreDesc.length >= 40) {
    fingerprints.push(`desc:${coreDesc}`);
  }

  return fingerprints;
}

const STATUS_PRIORITY: Record<string, number> = {
  APPLIED: 4,
  REVIEW: 3,
  PENDING: 2,
  REJECTED: 1,
};

export function findDuplicateJobIds<
  T extends {
    id: string;
    url: string;
    title: string;
    company: string | null;
    description: string;
    score: number;
    status: string;
    createdAt: Date;
  }
>(jobs: T[]): { duplicateIds: string[]; keptIds: string[] } {
  const ranked = [...jobs].sort((a, b) => {
    const statusDiff = (STATUS_PRIORITY[b.status] || 0) - (STATUS_PRIORITY[a.status] || 0);
    if (statusDiff !== 0) return statusDiff;

    if (b.score !== a.score) return b.score - a.score;

    const aIsUserUrl = a.url.includes("/user/") ? 1 : 0;
    const bIsUserUrl = b.url.includes("/user/") ? 1 : 0;
    if (aIsUserUrl !== bIsUserUrl) return aIsUserUrl - bIsUserUrl;

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const seenFingerprints = new Set<string>();
  const duplicateIds: string[] = [];
  const keptIds: string[] = [];

  for (const job of ranked) {
    const fps = getJobFingerprints(job);
    const isDuplicate = fps.some((fp) => seenFingerprints.has(fp));

    if (isDuplicate) {
      duplicateIds.push(job.id);
    } else {
      keptIds.push(job.id);
      for (const fp of fps) {
        seenFingerprints.add(fp);
      }
    }
  }

  return { duplicateIds, keptIds };
}

export function filterNewUniqueJobs<
  T extends {
    url: string;
    title: string;
    company: string | null;
    description: string;
  }
>(
  scraped: T[],
  existing: {
    url: string;
    title: string;
    company: string | null;
    description: string;
  }[]
): { uniqueJobs: T[]; duplicateCount: number } {
  const seenFingerprints = new Set<string>();

  for (const job of existing) {
    for (const fp of getJobFingerprints(job)) {
      seenFingerprints.add(fp);
    }
  }

  const uniqueJobs: T[] = [];
  let duplicateCount = 0;

  for (const job of scraped) {
    const normalizedUrl = normalizeUrl(job.url);
    if (!normalizedUrl) {
      duplicateCount++;
      continue;
    }

    const candidate = { ...job, url: normalizedUrl };
    const fps = getJobFingerprints(candidate);
    const isDuplicate = fps.some((fp) => seenFingerprints.has(fp));

    if (isDuplicate) {
      duplicateCount++;
    } else {
      uniqueJobs.push(candidate);
      for (const fp of fps) {
        seenFingerprints.add(fp);
      }
    }
  }

  return { uniqueJobs, duplicateCount };
}
