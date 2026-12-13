"use client";

import dynamic from "next/dynamic";
import {
    type ChangeEvent,
    type DragEvent,
    useEffect,
    useRef,
    useState,
} from "react";
import type { Slide } from "yet-another-react-lightbox";
import type { TransitionMode } from "./SlideshowLightbox";
import {
    buildSlidesFromFiles,
    extractFilesFromDataTransfer,
    shuffleSlides,
    type LoadedSlides,
} from "./files";

const SlideshowLightbox = dynamic(() => import("./SlideshowLightbox"), {
    ssr: false,
});

const TRANSITION_OPTIONS: readonly { value: TransitionMode; label: string }[] =
    [
        { value: "slide", label: "スライド" },
        { value: "fade", label: "フェード" },
        { value: "zoom", label: "ズーム" },
        { value: "none", label: "なし" },
    ];

export function SlideshowTool() {
    const [loaded, setLoaded] = useState<LoadedSlides | null>(null);
    const [orderedSlides, setOrderedSlides] = useState<readonly Slide[]>([]);
    const loadController = useRef<AbortController | null>(null);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [transition, setTransition] = useState<TransitionMode>("slide");
    const [intervalSeconds, setIntervalSeconds] = useState(60);
    const [transitionMs, setTransitionMs] = useState(500);
    const [shuffle, setShuffle] = useState(false);

    useEffect(() => {
        return () => {
            loaded?.cleanup();
        };
    }, [loaded]);

    useEffect(() => () => loadController.current?.abort(), []);

    async function loadFiles(
        files: readonly File[],
        sourceLabel?: string | null,
    ) {
        if (files.length === 0) return;

        loadController.current?.abort();
        const controller = new AbortController();
        loadController.current = controller;
        setLoading(true);
        setError(null);
        try {
            const next = await buildSlidesFromFiles(
                files,
                sourceLabel,
                controller.signal,
            );
            if (controller.signal.aborted) {
                next.cleanup();
                return;
            }
            if (next.slides.length === 0) {
                next.cleanup();
                setError("対応する画像・動画ファイルが見つかりませんでした。");
                return;
            }
            setLoaded(next);
            setOrderedSlides(
                shuffle ? shuffleSlides(next.slides) : next.slides,
            );
            setOpen(true);
        } catch {
            if (!controller.signal.aborted) {
                setError(
                    "ファイルを読み込めませんでした。保存後に選び直してください。",
                );
            }
        } finally {
            if (loadController.current === controller) {
                loadController.current = null;
                setLoading(false);
            }
        }
    }

    function handleShuffleChange(checked: boolean) {
        setShuffle(checked);
        if (loaded) {
            setOrderedSlides(
                checked ? shuffleSlides(loaded.slides) : loaded.slides,
            );
        }
    }

    function handlePlay() {
        if (loaded && shuffle) {
            setOrderedSlides(shuffleSlides(loaded.slides));
        }
        setOpen(true);
    }

    function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
        const files = event.target.files ? Array.from(event.target.files) : [];
        event.target.value = "";
        void loadFiles(files);
    }

    async function handleDrop(event: DragEvent<HTMLDivElement>) {
        event.preventDefault();
        setDragging(false);
        const { files, sourceLabel } = await extractFilesFromDataTransfer(
            event.dataTransfer,
        );
        await loadFiles(files, sourceLabel);
    }

    function handleClear() {
        loadController.current?.abort();
        loadController.current = null;
        setLoading(false);
        setOpen(false);
        setLoaded(null);
        setOrderedSlides([]);
        setError(null);
    }

    const safeIntervalMs = Math.max(500, Math.round(intervalSeconds * 1000));
    const safeTransitionMs = Math.max(0, Math.round(transitionMs));

    return (
        <div className="space-y-6">
            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`rounded-lg border p-6 text-center ${
                    dragging ? "border-sky-300 bg-gray-800" : "border-gray-700"
                }`}
            >
                <div className="flex flex-wrap justify-center gap-3">
                    <label className="cursor-pointer rounded-md border border-gray-600 px-4 py-2 text-sm text-white hover:border-gray-400 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sky-300">
                        <input
                            type="file"
                            multiple
                            accept="image/*,video/*"
                            onChange={handleInputChange}
                            className="sr-only"
                        />
                        ファイルを選択
                    </label>
                    <label className="cursor-pointer rounded-md border border-gray-600 px-4 py-2 text-sm text-white hover:border-gray-400 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sky-300">
                        <input
                            type="file"
                            webkitdirectory=""
                            multiple
                            onChange={handleInputChange}
                            className="sr-only"
                        />
                        フォルダを選択
                    </label>
                </div>
                <p className="mt-3 text-xs text-gray-400">
                    またはここにファイル・フォルダをドロップ
                </p>
            </div>

            {loading && (
                <output className="block text-sm text-gray-400">
                    ファイルを読み込んでいます…
                </output>
            )}

            {error && (
                <p role="alert" className="text-sm text-red-300">
                    {error}
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-gray-700 py-3 text-sm">
                <div className="min-w-0">
                    {loaded ? (
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            {loaded.sourceLabel && (
                                <span className="truncate font-semibold text-white">
                                    {loaded.sourceLabel}
                                </span>
                            )}
                            <span className="text-gray-300">
                                {loaded.slides.length} 件（
                                {[
                                    loaded.imageCount > 0 &&
                                        `画像 ${loaded.imageCount}`,
                                    loaded.videoCount > 0 &&
                                        `動画 ${loaded.videoCount}`,
                                ]
                                    .filter(Boolean)
                                    .join("・")}
                                ）
                            </span>
                        </div>
                    ) : (
                        <span className="text-gray-400">
                            未選択（ファイルまたはフォルダを選択してください）
                        </span>
                    )}
                </div>
                <div className="flex shrink-0 gap-2">
                    <button
                        type="button"
                        disabled={!loaded || loading}
                        onClick={handlePlay}
                        className="rounded-md border border-sky-300/70 bg-sky-300/15 px-3 py-1.5 font-medium text-sky-200 enabled:cursor-pointer enabled:hover:border-sky-300 enabled:hover:bg-sky-300/25 disabled:border-gray-700 disabled:bg-transparent disabled:text-gray-500"
                    >
                        再生
                    </button>
                    {loaded && (
                        <button
                            type="button"
                            onClick={handleClear}
                            className="cursor-pointer rounded-md px-3 py-1.5 text-gray-400 hover:text-white"
                        >
                            クリア
                        </button>
                    )}
                </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                <div>
                    <label
                        htmlFor="transition-mode"
                        className="mb-1.5 block text-sm"
                    >
                        トランジション
                    </label>
                    <div className="relative">
                        <select
                            id="transition-mode"
                            value={transition}
                            onChange={(event) =>
                                setTransition(
                                    event.target.value as TransitionMode,
                                )
                            }
                            className="w-full appearance-none rounded-md border border-gray-600 bg-gray-950 py-2 pr-9 pl-3 text-white focus:outline-2 focus:outline-sky-300"
                        >
                            {TRANSITION_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-gray-400"
                        >
                            ▾
                        </span>
                    </div>
                </div>

                <div>
                    <label
                        htmlFor="interval-seconds"
                        className="mb-1.5 block text-sm"
                    >
                        表示時間（秒）
                    </label>
                    <input
                        id="interval-seconds"
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={intervalSeconds}
                        onChange={(event) => {
                            const next = Number(event.target.value);
                            if (!Number.isNaN(next)) {
                                setIntervalSeconds(next);
                            }
                        }}
                        className="w-full rounded-md border border-gray-600 bg-gray-950 px-3 py-2 text-white focus:outline-2 focus:outline-sky-300"
                    />
                </div>

                <div>
                    <label
                        htmlFor="transition-ms"
                        className="mb-1.5 block text-sm"
                    >
                        切替時間（ms）
                    </label>
                    <input
                        id="transition-ms"
                        type="number"
                        min={0}
                        step={100}
                        disabled={transition === "none"}
                        value={transitionMs}
                        onChange={(event) => {
                            const next = Number(event.target.value);
                            if (!Number.isNaN(next)) {
                                setTransitionMs(next);
                            }
                        }}
                        className="w-full rounded-md border border-gray-600 bg-gray-950 px-3 py-2 text-white focus:outline-2 focus:outline-sky-300 disabled:opacity-40"
                    />
                </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                    type="checkbox"
                    checked={shuffle}
                    onChange={(event) =>
                        handleShuffleChange(event.target.checked)
                    }
                    className="h-4 w-4 accent-sky-300"
                />
                シャッフル
            </label>

            {loaded && (
                <SlideshowLightbox
                    open={open}
                    close={() => setOpen(false)}
                    slides={orderedSlides}
                    shuffle={shuffle}
                    transition={transition}
                    intervalMs={safeIntervalMs}
                    transitionMs={safeTransitionMs}
                />
            )}
        </div>
    );
}
