"use client";

import { type DragEvent, useState } from "react";
import { LuFilm, LuMusic, LuPlus, LuUpload } from "react-icons/lu";
import type { MediaAsset } from "./types";

interface MediaBinProps {
    fileInputId: string;
    assets: readonly MediaAsset[];
    importing: boolean;
    onDropFiles: (files: File[]) => void;
    onAppendAsset: (asset: MediaAsset) => void;
}

export function MediaBin({
    fileInputId,
    assets,
    importing,
    onDropFiles,
    onAppendAsset,
}: MediaBinProps) {
    const [dragging, setDragging] = useState(false);

    function handleDrop(e: DragEvent<HTMLElement>) {
        e.preventDefault();
        setDragging(false);
        onDropFiles(Array.from(e.dataTransfer.files));
    }

    return (
        <section
            onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col rounded-lg border p-3 transition-colors ${
                dragging ? "border-sky-300 bg-gray-800/50" : "border-gray-700"
            }`}
        >
            <div className="mb-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                    <LuFilm className="h-3.5 w-3.5" />
                    <span>素材 ({assets.length})</span>
                </span>
                <label
                    htmlFor={fileInputId}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-600 px-2.5 py-1 text-xs text-white hover:border-gray-400"
                >
                    <LuPlus className="h-3.5 w-3.5" />
                    <span>追加</span>
                </label>
            </div>

            {assets.length === 0 ? (
                <label
                    htmlFor={fileInputId}
                    className="flex min-h-48 flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-gray-700 text-gray-400 hover:border-gray-500 hover:text-white"
                >
                    <LuUpload className="h-5 w-5" />
                    <span className="text-xs">
                        {importing ? "読み込み中…" : "動画 / 音声"}
                    </span>
                </label>
            ) : (
                <div className="flex max-h-80 flex-1 flex-col gap-2 overflow-y-auto">
                    <ul className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                        {assets.map((asset) => (
                            <li key={asset.id}>
                                <button
                                    type="button"
                                    draggable
                                    onDragStart={(e) => {
                                        e.dataTransfer.setData(
                                            "application/x-video-editor-asset",
                                            asset.id,
                                        );
                                        e.dataTransfer.effectAllowed = "copy";
                                    }}
                                    onClick={() => onAppendAsset(asset)}
                                    title={`${asset.name}（クリックで追加 / タイムラインへドラッグ）`}
                                    className="group relative flex w-full cursor-pointer items-center gap-2 overflow-hidden rounded-md border border-gray-700 bg-gray-950/60 p-1.5 text-left hover:border-gray-500"
                                >
                                    {asset.thumbnails[0] ? (
                                        <div
                                            style={{
                                                backgroundImage: `url(${asset.thumbnails[0]})`,
                                            }}
                                            className="h-10 w-16 shrink-0 rounded bg-cover bg-center"
                                        />
                                    ) : (
                                        <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-gray-800 text-gray-400">
                                            <LuMusic className="h-4 w-4" />
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-xs text-white">
                                            {asset.name}
                                        </p>
                                        <p className="font-mono text-xs text-gray-400">
                                            {asset.duration.toFixed(1)}s
                                        </p>
                                    </div>
                                    <LuPlus className="h-3.5 w-3.5 shrink-0 text-gray-500 group-hover:text-sky-300" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
