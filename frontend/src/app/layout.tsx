import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resume Customizer — AI Resume Tailoring",
  description:
    "Tailor your PDF or DOCX resume to any job description using Gemini 2.5 Flash.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
