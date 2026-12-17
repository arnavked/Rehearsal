import type { Metadata, Viewport } from "next";
// Fonts are bundled and served by the app itself. `next/font/google` fetches
// from Google Fonts during the build, which fails on CI or when that host is
// blocked, so self-hosting keeps builds reproducible and offline-safe.
import "@fontsource-variable/big-shoulders-display/wght";
import "@fontsource-variable/source-serif-4/wght";
import "@fontsource-variable/source-serif-4/wght-italic";
import "./globals.css";

const SITE_TITLE = "Rehearsal — practice the conversation before it matters";
const SITE_DESCRIPTION =
  "Run the script before you're on stage for real. Practice high-stakes conversations against in-character partners, then get direct feedback.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Rehearsal",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#ECEEE9",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
