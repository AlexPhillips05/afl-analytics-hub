// GET /api/squiggle/tips[?year=&round=]: one round of live tips for Squiggle (squiggle.com.au) in its own field names
// (lib/squiggle.ts). Default: the current round (the earliest with a game still to play). A data endpoint, not a page.
// Public and keyless: the API key stays on the server, and Vercel's CDN caches the answer for 5 minutes, so polling
// never reaches the API server. Errors never echo ApiError messages (they hold the API address).
import { ApiError, getTips } from "@/lib/api";
import { toSquiggleTips } from "@/lib/squiggle";

const CACHED = "public, s-maxage=300, stale-while-revalidate=60";

const errorResponse = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** A whole-number query value, undefined when absent, null when present but not a whole number. */
function wholeNumber(value: string | null): number | undefined | null {
  if (value === null) return undefined;
  return /^\d+$/.test(value) ? Number(value) : null;
}

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const season = wholeNumber(query.get("year"));
  const round = wholeNumber(query.get("round"));
  if (season === null || round === null) return errorResponse(400, "year and round must be whole numbers");
  try {
    const tips = await getTips({ season, round, source: "live" });
    return Response.json(toSquiggleTips(tips), { headers: { "Cache-Control": CACHED } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return errorResponse(404, "No live tips for that round");
    return errorResponse(502, "Tips are unavailable right now");
  }
}
