import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "290 FM",
  description: "A private listening room for 290.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full">{children}</body>
    </html>
  );
}
