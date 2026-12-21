import fs from "fs/promises";
import path from "path";
import { isSafePublicUrl } from "./agentSettings";

export interface TargetCompany {
  id: string;
  name: string;
  aliases: string[];
  careerUrl: string;
  category: string;
  location: string;
  enabled: boolean;
  lastScannedAt?: string | null;
}

const COMPANIES_FILE = path.join(process.cwd(), "data", "target-companies.json");

export const DEFAULT_TARGET_COMPANIES: TargetCompany[] = [
  {
    id: "bs23",
    name: "Brain Station 23",
    aliases: ["brain station", "bs23"],
    careerUrl: "https://brainstation-23.easy.jobs/",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "cefalo",
    name: "Cefalo Bangladesh",
    aliases: ["cefalo"],
    careerUrl: "https://career.cefalo.com/",
    category: "Global R&D",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "welldev",
    name: "WellDev Bangladesh",
    aliases: ["welldev"],
    careerUrl: "https://www.welldev.io/careers",
    category: "Global R&D",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "vivasoft",
    name: "Vivasoft",
    aliases: ["vivasoft"],
    careerUrl: "https://vivasoftltd.com/career/",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "bjit",
    name: "BJIT Group",
    aliases: ["bjit"],
    careerUrl: "https://bjitgroup.com/career",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "bkash",
    name: "bKash",
    aliases: ["bkash"],
    careerUrl: "https://www.bkash.com/en/about/career",
    category: "FinTech",
    location: "Dhaka, Bangladesh",
    enabled: true,
    lastScannedAt: null,
  },
  {
    id: "enosis",
    name: "Enosis Solutions",
    aliases: ["enosis"],
    careerUrl: "https://enosisbd.com/career",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "therap",
    name: "Therap (BD) Ltd.",
    aliases: ["therap"],
    careerUrl: "https://www.therapbd.com/career",
    category: "Product / SaaS",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "optimizely",
    name: "Optimizely Bangladesh",
    aliases: ["optimizely"],
    careerUrl: "https://www.optimizely.com/company/careers/",
    category: "Global R&D",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "selise",
    name: "SELISE Group",
    aliases: ["selise"],
    careerUrl: "https://selisegroup.com/career/",
    category: "Global R&D",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "pathao",
    name: "Pathao",
    aliases: ["pathao"],
    careerUrl: "https://pathao.com/careers/",
    category: "Product / SaaS",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "shopup",
    name: "ShopUp",
    aliases: ["shopup"],
    careerUrl: "https://shopup.org/careers",
    category: "Product / SaaS",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "chaldal",
    name: "Chaldal Engineering",
    aliases: ["chaldal"],
    careerUrl: "https://chaldal.com/",
    category: "Product / SaaS",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "shikho",
    name: "Shikho",
    aliases: ["shikho"],
    careerUrl: "https://shikho.com/",
    category: "EdTech",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "dsi",
    name: "Dynamic Solution Innovators (DSi)",
    aliases: ["dynamic solution innovators", "dsi"],
    careerUrl: "https://www.dsinnovators.com/",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "kaz",
    name: "Kaz Software",
    aliases: ["kaz software"],
    careerUrl: "https://kaz.com.bd/",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "tigerit",
    name: "TigerIT Bangladesh",
    aliases: ["tigerit", "tiger it"],
    careerUrl: "https://www.tigerit.com/career",
    category: "Software House",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
  {
    id: "srbd",
    name: "Samsung R&D Institute Bangladesh",
    aliases: ["samsung r&d", "srbd"],
    careerUrl: "https://research.samsung.com/srbd",
    category: "Global R&D",
    location: "Dhaka, Bangladesh",
    enabled: false,
    lastScannedAt: null,
  },
];

function sanitizeCareerUrl(raw?: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isSafePublicUrl(withProto) ? withProto : "";
}

function normalizeAliases(raw: unknown, name: string): string[] {
  const list: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const val = String(item || "").trim().toLowerCase();
      if (val && !list.includes(val)) list.push(val);
    }
  } else if (typeof raw === "string") {
    for (const item of raw.split(",")) {
      const val = item.trim().toLowerCase();
      if (val && !list.includes(val)) list.push(val);
    }
  }
  const baseName = name.trim().toLowerCase();
  if (baseName && !list.includes(baseName)) {
    list.unshift(baseName);
  }
  return list;
}

