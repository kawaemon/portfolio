"use client";

import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type DragEvent as ReactDragEvent,
    type PointerEvent as ReactPointerEvent,
    type WheelEvent as ReactWheelEvent,
} from "react";
import {
    LuEye,
    LuEyeOff,
    LuLink2,
    LuMaximize2,
    LuMinus,
    LuPlus,
    LuVolume2,
    LuVolumeX,
} from "react-icons/lu";
import {
    type ResolvedTimelineClip,
    type TimelineTrack,
    type TrackKind,
    formatTimecode,
} from "./types";

const MIN_CLIP_DURATION = 0.1;
const MIN_PX_PER_SEC = 10;
const MAX_PX_PER_SEC = 400;
const DEFAULT_PX_PER_SEC = 80;
const TRAILING_SPACE_PX = 240;
const SNAP_THRESHOLD_PX = 8;
const VIDEO_LANE_HEIGHT = 64;
const AUDIO_LANE_HEIGHT = 48;

const MAJOR_STEPS = [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

function pickTickStep(pxPerSec: number): { major: number; minor: number } {
    const minMajorPx = 84;
    const major =
        MAJOR_STEPS.find((s) => s * pxPerSec >= minMajorPx) ??
        MAJOR_STEPS[MAJOR_STEPS.length - 1];
    const subdivisions = major >= 10 || major === 1 || major === 5 ? 5 : 4;
    return { major, minor: major / subdivisions };
}

function formatRulerTime(seconds: number, majorStep: number): string {
    if (majorStep < 1) {
        return formatTimecode(seconds);
    }
    const total = Math.round(seconds);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface TimelineProps {
    tracks: readonly TimelineTrack[];
    items: readonly ResolvedTimelineClip[];
    totalDuration: number;
    playhead: number;
    playing: boolean;
    selectedClipIds: ReadonlySet<string>;
    onSeek: (time: number) => void;
    onSelectClip: (clipId: string, additive: boolean) => void;
    onClipContextMenu: (clipId: string, x: number, y: number) => void;
    onInteractionStart: () => void;
    onMoveClipTo: (clipId: string, trackId: string, startTime: number) => void;
    onTrimClip: (
        clipId: string,
        startTime: number,
        trimStart: number,
        trimEnd: number,
    ) => void;
    onToggleTrackFlag: (trackId: string) => void;
    onAddTrack: (kind: TrackKind) => void;
    onDropFilesAt: (files: File[], trackId: string, time: number) => void;
    onDropAssetAt: (assetId: string, trackId: string, time: number) => void;
}

export function Timeline({
    tracks,
    items,
    totalDuration,
    playhead,
    playing,
    selectedClipIds,
    onSeek,
    onSelectClip,
    onClipContextMenu,
    onInteractionStart,
    onMoveClipTo,
    onTrimClip,
    onToggleTrackFlag,
    onAddTrack,
    onDropFilesAt,
    onDropAssetAt,
}: TimelineProps) {
    const [pxPerSec, setPxPerSec] = useState(DEFAULT_PX_PER_SEC);
    const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
    const [dropPreview, setDropPreview] = useState<{
        trackId: string;
        time: number;
    } | null>(null);

    const scrollRef = useRef<HTMLDivElement | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const laneRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const scrubbingRef = useRef(false);
    const didAutoFitRef = useRef(false);

    const clampZoom = (v: number) =>
        Math.min(MAX_PX_PER_SEC, Math.max(MIN_PX_PER_SEC, v));

    const handleFit = useCallback(() => {
        const scroller = scrollRef.current;
        if (!scroller || totalDuration <= 0) return;
        const available = Math.max(200, scroller.clientWidth - 48);
        setPxPerSec(clampZoom(available / totalDuration));
        scroller.scrollLeft = 0;
    }, [totalDuration]);

    useEffect(() => {
        if (items.length === 0) {
            didAutoFitRef.current = false;
            return;
        }
        if (!didAutoFitRef.current && totalDuration > 0) {
            didAutoFitRef.current = true;
            handleFit();
        }
    }, [items.length, totalDuration, handleFit]);

    useEffect(() => {
        if (!playing) return;
        const scroller = scrollRef.current;
        if (!scroller) return;
        const x = playhead * pxPerSec;
        const viewLeft = scroller.scrollLeft;
        const viewRight = viewLeft + scroller.clientWidth;
        if (x > viewRight - 40) {
            scroller.scrollLeft = x - scroller.clientWidth * 0.25;
        } else if (x < viewLeft) {
            scroller.scrollLeft = Math.max(0, x - 40);
        }
    }, [playing, playhead, pxPerSec]);

    const videoTracks = tracks.filter((t) => t.kind === "video");
    const audioTracks = tracks.filter((t) => t.kind === "audio");
    const orderedTracks = [...videoTracks, ...audioTracks];

    const selectedGroupIds = new Set<string>();
    for (const it of items) {
        if (selectedClipIds.has(it.clip.id) && it.clip.groupId) {
            selectedGroupIds.add(it.clip.groupId);
        }
    }

    const timelineWidth = Math.max(
        640,
        Math.ceil(Math.max(totalDuration, 10) * pxPerSec) + TRAILING_SPACE_PX,
    );
    const visibleDuration = timelineWidth / pxPerSec;
    const { major, minor } = pickTickStep(pxPerSec);

    const majorTicks: number[] = [];
    for (let t = 0; t <= visibleDuration + 1e-6; t += major) {
        majorTicks.push(Math.round(t * 1000) / 1000);
    }

    const minorTicks: number[] = [];
    for (let t = 0; t <= visibleDuration + 1e-6; t += minor) {
        const rounded = Math.round(t * 1000) / 1000;
        const isMajor = Math.abs(rounded % major) < 1e-4;
        if (!isMajor) minorTicks.push(rounded);
    }

    function clientXToTime(clientX: number, clampToTotal = true): number {
        const el = contentRef.current;
        if (!el) return 0;
        const rect = el.getBoundingClientRect();
        const x = Math.max(0, clientX - rect.left);
        const t = x / pxPerSec;
        return clampToTotal ? Math.min(Math.max(totalDuration, 0), t) : t;
    }

    function handleLaneDragOver(
        e: ReactDragEvent<HTMLDivElement>,
        trackId: string,
    ) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        const time = Math.round(clientXToTime(e.clientX, false) * 100) / 100;
        setDropPreview({ trackId, time });
    }

    function handleLaneDrop(
        e: ReactDragEvent<HTMLDivElement>,
        trackId: string,
    ) {
        e.preventDefault();
        const time = Math.round(clientXToTime(e.clientX, false) * 100) / 100;
        setDropPreview(null);
        const assetId = e.dataTransfer.getData(
            "application/x-video-editor-asset",
        );
        if (assetId) {
            onDropAssetAt(assetId, trackId, time);
            return;
        }
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
            onDropFilesAt(files, trackId, time);
        }
    }

    function handleScrubStart(e: ReactPointerEvent<HTMLDivElement>) {
        if (e.button !== 0 || totalDuration <= 0) return;
        scrubbingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onSeek(clientXToTime(e.clientX));
    }

    function handleScrubMove(e: ReactPointerEvent<HTMLDivElement>) {
        if (!scrubbingRef.current) return;
        onSeek(clientXToTime(e.clientX));
    }

    function handleScrubEnd(e: ReactPointerEvent<HTMLDivElement>) {
        if (!scrubbingRef.current) return;
        scrubbingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
    }

    function handleWheel(e: ReactWheelEvent<HTMLDivElement>) {
        const scroller = scrollRef.current;
        if (!scroller) return;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const rect = scroller.getBoundingClientRect();
            const cursorX = e.clientX - rect.left;
            const timeAtCursor = (scroller.scrollLeft + cursorX) / pxPerSec;
            const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
            const nextZoom = clampZoom(pxPerSec * factor);
            setPxPerSec(nextZoom);
            requestAnimationFrame(() => {
                scroller.scrollLeft = Math.max(
                    0,
                    timeAtCursor * nextZoom - cursorX,
                );
            });
        }
    }

    function collectSnapPoints(
        excludeClipId: string,
        excludeGroupId?: string,
    ): number[] {
        const pts = [0, playhead];
        for (const it of items) {
            if (it.clip.id === excludeClipId) continue;
            if (excludeGroupId && it.clip.groupId === excludeGroupId) continue;
            pts.push(it.timelineStart, it.timelineEnd);
        }
        return pts;
    }

    function findTargetTrackId(
        clientY: number,
        kind: TrackKind,
        fallbackTrackId: string,
    ): string {
        for (const track of orderedTracks) {
            if (track.kind !== kind) continue;
            const el = laneRefs.current.get(track.id);
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            if (clientY >= rect.top && clientY <= rect.bottom) {
                return track.id;
            }
        }
        return fallbackTrackId;
    }

    function startClipDrag(
        e: ReactPointerEvent<HTMLButtonElement>,
        item: ResolvedTimelineClip,
    ) {
        e.stopPropagation();
        if (e.button !== 0) return;
        const additive = e.shiftKey;
        onSelectClip(item.clip.id, additive);
        if (additive) return;

        const startX = e.clientX;
        const initStart = item.clip.startTime;
        const clipDuration = item.duration;
        const snapPoints = collectSnapPoints(item.clip.id, item.clip.groupId);
        const snapSec = SNAP_THRESHOLD_PX / pxPerSec;
        let moved = false;

        function onMove(ev: globalThis.PointerEvent) {
            const dx = ev.clientX - startX;
            if (!moved && Math.abs(dx) < 4) return;
            if (!moved) {
                moved = true;
                onInteractionStart();
            }

            let nextStart = Math.max(0, initStart + dx / pxPerSec);
            let snappedAt: number | null = null;

            let bestDist = snapSec;
            for (const pt of snapPoints) {
                const dStart = Math.abs(nextStart - pt);
                if (dStart < bestDist) {
                    bestDist = dStart;
                    nextStart = pt;
                    snappedAt = pt;
                }
                const dEnd = Math.abs(nextStart + clipDuration - pt);
                if (dEnd < bestDist) {
                    bestDist = dEnd;
                    nextStart = Math.max(0, pt - clipDuration);
                    snappedAt = pt;
                }
            }

            setSnapGuideTime(snappedAt);
            const targetTrackId = findTargetTrackId(
                ev.clientY,
                item.clip.kind,
                item.clip.trackId,
            );
            onMoveClipTo(
                item.clip.id,
                targetTrackId,
                Math.round(nextStart * 100) / 100,
            );
        }

        function onUp(ev: globalThis.PointerEvent) {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            setSnapGuideTime(null);
            if (!moved) {
                onSeek(clientXToTime(ev.clientX));
            }
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    function startTrimDrag(
        e: ReactPointerEvent<HTMLButtonElement>,
        item: ResolvedTimelineClip,
        edge: "start" | "end",
    ) {
        e.stopPropagation();
        onSelectClip(item.clip.id, false);
        onInteractionStart();

        const startX = e.clientX;
        const initTimelineStart = item.clip.startTime;
        const initTrimStart = item.clip.trimStart;
        const initTrimEnd = item.clip.trimEnd;
        const maxDuration = item.asset.duration;

        e.currentTarget.setPointerCapture(e.pointerId);

        function onMove(ev: globalThis.PointerEvent) {
            const deltaSec = (ev.clientX - startX) / pxPerSec;
            if (edge === "start") {
                const minDelta = Math.max(-initTrimStart, -initTimelineStart);
                const maxDelta =
                    initTrimEnd - initTrimStart - MIN_CLIP_DURATION;
                const clampedDelta = Math.max(
                    minDelta,
                    Math.min(maxDelta, deltaSec),
                );
                const nextStartTime =
                    Math.round((initTimelineStart + clampedDelta) * 100) / 100;
                const nextTrimStart =
                    Math.round((initTrimStart + clampedDelta) * 100) / 100;
                onTrimClip(
                    item.clip.id,
                    nextStartTime,
                    nextTrimStart,
                    initTrimEnd,
                );
            } else {
                const nextTrimEnd = Math.min(
                    maxDuration,
                    Math.max(
                        initTrimStart + MIN_CLIP_DURATION,
                        initTrimEnd + deltaSec,
                    ),
                );
                onTrimClip(
                    item.clip.id,
                    initTimelineStart,
                    initTrimStart,
                    Math.round(nextTrimEnd * 100) / 100,
                );
            }
        }

        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    const playheadX = Math.max(0, playhead * pxPerSec);

    return (
        <div className="space-y-2 select-none">
            {/* Timeline controls: add track + zoom */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => onAddTrack("video")}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-700 px-2 py-0.5 text-xs text-gray-300 hover:border-gray-500 hover:text-white"
                    >
                        <LuPlus className="h-3 w-3" />
                        <span>映像レイヤー</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onAddTrack("audio")}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-700 px-2 py-0.5 text-xs text-gray-300 hover:border-gray-500 hover:text-white"
                    >
                        <LuPlus className="h-3 w-3" />
                        <span>音声レイヤー</span>
                    </button>
                </div>

                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        title="縮小"
                        aria-label="縮小"
                        onClick={() => setPxPerSec((z) => clampZoom(z / 1.35))}
                        className="cursor-pointer rounded p-1 text-gray-400 hover:bg-gray-800 hover:text-white"
                    >
                        <LuMinus className="h-3.5 w-3.5" />
                    </button>
                    <input
                        type="range"
                        aria-label="タイムラインズーム"
                        min={MIN_PX_PER_SEC}
                        max={MAX_PX_PER_SEC}
                        step={5}
                        value={Math.round(pxPerSec)}
                        onChange={(e) => setPxPerSec(Number(e.target.value))}
                        className="w-24 accent-sky-300"
                    />
                    <button
                        type="button"
                        title="拡大"
                        aria-label="拡大"
                        onClick={() => setPxPerSec((z) => clampZoom(z * 1.35))}
                        className="cursor-pointer rounded p-1 text-gray-400 hover:bg-gray-800 hover:text-white"
                    >
                        <LuPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                        type="button"
                        title="全体を表示"
                        aria-label="全体を表示"
                        disabled={totalDuration <= 0}
                        onClick={handleFit}
                        className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded border border-gray-700 px-2 py-0.5 text-xs text-gray-300 hover:border-gray-500 hover:text-white disabled:opacity-30"
                    >
                        <LuMaximize2 className="h-3 w-3" />
                        <span>全体</span>
                    </button>
                </div>
            </div>

            {/* Timeline frame */}
            <div className="flex overflow-hidden rounded-md border border-gray-700 bg-gray-950">
                {/* Pinned Left Track Headers */}
                <div className="w-20 shrink-0 border-r border-gray-700 bg-gray-900">
                    <div className="h-7 border-b border-gray-700" />
                    {orderedTracks.map((track, idx) => {
                        const isFirstAudio =
                            track.kind === "audio" &&
                            orderedTracks[idx - 1]?.kind === "video";
                        const laneHeight =
                            track.kind === "video"
                                ? VIDEO_LANE_HEIGHT
                                : AUDIO_LANE_HEIGHT;
                        const disabled =
                            track.kind === "video"
                                ? Boolean(track.hidden)
                                : Boolean(track.muted);
                        return (
                            <div
                                key={track.id}
                                style={{ height: `${laneHeight}px` }}
                                className={`flex items-center justify-between border-b border-gray-800 px-2.5 last:border-b-0 ${
                                    isFirstAudio
                                        ? "border-t border-t-gray-600"
                                        : ""
                                }`}
                            >
                                <span
                                    className={`font-mono text-xs font-medium ${
                                        disabled
                                            ? "text-gray-600"
                                            : "text-gray-300"
                                    }`}
                                >
                                    {track.name}
                                </span>
                                <button
                                    type="button"
                                    title={
                                        track.kind === "video"
                                            ? disabled
                                                ? "表示"
                                                : "非表示"
                                            : disabled
                                              ? "ミュート解除"
                                              : "ミュート"
                                    }
                                    aria-label={`${track.name} 切替`}
                                    onClick={() => onToggleTrackFlag(track.id)}
                                    className={`cursor-pointer rounded p-1 hover:bg-gray-800 ${
                                        disabled
                                            ? "text-gray-600"
                                            : "text-gray-400 hover:text-white"
                                    }`}
                                >
                                    {track.kind === "video" ? (
                                        disabled ? (
                                            <LuEyeOff className="h-3.5 w-3.5" />
                                        ) : (
                                            <LuEye className="h-3.5 w-3.5" />
                                        )
                                    ) : disabled ? (
                                        <LuVolumeX className="h-3.5 w-3.5" />
                                    ) : (
                                        <LuVolume2 className="h-3.5 w-3.5" />
                                    )}
                                </button>
                            </div>
                        );
                    })}
                </div>

                {/* Scrollable Timeline Viewport */}
                <div
                    ref={scrollRef}
                    onWheel={handleWheel}
                    className="relative flex-1 overflow-x-auto overflow-y-hidden"
                >
                    <div
                        ref={contentRef}
                        style={{ width: `${timelineWidth}px` }}
                        className="relative"
                    >
                        {/* Time Ruler */}
                        <div
                            onPointerDown={handleScrubStart}
                            onPointerMove={handleScrubMove}
                            onPointerUp={handleScrubEnd}
                            onPointerCancel={handleScrubEnd}
                            className="relative h-7 cursor-ew-resize border-b border-gray-700 bg-gray-900/70"
                        >
                            {minorTicks.map((t) => (
                                <div
                                    key={`m-${t}`}
                                    style={{ left: `${t * pxPerSec}px` }}
                                    className="pointer-events-none absolute bottom-0 h-1.5 w-px bg-gray-700"
                                />
                            ))}
                            {majorTicks.map((t) => (
                                <div
                                    key={`M-${t}`}
                                    style={{ left: `${t * pxPerSec}px` }}
                                    className="pointer-events-none absolute inset-y-0 border-l border-gray-600"
                                >
                                    <span className="pl-1 font-mono text-[11px] leading-5 text-gray-400">
                                        {formatRulerTime(t, major)}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {/* Track Lanes */}
                        {orderedTracks.map((track, idx) => {
                            const isFirstAudio =
                                track.kind === "audio" &&
                                orderedTracks[idx - 1]?.kind === "video";
                            const laneHeight =
                                track.kind === "video"
                                    ? VIDEO_LANE_HEIGHT
                                    : AUDIO_LANE_HEIGHT;
                            const trackItems = items.filter(
                                (it) => it.clip.trackId === track.id,
                            );
                            const dimmed =
                                track.kind === "video"
                                    ? Boolean(track.hidden)
                                    : Boolean(track.muted);

                            return (
                                <div
                                    key={track.id}
                                    ref={(el) => {
                                        if (el) {
                                            laneRefs.current.set(track.id, el);
                                        } else {
                                            laneRefs.current.delete(track.id);
                                        }
                                    }}
                                    style={{ height: `${laneHeight}px` }}
                                    onPointerDown={handleScrubStart}
                                    onPointerMove={handleScrubMove}
                                    onPointerUp={handleScrubEnd}
                                    onPointerCancel={handleScrubEnd}
                                    onDragOver={(e) =>
                                        handleLaneDragOver(e, track.id)
                                    }
                                    onDragLeave={(e) => {
                                        if (
                                            !e.currentTarget.contains(
                                                e.relatedTarget as Node | null,
                                            )
                                        ) {
                                            setDropPreview((prev) =>
                                                prev?.trackId === track.id
                                                    ? null
                                                    : prev,
                                            );
                                        }
                                    }}
                                    onDrop={(e) => handleLaneDrop(e, track.id)}
                                    className={`relative border-b border-gray-800 last:border-b-0 ${
                                        isFirstAudio
                                            ? "border-t border-t-gray-600"
                                            : ""
                                    } ${
                                        dropPreview?.trackId === track.id
                                            ? "bg-sky-300/10"
                                            : track.kind === "audio"
                                              ? "bg-gray-950/70"
                                              : "bg-gray-950"
                                    }`}
                                >
                                    {majorTicks.map((t) => (
                                        <div
                                            key={`g-${track.id}-${t}`}
                                            style={{
                                                left: `${t * pxPerSec}px`,
                                            }}
                                            className="pointer-events-none absolute inset-y-0 w-px bg-gray-800/60"
                                        />
                                    ))}

                                    {trackItems.map((item) => {
                                        const leftPx =
                                            item.timelineStart * pxPerSec;
                                        const widthPx = Math.max(
                                            8,
                                            item.duration * pxPerSec,
                                        );
                                        const isSelected = selectedClipIds.has(
                                            item.clip.id,
                                        );
                                        const isGroupPeer =
                                            !isSelected &&
                                            Boolean(item.clip.groupId) &&
                                            selectedGroupIds.has(
                                                item.clip.groupId ?? "",
                                            );

                                        return (
                                            <div
                                                key={item.clip.id}
                                                onContextMenu={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onClipContextMenu(
                                                        item.clip.id,
                                                        e.clientX,
                                                        e.clientY,
                                                    );
                                                }}
                                                style={{
                                                    left: `${leftPx}px`,
                                                    width: `${widthPx}px`,
                                                }}
                                                className={`group absolute inset-y-1 overflow-hidden rounded border bg-gray-900 ${
                                                    dimmed ? "opacity-40" : ""
                                                } ${
                                                    isSelected
                                                        ? "z-10 border-sky-300 ring-1 ring-sky-300/60"
                                                        : isGroupPeer
                                                          ? "z-10 border-sky-300/60"
                                                          : "border-gray-600 hover:border-gray-400"
                                                }`}
                                            >
                                                <button
                                                    type="button"
                                                    aria-label={item.asset.name}
                                                    onPointerDown={(e) =>
                                                        startClipDrag(e, item)
                                                    }
                                                    className="absolute inset-0 h-full w-full cursor-grab text-left active:cursor-grabbing"
                                                >
                                                    {track.kind === "video" ? (
                                                        <div className="pointer-events-none flex h-full w-full opacity-55">
                                                            {item.asset
                                                                .thumbnails
                                                                .length > 0 ? (
                                                                item.asset.thumbnails.map(
                                                                    (
                                                                        src,
                                                                        i,
                                                                    ) => (
                                                                        <div
                                                                            key={
                                                                                i
                                                                            }
                                                                            style={{
                                                                                backgroundImage: `url(${src})`,
                                                                            }}
                                                                            className="h-full min-w-0 flex-1 bg-cover bg-center"
                                                                        />
                                                                    ),
                                                                )
                                                            ) : (
                                                                <div className="h-full w-full bg-gray-800" />
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <div className="pointer-events-none flex h-full w-full items-center bg-sky-300/10 px-2">
                                                            <div className="h-px w-full bg-sky-300/35" />
                                                        </div>
                                                    )}

                                                    {widthPx >= 44 && (
                                                        <div className="pointer-events-none absolute inset-x-1.5 top-1 flex items-center justify-between gap-1">
                                                            <span className="inline-flex min-w-0 items-center gap-1 rounded bg-gray-950/80 px-1 py-0.5 text-xs text-white">
                                                                {item.clip
                                                                    .groupId && (
                                                                    <LuLink2 className="h-3 w-3 shrink-0 text-sky-300" />
                                                                )}
                                                                <span className="truncate">
                                                                    {
                                                                        item
                                                                            .asset
                                                                            .name
                                                                    }
                                                                </span>
                                                            </span>
                                                            {widthPx >= 96 && (
                                                                <span className="shrink-0 rounded bg-gray-950/80 px-1 py-0.5 font-mono text-[11px] text-gray-300">
                                                                    {item.duration.toFixed(
                                                                        1,
                                                                    )}
                                                                    s
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </button>

                                                <button
                                                    type="button"
                                                    title="開始位置をトリム"
                                                    aria-label="開始位置をトリム"
                                                    onPointerDown={(e) =>
                                                        startTrimDrag(
                                                            e,
                                                            item,
                                                            "start",
                                                        )
                                                    }
                                                    className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-sky-300/0 transition-colors hover:bg-sky-300/80 group-hover:bg-sky-300/30"
                                                />
                                                <button
                                                    type="button"
                                                    title="終了位置をトリム"
                                                    aria-label="終了位置をトリム"
                                                    onPointerDown={(e) =>
                                                        startTrimDrag(
                                                            e,
                                                            item,
                                                            "end",
                                                        )
                                                    }
                                                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-sky-300/0 transition-colors hover:bg-sky-300/80 group-hover:bg-sky-300/30"
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}

                        {/* Drop Guide */}
                        {dropPreview && (
                            <div
                                style={{
                                    left: `${dropPreview.time * pxPerSec}px`,
                                }}
                                className="pointer-events-none absolute inset-y-0 z-30 w-0.5 -translate-x-1/2 bg-sky-300"
                            />
                        )}

                        {/* Snap Guide */}
                        {snapGuideTime !== null && (
                            <div
                                style={{
                                    left: `${snapGuideTime * pxPerSec}px`,
                                }}
                                className="pointer-events-none absolute inset-y-0 z-20 w-px bg-gray-300/70"
                            />
                        )}

                        {/* Playhead spanning ruler + all tracks */}
                        {totalDuration > 0 && (
                            <div
                                style={{ left: `${playheadX}px` }}
                                className="pointer-events-none absolute inset-y-0 z-30 w-px -translate-x-1/2 bg-sky-300"
                            >
                                <div className="h-3 w-2.5 -translate-x-[4.5px] rounded-b-sm bg-sky-300" />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
