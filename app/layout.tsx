import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ACADLY — Your academic life, intelligently organized",
  description:
    "ACADLY is a sketchbook-style academic assistant: calendar, notes, assignments, exam syllabi, revision plans and an AI organiser in one notebook.",
  applicationName: "ACADLY",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Patrick+Hand&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
