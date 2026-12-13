import {
    ALL_FORMATS,
    AudioSample,
    AudioSampleSink,
    AudioSampleSource,
    BlobSource,
    BufferTarget,
    Input,
    MovOutputFormat,
    Mp4OutputFormat,
    Output,
    VideoSample,
    VideoSampleSink,
    VideoSampleSource,
    WebMOutputFormat,
} from "mediabunny";
import { detectAudioExportCodec } from "./capabilities";
import { type CompositorLayer, createFrameCompositor } from "./compositor";
import {
    type AudioExportCodec,
    type ExportContainer,
    type ExportProgress,
    type ExportResult,
    type ExportSettings,
    type ExportVideoCodec,
    type MediaAsset,
    type ResolvedTimelineClip,
    type TimelineClip,
    type TimelineTrack,
    resolveTimeline,
} from "./types";

const CONTAINER_META: Record<
    ExportContainer,
    {
        mimeType: string;
        ext: string;
        videoCodecs: readonly ExportVideoCodec[];
        audioCodecs: readonly ("aac" | "opus")[];
    }
> = {
    mp4: {
        mimeType: "video/mp4",
        ext: "mp4",
        videoCodecs: ["avc", "hevc", "vp9", "av1"],
        audioCodecs: ["aac", "opus"],
    },
    webm: {
        mimeType: "video/webm",
        ext: "webm",
        videoCodecs: ["vp9", "av1"],
        audioCodecs: ["opus"],
    },
    mov: {
        mimeType: "video/quicktime",
        ext: "mov",
        videoCodecs: ["avc", "hevc", "vp9", "av1"],
        audioCodecs: ["aac", "opus"],
    },
};

export function getContainerMeta(container: ExportContainer) {
    return CONTAINER_META[container];
}

const VIDEO_PROBE_STRINGS: Record<ExportVideoCodec, readonly string[]> = {
    avc: ["avc1.640028", "avc1.4d0028", "avc1.42001f"],
    hevc: ["hvc1.1.6.L120.90", "hev1.1.6.L120.90"],
    vp9: ["vp09.00.40.08"],
    av1: ["av01.0.08M.08"],
};

export interface ExportValidationResult {
    videoSupported: boolean;
    audioSupported: boolean;
    resolvedAudioCodec: AudioExportCodec;
    containerCompatible: boolean;
}

export async function validateExportSettings(
    settings: ExportSettings,
): Promise<ExportValidationResult> {
    const meta = CONTAINER_META[settings.container];
    const containerVideoOk = meta.videoCodecs.includes(settings.videoCodec);

    const width = Math.max(2, Math.floor(settings.width / 2) * 2);
    const height = Math.max(2, Math.floor(settings.height / 2) * 2);

    let videoSupported = false;
    if (typeof VideoEncoder !== "undefined" && containerVideoOk) {
        for (const codecStr of VIDEO_PROBE_STRINGS[settings.videoCodec]) {
            try {
                const res = await VideoEncoder.isConfigSupported({
                    codec: codecStr,
                    width,
                    height,
                    bitrate: Math.round(settings.bitrateMbps * 1_000_000),
                    framerate: settings.fps,
                    bitrateMode: settings.bitrateMode,
                    hardwareAcceleration: settings.hardwareAcceleration,
                    latencyMode: settings.latencyMode,
                });
                if (res.supported) {
                    videoSupported = true;
                    break;
                }
            } catch {
                // Try next codec string.
            }
        }
    }

    let resolvedAudioCodec: AudioExportCodec = null;
    let audioSupported = true;
    let containerAudioOk = true;

    if (settings.includeAudio) {
        const candidates: ("aac" | "opus")[] =
            settings.audioCodec === "auto"
                ? [...meta.audioCodecs]
                : [settings.audioCodec];

        containerAudioOk = candidates.some((c) => meta.audioCodecs.includes(c));
        audioSupported = false;

        if (typeof AudioEncoder !== "undefined" && containerAudioOk) {
            for (const c of candidates) {
                if (!meta.audioCodecs.includes(c)) continue;
                const codecStr = c === "aac" ? "mp4a.40.2" : "opus";
                try {
                    const res = await AudioEncoder.isConfigSupported({
                        codec: codecStr,
                        sampleRate: settings.audioSampleRate,
                        numberOfChannels: settings.audioChannels,
                        bitrate: settings.audioBitrateKbps * 1000,
                    });
                    if (res.supported) {
                        resolvedAudioCodec = c;
                        audioSupported = true;
                        break;
                    }
                } catch {
                    // Try next candidate.
                }
            }
        }
    }

    return {
        videoSupported,
        audioSupported,
        resolvedAudioCodec,
        containerCompatible: containerVideoOk && containerAudioOk,
    };
}

