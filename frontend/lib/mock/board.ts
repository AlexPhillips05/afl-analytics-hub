// The board a mock draft uses: the latest season's, every position, default settings (the browser works out VORP for
// the draft's own league). Server only: the setup page and the draft room both call it.
import { ApiError, type FantasyBoard, getFantasyBoard, getFantasySeasons } from "@/lib/api";

/** Null when no season has a projection yet; throws when the API is down. */
export async function latestBoard(): Promise<FantasyBoard | null> {
  const [latest] = await getFantasySeasons();       // newest first
  if (latest === undefined) return null;
  const board = await getFantasyBoard({ season: latest.season }).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  return board !== null && board.players.length > 0 ? board : null;
}
