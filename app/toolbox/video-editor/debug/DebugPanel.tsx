"use client";

import { useEffect, useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { type DebugReport, collectDebugReport } from "../capabilities";

function StatusCell({ ok }: { ok: boolean }) {
    return (
        <span
            className={`font-mono text-xs ${
                ok ? "text-emerald-300" : "text-gray-500"
            }`}
        >
            {ok ? "OK" : "—"}
        </span>
    );
}

export function DebugPanel() {
    const [report, setReport] = useState<DebugReport | null>(null);
    const [loading, setLoading] = useState(true);

    async function refresh() {
        setLoading(true);
        const next = await collectDebugReport();
        setReport(next);
        setLoading(false);
    }

    useEffect(() => {
        let active = true;
        void collectDebugReport().then((next) => {
            if (active) {
                setReport(next);
                setLoading(false);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    if (!report) {
        return <p className="text-sm text-gray-400">環境を確認中…</p>;
    }

    const { capabilities, apis, videoCodecs, audioCodecs } = report;

    return (
        <div className="space-y-8">
            {/* Active Tech Stack */}
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-gray-700 p-4">
                    <dt className="text-xs text-gray-400">Decode / Encode</dt>
                    <dd className="mt-1 flex items-baseline justify-between">
                        <span className="font-semibold text-white">
                            WebCodecs
                        </span>
                        <StatusCell ok={capabilities.webCodecs} />
                    </dd>
                </div>
                <div className="rounded-lg border border-gray-700 p-4">
                    <dt className="text-xs text-gray-400">Demux / Mux</dt>
                    <dd className="mt-1 flex items-baseline justify-between">
                        <span className="font-semibold text-white">
                            Mediabunny
                        </span>
                        <span className="font-mono text-xs text-sky-300">
                            MP4 / WebM / MOV
                        </span>
                    </dd>
                </div>
                <div className="rounded-lg border border-gray-700 p-4">
                    <dt className="text-xs text-gray-400">Compositor</dt>
                    <dd className="mt-1 flex items-baseline justify-between">
                        <span className="font-semibold text-white">
                            {capabilities.compositor === "webgpu"
                                ? "WebGPU"
                                : "Canvas2D"}
                        </span>
                        <StatusCell ok={capabilities.compositor === "webgpu"} />
                    </dd>
                    {capabilities.gpuLabel && (
                        <dd className="mt-1 truncate font-mono text-xs text-gray-500">
                            {capabilities.gpuLabel}
                        </dd>
                    )}
                </div>
                <div className="rounded-lg border border-gray-700 p-4">
                    <dt className="text-xs text-gray-400">Audio Export</dt>
                    <dd className="mt-1 flex items-baseline justify-between">
                        <span className="font-semibold text-white">
                            {capabilities.audioCodec
                                ? capabilities.audioCodec.toUpperCase()
                                : "なし"}
                        </span>
                        <StatusCell ok={capabilities.audioCodec !== null} />
                    </dd>
                </div>
            </dl>

            {/* Video Codecs */}
            <section className="rounded-lg border border-gray-700">
                <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
                    <h2 className="text-sm font-semibold text-white">
                        映像コーデック{" "}
                        <span className="font-mono text-xs font-normal text-gray-400">
                            1080p @ 30fps
                        </span>
                    </h2>
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => void refresh()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-600 px-2.5 py-1 text-xs text-gray-300 hover:border-gray-400 hover:text-white disabled:opacity-40"
                    >
                        <LuRefreshCw
                            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                        />
                        <span>再確認</span>
                    </button>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-gray-700 text-xs text-gray-400">
                            <tr>
                                <th className="px-4 py-2.5 font-medium">
                                    Codec
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    String
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Decode HW
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Decode SW
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Encode HW
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Encode SW
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800">
                            {videoCodecs.map((row) => {
                                const fullSupport =
                                    (row.decodeHw || row.decodeSw) &&
                                    (row.encodeHw || row.encodeSw);
                                return (
                                    <tr key={row.codec}>
                                        <td
                                            className={`px-4 py-2.5 font-medium ${
                                                fullSupport
                                                    ? "text-emerald-300"
                                                    : "text-red-300"
                                            }`}
                                        >
                                            {row.name}
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-xs text-gray-400">
                                            {row.codec}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.decodeHw} />
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.decodeSw} />
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.encodeHw} />
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.encodeSw} />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Audio Codecs */}
            <section className="rounded-lg border border-gray-700">
                <div className="border-b border-gray-700 px-4 py-3">
                    <h2 className="text-sm font-semibold text-white">
                        音声コーデック{" "}
                        <span className="font-mono text-xs font-normal text-gray-400">
                            48kHz Stereo
                        </span>
                    </h2>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-gray-700 text-xs text-gray-400">
                            <tr>
                                <th className="px-4 py-2.5 font-medium">
                                    Codec
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    String
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Decode
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Encode
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800">
                            {audioCodecs.map((row) => {
                                const fullSupport = row.decode && row.encode;
                                return (
                                    <tr key={row.codec}>
                                        <td
                                            className={`px-4 py-2.5 font-medium ${
                                                fullSupport
                                                    ? "text-emerald-300"
                                                    : "text-red-300"
                                            }`}
                                        >
                                            {row.name}
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-xs text-gray-400">
                                            {row.codec}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.decode} />
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusCell ok={row.encode} />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Browser APIs */}
            <section className="rounded-lg border border-gray-700 p-4">
                <h2 className="mb-3 text-sm font-semibold text-white">
                    Browser APIs
                </h2>
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
                    {Object.entries(apis).map(([name, ok]) => (
                        <div
                            key={name}
                            className="flex items-center justify-between border-b border-gray-800 py-1.5"
                        >
                            <dt className="font-mono text-xs text-gray-300">
                                {name}
                            </dt>
                            <dd>
                                <StatusCell ok={ok} />
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>

            <p className="break-all font-mono text-xs text-gray-500">
                {report.userAgent}
            </p>
        </div>
    );
}
