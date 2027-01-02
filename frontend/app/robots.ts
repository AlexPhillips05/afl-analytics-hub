import type { MetadataRoute } from "next";

/**
 * Crawlers may read each page, but not its variants: every season, round, sort and vote box is its own URL (`?...`),
 * thousands of them, each building a page of up to 3 MB on Vercel's free plan. Link previews (LinkedIn and the like)
 * may open any link someone shares.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: ["LinkedInBot", "facebookexternalhit", "Twitterbot", "Slackbot", "Discordbot", "WhatsApp"], allow: "/" },
      { userAgent: "*", allow: "/", disallow: ["/*?", "/fantasy/export", "/fantasy/classic/prices/export", "/style-guide"] },
    ],
  };
}
