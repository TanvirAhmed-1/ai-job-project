interface TelegramJobItem {
  source: string;
  title: string;
  company: string | null;
  score: number;
  url: string;
}

function escapeHtml(text: string): string {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendTelegramJobAlerts(
  botToken: string,
  chatId: string,
  header: string,
  matchedJobs: TelegramJobItem[],
  logFn?: (msg: string) => void
): Promise<boolean> {
  const log = (msg: string) => {
    if (logFn) logFn(msg);
    else console.log(msg);
  };

  const token = (botToken || "").trim();
  const chat = (chatId || "").trim();

  if (!token || !chat || matchedJobs.length === 0) {
    return false;
  }

  const topJobs = matchedJobs.slice(0, 10);
  const lines = topJobs.map(
    (job, idx) =>
      `${idx + 1}. <b>${escapeHtml(job.title)}</b>\n` +
      `   Company: ${escapeHtml(job.company || "Employer")} | Source: ${escapeHtml(job.source)} | Match: <b>${job.score}/10</b>\n` +
      `   <a href="${escapeHtml(job.url)}">Open Job Post</a>`
  );

  const extra =
    matchedJobs.length > topJobs.length
      ? `\n\n+ ${matchedJobs.length - topJobs.length} more matching job(s) in your dashboard.`
      : "";

  const message = `<b>${escapeHtml(header)}</b>\n\n${lines.join("\n\n")}${extra}`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chat,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      log(`WARNING: Telegram alert failed (HTTP ${res.status}): ${errText.slice(0, 160)}`);
      return false;
    }

    log(`SUCCESS: Sent Telegram alert with ${topJobs.length} job post link(s).`);
    return true;
  } catch (err) {
    log(`WARNING: Telegram alert error: ${(err as Error).message}`);
    return false;
  }
}
