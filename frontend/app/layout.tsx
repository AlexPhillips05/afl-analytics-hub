import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { Archivo } from "next/font/google";

import { SiteChrome } from "@/components/site-chrome";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { VIEW_SCRIPT } from "@/lib/classic-squad/view-choice";
import { GUERNSEY_CSS } from "@/lib/guernsey";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";

import "./globals.css";

// Variable Archivo with its width axis: wdth 62 is the condensed voice for codes and numerals, 100 for reading.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: { default: `${SITE_NAME} · AFL Analysis`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: THEME_SCRIPT may add .light / .dark to <html> before React hydrates.
    <html lang="en-AU" className={`${archivo.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${THEME_SCRIPT};${VIEW_SCRIPT}` }} />
        <style dangerouslySetInnerHTML={{ __html: GUERNSEY_CSS }} />
      </head>
      <body className="flex min-h-full flex-col">
        <SiteChrome header={<SiteHeader />} footer={<SiteFooter />}>{children}</SiteChrome>
        {/* Vercel Web Analytics and Speed Insights: cookieless; send nothing outside a Vercel deployment. */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