function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw new DOMException(
            "書き出しがキャンセルされました。",
            "AbortError",
        );
    }
}

function createOutputFormat(settings: ExportSettings) {
    if (settings.container === "webm") {
        return new WebMOutputFormat();
    }
    if (settings.container === "mov") {
        return new MovOutputFormat({
            fastStart: settings.fastStart ? "in-memory" : false,
        });
    }
    return new Mp4OutputFormat({
        fastStart: settings.fastStart ? "in-memory" : false,
    });
}

interface ActiveVideoReader {
    item: ResolvedTimelineClip;
    input: Input;
    iter: AsyncGenerator<VideoSample, void, unknown>;
    currentSample: VideoSample | null;
    nextSample: VideoSample | null;
}

async function openVideoReader(
    item: ResolvedTimelineClip,
): Promise<ActiveVideoReader | null> {
    const input = new Input({
        source: new BlobSource(item.asset.file),
        formats: ALL_FORMATS,
    });
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
        input.dispose();
        return null;
    }
    const sink = new VideoSampleSink(videoTrack);
    const iter = sink.samples(item.clip.trimStart, item.clip.trimEnd);
    const first = await iter.next();
    const second = first.done
        ? { done: true as const, value: undefined }
        : await iter.next();
    return {
        item,
        input,
        iter,
        currentSample: first.done ? null : first.value,
        nextSample: second.done ? null : second.value,
    };
}

async function advanceVideoReader(
    reader: ActiveVideoReader,
    sourceTargetT: number,
): Promise<VideoSample | null> {
    while (
        reader.nextSample &&
        reader.nextSample.timestamp <= sourceTargetT + 1e-4
    ) {
        reader.currentSample?.close();
        reader.currentSample = reader.nextSample;
        const step = await reader.iter.next();
        reader.nextSample = step.done ? null : step.value;
    }
    return reader.currentSample;
}

async function closeVideoReader(reader: ActiveVideoReader): Promise<void> {
    reader.currentSample?.close();
    reader.nextSample?.close();
    await reader.iter.return().catch(() => {});
    reader.input.dispose();
}

async function resampleToInterleaved(
    sample: AudioSample,
    targetSampleRate: number,
    targetChannels: number,
): Promise<Float32Array> {
    const srcBuf = sample.toAudioBuffer();
    let rendered = srcBuf;
    if (
        srcBuf.sampleRate !== targetSampleRate ||
        srcBuf.numberOfChannels !== targetChannels
    ) {
        const outFrames = Math.max(
            1,
            Math.round((srcBuf.length / srcBuf.sampleRate) * targetSampleRate),
        );
        const offline = new OfflineAudioContext(
            targetChannels,
            outFrames,
            targetSampleRate,
        );
        const srcNode = offline.createBufferSource();
        srcNode.buffer = srcBuf;
        srcNode.connect(offline.destination);
        srcNode.start(0);
        rendered = await offline.startRendering();
    }

    const interleaved = new Float32Array(rendered.length * targetChannels);
    for (let ch = 0; ch < targetChannels; ch++) {
        const chanData = rendered.getChannelData(
            Math.min(ch, rendered.numberOfChannels - 1),
        );
        for (let i = 0; i < rendered.length; i++) {
            interleaved[i * targetChannels + ch] = chanData[i];
        }
    }
    return interleaved;
}

