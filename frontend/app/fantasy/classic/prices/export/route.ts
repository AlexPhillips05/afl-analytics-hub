// GET /fantasy/classic/prices/export?<the page's settings>: every row the page would show, as a CSV download.
import { ApiError, getClassic } from "@/lib/api";
import { classicCsv, classicRows, parseClassicParams } from "@/lib/classic";

export async function GET(request: Request): Promise<Response> {
  const params = parseClassicParams(Object.fromEntries(new URL(request.url).searchParams));
  try {
    const board = await getClassic();
    const when = board.round < 0 ? "preseason" : `after-r${board.round}`;
    return new Response(classicCsv(board, classicRows(board.players, params)), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="behind-the-posts-classic-${board.season}-${when}.csv"`,
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return new Response("No Classic prices yet", { status: 404 });
    }
    return new Response("Classic prices are unavailable right now", { status: 502 });
  }
}
