"use client";

import { useEffect, useState } from "react";
import { LuVolume2, LuVolumeX, LuX } from "react-icons/lu";
import {
    type ExportValidationResult,
    getContainerMeta,
    validateExportSettings,
} from "./exporter";
import {
    type CompositorPreference,
    type ExportAudioCodecChoice,
    type ExportBitrateMode,
    type ExportContainer,
    type ExportHwAccel,
    type ExportLatencyMode,
    type ExportProgress,
    type ExportSettings,
    type ExportVideoCodec,
    type ScaleFitMode,
    formatBytes,
    formatTimecode,
} from "./types";

interface ExportModalProps {
    open: boolean;
    settings: ExportSettings;
    sourceWidth: number | null;
    sourceHeight: number | null;
    sourceFps: number | null;
    totalDuration: number;
    exporting: boolean;
    exportProgress: ExportProgress | null;
    onChange: (next: ExportSettings) => void;
    onStartExport: () => void;
    onCancelExport: () => void;
    onClose: () => void;
}

const VIDEO_CODEC_OPTIONS: readonly {
    value: ExportVideoCodec;
    label: string;
}[] = [
    { value: "avc", label: "H.264" },
    { value: "hevc", label: "HEVC" },
    { value: "vp9", label: "VP9" },
    { value: "av1", label: "AV1" },
];

const RESOLUTION_PRESETS: readonly {
    label: string;
    width: number;
    height: number;
}[] = [
    { label: "4K", width: 3840, height: 2160 },
    { label: "1080p", width: 1920, height: 1080 },
    { label: "720p", width: 1280, height: 720 },
    { label: "480p", width: 854, height: 480 },
];

function even(n: number): number {
    return Math.max(2, Math.floor(n / 2) * 2);
}

const SELECT_CLS =
    "w-full rounded-md border border-gray-600 bg-gray-950 px-2.5 py-1.5 text-sm text-white focus:outline-2 focus:outline-sky-300 disabled:opacity-40";

