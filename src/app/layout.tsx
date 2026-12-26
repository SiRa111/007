import type { Metadata } from "next";
import { Inter, Space_Grotesk, IBM_Plex_Mono } from "next/font/google";
import { NavigationTransitionProvider } from "@/components/NavigationTransitionProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-body",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
});

const ibmPlexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Twiggy Genie — AI Food Ordering & MCP Commerce",
  description:
    "Natural-language food ordering powered by Twiggy Genie, strict dietary & allergen guardrails, and an open MCP server.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-white text-[#212121] antialiased">
        <NavigationTransitionProvider>{children}</NavigationTransitionProvider>
      </body>
    </html>
  );
}
