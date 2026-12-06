import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HPC/HTC AI Command Center",
  description: "Interactive multi-agent HPC/HTC workflow & analytics command center",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
