import { deltaE } from "@/lib/color";

// Display data for clubs and grounds, keyed by the AFL Tables names the API returns.
// Clubs are shown as a three-letter code on the club colour, the chips with a small guernsey tag (lib/guernsey.ts; six
// carry a simplified emblem). No full club logos (AFL trademarks). Colours chosen by the developer, 2026-12-30.

export type Team = {
  name: string; // full display name, e.g. "Western Bulldogs"
  short: string; // for tight spaces, e.g. "Bulldogs"
  barName?: string; // the name in the tip bars, where `short` would only repeat the code ("Giants")
  code: string; // three letters, e.g. "WBD"
  colour: string; // primary club colour, "#rrggbb"
  clash: string; // the club's second colour, worn when its primary is too close to the other club's (see fieldColours)
  third?: string; // a third colour, where the guernsey tag needs one (lib/guernsey.ts)
};

export const TEAMS: Record<string, Team> = {
  Adelaide: { name: "Adelaide Crows", short: "Adelaide", code: "ADE", colour: "#0F1432", clash: "#FD011D", third: "#FFA903" },
  "Brisbane Lions": { name: "Brisbane Lions", short: "Brisbane", code: "BRI", colour: "#8B0042", clash: "#1E5F9B", third: "#EDC157" },
  Carlton: { name: "Carlton", short: "Carlton", code: "CAR", colour: "#031E2F", clash: "#FFFFFF" },
  Collingwood: { name: "Collingwood", short: "Collingwood", code: "COL", colour: "#000000", clash: "#FFFFFF" },
  Essendon: { name: "Essendon", short: "Essendon", code: "ESS", colour: "#D30000", clash: "#000000" },
  Fremantle: { name: "Fremantle", short: "Fremantle", code: "FRE", colour: "#2A1053", clash: "#FFFFFF" },
  Geelong: { name: "Geelong Cats", short: "Geelong", code: "GEE", colour: "#002244", clash: "#FFFFFF" },
  "Gold Coast": { name: "Gold Coast Suns", short: "Gold Coast", code: "GCS", colour: "#BB0000", clash: "#FFDD5E" },
  GWS: { name: "GWS Giants", short: "GWS", barName: "Giants", code: "GWS", colour: "#FF6C01", clash: "#313B43", third: "#FFFFFF" },
  Hawthorn: { name: "Hawthorn", short: "Hawthorn", code: "HAW", colour: "#512B1B", clash: "#FFC400" },
  Melbourne: { name: "Melbourne", short: "Melbourne", code: "MEL", colour: "#061A33", clash: "#DE0316" },
  "North Melbourne": { name: "North Melbourne", short: "North", code: "NTH", colour: "#003CA0", clash: "#FFFFFF" },
  "Port Adelaide": { name: "Port Adelaide", short: "Port", code: "PTA", colour: "#008AAB", clash: "#000000", third: "#FFFFFF" },
  Richmond: { name: "Richmond", short: "Richmond", code: "RIC", colour: "#FFD202", clash: "#000000" },
  "St Kilda": { name: "St Kilda", short: "St Kilda", code: "STK", colour: "#ED1B2E", clash: "#FFFFFF", third: "#000000" },
  Sydney: { name: "Sydney Swans", short: "Sydney", code: "SYD", colour: "#E1251A", clash: "#FFFFFF" },
  "West Coast": { name: "West Coast Eagles", short: "West Coast", code: "WCE", colour: "#003087", clash: "#F4A901" },
  Footscray: { name: "Western Bulldogs", short: "Bulldogs", code: "WBD", colour: "#0039A6", clash: "#C60C30", third: "#FFFFFF" },
};

const UNKNOWN_COLOUR = "#4B5563";

/** Display data for an AFL Tables team name. An unknown name (e.g. a new club) still renders, with a grey badge. */
export function team(aflTablesName: string): Team {
  return (
    TEAMS[aflTablesName] ?? {
      name: aflTablesName,
      short: aflTablesName,
      code: aflTablesName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase(),
      colour: UNKNOWN_COLOUR,
      clash: "#FFFFFF",
    }
  );
}

/** Primaries closer than this (CIE76 Delta E) read as the same colour side by side: navy v navy, red v red. */
export const CLASH_DELTA_E = 30;

/**
 * The colours two clubs' fields wear in one game. Like the AFL's clash guernseys: when the primaries are too close,
 * the away club wears its second colour. The home club always keeps its primary.
 */
export function fieldColours(home: Team, away: Team): { home: string; away: string } {
  const clashes = deltaE(home.colour, away.colour) < CLASH_DELTA_E;
  return { home: home.colour, away: clashes ? away.clash : away.colour };
}

// AFL Tables ground names -> the names fans know (the AFL's own names, as in data_pipeline/fixture/names.py).
const VENUES: Record<string, string> = {
  "Adelaide Oval": "Adelaide Oval",
  "Barossa Park": "Barossa Park",
  "Bellerive Oval": "Ninja Stadium",
  Carrara: "People First Stadium",
  "Cazaly's Stadium": "Cazalys Stadium",
  Docklands: "Marvel Stadium",
  "Eureka Stadium": "Mars Stadium",
  Gabba: "Gabba",
  "Hands Oval": "Hands Oval",
  "Kardinia Park": "GMHBA Stadium",
  "M.C.G.": "MCG",
  "Manuka Oval": "Manuka Oval",
  "Marrara Oval": "TIO Stadium",
  "Norwood Oval": "Norwood Oval",
  "Perth Stadium": "Optus Stadium",
  "S.C.G.": "SCG",
  "Stadium Australia": "Stadium Australia",
  "Summit Sports Park": "Adelaide Hills",
  "Sydney Showground": "ENGIE Stadium",
  "Traeger Park": "TIO Traeger Park",
  "York Park": "UTAS Stadium",
};

/** Fan-facing ground name; unknown names pass through; null (to be confirmed) stays null. */
export function venueName(aflTablesName: string | null): string | null {
  return aflTablesName === null ? null : (VENUES[aflTablesName] ?? aflTablesName);
}
