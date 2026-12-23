import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { A11yProvider } from "@/components/ui/A11yProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const title = "N-Body Orbital Dynamics Lab";
const description =
  "Watch black holes bend light, galaxies collide and planets fall around their stars. A gravity simulator that runs in your browser.";

// Icons and the share image come from the files beside this one, which Next
// links with the deployment's base path; hand-written "/icon.png" would not be.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://06navdeep06.github.io"),
  title,
  description,
  openGraph: { title, description, type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

/**
 * `viewportFit: "cover"` lets the scene run under a notch/home indicator; the
 * chrome that must stay clear of them uses the `safe-area-inset-*` env vars.
 * Zoom is deliberately left enabled — pinch-zoom is a genuine accessibility
 * affordance, and the canvas handles its own gestures.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020306",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <A11yProvider />
        {children}
      </body>
    </html>
  );
}
