import fs from "fs/promises";
import path from "path";

export interface SourceToggles {
  linkedin: boolean;
  facebook: boolean;
  bdjobs: boolean;
  bdjobslive: boolean;
}

export interface CustomJobSource {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
}

export interface AgentSettings {
  sources: SourceToggles;
  customSources: CustomJobSource[];
  notifyEmail: string;
  minAlertScore: number;
  telegramBotToken: string;
  telegramChatId: string;
}

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  sources: {
    linkedin: true,
    facebook: true,
    bdjobs: true,
    bdjobslive: true,
  },
  customSources: [],
  notifyEmail: "",
  minAlertScore: 6,
  telegramBotToken: "",
  telegramChatId: "",
};

const SETTINGS_FILE = path.join(process.cwd(), "data", "agent-settings.json");

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }

    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 10 ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function sanitizeCustomSources(input: unknown): CustomJobSource[] {
  if (!Array.isArray(input)) return [];

  const seenUrls = new Set<string>();
  const result: CustomJobSource[] = [];

  for (let i = 0; i < input.length; i++) {
    const raw = input[i] as Partial<CustomJobSource> | null;
    if (!raw || typeof raw !== "object") continue;

    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 50) : "";
    let url = typeof raw.url === "string" ? raw.url.trim() : "";

    if (!name || !url) continue;
    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }

    if (!isSafePublicUrl(url)) continue;

    const dedupeKey = url.split("#")[0].replace(/\/+$/, "").toLowerCase();
    if (seenUrls.has(dedupeKey)) continue;
    seenUrls.add(dedupeKey);

    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `custom_${Date.now()}_${i}`;

    result.push({
      id,
      name,
      url,
      enabled: raw.enabled !== false,
    });
  }

  return result;
}

export async function getAgentSettings(): Promise<AgentSettings> {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<AgentSettings>;
    return {
      sources: {
        linkedin: parsed.sources?.linkedin ?? DEFAULT_AGENT_SETTINGS.sources.linkedin,
        facebook: parsed.sources?.facebook ?? DEFAULT_AGENT_SETTINGS.sources.facebook,
        bdjobs: parsed.sources?.bdjobs ?? DEFAULT_AGENT_SETTINGS.sources.bdjobs,
        bdjobslive: parsed.sources?.bdjobslive ?? DEFAULT_AGENT_SETTINGS.sources.bdjobslive,
      },
      customSources: sanitizeCustomSources(parsed.customSources),
      notifyEmail: typeof parsed.notifyEmail === "string" ? parsed.notifyEmail.trim() : "",
      minAlertScore:
        typeof parsed.minAlertScore === "number" && Number.isFinite(parsed.minAlertScore)
          ? Math.min(10, Math.max(1, Math.round(parsed.minAlertScore)))
          : DEFAULT_AGENT_SETTINGS.minAlertScore,
      telegramBotToken:
        typeof parsed.telegramBotToken === "string" ? parsed.telegramBotToken.trim() : "",
      telegramChatId:
        typeof parsed.telegramChatId === "string" ? parsed.telegramChatId.trim() : "",
    };
  } catch {
    return {
      sources: { ...DEFAULT_AGENT_SETTINGS.sources },
      customSources: [],
      notifyEmail: DEFAULT_AGENT_SETTINGS.notifyEmail,
      minAlertScore: DEFAULT_AGENT_SETTINGS.minAlertScore,
      telegramBotToken: "",
      telegramChatId: "",
    };
  }
}

export async function saveAgentSettings(
  update: Partial<{
    sources: Partial<SourceToggles>;
    customSources: unknown;
    notifyEmail: string;
    minAlertScore: number;
    telegramBotToken: string;
    telegramChatId: string;
  }>
): Promise<AgentSettings> {
  const current = await getAgentSettings();
  const next: AgentSettings = {
    sources: {
      linkedin: update.sources?.linkedin ?? current.sources.linkedin,
      facebook: update.sources?.facebook ?? current.sources.facebook,
      bdjobs: update.sources?.bdjobs ?? current.sources.bdjobs,
      bdjobslive: update.sources?.bdjobslive ?? current.sources.bdjobslive,
    },
    customSources:
      update.customSources !== undefined
        ? sanitizeCustomSources(update.customSources)
        : current.customSources,
    notifyEmail:
      typeof update.notifyEmail === "string" ? update.notifyEmail.trim() : current.notifyEmail,
    minAlertScore:
      typeof update.minAlertScore === "number" && Number.isFinite(update.minAlertScore)
        ? Math.min(10, Math.max(1, Math.round(update.minAlertScore)))
        : current.minAlertScore,
    telegramBotToken:
      typeof update.telegramBotToken === "string"
        ? update.telegramBotToken.trim()
        : current.telegramBotToken,
    telegramChatId:
      typeof update.telegramChatId === "string"
        ? update.telegramChatId.trim()
        : current.telegramChatId,
  };

  await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}
