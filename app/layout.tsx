import type { Metadata } from "next";
import { Noto_Sans_Bengali, Roboto } from "next/font/google";
import { MotionRipple } from "@/components/MotionRipple";
import "./globals.css";

const roboto = Roboto({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-roboto",
  display: "swap",
});

const notoSansBengali = Noto_Sans_Bengali({
  weight: ["400", "500", "600"],
  subsets: ["bengali"],
  variable: "--font-bengali",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bangla Poetry Reader Study",
  description: "Academic reader study on Bangla poetry.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${roboto.variable} ${notoSansBengali.variable}`}
      suppressHydrationWarning
    >
      <body suppressHydrationWarning>
        <MotionRipple />
        {children}
      </body>
    </html>
  );
}