async function mixAndEmitAudio(options: {
    audioSource: AudioSampleSource;
    audioItems: readonly ResolvedTimelineClip[];
    totalDuration: number;
    sampleRate: number;
    channels: number;
    signal?: AbortSignal;
}): Promise<void> {
    const {
        audioSource,
        audioItems,
        totalDuration,
        sampleRate,
        channels,
        signal,
    } = options;

    const windowSec = 4;
    const emitChunkSec = 0.5;

    for (
        let winStart = 0;
        winStart < totalDuration - 1e-4;
        winStart += windowSec
    ) {
        throwIfAborted(signal);
        const winEnd = Math.min(totalDuration, winStart + windowSec);
        const winFrames = Math.max(
            1,
            Math.round((winEnd - winStart) * sampleRate),
        );
        const mix = new Float32Array(winFrames * channels);

        const overlapping = audioItems.filter(
            (it) => it.timelineEnd > winStart && it.timelineStart < winEnd,
        );

        for (const item of overlapping) {
            throwIfAborted(signal);
            const segTimelineStart = Math.max(winStart, item.timelineStart);
            const segTimelineEnd = Math.min(winEnd, item.timelineEnd);
            if (segTimelineEnd <= segTimelineStart) continue;

            const srcStart =
                item.clip.trimStart + (segTimelineStart - item.timelineStart);
            const srcEnd =
                item.clip.trimStart + (segTimelineEnd - item.timelineStart);

            const input = new Input({
                source: new BlobSource(item.asset.file),
                formats: ALL_FORMATS,
            });
            try {
                const audioTrack = await input.getPrimaryAudioTrack();
                if (!audioTrack) continue;
                const sink = new AudioSampleSink(audioTrack);
                const iter = sink.samples(srcStart, srcEnd);
                try {
                    for await (const raw of iter) {
                        throwIfAborted(signal);
                        try {
                            const sampleStart = raw.timestamp;
                            const sampleEnd = raw.timestamp + raw.duration;
                            if (
                                sampleEnd <= srcStart ||
                                sampleStart >= srcEnd
                            ) {
                                continue;
                            }

                            const startFrame =
                                sampleStart < srcStart
                                    ? Math.floor(
                                          (srcStart - sampleStart) *
                                              raw.sampleRate,
                                      )
                                    : 0;
                            const endFrame =
                                sampleEnd > srcEnd
                                    ? Math.ceil(
                                          (srcEnd - sampleStart) *
                                              raw.sampleRate,
                                      )
                                    : raw.numberOfFrames;

                            const clampedStart = Math.max(
                                0,
                                Math.min(startFrame, raw.numberOfFrames),
                            );
                            const clampedEnd = Math.max(
                                clampedStart,
                                Math.min(endFrame, raw.numberOfFrames),
                            );
                            if (clampedEnd <= clampedStart) continue;

                            const trimmed =
                                clampedStart > 0 ||
                                clampedEnd < raw.numberOfFrames
                                    ? raw.trim(clampedStart, clampedEnd)
                                    : raw;
                            try {
                                const pcm = await resampleToInterleaved(
                                    trimmed,
                                    sampleRate,
                                    channels,
                                );
                                const sampleTimelineTs =
                                    item.timelineStart +
                                    (trimmed.timestamp - item.clip.trimStart);
                                const destFrameOffset = Math.round(
                                    (sampleTimelineTs - winStart) * sampleRate,
                                );
                                const pcmFrames = pcm.length / channels;
                                const gain = Math.max(0, item.clip.volume);

                                for (let f = 0; f < pcmFrames; f++) {
                                    const dstF = destFrameOffset + f;
                                    if (dstF < 0 || dstF >= winFrames) continue;
                                    for (let ch = 0; ch < channels; ch++) {
                                        mix[dstF * channels + ch] +=
                                            pcm[f * channels + ch] * gain;
                                    }
                                }
                            } finally {
                                if (trimmed !== raw) trimmed.close();
                            }
                        } finally {
                            raw.close();
                        }
                    }
                } finally {
                    await iter.return().catch(() => {});
                }
            } finally {
                input.dispose();
            }
        }

        // Clamp mixed output to [-1, 1].
        for (let i = 0; i < mix.length; i++) {
            if (mix[i] > 1) mix[i] = 1;
            else if (mix[i] < -1) mix[i] = -1;
        }

        // Emit window in 0.5s chunks.
        const chunkFrames = Math.round(emitChunkSec * sampleRate);
        for (let offset = 0; offset < winFrames; offset += chunkFrames) {
            throwIfAborted(signal);
            const len = Math.min(chunkFrames, winFrames - offset);
            const slice = mix.slice(
                offset * channels,
                (offset + len) * channels,
            );
            const sample = new AudioSample({
                data: slice,
                format: "f32",
                numberOfChannels: channels,
                sampleRate,
                timestamp: winStart + offset / sampleRate,
            });
            try {
                await audioSource.add(sample);
            } finally {
                sample.close();
            }
        }
    }
}

