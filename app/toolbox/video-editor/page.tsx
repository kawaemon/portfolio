import type { Metadata } from "next";
import Link from "next/link";
import { VideoEditorTool } from "./VideoEditorTool";

export const metadata: Metadata = {
    title: "Video Editor | Toolbox | かわえもん",
};

export default function VideoEditorPage() {
    return (
        <main className="mx-auto max-w-screen-xl px-4 py-12">
            <Link href="/toolbox" className="text-sm hover:underline">
                ← Toolbox
            </Link>
            <h1 className="mt-8 mb-6 text-3xl font-bold text-white sm:text-4xl">
                Video Editor
            </h1>
            <VideoEditorTool />
        </main>
    );
}
