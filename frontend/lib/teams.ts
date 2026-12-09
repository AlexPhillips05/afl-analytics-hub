// Display data for clubs and grounds, keyed by the AFL Tables names the API returns.
// No club logos (AFL trademarks): clubs are shown as a three-letter code on the club colour.

export type Team = {
  name: string; // full display name, e.g. "Western Bulldogs"
  short: string; // for tight spaces, e.g. "Bulldogs"
  code: string; // three letters, e.g. "WBD"
  colour: string; // primary club colour, "#rrggbb"
};

export const TEAMS: Record<string, Team> = {
  Adelaide: { name: "Adelaide Crows", short: "Adelaide", code: "ADE", colour: "#002B5C" },
  "Brisbane Lions": { name: "Brisbane Lions", short: "Brisbane", code: "BRI", colour: "#7C003E" },
  Carlton: { name: "Carlton", short: "Carlton", code: "CAR", colour: "#0E1E2D" },
  Collingwood: { name: "Collingwood", short: "Collingwood", code: "COL", colour: "#000000" },
  Essendon: { name: "Essendon", short: "Essendon", code: "ESS", colour: "#CC2031" },
  Fremantle: { name: "Fremantle", short: "Fremantle", code: "FRE", colour: "#2A0D54" },
  Geelong: { name: "Geelong Cats", short: "Geelong", code: "GEE", colour: "#1C3C63" },
  "Gold Coast": { name: "Gold Coast Suns", short: "Gold Coast", code: "GCS", colour: "#D41A10" },
  GWS: { name: "GWS Giants", short: "GWS", code: "GWS", colour: "#F47A1A" },
  Hawthorn: { name: "Hawthorn", short: "Hawthorn", code: "HAW", colour: "#4D2004" },
  Melbourne: { name: "Melbourne", short: "Melbourne", code: "MEL", colour: "#0F1131" },
  "North Melbourne": { name: "North Melbourne", short: "North", code: "NTH", colour: "#013B9F" },
  "Port Adelaide": { name: "Port Adelaide", short: "Port", code: "PTA", colour: "#00778F" },
  Richmond: { name: "Richmond", short: "Richmond", code: "RIC", colour: "#FFD200" },
  "St Kilda": { name: "St Kilda", short: "St Kilda", code: "STK", colour: "#C8102E" },
  Sydney: { name: "Sydney Swans", short: "Sydney", code: "SYD", colour: "#D3231A" },
  "West Coast": { name: "West Coast Eagles", short: "West Coast", code: "WCE", colour: "#003087" },
  Footscray: { name: "Western Bulldogs", short: "Bulldogs", code: "WBD", colour: "#014896" },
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
    }
  );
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
