"use client";

import {
    type PointerEvent as ReactPointerEvent,
    type RefObject,
    useEffect,
    useRef,
    useState,
} from "react";
import {
    LuChevronLeft,
    LuChevronRight,
    LuFilm,
    LuPause,
    LuPlay,
    LuScissors,
    LuSkipBack,
} from "react-icons/lu";
import { round2 } from "./timelineOps";
import {
    type ResolvedTimelineClip,
    type TimelineClip,
    formatTimecode,
} from "./types";

function SyncedVideoLayer({
    item,
    playhead,
    playing,
}: {
    item: ResolvedTimelineClip;
    playhead: number;
    playing: boolean;
}) {
    const ref = useRef<HTMLVideoElement | null>(null);
    const targetSrcTime = Math.min(
        item.clip.trimEnd,
        Math.max(
            item.clip.trimStart,
            item.clip.trimStart + (playhead - item.timelineStart),
        ),
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const drift = Math.abs(el.currentTime - targetSrcTime);
        if (el.readyState >= 1 && (!playing || drift > 0.18)) {
            el.currentTime = targetSrcTime;
        }
        if (playing) {
            if (el.paused) {
                void el.play().catch(() => {});
            }
        } else if (!el.paused) {
            el.pause();
        }
    }, [playing, targetSrcTime]);

    return (
        <video
            ref={ref}
            src={item.asset.url}
            muted
            playsInline
            onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = targetSrcTime;
                if (playing) {
                    void e.currentTarget.play().catch(() => {});
                }
            }}
            style={{
                opacity: item.clip.opacity,
                transform: `translate(${item.clip.x * 100}%, ${item.clip.y * 100}%) rotate(${item.clip.rotation}deg) scale(${item.clip.scale})`,
            }}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        >
            <track kind="captions" />
        </video>
    );
}

export function SyncedAudioLayer({
    item,
    playhead,
    playing,
}: {
    item: ResolvedTimelineClip;
    playhead: number;
    playing: boolean;
}) {
    const ref = useRef<HTMLAudioElement | null>(null);
    const targetSrcTime = Math.min(
        item.clip.trimEnd,
        Math.max(
            item.clip.trimStart,
            item.clip.trimStart + (playhead - item.timelineStart),
        ),
    );

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.volume = Math.min(1, Math.max(0, item.clip.volume));
        const drift = Math.abs(el.currentTime - targetSrcTime);
        if (el.readyState >= 1 && (!playing || drift > 0.18)) {
            el.currentTime = targetSrcTime;
        }
        if (playing) {
            if (el.paused) {
                void el.play().catch(() => {});
            }
        } else if (!el.paused) {
            el.pause();
        }
    }, [playing, targetSrcTime, item.clip.volume]);

    return (
        <audio
            ref={ref}
            src={item.asset.url}
            onLoadedMetadata={(e) => {
                e.currentTarget.volume = Math.min(
                    1,
                    Math.max(0, item.clip.volume),
                );
                e.currentTarget.currentTime = targetSrcTime;
                if (playing) {
                    void e.currentTarget.play().catch(() => {});
                }
            }}
        >
            <track kind="captions" />
        </audio>
    );
}