export function matchesCompanyName(
  foundCompany: string | null | undefined,
  target: TargetCompany
): boolean {
  const haystack = (foundCompany || "").toLowerCase().trim();
  if (!haystack) return false;

  const candidates = [target.name.toLowerCase(), ...(target.aliases || []).map((a) => a.toLowerCase())];
  return candidates.some((token) => {
    const clean = token.trim();
    if (!clean) return false;
    if (clean.length <= 3) {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(haystack);
    }
    return haystack.includes(clean);
  });
}

export async function getTargetCompanies(): Promise<TargetCompany[]> {
  try {
    const raw = await fs.readFile(COMPANIES_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Seed defaults on first access
  }

  await saveTargetCompanies(DEFAULT_TARGET_COMPANIES);
  return DEFAULT_TARGET_COMPANIES.map((c) => ({ ...c, aliases: [...c.aliases] }));
}

export async function saveTargetCompanies(companies: TargetCompany[]): Promise<TargetCompany[]> {
  await fs.mkdir(path.dirname(COMPANIES_FILE), { recursive: true });
  await fs.writeFile(COMPANIES_FILE, JSON.stringify(companies, null, 2), "utf-8");
  return companies;
}

export async function addTargetCompany(input: {
  name: string;
  careerUrl?: string;
  category?: string;
  location?: string;
  aliases?: string[] | string;
  enabled?: boolean;
}): Promise<TargetCompany> {
  const name = (input.name || "").trim().slice(0, 80);
  if (!name) {
    throw new Error("Company name is required.");
  }

  const companies = await getTargetCompanies();
  const duplicate = companies.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (duplicate) {
    throw new Error(`"${name}" is already in your target list.`);
  }

  const newCompany: TargetCompany = {
    id: `co_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    aliases: normalizeAliases(input.aliases, name),
    careerUrl: sanitizeCareerUrl(input.careerUrl),
    category: (input.category || "Custom").trim().slice(0, 40) || "Custom",
    location: (input.location || "Dhaka, Bangladesh").trim().slice(0, 80) || "Dhaka, Bangladesh",
    enabled: input.enabled !== false,
    lastScannedAt: null,
  };

  companies.unshift(newCompany);
  await saveTargetCompanies(companies);
  return newCompany;
}

export async function updateTargetCompany(
  id: string,
  patch: Partial<{
    name: string;
    careerUrl: string;
    category: string;
    location: string;
    aliases: string[] | string;
    enabled: boolean;
  }>
): Promise<TargetCompany> {
  const companies = await getTargetCompanies();
  const idx = companies.findIndex((c) => c.id === id);
  if (idx === -1) {
    throw new Error("Target company not found.");
  }

  const current = companies[idx];
  const updatedName =
    patch.name !== undefined ? patch.name.trim().slice(0, 80) || current.name : current.name;

  const updated: TargetCompany = {
    ...current,
    name: updatedName,
    careerUrl: patch.careerUrl !== undefined ? sanitizeCareerUrl(patch.careerUrl) : current.careerUrl,
    category:
      patch.category !== undefined ? patch.category.trim().slice(0, 40) || "Custom" : current.category,
    location:
      patch.location !== undefined
        ? patch.location.trim().slice(0, 80) || "Dhaka, Bangladesh"
        : current.location,
    aliases: patch.aliases !== undefined ? normalizeAliases(patch.aliases, updatedName) : current.aliases,
    enabled: patch.enabled !== undefined ? !!patch.enabled : current.enabled,
  };

  companies[idx] = updated;
  await saveTargetCompanies(companies);
  return updated;
}

export async function deleteTargetCompany(id: string): Promise<boolean> {
  const companies = await getTargetCompanies();
  const next = companies.filter((c) => c.id !== id);
  if (next.length === companies.length) return false;
  await saveTargetCompanies(next);
  return true;
}

export async function markCompaniesScanned(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const companies = await getTargetCompanies();
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  let changed = false;

  for (const company of companies) {
    if (idSet.has(company.id)) {
      company.lastScannedAt = now;
      changed = true;
    }
  }

  if (changed) {
    await saveTargetCompanies(companies);
  }
}
