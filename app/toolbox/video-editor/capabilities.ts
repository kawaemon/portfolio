import { probeWebGpuCompositor } from "./compositor";
import type { AudioExportCodec, EditorCapabilities } from "./types";

export interface VideoCodecSupportRow {
    name: string;
    codec: string;
    decodeHw: boolean;
    decodeSw: boolean;
    encodeHw: boolean;
    encodeSw: boolean;
}

export interface AudioCodecSupportRow {
    name: string;
    codec: string;
    decode: boolean;
    encode: boolean;
}

export interface DebugReport {
    userAgent: string;
    capabilities: EditorCapabilities;
    apis: {
        secureContext: boolean;
        crossOriginIsolated: boolean;
        VideoDecoder: boolean;
        VideoEncoder: boolean;
        AudioDecoder: boolean;
        AudioEncoder: boolean;
        VideoFrame: boolean;
        WebGPU: boolean;
        OffscreenCanvas: boolean;
        showSaveFilePicker: boolean;
        OPFS: boolean;
    };
    videoCodecs: VideoCodecSupportRow[];
    audioCodecs: AudioCodecSupportRow[];
}

const VIDEO_CODEC_PROBES: readonly { name: string; codec: string }[] = [
    { name: "H.264 High", codec: "avc1.640028" },
    { name: "H.264 Main", codec: "avc1.4d0028" },
    { name: "HEVC Main (8-bit)", codec: "hvc1.1.6.L120.90" },
    { name: "HEVC Main10 (HDR)", codec: "hvc1.2.4.L120.90" },
    { name: "VP9", codec: "vp09.00.40.08" },
    { name: "AV1", codec: "av01.0.08M.08" },
];

const AUDIO_CODEC_PROBES: readonly { name: string; codec: string }[] = [
    { name: "AAC-LC", codec: "mp4a.40.2" },
    { name: "Opus", codec: "opus" },
];

async function isVideoEncodeSupported(
    codec: string,
    hardwareAcceleration: HardwareAcceleration,
): Promise<boolean> {
    if (typeof VideoEncoder === "undefined") return false;
    try {
        const res = await VideoEncoder.isConfigSupported({
            codec,
            width: 1920,
            height: 1080,
            bitrate: 8_000_000,
            framerate: 30,
            hardwareAcceleration,
        });
        return Boolean(res.supported);
    } catch {
        return false;
    }
}

async function isVideoDecodeSupported(
    codec: string,
    hardwareAcceleration: HardwareAcceleration,
): Promise<boolean> {
    if (typeof VideoDecoder === "undefined") return false;
    try {
        const res = await VideoDecoder.isConfigSupported({
            codec,
            codedWidth: 1920,
            codedHeight: 1080,
            hardwareAcceleration,
        });
        return Boolean(res.supported);
    } catch {
        return false;
    }
}

async function detectH264Encode(): Promise<boolean> {
    if (typeof VideoEncoder === "undefined") return false;
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42001f"]) {
        try {
            const res = await VideoEncoder.isConfigSupported({
                codec,
                width: 1280,
                height: 720,
                bitrate: 4_000_000,
                framerate: 30,
                hardwareAcceleration: "no-preference",
            });
            if (res.supported) return true;
        } catch {
            // Try next profile.
        }
    }
    return false;
}

export async function detectAudioExportCodec(): Promise<AudioExportCodec> {
    if (typeof AudioEncoder === "undefined") return null;
    try {
        const aac = await AudioEncoder.isConfigSupported({
            codec: "mp4a.40.2",
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128_000,
        });
        if (aac.supported) return "aac";
    } catch {
        // Fall through to Opus.
    }
    try {
        const opus = await AudioEncoder.isConfigSupported({
            codec: "opus",
            sampleRate: 48000,
            numberOfChannels: 2,
            bitrate: 128_000,
        });
        if (opus.supported) return "opus";
    } catch {
        // Neither supported.
    }
    return null;
}

export async function detectEditorCapabilities(): Promise<EditorCapabilities> {
    const secureContext =
        typeof isSecureContext !== "undefined" && isSecureContext;
    const webCodecs =
        typeof VideoDecoder !== "undefined" &&
        typeof VideoEncoder !== "undefined" &&
        typeof VideoFrame !== "undefined";

    const [h264Encode, audioCodec, gpuProbe] = await Promise.all([
        detectH264Encode(),
        detectAudioExportCodec(),
        probeWebGpuCompositor(),
    ]);

    return {
        secureContext,
        webCodecs,
        h264Encode,
        audioCodec,
        compositor: gpuProbe.usable ? "webgpu" : "canvas2d",
        gpuLabel: gpuProbe.gpuLabel,
        filePicker:
            typeof window !== "undefined" && "showSaveFilePicker" in window,
    };
}

export async function collectDebugReport(): Promise<DebugReport> {
    const capabilities = await detectEditorCapabilities();

    const videoCodecs = await Promise.all(
        VIDEO_CODEC_PROBES.map(async ({ name, codec }) => {
            const [decodeHw, decodeSw, encodeHw, encodeSw] = await Promise.all([
                isVideoDecodeSupported(codec, "prefer-hardware"),
                isVideoDecodeSupported(codec, "prefer-software"),
                isVideoEncodeSupported(codec, "prefer-hardware"),
                isVideoEncodeSupported(codec, "prefer-software"),
            ]);
            return { name, codec, decodeHw, decodeSw, encodeHw, encodeSw };
        }),
    );

    const audioCodecs = await Promise.all(
        AUDIO_CODEC_PROBES.map(async ({ name, codec }) => {
            let decode = false;
            let encode = false;
            if (typeof AudioDecoder !== "undefined") {
                try {
                    decode = Boolean(
                        (
                            await AudioDecoder.isConfigSupported({
                                codec,
                                sampleRate: 48000,
                                numberOfChannels: 2,
                            })
                        ).supported,
                    );
                } catch {
                    decode = false;
                }
            }
            if (typeof AudioEncoder !== "undefined") {
                try {
                    encode = Boolean(
                        (
                            await AudioEncoder.isConfigSupported({
                                codec,
                                sampleRate: 48000,
                                numberOfChannels: 2,
                                bitrate: 128_000,
                            })
                        ).supported,
                    );
                } catch {
                    encode = false;
                }
            }
            return { name, codec, decode, encode };
        }),
    );

    return {
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
        capabilities,
        apis: {
            secureContext:
                typeof isSecureContext !== "undefined" && isSecureContext,
            crossOriginIsolated:
                typeof crossOriginIsolated !== "undefined" &&
                crossOriginIsolated,
            VideoDecoder: typeof VideoDecoder !== "undefined",
            VideoEncoder: typeof VideoEncoder !== "undefined",
            AudioDecoder: typeof AudioDecoder !== "undefined",
            AudioEncoder: typeof AudioEncoder !== "undefined",
            VideoFrame: typeof VideoFrame !== "undefined",
            WebGPU: typeof navigator !== "undefined" && "gpu" in navigator,
            OffscreenCanvas: typeof OffscreenCanvas !== "undefined",
            showSaveFilePicker:
                typeof window !== "undefined" && "showSaveFilePicker" in window,
            OPFS:
                typeof navigator !== "undefined" &&
                Boolean(navigator.storage?.getDirectory),
        },
        videoCodecs,
        audioCodecs,
    };
}
