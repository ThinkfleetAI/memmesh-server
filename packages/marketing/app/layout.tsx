import type { Metadata } from "next";
import { Geist, Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { SITE } from "@/lib/content";
import { JsonLd } from "./components/JsonLd";
import "./globals.css";

const GA_MEASUREMENT_ID = "G-FMH0RV9VVD";

// Editorial type system:
//  - Geist          → display / headings (clean, modern, professional)
//  - Inter          → body
//  - JetBrains Mono → code, eyebrows, labels
const display = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${SITE.name} — ${SITE.tagline}`,
    template: `%s — ${SITE.name}`,
  },
  description: SITE.oneLiner,
  metadataBase: new URL("https://memmesh.ai"),
  applicationName: SITE.name,
  keywords: [
    "AI expert brain",
    "give AI a brain",
    "domain expert AI",
    "install expertise into AI",
    "AI brain marketplace",
    "AI agent memory",
    "LLM memory layer",
    "memory for AI agents",
    "Mem0 alternative",
    "Zep alternative",
    "predictive memory",
    "MCP memory server",
    "agent memory engine",
    "vector memory alternative",
  ],
  authors: [{ name: "ThinkFleet", url: "https://thinkfleet.ai" }],
  creator: "ThinkFleet",
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.oneLiner,
    siteName: SITE.name,
    url: "https://memmesh.ai",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.oneLiner,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${mono.variable}`}
    >
      <head>
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_MEASUREMENT_ID}');
          `}
        </Script>
      </head>
      <body>
        <JsonLd />
        {children}
      </body>
    </html>
  );
}
