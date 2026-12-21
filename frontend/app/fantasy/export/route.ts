// GET /fantasy/export?<the board's settings>: the Season board as a CSV download (outside draft mode; draft mode builds
// its file in the browser). Same rows, order, ranks and tiers as the page, every row (no top-100 cap).
import { ApiError, getFantasyBoard, getFantasySeasons } from "@/lib/api";
import { boardLines, exportCsv, exportFileName } from "@/lib/draft/csv-export";
import { boardGroups, boardQuery, matchesSearch, parseFantasyParams, sortRows } from "@/lib/fantasy";

export async function GET(request: Request): Promise<Response> {
  const params = parseFantasyParams(new URL(request.url).searchParams);
  try {
    const seasons = await getFantasySeasons();
    const season = params.season ?? seasons[0]?.season;
    if (season === undefined) return new Response("No fantasy projections yet", { status: 404 });
    const board = await getFantasyBoard({ season, round: params.round, ...boardQuery(params) });
    const sorted = sortRows(board.players, params.sort);
    const rankOf = new Map(sorted.map((r, i) => [r.player_id, i + 1]));
    const lines = boardLines(boardGroups(sorted, params.sort), rankOf)
      .filter((l) => !params.q || matchesSearch(l.row.name, params.q));
    const name = exportFileName({ season: board.season, round: board.round, yours: false });
    return new Response(exportCsv(lines), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return new Response("No such projection", { status: 404 });
    return new Response("Fantasy projections are unavailable right now", { status: 502 });
  }
}
