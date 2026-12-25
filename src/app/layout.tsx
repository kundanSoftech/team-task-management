import type { Metadata, Viewport } from "next";
import { Geist_Mono, Hanken_Grotesk } from "next/font/google";
import { Providers } from "@/components/layout/providers";
import { APP_NAME } from "@/config/constants";
import "./globals.css";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "Projects, milestones, sprints, tasks and shared knowledge in one place.",
  referrer: "no-referrer", // invitation and reset links carry one-time tokens
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${hanken.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full"><Providers>{children}</Providers></body>
    </html>
  );
}
