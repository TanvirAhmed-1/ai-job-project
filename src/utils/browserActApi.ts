import { ScrapedJob } from "./linkedinScraper";

/**
 * Scrapes job listings using the BrowserAct API workflow.
 * Throws an error if API key is missing, rate-limited (429), out of credits (402), or fails.
 */
export async function scrapeWithBrowserAct(keywords: string[], location?: string): Promise<ScrapedJob[]> {
  const apiKey = process.env.BROWSERACT_API_KEY;
  if (!apiKey || apiKey === "YOUR_BROWSERACT_API_KEY_HERE" || apiKey.trim() === "") {
    throw new Error("BrowserAct API Key is not configured.");
  }

  console.log(`[BrowserAct] Triggering cloud scraping workflow. Keywords: [${keywords.join(", ")}], Location: ${location || "Remote"}`);

  try {
    const response = await fetch("https://api.browseract.com/v1/workflows/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        input: {
          keywords,
          location: location || "Remote",
        }
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("BrowserAct Free Limit Exceeded (Rate limit 429)");
      }
      if (response.status === 402) {
        throw new Error("BrowserAct Credit Limit Exceeded (Payment required 402)");
      }
      throw new Error(`BrowserAct API responded with status ${response.status}`);
    }

    const data = await response.json();
    
    // Validate response structure
    if (data && Array.isArray(data.jobs)) {
      console.log(`[BrowserAct] Successfully retrieved ${data.jobs.length} jobs.`);
      return data.jobs as ScrapedJob[];
    }
    
    return [];
  } catch (error) {
    console.error("[BrowserAct] Error during workflow execution:", (error as Error).message);
    throw error;
  }
}
