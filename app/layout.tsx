import type { ReactNode } from "react";

import "./index.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
    metadataBase: new URL("https://www.kawaemon.dev"),
    title: "かわえもん",
    icons: "/favicon.png",
    applicationName: "かわえもん",
    description: "かわえもんのポートフォリオ",
    twitter: {
        card: "summary",
    },
    openGraph: {
        title: "かわえもん",
        locale: "ja_JP",
        type: "website",
        images: {
            url: "/ogp-image.webp",
            alt: "icon",
        },
    },
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="ja">
            <body>{children}</body>
        </html>
    );
}