export async function exportTimelineToMp4(options: {
    tracks: readonly TimelineTrack[];
    clips: readonly TimelineClip[];
    assetsById: ReadonlyMap<string, MediaAsset>;
    settings: ExportSettings;
    onProgress?: (progress: ExportProgress) => void;
    signal?: AbortSignal;
}): Promise<ExportResult> {
    const { tracks, clips, assetsById, settings, onProgress, signal } = options;
    const { items, totalDuration } = resolveTimeline(clips, assetsById);
    if (items.length === 0 || totalDuration <= 0) {
        throw new Error("タイムラインに書き出すクリップがありません。");
    }

    throwIfAborted(signal);

    // Visible video tracks ordered bottom-to-top (UI shows top layer first, so reverse for painter's order).
    const visibleVideoTracks = tracks
        .filter((t) => t.kind === "video" && !t.hidden)
        .reverse();
    const videoTrackOrder = new Map<string, number>();
    visibleVideoTracks.forEach((t, i) => videoTrackOrder.set(t.id, i));

    const visibleVideoItems = items
        .filter(
            (it) =>
                it.clip.kind === "video" &&
                it.asset.hasVideo &&
                videoTrackOrder.has(it.clip.trackId),
        )
        .sort((a, b) => {
            const orderA = videoTrackOrder.get(a.clip.trackId) ?? 0;
            const orderB = videoTrackOrder.get(b.clip.trackId) ?? 0;
            if (orderA !== orderB) return orderA - orderB;
            return a.timelineStart - b.timelineStart;
        });

    const activeAudioTrackIds = new Set(
        tracks.filter((t) => t.kind === "audio" && !t.muted).map((t) => t.id),
    );
    const activeAudioItems = items.filter(
        (it) =>
            it.clip.kind === "audio" &&
            it.asset.hasAudio &&
            it.asset.audioDecodable &&
            activeAudioTrackIds.has(it.clip.trackId),
    );

    const width = Math.max(2, Math.floor(settings.width / 2) * 2);
    const height = Math.max(2, Math.floor(settings.height / 2) * 2);
    const fps = settings.fps;
    const frameDuration = 1 / fps;
    const frameDurationUs = Math.round(frameDuration * 1_000_000);
    const totalFrames = Math.max(1, Math.round(totalDuration * fps));

    onProgress?.({
        phase: "preparing",
        currentFrame: 0,
        totalFrames,
        ratio: 0,
        fps: 0,
    });

    const compositor = await createFrameCompositor(
        width,
        height,
        settings.scaleMode,
        settings.compositorPreference,
    );

    const meta = CONTAINER_META[settings.container];
    const anyAudio = settings.includeAudio && activeAudioItems.length > 0;

    let audioCodec: AudioExportCodec = null;
    if (anyAudio) {
        if (settings.audioCodec === "auto") {
            const detected = await detectAudioExportCodec();
            if (detected && meta.audioCodecs.includes(detected)) {
                audioCodec = detected;
            } else if (meta.audioCodecs.includes("opus")) {
                audioCodec = "opus";
            }
        } else if (meta.audioCodecs.includes(settings.audioCodec)) {
            audioCodec = settings.audioCodec;
        }
    }

    const target = new BufferTarget();
    const output = new Output({
        format: createOutputFormat(settings),
        target,
    });

    const videoSource = new VideoSampleSource({
        codec: settings.videoCodec,
        bitrate: Math.round(settings.bitrateMbps * 1_000_000),
        bitrateMode: settings.bitrateMode,
        keyFrameInterval: settings.keyFrameInterval,
        hardwareAcceleration: settings.hardwareAcceleration,
        latencyMode: settings.latencyMode,
    });
    output.addVideoTrack(videoSource, { frameRate: fps });

    let audioSource: AudioSampleSource | null = null;
    if (audioCodec) {
        audioSource = new AudioSampleSource({
            codec: audioCodec,
            bitrate: settings.audioBitrateKbps * 1000,
        });
        output.addAudioTrack(audioSource);
    }

    const startedAt = performance.now();
    let encodedFrames = 0;
    const openReaders = new Map<string, ActiveVideoReader>();

    try {
        await output.start();

        // ---- Multi-layer video pass ----
        for (let f = 0; f < totalFrames; f++) {
            throwIfAborted(signal);
            const t = f * frameDuration;

            const activeItems = visibleVideoItems.filter(
                (it) =>
                    t >= it.timelineStart - 1e-4 && t < it.timelineEnd - 1e-4,
            );
            const activeIds = new Set(activeItems.map((it) => it.clip.id));

            // Close readers for clips no longer active.
            for (const [clipId, reader] of openReaders.entries()) {
                if (!activeIds.has(clipId)) {
                    await closeVideoReader(reader);
                    openReaders.delete(clipId);
                }
            }

            // Open readers for newly active clips and gather frames in bottom-to-top order.
            const layers: CompositorLayer[] = [];
            const framesToClose: VideoFrame[] = [];

            try {
                for (const item of activeItems) {
                    let reader = openReaders.get(item.clip.id);
                    if (!reader) {
                        const opened = await openVideoReader(item);
                        if (!opened) continue;
                        reader = opened;
                        openReaders.set(item.clip.id, reader);
                    }
                    const srcT =
                        item.clip.trimStart +
                        Math.max(0, t - item.timelineStart);
                    const sample = await advanceVideoReader(reader, srcT);
                    if (!sample) continue;
                    const vf = sample.toVideoFrame();
                    framesToClose.push(vf);
                    layers.push({
                        frame: vf,
                        sourceRotation: sample.rotation,
                        sourceFlip: sample.flip,
                        opacity: item.clip.opacity,
                        x: item.clip.x,
                        y: item.clip.y,
                        scale: item.clip.scale,
                        rotation: item.clip.rotation,
                    });
                }

                compositor.drawLayers(layers);

                const outTsUs = Math.round(t * 1_000_000);
                const outFrame = compositor.capture(outTsUs, frameDurationUs);
                const outSample = new VideoSample(outFrame);
                try {
                    await videoSource.add(outSample);
                } finally {
                    outSample.close();
                    outFrame.close();
                }
            } finally {
                for (const vf of framesToClose) {
                    vf.close();
                }
            }

            encodedFrames++;
            if (encodedFrames % 3 === 0 || encodedFrames === totalFrames) {
                const elapsedSec = (performance.now() - startedAt) / 1000;
                onProgress?.({
                    phase: "encoding",
                    currentFrame: encodedFrames,
                    totalFrames,
                    ratio: Math.min(
                        audioSource ? 0.88 : 0.98,
                        (encodedFrames / totalFrames) *
                            (audioSource ? 0.88 : 0.98),
                    ),
                    fps: elapsedSec > 0 ? encodedFrames / elapsedSec : 0,
                });
            }
        }

        // Close any remaining video readers before audio pass.
        for (const reader of openReaders.values()) {
            await closeVideoReader(reader);
        }
        openReaders.clear();

        // ---- Multi-track audio mixing pass ----
        if (audioSource) {
            await mixAndEmitAudio({
                audioSource,
                audioItems: activeAudioItems,
                totalDuration,
                sampleRate: settings.audioSampleRate,
                channels: settings.audioChannels,
                signal,
            });
        }

        throwIfAborted(signal);
        onProgress?.({
            phase: "finalizing",
            currentFrame: encodedFrames,
            totalFrames,
            ratio: 0.99,
            fps:
                encodedFrames /
                Math.max(0.001, (performance.now() - startedAt) / 1000),
        });

        await output.finalize();
        if (!target.buffer) {
            throw new Error("書き出し結果のバッファを取得できませんでした。");
        }

        const elapsedMs = performance.now() - startedAt;
        return {
            buffer: target.buffer,
            container: settings.container,
            mimeType: meta.mimeType,
            fileExtension: meta.ext,
            videoCodec: settings.videoCodec,
            durationSec: totalDuration,
            frames: encodedFrames,
            elapsedMs,
            encodingFps:
                elapsedMs > 0
                    ? +(encodedFrames / (elapsedMs / 1000)).toFixed(1)
                    : 0,
            compositor: compositor.backend,
            audioCodec,
            sizeBytes: target.buffer.byteLength,
        };
    } catch (err) {
        await output.cancel().catch(() => {});
        throw err;
    } finally {
        for (const reader of openReaders.values()) {
            await closeVideoReader(reader);
        }
        openReaders.clear();
        compositor.dispose();
    }
}
