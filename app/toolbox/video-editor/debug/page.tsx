import type { Metadata } from "next";
import Link from "next/link";
import { DebugPanel } from "./DebugPanel";

export const metadata: Metadata = {
    title: "Debug | Video Editor | Toolbox | かわえもん",
};

export default function VideoEditorDebugPage() {
    return (
        <main className="mx-auto max-w-screen-xl px-4 py-12">
            <Link
                href="/toolbox/video-editor"
                className="text-sm hover:underline"
            >
                ← Video Editor
            </Link>
            <h1 className="mt-8 mb-6 text-3xl font-bold text-white sm:text-4xl">
                Debug
            </h1>
            <DebugPanel />
        </main>
    );
}
