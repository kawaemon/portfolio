"use client";

import Link from "next/link";
import {
    type ChangeEvent,
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    LuCpu,
    LuDownload,
    LuRedo2,
    LuSave,
    LuUndo2,
    LuX,
} from "react-icons/lu";
import { detectEditorCapabilities } from "./capabilities";
import { ClipContextMenu } from "./ClipContextMenu";
import { ClipInspectorBar } from "./ClipInspectorBar";
import { exportTimelineToMp4 } from "./exporter";
import { ExportModal } from "./ExportModal";
import { probeMediaFile } from "./media";
import { MediaBin } from "./MediaBin";
import { PreviewMonitor, SyncedAudioLayer } from "./PreviewMonitor";
import { Timeline } from "./Timeline";
import {
    MIN_CLIP_DURATION,
    addTrack,
    createClipsForAsset,
    deleteClipsWithGroups,
    duplicateClipWithGroup,
    groupClips,
    moveClipInTracks,
    splitClipsAtTime,
    toggleTrackFlag,
    trimClipWithGroup,
    ungroupClips,
} from "./timelineOps";
import {
    DEFAULT_EXPORT_SETTINGS,
    DEFAULT_TRACKS,
    type EditorCapabilities,
    type ExportProgress,
    type ExportResult,
    type ExportSettings,
    type MediaAsset,
    type TimelineClip,
    type TimelineTrack,
    type TrackKind,
    formatBytes,
    resolveTimeline,
} from "./types";

const MAX_HISTORY = 100;

interface EditorSnapshot {
    tracks: TimelineTrack[];
    clips: TimelineClip[];
}

