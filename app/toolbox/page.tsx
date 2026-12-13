import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Toolbox | かわえもん" };

export default function Toolbox() {
    return (
        <main className="mx-auto max-w-screen-md px-4 py-12">
            <Link href="/" className="text-sm hover:underline">
                <span aria-hidden="true">← </span> Back
            </Link>
            <h1 className="mt-10 mb-6 text-4xl font-bold text-white">
                Toolbox
            </h1>
            <ul className="grid gap-4 sm:grid-cols-2">
                <li>
                    <Link
                        href="/toolbox/ip-address-calculator"
                        className="group block rounded-lg border border-gray-700 p-5 hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-offset-4"
                    >
                        <span
                            aria-hidden="true"
                            className="flex h-32 items-center justify-center font-mono text-2xl text-gray-400"
                        >
                            192.168.8.84
                            <span className="text-sky-300">/29</span>
                        </span>
                        <span className="flex items-center justify-between border-t border-gray-700 pt-4 font-semibold text-white">
                            IP Address Calculator{" "}
                            <span aria-hidden="true">→</span>
                        </span>
                    </Link>
                </li>
                <li>
                    <Link
                        href="/toolbox/slideshow"
                        className="group block rounded-lg border border-gray-700 p-5 hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-offset-4"
                    >
                        <span
                            aria-hidden="true"
                            className="flex h-32 items-center justify-center gap-3 text-gray-400"
                        >
                            <span className="flex h-16 w-24 items-center justify-center rounded border border-gray-600 text-2xl text-sky-300">
                                ▶
                            </span>
                            <span className="text-xs">1 / 12</span>
                        </span>
                        <span className="flex items-center justify-between border-t border-gray-700 pt-4 font-semibold text-white">
                            Slideshow <span aria-hidden="true">→</span>
                        </span>
                    </Link>
                </li>
                <li>
                    <Link
                        href="/toolbox/video-editor"
                        className="group block rounded-lg border border-gray-700 p-5 hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-offset-4"
                    >
                        <span
                            aria-hidden="true"
                            className="flex h-32 flex-col items-center justify-center gap-2 text-gray-400"
                        >
                            <span className="flex w-44 items-center gap-1 rounded border border-gray-600 p-1.5">
                                <span className="h-5 flex-1 rounded-sm border border-sky-300/60 bg-sky-300/15" />
                                <span className="h-6 w-0.5 bg-white" />
                                <span className="h-5 w-16 rounded-sm border border-gray-600 bg-gray-800" />
                            </span>
                            <span className="font-mono text-xs text-gray-400">
                                cut · concat · MP4
                            </span>
                        </span>
                        <span className="flex items-center justify-between border-t border-gray-700 pt-4 font-semibold text-white">
                            Video Editor <span aria-hidden="true">→</span>
                        </span>
                    </Link>
                </li>
                <li>
                    <a
                        href="https://kawaemon.github.io/ios-xr-switch-config-builder/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group block rounded-lg border border-gray-700 p-5 hover:border-gray-400 focus-visible:outline-2 focus-visible:outline-offset-4"
                    >
                        <div
                            aria-hidden="true"
                            className="flex h-32 items-center font-mono text-xs text-gray-400"
                        >
                            <pre className="whitespace-pre-wrap break-all">
                                <span className="text-sky-300">l2vpn</span>
                                {"\n  bridge group VLAN\n    "}
                                <span className="text-sky-300">
                                    bridge-domain VLAN300
                                </span>
                                {"\n      interface FortyGigE0/0/0/46.300"}
                            </pre>
                        </div>
                        <span className="flex items-center justify-between border-t border-gray-700 pt-4 font-semibold text-white">
                            IOS XR Switch Config Builder{" "}
                            <span aria-hidden="true">↗</span>
                        </span>
                    </a>
                </li>
            </ul>
        </main>
    );
}
