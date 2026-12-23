import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Keyscope",
  description: "Paste an API key and a model name. See what it can do, then try it yourself.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      {/* Browser extensions often add attributes to the body before the page loads. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
