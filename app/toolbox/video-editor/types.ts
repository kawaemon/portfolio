export type CompositorBackend = "webgpu" | "canvas2d";
export type CompositorPreference = "auto" | "canvas2d";
export type AudioExportCodec = "aac" | "opus" | null;
export type ExportContainer = "mp4" | "webm" | "mov";
export type ExportVideoCodec = "avc" | "hevc" | "vp9" | "av1";
export type ExportAudioCodecChoice = "auto" | "aac" | "opus";
export type ScaleFitMode = "contain" | "cover" | "fill";
export type ExportBitrateMode = "variable" | "constant";
export type ExportLatencyMode = "quality" | "realtime";
export type ExportHwAccel =
    | "no-preference"
    | "prefer-hardware"
    | "prefer-software";

export type TrackKind = "video" | "audio";

export interface TimelineTrack {
    id: string;
    kind: TrackKind;
    name: string;
    muted?: boolean;
    hidden?: boolean;
}

export interface EditorCapabilities {
    secureContext: boolean;
    webCodecs: boolean;
    h264Encode: boolean;
    audioCodec: AudioExportCodec;
    compositor: CompositorBackend;
    gpuLabel: string | null;
    filePicker: boolean;
}

export interface MediaAsset {
    id: string;
    name: string;
    file: File;
    url: string;
    sizeBytes: number;
    duration: number;
    hasVideo: boolean;
    width: number;
    height: number;
    fps: number;
    videoCodec: string | null;
    hasAudio: boolean;
    audioDecodable: boolean;
    thumbnails: readonly string[];
}

export interface TimelineClip {
    id: string;
    assetId: string;
    trackId: string;
    kind: TrackKind;
    /** Shared group id linking video & audio clips together. */
    groupId?: string;
    /** Start position on the timeline in seconds (>= 0). */
    startTime: number;
    /** Source in-point in seconds. */
    trimStart: number;
    /** Source out-point in seconds. */
    trimEnd: number;
    /** Video layer opacity (0..1). */
    opacity: number;
    /** Video layer horizontal offset (-1..1). */
    x: number;
    /** Video layer vertical offset (-1..1). */
    y: number;
    /** Video layer scale (0.1..4). */
    scale: number;
    /** Video layer rotation in degrees. */
    rotation: number;
    /** Audio gain (0..2). */
    volume: number;
}

export interface ResolvedTimelineClip {
    clip: TimelineClip;
    asset: MediaAsset;
    timelineStart: number;
    timelineEnd: number;
    duration: number;
}

export interface ExportSettings {
    container: ExportContainer;
    fastStart: boolean;
    videoCodec: ExportVideoCodec;
    width: number;
    height: number;
    scaleMode: ScaleFitMode;
    fps: number;
    bitrateMbps: number;
    bitrateMode: ExportBitrateMode;
    keyFrameInterval: number;
    hardwareAcceleration: ExportHwAccel;
    latencyMode: ExportLatencyMode;
    compositorPreference: CompositorPreference;
    includeAudio: boolean;
    audioCodec: ExportAudioCodecChoice;
    audioBitrateKbps: number;
    audioSampleRate: 44100 | 48000;
    audioChannels: 1 | 2;
}

export const DEFAULT_TRACKS: readonly TimelineTrack[] = [
    { id: "v2", kind: "video", name: "V2" },
    { id: "v1", kind: "video", name: "V1" },
    { id: "a1", kind: "audio", name: "A1" },
    { id: "a2", kind: "audio", name: "A2" },
];

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
    container: "mp4",
    fastStart: true,
    videoCodec: "avc",
    width: 1280,
    height: 720,
    scaleMode: "contain",
    fps: 30,
    bitrateMbps: 6,
    bitrateMode: "variable",
    keyFrameInterval: 2,
    hardwareAcceleration: "no-preference",
    latencyMode: "quality",
    compositorPreference: "auto",
    includeAudio: true,
    audioCodec: "auto",
    audioBitrateKbps: 128,
    audioSampleRate: 48000,
    audioChannels: 2,
};

export interface ExportProgress {
    phase: "preparing" | "encoding" | "finalizing";
    currentFrame: number;
    totalFrames: number;
    ratio: number;
    fps: number;
}

export interface ExportResult {
    buffer: ArrayBuffer;
    container: ExportContainer;
    mimeType: string;
    fileExtension: string;
    videoCodec: ExportVideoCodec;
    durationSec: number;
    frames: number;
    elapsedMs: number;
    encodingFps: number;
    compositor: CompositorBackend;
    audioCodec: AudioExportCodec;
    sizeBytes: number;
}

export function resolveTimeline(
    clips: readonly TimelineClip[],
    assetsById: ReadonlyMap<string, MediaAsset>,
): { items: ResolvedTimelineClip[]; totalDuration: number } {
    const items: ResolvedTimelineClip[] = [];
    let totalDuration = 0;
    for (const clip of clips) {
        const asset = assetsById.get(clip.assetId);
        if (!asset) continue;
        const duration = Math.max(0, clip.trimEnd - clip.trimStart);
        if (duration <= 0) continue;
        const start = Math.max(0, clip.startTime);
        const end = start + duration;
        items.push({
            clip,
            asset,
            timelineStart: start,
            timelineEnd: end,
            duration,
        });
        if (end > totalDuration) {
            totalDuration = end;
        }
    }
    return { items, totalDuration };
}

export function formatTimecode(seconds: number): string {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