export function VideoEditorTool() {
    const fileInputId = useId();

    const [capabilities, setCapabilities] = useState<EditorCapabilities | null>(
        null,
    );
    const [tracks, setTracks] = useState<TimelineTrack[]>([...DEFAULT_TRACKS]);
    const [assets, setAssets] = useState<MediaAsset[]>([]);
    const [clips, setClips] = useState<TimelineClip[]>([]);
    const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);

    const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
    const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);

    const [playhead, setPlayhead] = useState(0);
    const [playing, setPlaying] = useState(false);

    const [importing, setImporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [exportModalOpen, setExportModalOpen] = useState(false);
    const [exportSettings, setExportSettings] = useState<ExportSettings>(
        DEFAULT_EXPORT_SETTINGS,
    );
    const [exporting, setExporting] = useState(false);
    const [exportProgress, setExportProgress] = useState<ExportProgress | null>(
        null,
    );
    const [exportResult, setExportResult] = useState<{
        result: ExportResult;
        url: string;
    } | null>(null);
    const [contextMenu, setContextMenu] = useState<{
        clipId: string;
        x: number;
        y: number;
    } | null>(null);

    const exportAbortRef = useRef<AbortController | null>(null);
    const assetUrlsRef = useRef<Set<string>>(new Set());
    const exportUrlRef = useRef<string | null>(null);
    const playheadRef = useRef(0);
    const stateRef = useRef<EditorSnapshot>({ tracks, clips });

    useEffect(() => {
        stateRef.current = { tracks, clips };
    }, [tracks, clips]);

    const pushHistory = useCallback(() => {
        const snap: EditorSnapshot = {
            tracks: stateRef.current.tracks,
            clips: stateRef.current.clips,
        };
        setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
        setRedoStack([]);
    }, []);

    const handleUndo = useCallback(() => {
        setUndoStack((prev) => {
            if (prev.length === 0) return prev;
            const last = prev[prev.length - 1];
            const current: EditorSnapshot = {
                tracks: stateRef.current.tracks,
                clips: stateRef.current.clips,
            };
            setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), current]);
            setPlaying(false);
            setTracks(last.tracks);
            setClips(last.clips);
            const validIds = new Set(last.clips.map((c) => c.id));
            setSelectedClipIds((ids) => ids.filter((id) => validIds.has(id)));
            return prev.slice(0, -1);
        });
    }, []);

    const handleRedo = useCallback(() => {
        setRedoStack((prev) => {
            if (prev.length === 0) return prev;
            const next = prev[prev.length - 1];
            const current: EditorSnapshot = {
                tracks: stateRef.current.tracks,
                clips: stateRef.current.clips,
            };
            setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), current]);
            setPlaying(false);
            setTracks(next.tracks);
            setClips(next.clips);
            const validIds = new Set(next.clips.map((c) => c.id));
            setSelectedClipIds((ids) => ids.filter((id) => validIds.has(id)));
            return prev.slice(0, -1);
        });
    }, []);

    useEffect(() => {
        let active = true;
        void detectEditorCapabilities().then((caps) => {
            if (active) setCapabilities(caps);
        });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        const assetUrls = assetUrlsRef.current;
        return () => {
            exportAbortRef.current?.abort();
            for (const url of assetUrls) {
                URL.revokeObjectURL(url);
            }
            if (exportUrlRef.current) {
                URL.revokeObjectURL(exportUrlRef.current);
            }
        };
    }, []);

    const assetsById = useMemo(() => {
        const map = new Map<string, MediaAsset>();
        for (const a of assets) map.set(a.id, a);
        return map;
    }, [assets]);

    const { items, totalDuration } = useMemo(
        () => resolveTimeline(clips, assetsById),
        [clips, assetsById],
    );

    const clampedPlayhead = useMemo(
        () => Math.min(Math.max(0, playhead), totalDuration),
        [playhead, totalDuration],
    );

    useEffect(() => {
        playheadRef.current = clampedPlayhead;
    }, [clampedPlayhead]);

    useEffect(() => {
        if (!playing || totalDuration <= 0) return;
        const startPlayhead = playheadRef.current;
        const startPerf = performance.now();
        let rafId = 0;
        const tick = (now: number) => {
            const next = startPlayhead + (now - startPerf) / 1000;
            if (next >= totalDuration) {
                setPlayhead(totalDuration);
                setPlaying(false);
                return;
            }
            setPlayhead(next);
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafId);
    }, [playing, totalDuration]);

    const selectedClipIdSet = useMemo(
        () => new Set(selectedClipIds),
        [selectedClipIds],
    );
    const primarySelectedId =
        selectedClipIds[selectedClipIds.length - 1] ?? null;
    const selectedItem = useMemo(
        () => items.find((it) => it.clip.id === primarySelectedId) ?? null,
        [items, primarySelectedId],
    );

    const activeVideoItems = useMemo(() => {
        const order = new Map<string, number>();
        tracks
            .filter((t) => t.kind === "video" && !t.hidden)
            .reverse()
            .forEach((t, i) => order.set(t.id, i));
        return items
            .filter(
                (it) =>
                    it.clip.kind === "video" &&
                    it.asset.hasVideo &&
                    order.has(it.clip.trackId) &&
                    clampedPlayhead >= it.timelineStart - 1e-4 &&
                    clampedPlayhead < it.timelineEnd - 1e-4,
            )
            .sort(
                (a, b) =>
                    (order.get(a.clip.trackId) ?? 0) -
                    (order.get(b.clip.trackId) ?? 0),
            );
    }, [items, tracks, clampedPlayhead]);

    const activeAudioItems = useMemo(() => {
        const unmutedIds = new Set(
            tracks
                .filter((t) => t.kind === "audio" && !t.muted)
                .map((t) => t.id),
        );
        return items.filter(
            (it) =>
                it.clip.kind === "audio" &&
                it.asset.hasAudio &&
                unmutedIds.has(it.clip.trackId) &&
                clampedPlayhead >= it.timelineStart - 1e-4 &&
                clampedPlayhead < it.timelineEnd - 1e-4,
        );
    }, [items, tracks, clampedPlayhead]);

    const firstVideoAsset = useMemo(
        () => items.find((it) => it.asset.hasVideo)?.asset ?? null,
        [items],
    );

    const handleSeek = useCallback(
        (time: number) => {
            setPlaying(false);
            setPlayhead(Math.min(Math.max(0, time), totalDuration));
        },
        [totalDuration],
    );

    const handleStepFrames = useCallback(
        (deltaFrames: number) => {
            if (totalDuration <= 0) return;
            setPlaying(false);
            const step = deltaFrames / exportSettings.fps;
            const next = Math.min(
                totalDuration,
                Math.max(
                    0,
                    Math.round((playheadRef.current + step) * 10000) / 10000,
                ),
            );
            playheadRef.current = next;
            setPlayhead(next);
        },
        [totalDuration, exportSettings.fps],
    );

    const handleTogglePlay = useCallback(() => {
        if (totalDuration <= 0) return;
        if (!playing && clampedPlayhead >= totalDuration - 0.03) {
            playheadRef.current = 0;
            setPlayhead(0);
        }
        setPlaying((prev) => !prev);
    }, [totalDuration, playing, clampedPlayhead]);

    const handleSelectClip = useCallback(
        (clipId: string, additive: boolean) => {
            setSelectedClipIds((prev) => {
                if (!additive) return [clipId];
                return prev.includes(clipId)
                    ? prev.filter((id) => id !== clipId)
                    : [...prev, clipId];
            });
        },
        [],
    );

    const handleClipContextMenu = useCallback(
        (clipId: string, x: number, y: number) => {
            setSelectedClipIds((prev) =>
                prev.includes(clipId) ? prev : [clipId],
            );
            setContextMenu({
                clipId,
                x: Math.max(8, Math.min(x, window.innerWidth - 200)),
                y: Math.max(8, Math.min(y, window.innerHeight - 240)),
            });
        },
        [],
    );

    const splittableItems = useMemo(() => {
        const intersecting = items.filter(
            (it) =>
                clampedPlayhead - it.timelineStart >= MIN_CLIP_DURATION &&
                it.timelineEnd - clampedPlayhead >= MIN_CLIP_DURATION,
        );
        if (selectedClipIds.length > 0) {
            const targetGroupIds = new Set(
                items
                    .filter(
                        (it) =>
                            selectedClipIdSet.has(it.clip.id) &&
                            it.clip.groupId,
                    )
                    .map((it) => it.clip.groupId as string),
            );
            const matched = intersecting.filter(
                (it) =>
                    selectedClipIdSet.has(it.clip.id) ||
                    (it.clip.groupId && targetGroupIds.has(it.clip.groupId)),
            );
            if (matched.length > 0) return matched;
        }
        return intersecting;
    }, [items, clampedPlayhead, selectedClipIds.length, selectedClipIdSet]);

    const handleSplitAtPlayhead = useCallback(() => {
        if (splittableItems.length === 0) return;
        pushHistory();
        setPlaying(false);
        const targetIds = new Set(splittableItems.map((it) => it.clip.id));
        const res = splitClipsAtTime(
            stateRef.current.clips,
            targetIds,
            clampedPlayhead,
        );
        setClips(res.clips);
        if (res.lastCreatedId) setSelectedClipIds([res.lastCreatedId]);
    }, [splittableItems, clampedPlayhead, pushHistory]);

    const handleDeleteSelected = useCallback(() => {
        if (selectedClipIds.length === 0) return;
        pushHistory();
        setPlaying(false);
        setClips((prev) => deleteClipsWithGroups(prev, selectedClipIds));
        setSelectedClipIds([]);
    }, [selectedClipIds, pushHistory]);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            const target = e.target as HTMLElement | null;
            const isInput =
                target !== null &&
                (target.tagName === "INPUT" ||
                    target.tagName === "SELECT" ||
                    target.tagName === "TEXTAREA" ||
                    target.isContentEditable);
            if (isInput) return;

            const mod = e.ctrlKey || e.metaKey;
            if (mod && (e.key === "z" || e.key === "Z")) {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
                return;
            }
            if (mod && (e.key === "y" || e.key === "Y")) {
                e.preventDefault();
                handleRedo();
                return;
            }
            if (e.code === "Space") {
                e.preventDefault();
                handleTogglePlay();
            } else if (e.key === "s" || e.key === "S") {
                e.preventDefault();
                handleSplitAtPlayhead();
            } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                handleStepFrames(e.shiftKey ? -10 : -1);
            } else if (e.key === "ArrowRight") {
                e.preventDefault();
                handleStepFrames(e.shiftKey ? 10 : 1);
            } else if (
                (e.key === "Delete" || e.key === "Backspace") &&
                selectedClipIds.length > 0
            ) {
                e.preventDefault();
                handleDeleteSelected();
            }
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [
        handleDeleteSelected,
        handleRedo,
        handleSplitAtPlayhead,
        handleStepFrames,
        handleTogglePlay,
        handleUndo,
        selectedClipIds.length,
    ]);

    async function importFiles(
        files: readonly File[],
        placement?: { startTime?: number; targetTrackId?: string },
    ) {
        if (files.length === 0) return;
        setImporting(true);
        setError(null);
        const errors: string[] = [];
        const loadedAssets: MediaAsset[] = [];

        for (const file of files) {
            try {
                const asset = await probeMediaFile(file);
                assetUrlsRef.current.add(asset.url);
                loadedAssets.push(asset);
            } catch (err) {
                errors.push(
                    err instanceof Error
                        ? err.message
                        : `「${file.name}」を読み込めませんでした。`,
                );
            }
        }

        if (loadedAssets.length > 0) {
            pushHistory();
            const hadVideo = assets.some((a) => a.hasVideo);
            const firstNewVideo = loadedAssets.find((a) => a.hasVideo);
            if (
                !hadVideo &&
                firstNewVideo &&
                firstNewVideo.width > 0 &&
                firstNewVideo.height > 0
            ) {
                const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
                const detectedFps = Math.max(
                    1,
                    Math.min(120, Math.round(firstNewVideo.fps)),
                );
                setExportSettings((prev) => ({
                    ...prev,
                    width: even(firstNewVideo.width),
                    height: even(firstNewVideo.height),
                    fps: detectedFps,
                }));
            }
            setAssets((prev) => [...prev, ...loadedAssets]);
            let firstNewClipId: string | null = null;
            setClips((prev) => {
                const next = [...prev];
                let cursorStart = placement?.startTime;
                for (const asset of loadedAssets) {
                    const added = createClipsForAsset(
                        asset,
                        tracks,
                        next,
                        placement
                            ? {
                                  startTime: cursorStart,
                                  targetTrackId: placement.targetTrackId,
                              }
                            : undefined,
                    );
                    if (!firstNewClipId && added[0]) {
                        firstNewClipId = added[0].id;
                    }
                    if (cursorStart !== undefined) {
                        cursorStart += asset.duration;
                    }
                    next.push(...added);
                }
                return next;
            });
            if (firstNewClipId) setSelectedClipIds([firstNewClipId]);
        }
        if (errors.length > 0) setError(errors.join("\n"));
        setImporting(false);
    }

    function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
        const list = e.target.files ? Array.from(e.target.files) : [];
        e.target.value = "";
        void importFiles(list);
    }

    function handleAppendAsset(
        asset: MediaAsset,
        placement?: { startTime?: number; targetTrackId?: string },
    ) {
        pushHistory();
        let firstId: string | null = null;
        setClips((prev) => {
            const added = createClipsForAsset(asset, tracks, prev, placement);
            firstId = added[0]?.id ?? null;
            return [...prev, ...added];
        });
        if (firstId) setSelectedClipIds([firstId]);
    }

    function updateSelectedClip(
        patch: Partial<TimelineClip>,
        recordHistory = true,
    ) {
        if (!primarySelectedId) return;
        if (recordHistory) pushHistory();
        setClips((prev) =>
            prev.map((c) =>
                c.id === primarySelectedId ? { ...c, ...patch } : c,
            ),
        );
    }

    async function handleExport() {
        if (items.length === 0 || exporting) return;
        setPlaying(false);
        setError(null);
        setExporting(true);
        setExportProgress({
            phase: "preparing",
            currentFrame: 0,
            totalFrames: Math.max(
                1,
                Math.round(totalDuration * exportSettings.fps),
            ),
            ratio: 0,
            fps: 0,
        });

        const controller = new AbortController();
        exportAbortRef.current = controller;

        try {
            const result = await exportTimelineToMp4({
                tracks,
                clips,
                assetsById,
                settings: exportSettings,
                onProgress: (p) => setExportProgress(p),
                signal: controller.signal,
            });
            if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
            const blob = new Blob([result.buffer], { type: result.mimeType });
            const url = URL.createObjectURL(blob);
            exportUrlRef.current = url;
            setExportResult({ result, url });
            setExportModalOpen(false);
        } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
                return;
            }
            setError(
                err instanceof Error ? err.message : "書き出しに失敗しました。",
            );
            setExportModalOpen(false);
        } finally {
            exportAbortRef.current = null;
            setExporting(false);
        }
    }

    async function handleSaveWithPicker() {
        if (!exportResult) return;
        const win = window as Window & {
            showSaveFilePicker?: (opts: {
                suggestedName?: string;
                types?: {
                    description: string;
                    accept: Record<string, string[]>;
                }[];
            }) => Promise<{
                createWritable(): Promise<{
                    write(data: ArrayBuffer): Promise<void>;
                    close(): Promise<void>;
                }>;
            }>;
        };
        if (!win.showSaveFilePicker) return;
        const { fileExtension, mimeType } = exportResult.result;
        try {
            const handle = await win.showSaveFilePicker({
                suggestedName: `edited-video.${fileExtension}`,
                types: [
                    {
                        description: `${fileExtension.toUpperCase()} Video`,
                        accept: { [mimeType]: [`.${fileExtension}`] },
                    },
                ],
            });
            const writable = await handle.createWritable();
            await writable.write(exportResult.result.buffer);
            await writable.close();
        } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
                return;
            }
            setError("保存に失敗しました。");
        }
    }

    const handleGroup = () => {
        if (selectedClipIds.length < 2) return;
        pushHistory();
        setClips((prev) => groupClips(prev, selectedClipIds));
    };

    const handleUngroup = () => {
        if (!selectedItem?.clip.groupId) return;
        pushHistory();
        const gid = selectedItem.clip.groupId;
        setClips((prev) => ungroupClips(prev, gid));
    };

    const handleDuplicate = () => {
        if (!primarySelectedId) return;
        pushHistory();
        setClips((prev) => duplicateClipWithGroup(prev, primarySelectedId));
    };

    return (
        <div className="space-y-4">
            <input
                id={fileInputId}
                type="file"
                accept="video/*,audio/*"
                multiple
                disabled={importing}
                onChange={handleFileInputChange}
                className="sr-only"
            />

            {activeAudioItems.map((item) => (
                <SyncedAudioLayer
                    key={item.clip.id}
                    item={item}
                    playhead={clampedPlayhead}
                    playing={playing}
                />
            ))}

            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-gray-700 py-2.5">
                <div className="flex items-center gap-2">
                    <Link
                        href="/toolbox/video-editor/debug"
                        className="inline-flex items-center gap-1.5 rounded-md border border-gray-700 px-2.5 py-1 text-xs text-gray-300 hover:border-gray-500 hover:text-white"
                    >
                        <LuCpu className="h-3.5 w-3.5 text-sky-300" />
                        <span>
                            {capabilities
                                ? `${capabilities.compositor === "webgpu" ? "WebGPU" : "Canvas2D"} / ${capabilities.audioCodec?.toUpperCase() ?? "無音"}`
                                : "環境情報"}
                        </span>
                    </Link>

                    <span className="h-4 w-px bg-gray-700" />

                    <button
                        type="button"
                        title="元に戻す (Ctrl+Z)"
                        aria-label="元に戻す"
                        disabled={undoStack.length === 0}
                        onClick={handleUndo}
                        className="cursor-pointer rounded-md p-1.5 text-gray-300 hover:bg-gray-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <LuUndo2 className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        title="やり直す (Ctrl+Shift+Z)"
                        aria-label="やり直す"
                        disabled={redoStack.length === 0}
                        onClick={handleRedo}
                        className="cursor-pointer rounded-md p-1.5 text-gray-300 hover:bg-gray-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <LuRedo2 className="h-4 w-4" />
                    </button>
                </div>

                <div className="flex items-center gap-3">
                    <span className="hidden font-mono text-xs text-gray-400 sm:inline">
                        {exportSettings.width}×{exportSettings.height} ·{" "}
                        {exportSettings.fps}fps ·{" "}
                        {exportSettings.videoCodec.toUpperCase()}
                    </span>
                    <button
                        type="button"
                        disabled={
                            items.length === 0 ||
                            capabilities?.webCodecs === false
                        }
                        onClick={() => setExportModalOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sky-300/70 bg-sky-300/15 px-3 py-1.5 text-sm font-medium text-sky-200 hover:border-sky-300 hover:bg-sky-300/25 disabled:cursor-not-allowed disabled:border-gray-700 disabled:bg-transparent disabled:text-gray-500"
                    >
                        <LuDownload className="h-4 w-4" />
                        <span>書き出し</span>
                    </button>
                </div>
            </div>

            {capabilities &&
                (!capabilities.secureContext || !capabilities.webCodecs) && (
                    <p role="alert" className="text-sm text-red-300">
                        WebCodecs が利用できません（Chrome で HTTPS または
                        localhost から開いてください）。
                    </p>
                )}

            {error && (
                <div
                    role="alert"
                    className="flex items-start justify-between gap-2 whitespace-pre-line rounded-md border border-red-400/40 px-3 py-2 text-sm text-red-300"
                >
                    <span>{error}</span>
                    <button
                        type="button"
                        aria-label="閉じる"
                        onClick={() => setError(null)}
                        className="shrink-0 cursor-pointer text-red-300 hover:text-white"
                    >
                        <LuX className="h-4 w-4" />
                    </button>
                </div>
            )}

            {/* Main Workspace: Media Bin + Preview Monitor */}
            <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
                <MediaBin
                    fileInputId={fileInputId}
                    assets={assets}
                    importing={importing}
                    onDropFiles={(files) => void importFiles(files)}
                    onAppendAsset={handleAppendAsset}
                />

                <PreviewMonitor
                    activeVideoItems={activeVideoItems}
                    hasAnyItems={items.length > 0}
                    canvasWidth={exportSettings.width}
                    canvasHeight={exportSettings.height}
                    primarySelectedId={primarySelectedId}
                    playhead={clampedPlayhead}
                    totalDuration={totalDuration}
                    playing={playing}
                    canSplit={splittableItems.length > 0}
                    onSeek={handleSeek}
                    onStepFrames={handleStepFrames}
                    onTogglePlay={handleTogglePlay}
                    onSplit={handleSplitAtPlayhead}
                    onInteractionStart={pushHistory}
                    onTransformChange={(patch) =>
                        updateSelectedClip(patch, false)
                    }
                />
            </div>

            {/* Bottom Multi-Track Timeline */}
            <section className="rounded-lg border border-gray-700 p-3">
                <ClipInspectorBar
                    selectedCount={selectedClipIds.length}
                    selectedItem={selectedItem}
                    onMoveStart={(startTime) => {
                        if (!selectedItem) return;
                        pushHistory();
                        setClips((prev) =>
                            moveClipInTracks(
                                prev,
                                tracks,
                                selectedItem.clip.id,
                                selectedItem.clip.trackId,
                                startTime,
                            ),
                        );
                    }}
                    onTrim={(trimStart, trimEnd) => {
                        if (!selectedItem) return;
                        pushHistory();
                        setClips((prev) =>
                            trimClipWithGroup(
                                prev,
                                assetsById,
                                selectedItem.clip.id,
                                selectedItem.clip.startTime,
                                trimStart,
                                trimEnd,
                            ),
                        );
                    }}
                    onUpdateClip={(patch) => updateSelectedClip(patch)}
                    onGroup={handleGroup}
                    onUngroup={handleUngroup}
                    onDuplicate={handleDuplicate}
                    onDelete={handleDeleteSelected}
                />

                <Timeline
                    tracks={tracks}
                    items={items}
                    totalDuration={totalDuration}
                    playhead={clampedPlayhead}
                    playing={playing}
                    selectedClipIds={selectedClipIdSet}
                    onSeek={handleSeek}
                    onSelectClip={handleSelectClip}
                    onClipContextMenu={handleClipContextMenu}
                    onInteractionStart={pushHistory}
                    onMoveClipTo={(clipId, trackId, startTime) =>
                        setClips((prev) =>
                            moveClipInTracks(
                                prev,
                                tracks,
                                clipId,
                                trackId,
                                startTime,
                            ),
                        )
                    }
                    onTrimClip={(clipId, startTime, trimStart, trimEnd) =>
                        setClips((prev) =>
                            trimClipWithGroup(
                                prev,
                                assetsById,
                                clipId,
                                startTime,
                                trimStart,
                                trimEnd,
                            ),
                        )
                    }
                    onToggleTrackFlag={(trackId) => {
                        pushHistory();
                        setTracks((prev) => toggleTrackFlag(prev, trackId));
                    }}
                    onAddTrack={(kind: TrackKind) => {
                        pushHistory();
                        setTracks((prev) => addTrack(prev, kind));
                    }}
                    onDropFilesAt={(files, trackId, time) =>
                        void importFiles(files, {
                            startTime: time,
                            targetTrackId: trackId,
                        })
                    }
                    onDropAssetAt={(assetId, trackId, time) => {
                        const asset = assetsById.get(assetId);
                        if (!asset) return;
                        handleAppendAsset(asset, {
                            startTime: time,
                            targetTrackId: trackId,
                        });
                    }}
                />
            </section>

            {/* Exported Output Drawer */}
            {exportResult && (
                <section className="rounded-lg border border-gray-700 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-gray-300">
                            {exportResult.result.container.toUpperCase()} (
                            {exportResult.result.videoCodec.toUpperCase()}) ·{" "}
                            {formatBytes(exportResult.result.sizeBytes)} ·{" "}
                            {exportResult.result.durationSec.toFixed(2)}s ·{" "}
                            {exportResult.result.encodingFps} fps ·{" "}
                            {exportResult.result.compositor}
                            {exportResult.result.audioCodec
                                ? ` + ${exportResult.result.audioCodec.toUpperCase()}`
                                : ""}
                        </span>
                        <div className="flex items-center gap-2">
                            <a
                                href={exportResult.url}
                                download={`edited-video.${exportResult.result.fileExtension}`}
                                className="inline-flex items-center gap-1.5 rounded-md border border-sky-300/70 bg-sky-300/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:border-sky-300 hover:bg-sky-300/25"
                            >
                                <LuDownload className="h-3.5 w-3.5" />
                                <span>ダウンロード</span>
                            </a>
                            {capabilities?.filePicker && (
                                <button
                                    type="button"
                                    title="名前を付けて保存"
                                    aria-label="名前を付けて保存"
                                    onClick={() => void handleSaveWithPicker()}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-600 px-3 py-1.5 text-xs text-white hover:border-gray-400"
                                >
                                    <LuSave className="h-3.5 w-3.5" />
                                    <span>保存</span>
                                </button>
                            )}
                            <button
                                type="button"
                                aria-label="閉じる"
                                onClick={() => setExportResult(null)}
                                className="cursor-pointer rounded-md p-1 text-gray-400 hover:text-white"
                            >
                                <LuX className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                    <video
                        src={exportResult.url}
                        controls
                        playsInline
                        className="max-h-80 w-full rounded-md bg-black"
                    >
                        <track kind="captions" />
                    </video>
                </section>
            )}

            {contextMenu && (
                <ClipContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    canSplit={splittableItems.length > 0}
                    canGroup={selectedClipIds.length >= 2}
                    isGrouped={Boolean(selectedItem?.clip.groupId)}
                    isVideo={selectedItem?.clip.kind === "video"}
                    onSplit={handleSplitAtPlayhead}
                    onDuplicate={handleDuplicate}
                    onGroup={handleGroup}
                    onUngroup={handleUngroup}
                    onResetTransform={() =>
                        updateSelectedClip({
                            scale: 1,
                            rotation: 0,
                            x: 0,
                            y: 0,
                            opacity: 1,
                        })
                    }
                    onDelete={handleDeleteSelected}
                    onClose={() => setContextMenu(null)}
                />
            )}

            <ExportModal
                open={exportModalOpen}
                settings={exportSettings}
                sourceWidth={firstVideoAsset?.width ?? null}
                sourceHeight={firstVideoAsset?.height ?? null}
                sourceFps={firstVideoAsset?.fps ?? null}
                totalDuration={totalDuration}
                exporting={exporting}
                exportProgress={exportProgress}
                onChange={setExportSettings}
                onStartExport={() => void handleExport()}
                onCancelExport={() => exportAbortRef.current?.abort()}
                onClose={() => setExportModalOpen(false)}
            />
        </div>
    );
}