function PreviewTransformOverlay({
    item,
    canvasWidth,
    canvasHeight,
    containerRef,
    onInteractionStart,
    onTransformChange,
}: {
    item: ResolvedTimelineClip;
    canvasWidth: number;
    canvasHeight: number;
    containerRef: RefObject<HTMLDivElement | null>;
    onInteractionStart: () => void;
    onTransformChange: (patch: Partial<TimelineClip>) => void;
}) {
    const [hud, setHud] = useState<string | null>(null);

    const srcAspect =
        item.asset.width > 0 && item.asset.height > 0
            ? item.asset.width / item.asset.height
            : 16 / 9;
    const dstAspect = canvasWidth / Math.max(1, canvasHeight);
    const baseW = srcAspect > dstAspect ? 100 : (srcAspect / dstAspect) * 100;
    const baseH = srcAspect > dstAspect ? (dstAspect / srcAspect) * 100 : 100;

    function getCenterPx(): { cx: number; cy: number; rect: DOMRect } | null {
        const el = containerRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * (0.5 + item.clip.x);
        const cy = rect.top + rect.height * (0.5 + item.clip.y);
        return { cx, cy, rect };
    }

    function startMove(e: ReactPointerEvent<HTMLDivElement>) {
        if (e.button !== 0) return;
        e.stopPropagation();
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const initX = item.clip.x;
        const initY = item.clip.y;
        let started = false;

        function onMove(ev: globalThis.PointerEvent) {
            const dx = (ev.clientX - startX) / Math.max(1, rect.width);
            const dy = (ev.clientY - startY) / Math.max(1, rect.height);
            if (
                !started &&
                Math.abs(ev.clientX - startX) < 2 &&
                Math.abs(ev.clientY - startY) < 2
            ) {
                return;
            }
            if (!started) {
                started = true;
                onInteractionStart();
            }
            const nx = round2(Math.min(1, Math.max(-1, initX + dx)));
            const ny = round2(Math.min(1, Math.max(-1, initY + dy)));
            setHud(`${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%`);
            onTransformChange({ x: nx, y: ny });
        }

        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            setHud(null);
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    function startScale(e: ReactPointerEvent<HTMLButtonElement>) {
        if (e.button !== 0) return;
        e.stopPropagation();
        const info = getCenterPx();
        if (!info) return;
        const initDist = Math.max(
            8,
            Math.hypot(e.clientX - info.cx, e.clientY - info.cy),
        );
        const initScale = item.clip.scale;
        onInteractionStart();

        function onMove(ev: globalThis.PointerEvent) {
            if (!info) return;
            const dist = Math.max(
                4,
                Math.hypot(ev.clientX - info.cx, ev.clientY - info.cy),
            );
            const nextScale = round2(
                Math.min(4, Math.max(0.1, initScale * (dist / initDist))),
            );
            setHud(`${Math.round(nextScale * 100)}%`);
            onTransformChange({ scale: nextScale });
        }

        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            setHud(null);
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    function startRotate(e: ReactPointerEvent<HTMLButtonElement>) {
        if (e.button !== 0) return;
        e.stopPropagation();
        const info = getCenterPx();
        if (!info) return;
        const startAngle = Math.atan2(e.clientY - info.cy, e.clientX - info.cx);
        const initRotation = item.clip.rotation;
        onInteractionStart();

        function onMove(ev: globalThis.PointerEvent) {
            if (!info) return;
            const angle = Math.atan2(
                ev.clientY - info.cy,
                ev.clientX - info.cx,
            );
            let deg = initRotation + ((angle - startAngle) * 180) / Math.PI;
            if (ev.shiftKey) {
                deg = Math.round(deg / 15) * 15;
            } else {
                deg = Math.round(deg);
            }
            deg = ((((deg + 180) % 360) + 360) % 360) - 180;
            setHud(`${deg}°`);
            onTransformChange({ rotation: deg });
        }

        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            setHud(null);
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
                onPointerDown={startMove}
                style={{
                    width: `${baseW}%`,
                    height: `${baseH}%`,
                    left: `${(100 - baseW) / 2}%`,
                    top: `${(100 - baseH) / 2}%`,
                    transform: `translate(${item.clip.x * 100}%, ${item.clip.y * 100}%) rotate(${item.clip.rotation}deg) scale(${item.clip.scale})`,
                }}
                className="pointer-events-auto absolute cursor-move border border-sky-300/80"
            >
                <div className="pointer-events-none absolute -top-6 left-1/2 h-6 w-px -translate-x-1/2 bg-sky-300/80" />
                <button
                    type="button"
                    title="ドラッグして回転 (Shiftで15°刻み)"
                    aria-label="回転"
                    onPointerDown={startRotate}
                    className="absolute -top-8 left-1/2 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full border border-sky-300 bg-gray-950 hover:bg-sky-300 active:cursor-grabbing"
                />

                <button
                    type="button"
                    title="ドラッグして拡大縮小"
                    aria-label="左上から拡大縮小"
                    onPointerDown={startScale}
                    className="absolute -top-1.5 -left-1.5 h-3 w-3 cursor-nwse-resize border border-sky-300 bg-gray-950 hover:bg-sky-300"
                />
                <button
                    type="button"
                    title="ドラッグして拡大縮小"
                    aria-label="右上から拡大縮小"
                    onPointerDown={startScale}
                    className="absolute -top-1.5 -right-1.5 h-3 w-3 cursor-nesw-resize border border-sky-300 bg-gray-950 hover:bg-sky-300"
                />
                <button
                    type="button"
                    title="ドラッグして拡大縮小"
                    aria-label="左下から拡大縮小"
                    onPointerDown={startScale}
                    className="absolute -bottom-1.5 -left-1.5 h-3 w-3 cursor-nesw-resize border border-sky-300 bg-gray-950 hover:bg-sky-300"
                />
                <button
                    type="button"
                    title="ドラッグして拡大縮小"
                    aria-label="右下から拡大縮小"
                    onPointerDown={startScale}
                    className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize border border-sky-300 bg-gray-950 hover:bg-sky-300"
                />
            </div>

            {hud && (
                <div className="absolute top-2 right-2 rounded bg-gray-950/85 px-2 py-0.5 font-mono text-xs text-sky-200">
                    {hud}
                </div>
            )}
        </div>
    );
}

interface PreviewMonitorProps {
    activeVideoItems: readonly ResolvedTimelineClip[];
    hasAnyItems: boolean;
    canvasWidth: number;
    canvasHeight: number;
    primarySelectedId: string | null;
    playhead: number;
    totalDuration: number;
    playing: boolean;
    canSplit: boolean;
    onSeek: (time: number) => void;
    onStepFrames: (deltaFrames: number) => void;
    onTogglePlay: () => void;
    onSplit: () => void;
    onInteractionStart: () => void;
    onTransformChange: (patch: Partial<TimelineClip>) => void;
}

export function PreviewMonitor({
    activeVideoItems,
    hasAnyItems,
    canvasWidth,
    canvasHeight,
    primarySelectedId,
    playhead,
    totalDuration,
    playing,
    canSplit,
    onSeek,
    onStepFrames,
    onTogglePlay,
    onSplit,
    onInteractionStart,
    onTransformChange,
}: PreviewMonitorProps) {
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const activeSelectedVideo = activeVideoItems.find(
        (it) => it.clip.id === primarySelectedId,
    );

    return (
        <section className="flex flex-col rounded-lg border border-gray-700 p-3">
            <div className="flex max-h-[60vh] w-full items-center justify-center rounded-md bg-black/50">
                <div
                    ref={viewportRef}
                    style={{ aspectRatio: `${canvasWidth} / ${canvasHeight}` }}
                    className="relative flex max-h-[60vh] max-w-full flex-1 items-center justify-center overflow-hidden rounded-md bg-black"
                >
                    {activeVideoItems.map((item) => (
                        <SyncedVideoLayer
                            key={item.clip.id}
                            item={item}
                            playhead={playhead}
                            playing={playing}
                        />
                    ))}
                    {activeSelectedVideo && !playing && (
                        <PreviewTransformOverlay
                            item={activeSelectedVideo}
                            canvasWidth={canvasWidth}
                            canvasHeight={canvasHeight}
                            containerRef={viewportRef}
                            onInteractionStart={onInteractionStart}
                            onTransformChange={onTransformChange}
                        />
                    )}
                    {activeVideoItems.length === 0 && !hasAnyItems && (
                        <LuFilm className="h-8 w-8 text-gray-700" />
                    )}
                </div>
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <span className="font-mono text-xs text-gray-300">
                    {formatTimecode(playhead)}
                    <span className="text-gray-500">
                        {" "}
                        / {formatTimecode(totalDuration)}
                    </span>
                </span>

                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        title="先頭へ"
                        aria-label="先頭へ"
                        disabled={totalDuration <= 0}
                        onClick={() => onSeek(0)}
                        className="cursor-pointer rounded-md p-1.5 text-gray-300 hover:bg-gray-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <LuSkipBack className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        title="-1フレーム (←)"
                        aria-label="-1フレーム"
                        disabled={totalDuration <= 0}
                        onClick={() => onStepFrames(-1)}
                        className="cursor-pointer rounded-md p-1.5 text-gray-300 hover:bg-gray-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <LuChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        title="再生 / 一時停止 (Space)"
                        aria-label="再生または一時停止"
                        disabled={totalDuration <= 0}
                        onClick={onTogglePlay}
                        className="cursor-pointer rounded-md border border-sky-300/70 bg-sky-300/15 p-2 text-sky-200 hover:border-sky-300 hover:bg-sky-300/25 disabled:cursor-not-allowed disabled:border-gray-700 disabled:bg-transparent disabled:text-gray-500"
                    >
                        {playing ? (
                            <LuPause className="h-4 w-4" />
                        ) : (
                            <LuPlay className="h-4 w-4 translate-x-px" />
                        )}
                    </button>
                    <button
                        type="button"
                        title="+1フレーム (→)"
                        aria-label="+1フレーム"
                        disabled={totalDuration <= 0}
                        onClick={() => onStepFrames(1)}
                        className="cursor-pointer rounded-md p-1.5 text-gray-300 hover:bg-gray-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <LuChevronRight className="h-4 w-4" />
                    </button>
                </div>

                <div className="flex justify-end">
                    <button
                        type="button"
                        title="再生位置で分割 (S)"
                        aria-label="再生位置で分割"
                        disabled={!canSplit}
                        onClick={onSplit}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-600 px-2.5 py-1.5 text-xs text-white hover:border-gray-400 disabled:cursor-not-allowed disabled:border-gray-800 disabled:text-gray-600"
                    >
                        <LuScissors className="h-3.5 w-3.5" />
                        <span>分割</span>
                    </button>
                </div>
            </div>
        </section>
    );
}
