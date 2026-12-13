"use client";

import {
    LuCopy,
    LuLink2,
    LuRotateCw,
    LuTrash2,
    LuUnlink2,
} from "react-icons/lu";
import { MIN_CLIP_DURATION, round2 } from "./timelineOps";
import type { ResolvedTimelineClip, TimelineClip } from "./types";

const NUM_INPUT_CLS =
    "w-14 rounded-md border border-gray-600 bg-gray-950 px-1.5 py-0.5 font-mono text-white focus:outline-2 focus:outline-sky-300";

interface ClipInspectorBarProps {
    selectedCount: number;
    selectedItem: ResolvedTimelineClip | null;
    onMoveStart: (startTime: number) => void;
    onTrim: (trimStart: number, trimEnd: number) => void;
    onUpdateClip: (patch: Partial<TimelineClip>) => void;
    onGroup: () => void;
    onUngroup: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
}

export function ClipInspectorBar({
    selectedCount,
    selectedItem,
    onMoveStart,
    onTrim,
    onUpdateClip,
    onGroup,
    onUngroup,
    onDuplicate,
    onDelete,
}: ClipInspectorBarProps) {
    const isTransformed =
        selectedItem !== null &&
        (selectedItem.clip.scale !== 1 ||
            selectedItem.clip.rotation !== 0 ||
            selectedItem.clip.x !== 0 ||
            selectedItem.clip.y !== 0 ||
            selectedItem.clip.opacity !== 1);

    return (
        <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2">
            <span className="truncate text-xs text-gray-400">
                {selectedCount > 1
                    ? `${selectedCount} 件選択中`
                    : selectedItem
                      ? `${selectedItem.clip.kind === "video" ? "映像" : "音声"} · ${selectedItem.asset.name}`
                      : "タイムライン"}
            </span>

            {selectedItem && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                    <label className="inline-flex items-center gap-1">
                        <span>開始</span>
                        <input
                            type="number"
                            step={0.1}
                            min={0}
                            value={selectedItem.clip.startTime}
                            onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                onMoveStart(round2(Math.max(0, val)));
                            }}
                            className="w-16 rounded-md border border-gray-600 bg-gray-950 px-1.5 py-0.5 font-mono text-white focus:outline-2 focus:outline-sky-300"
                        />
                    </label>
                    <label className="inline-flex items-center gap-1">
                        <span>In</span>
                        <input
                            type="number"
                            step={0.05}
                            min={0}
                            max={Math.max(
                                0,
                                selectedItem.clip.trimEnd - MIN_CLIP_DURATION,
                            )}
                            value={selectedItem.clip.trimStart}
                            onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const clamped = round2(
                                    Math.max(
                                        0,
                                        Math.min(
                                            selectedItem.clip.trimEnd -
                                                MIN_CLIP_DURATION,
                                            val,
                                        ),
                                    ),
                                );
                                onTrim(clamped, selectedItem.clip.trimEnd);
                            }}
                            className="w-16 rounded-md border border-gray-600 bg-gray-950 px-1.5 py-0.5 font-mono text-white focus:outline-2 focus:outline-sky-300"
                        />
                    </label>
                    <label className="inline-flex items-center gap-1">
                        <span>Out</span>
                        <input
                            type="number"
                            step={0.05}
                            min={
                                selectedItem.clip.trimStart + MIN_CLIP_DURATION
                            }
                            max={selectedItem.asset.duration}
                            value={selectedItem.clip.trimEnd}
                            onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const clamped = round2(
                                    Math.min(
                                        selectedItem.asset.duration,
                                        Math.max(
                                            selectedItem.clip.trimStart +
                                                MIN_CLIP_DURATION,
                                            val,
                                        ),
                                    ),
                                );
                                onTrim(selectedItem.clip.trimStart, clamped);
                            }}
                            className="w-16 rounded-md border border-gray-600 bg-gray-950 px-1.5 py-0.5 font-mono text-white focus:outline-2 focus:outline-sky-300"
                        />
                    </label>

                    {selectedItem.clip.kind === "video" ? (
                        <>
                            <span className="h-4 w-px bg-gray-700" />
                            <label className="inline-flex items-center gap-1">
                                <span>拡大</span>
                                <input
                                    type="number"
                                    min={10}
                                    max={400}
                                    step={5}
                                    value={Math.round(
                                        selectedItem.clip.scale * 100,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            scale:
                                                Math.min(400, Math.max(10, v)) /
                                                100,
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                                <span>%</span>
                            </label>
                            <label className="inline-flex items-center gap-1">
                                <span>回転</span>
                                <input
                                    type="number"
                                    min={-360}
                                    max={360}
                                    step={1}
                                    value={Math.round(
                                        selectedItem.clip.rotation,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            rotation: Math.min(
                                                360,
                                                Math.max(-360, v),
                                            ),
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                                <span>°</span>
                            </label>
                            <button
                                type="button"
                                title="90°回転"
                                aria-label="90度回転"
                                onClick={() =>
                                    onUpdateClip({
                                        rotation:
                                            (selectedItem.clip.rotation + 90) %
                                            360,
                                    })
                                }
                                className="cursor-pointer rounded-md p-1 text-gray-300 hover:bg-gray-800 hover:text-white"
                            >
                                <LuRotateCw className="h-3.5 w-3.5" />
                            </button>
                            <label className="inline-flex items-center gap-1">
                                <span>X</span>
                                <input
                                    type="number"
                                    min={-100}
                                    max={100}
                                    step={5}
                                    value={Math.round(
                                        selectedItem.clip.x * 100,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            x:
                                                Math.min(
                                                    100,
                                                    Math.max(-100, v),
                                                ) / 100,
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                            </label>
                            <label className="inline-flex items-center gap-1">
                                <span>Y</span>
                                <input
                                    type="number"
                                    min={-100}
                                    max={100}
                                    step={5}
                                    value={Math.round(
                                        selectedItem.clip.y * 100,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            y:
                                                Math.min(
                                                    100,
                                                    Math.max(-100, v),
                                                ) / 100,
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                            </label>
                            <label className="inline-flex items-center gap-1">
                                <span>不透明度</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={Math.round(
                                        selectedItem.clip.opacity * 100,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            opacity:
                                                Math.min(100, Math.max(0, v)) /
                                                100,
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                            </label>
                            {isTransformed && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onUpdateClip({
                                            scale: 1,
                                            rotation: 0,
                                            x: 0,
                                            y: 0,
                                            opacity: 1,
                                        })
                                    }
                                    className="cursor-pointer rounded border border-gray-700 px-1.5 py-0.5 text-xs text-gray-300 hover:border-gray-500 hover:text-white"
                                >
                                    リセット
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <span className="h-4 w-px bg-gray-700" />
                            <label className="inline-flex items-center gap-1">
                                <span>音量</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={200}
                                    step={10}
                                    value={Math.round(
                                        selectedItem.clip.volume * 100,
                                    )}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        onUpdateClip({
                                            volume:
                                                Math.min(200, Math.max(0, v)) /
                                                100,
                                        });
                                    }}
                                    className={NUM_INPUT_CLS}
                                />
                            </label>
                        </>
                    )}

                    <span className="h-4 w-px bg-gray-700" />

                    {selectedCount >= 2 && (
                        <button
                            type="button"
                            title="選択クリップをグループ化"
                            aria-label="グループ化"
                            onClick={onGroup}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-600 px-2 py-0.5 text-xs text-white hover:border-gray-400"
                        >
                            <LuLink2 className="h-3.5 w-3.5" />
                            <span>グループ化</span>
                        </button>
                    )}
                    {selectedItem.clip.groupId && (
                        <button
                            type="button"
                            title="グループ解除"
                            aria-label="グループ解除"
                            onClick={onUngroup}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-600 px-2 py-0.5 text-xs text-gray-200 hover:border-gray-400 hover:text-white"
                        >
                            <LuUnlink2 className="h-3.5 w-3.5" />
                            <span>解除</span>
                        </button>
                    )}

                    <button
                        type="button"
                        title="複製"
                        aria-label="複製"
                        onClick={onDuplicate}
                        className="cursor-pointer rounded-md p-1 text-gray-300 hover:bg-gray-800 hover:text-white"
                    >
                        <LuCopy className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        title="削除 (Del)"
                        aria-label="削除"
                        onClick={onDelete}
                        className="cursor-pointer rounded-md p-1 text-red-300 hover:bg-gray-800 hover:text-red-200"
                    >
                        <LuTrash2 className="h-4 w-4" />
                    </button>
                </div>
            )}
        </div>
    );
}
