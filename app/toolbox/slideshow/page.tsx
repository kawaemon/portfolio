import type { Metadata } from "next";
import Link from "next/link";
import { SlideshowTool } from "./SlideshowTool";

export const metadata: Metadata = {
    title: "Slideshow | Toolbox | かわえもん",
};

export default function SlideshowPage() {
    return (
        <main className="mx-auto max-w-screen-md px-4 py-12">
            <Link href="/toolbox" className="text-sm hover:underline">
                ← Toolbox
            </Link>
            <h1 className="mt-10 mb-6 text-3xl font-bold text-white sm:text-4xl">
                Slideshow
            </h1>
            <SlideshowTool />
        </main>
    );
}