export function ExportModal({
    open,
    settings,
    sourceWidth,
    sourceHeight,
    sourceFps,
    totalDuration,
    exporting,
    exportProgress,
    onChange,
    onStartExport,
    onCancelExport,
    onClose,
}: ExportModalProps) {
    const [validation, setValidation] = useState<ExportValidationResult | null>(
        null,
    );

    useEffect(() => {
        if (!open) return;
        let active = true;
        void validateExportSettings(settings).then((res) => {
            if (active) setValidation(res);
        });
        return () => {
            active = false;
        };
    }, [open, settings]);

    useEffect(() => {
        if (!open) return;
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape" && !exporting) {
                onClose();
            }
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open, exporting, onClose]);

    if (!open) return null;

    const meta = getContainerMeta(settings.container);

    function update<K extends keyof ExportSettings>(
        key: K,
        value: ExportSettings[K],
    ) {
        onChange({ ...settings, [key]: value });
    }

    function handleContainerChange(container: ExportContainer) {
        const nextMeta = getContainerMeta(container);
        const nextVideoCodec = nextMeta.videoCodecs.includes(
            settings.videoCodec,
        )
            ? settings.videoCodec
            : nextMeta.videoCodecs[0];
        const nextAudioCodec: ExportAudioCodecChoice =
            settings.audioCodec === "auto" ||
            nextMeta.audioCodecs.includes(settings.audioCodec)
                ? settings.audioCodec
                : nextMeta.audioCodecs[0];
        onChange({
            ...settings,
            container,
            videoCodec: nextVideoCodec,
            audioCodec: nextAudioCodec,
        });
    }

    const totalBitsPerSec =
        settings.bitrateMbps * 1_000_000 +
        (settings.includeAudio ? settings.audioBitrateKbps * 1000 : 0);
    const estimatedBytes = Math.round((totalBitsPerSec * totalDuration) / 8);

    const canExport =
        !exporting &&
        totalDuration > 0 &&
        validation !== null &&
        validation.containerCompatible &&
        validation.videoSupported &&
        (!settings.includeAudio || validation.audioSupported);

    return (
        <dialog
            open
            aria-modal="true"
            aria-label="書き出し設定"
            className="fixed inset-0 z-50 m-0 flex h-full w-full max-w-none items-center justify-center bg-black/70 p-4 text-gray-300"
        >
            <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-gray-700 bg-gray-900">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-700 px-5 py-3.5">
                    <div className="flex items-center gap-4">
                        <h2 className="text-base font-semibold text-white">
                            書き出し設定
                        </h2>
                        <div className="flex gap-1">
                            {(["mp4", "webm", "mov"] as const).map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    disabled={exporting}
                                    onClick={() => handleContainerChange(c)}
                                    className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium uppercase ${
                                        settings.container === c
                                            ? "border-sky-300/70 bg-sky-300/15 text-sky-200"
                                            : "border-gray-700 text-gray-400 hover:border-gray-500 hover:text-white"
                                    }`}
                                >
                                    {c}
                                </button>
                            ))}
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="閉じる"
                        disabled={exporting}
                        onClick={onClose}
                        className="cursor-pointer rounded-md p-1 text-gray-400 hover:bg-gray-800 hover:text-white disabled:opacity-30"
                    >
                        <LuX className="h-4 w-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="space-y-6 overflow-y-auto px-5 py-5 text-sm">
                    {/* Video */}
                    <section className="space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">
                                映像
                            </span>
                            {validation && (
                                <span
                                    className={`text-xs ${
                                        validation.videoSupported
                                            ? "text-emerald-300"
                                            : "text-red-300"
                                    }`}
                                >
                                    {validation.videoSupported
                                        ? "対応"
                                        : "非対応"}
                                </span>
                            )}
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                            {VIDEO_CODEC_OPTIONS.map((opt) => {
                                const allowed = meta.videoCodecs.includes(
                                    opt.value,
                                );
                                const active =
                                    settings.videoCodec === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        disabled={exporting || !allowed}
                                        onClick={() =>
                                            update("videoCodec", opt.value)
                                        }
                                        className={`cursor-pointer rounded-md border py-1.5 text-sm ${
                                            active
                                                ? "border-sky-300/70 bg-sky-300/15 font-medium text-sky-200"
                                                : "border-gray-700 text-gray-300 hover:border-gray-500 hover:text-white"
                                        } disabled:cursor-not-allowed disabled:opacity-30`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1.5">
                                {sourceWidth && sourceHeight && (
                                    <button
                                        type="button"
                                        disabled={exporting}
                                        onClick={() =>
                                            onChange({
                                                ...settings,
                                                width: even(sourceWidth),
                                                height: even(sourceHeight),
                                            })
                                        }
                                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${
                                            settings.width ===
                                                even(sourceWidth) &&
                                            settings.height ===
                                                even(sourceHeight)
                                                ? "border-sky-300/70 bg-sky-300/15 text-sky-200"
                                                : "border-gray-700 text-gray-400 hover:border-gray-500 hover:text-white"
                                        }`}
                                    >
                                        ソース
                                    </button>
                                )}
                                {RESOLUTION_PRESETS.map((p) => (
                                    <button
                                        key={p.label}
                                        type="button"
                                        disabled={exporting}
                                        onClick={() =>
                                            onChange({
                                                ...settings,
                                                width: p.width,
                                                height: p.height,
                                            })
                                        }
                                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${
                                            settings.width === p.width &&
                                            settings.height === p.height
                                                ? "border-sky-300/70 bg-sky-300/15 text-sky-200"
                                                : "border-gray-700 text-gray-400 hover:border-gray-500 hover:text-white"
                                        }`}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                            <div className="flex items-center gap-1.5 font-mono text-sm">
                                <input
                                    type="number"
                                    aria-label="幅"
                                    min={16}
                                    max={7680}
                                    step={2}
                                    disabled={exporting}
                                    value={settings.width}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (Number.isFinite(v) && v >= 16) {
                                            update("width", even(v));
                                        }
                                    }}
                                    className="w-20 rounded-md border border-gray-600 bg-gray-950 px-2 py-1 text-white focus:outline-2 focus:outline-sky-300"
                                />
                                <span className="text-gray-500">×</span>
                                <input
                                    type="number"
                                    aria-label="高さ"
                                    min={16}
                                    max={4320}
                                    step={2}
                                    disabled={exporting}
                                    value={settings.height}
                                    onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (Number.isFinite(v) && v >= 16) {
                                            update("height", even(v));
                                        }
                                    }}
                                    className="w-20 rounded-md border border-gray-600 bg-gray-950 px-2 py-1 text-white focus:outline-2 focus:outline-sky-300"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    FPS
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.fps}
                                    onChange={(e) =>
                                        update("fps", Number(e.target.value))
                                    }
                                    className={SELECT_CLS}
                                >
                                    {sourceFps &&
                                        ![24, 30, 60].includes(
                                            Math.round(sourceFps),
                                        ) && (
                                            <option
                                                value={Math.round(sourceFps)}
                                            >
                                                {Math.round(sourceFps)} (ソース)
                                            </option>
                                        )}
                                    <option value={24}>24</option>
                                    <option value={30}>30</option>
                                    <option value={60}>60</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    スケーリング
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.scaleMode}
                                    onChange={(e) =>
                                        update(
                                            "scaleMode",
                                            e.target.value as ScaleFitMode,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="contain">Contain</option>
                                    <option value="cover">Cover</option>
                                    <option value="fill">Fill</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    レート制御
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.bitrateMode}
                                    onChange={(e) =>
                                        update(
                                            "bitrateMode",
                                            e.target.value as ExportBitrateMode,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="variable">VBR</option>
                                    <option value="constant">CBR</option>
                                </select>
                            </label>
                        </div>

                        <div>
                            <div className="mb-1 flex items-center justify-between text-xs">
                                <span className="text-gray-400">
                                    ビットレート
                                </span>
                                <span className="font-mono text-white">
                                    {settings.bitrateMbps} Mbps
                                </span>
                            </div>
                            <input
                                type="range"
                                min={1}
                                max={50}
                                step={1}
                                disabled={exporting}
                                value={settings.bitrateMbps}
                                onChange={(e) =>
                                    update(
                                        "bitrateMbps",
                                        Number(e.target.value),
                                    )
                                }
                                className="w-full accent-sky-300"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    キーフレーム
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.keyFrameInterval}
                                    onChange={(e) =>
                                        update(
                                            "keyFrameInterval",
                                            Number(e.target.value),
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value={1}>1s</option>
                                    <option value={2}>2s</option>
                                    <option value={5}>5s</option>
                                    <option value={10}>10s</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    エンコーダ
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.hardwareAcceleration}
                                    onChange={(e) =>
                                        update(
                                            "hardwareAcceleration",
                                            e.target.value as ExportHwAccel,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="no-preference">自動</option>
                                    <option value="prefer-hardware">HW</option>
                                    <option value="prefer-software">SW</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    レイテンシ
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.latencyMode}
                                    onChange={(e) =>
                                        update(
                                            "latencyMode",
                                            e.target.value as ExportLatencyMode,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="quality">品質優先</option>
                                    <option value="realtime">低遅延</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs text-gray-400">
                                    合成
                                </span>
                                <select
                                    disabled={exporting}
                                    value={settings.compositorPreference}
                                    onChange={(e) =>
                                        update(
                                            "compositorPreference",
                                            e.target
                                                .value as CompositorPreference,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="auto">自動</option>
                                    <option value="canvas2d">Canvas2D</option>
                                </select>
                            </label>
                        </div>
                    </section>

                    <hr className="border-gray-700" />

                    {/* Audio */}
                    <section className="space-y-3">
                        <div className="flex items-center justify-between">
                            <button
                                type="button"
                                disabled={exporting}
                                onClick={() =>
                                    update(
                                        "includeAudio",
                                        !settings.includeAudio,
                                    )
                                }
                                className="inline-flex cursor-pointer items-center gap-2 font-semibold text-white"
                            >
                                {settings.includeAudio ? (
                                    <LuVolume2 className="h-4 w-4 text-sky-300" />
                                ) : (
                                    <LuVolumeX className="h-4 w-4 text-gray-500" />
                                )}
                                <span>
                                    音声 {settings.includeAudio ? "" : "(OFF)"}
                                </span>
                            </button>

                            {settings.includeAudio && validation && (
                                <span
                                    className={`text-xs ${
                                        validation.audioSupported
                                            ? "text-emerald-300"
                                            : "text-red-300"
                                    }`}
                                >
                                    {validation.audioSupported &&
                                    validation.resolvedAudioCodec
                                        ? validation.resolvedAudioCodec.toUpperCase()
                                        : "非対応"}
                                </span>
                            )}
                        </div>

                        {settings.includeAudio && (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                <label className="block">
                                    <span className="mb-1 block text-xs text-gray-400">
                                        コーデック
                                    </span>
                                    <select
                                        disabled={exporting}
                                        value={settings.audioCodec}
                                        onChange={(e) =>
                                            update(
                                                "audioCodec",
                                                e.target
                                                    .value as ExportAudioCodecChoice,
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        <option value="auto">自動</option>
                                        {meta.audioCodecs.includes("aac") && (
                                            <option value="aac">AAC</option>
                                        )}
                                        {meta.audioCodecs.includes("opus") && (
                                            <option value="opus">Opus</option>
                                        )}
                                    </select>
                                </label>
                                <label className="block">
                                    <span className="mb-1 block text-xs text-gray-400">
                                        ビットレート
                                    </span>
                                    <select
                                        disabled={exporting}
                                        value={settings.audioBitrateKbps}
                                        onChange={(e) =>
                                            update(
                                                "audioBitrateKbps",
                                                Number(e.target.value),
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        <option value={96}>96 kbps</option>
                                        <option value={128}>128 kbps</option>
                                        <option value={192}>192 kbps</option>
                                        <option value={256}>256 kbps</option>
                                        <option value={320}>320 kbps</option>
                                    </select>
                                </label>
                                <div className="block">
                                    <span className="mb-1 block text-xs text-gray-400">
                                        フォーマット
                                    </span>
                                    <div className="rounded-md border border-gray-700 bg-gray-950/60 px-2.5 py-1.5 font-mono text-sm text-gray-400">
                                        48 kHz · Stereo
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>

                    {settings.container !== "webm" && (
                        <>
                            <hr className="border-gray-700" />
                            <label className="flex items-center gap-2 text-xs text-gray-300">
                                <input
                                    type="checkbox"
                                    disabled={exporting}
                                    checked={settings.fastStart}
                                    onChange={(e) =>
                                        update("fastStart", e.target.checked)
                                    }
                                    className="accent-sky-300"
                                />
                                <span>Fast Start（moov 先頭配置）</span>
                            </label>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-700 px-5 py-3.5">
                    <div className="font-mono text-xs text-gray-400">
                        {formatTimecode(totalDuration)} · 約{" "}
                        {formatBytes(estimatedBytes)}
                    </div>

                    {exporting ? (
                        <div className="flex items-center gap-3">
                            <div className="h-1.5 w-36 overflow-hidden rounded-full bg-gray-800">
                                <div
                                    style={{
                                        width: `${Math.round((exportProgress?.ratio ?? 0) * 100)}%`,
                                    }}
                                    className="h-full bg-sky-300 transition-[width]"
                                />
                            </div>
                            <span className="font-mono text-xs text-gray-200">
                                {exportProgress?.phase === "finalizing"
                                    ? "結合中..."
                                    : `${Math.round((exportProgress?.ratio ?? 0) * 100)}% (${(exportProgress?.fps ?? 0).toFixed(0)} fps)`}
                            </span>
                            <button
                                type="button"
                                onClick={onCancelExport}
                                className="cursor-pointer rounded-md border border-gray-600 px-3 py-1 text-xs text-gray-300 hover:border-gray-400 hover:text-white"
                            >
                                キャンセル
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            disabled={!canExport}
                            onClick={onStartExport}
                            className="cursor-pointer rounded-md border border-sky-300/70 bg-sky-300/15 px-4 py-1.5 text-sm font-medium text-sky-200 hover:border-sky-300 hover:bg-sky-300/25 disabled:cursor-not-allowed disabled:border-gray-700 disabled:bg-transparent disabled:text-gray-500"
                        >
                            {settings.container.toUpperCase()} を書き出す
                        </button>
                    )}
                </div>
            </div>
        </dialog>
    );
}
