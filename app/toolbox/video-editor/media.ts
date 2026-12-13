import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from "mediabunny";
import type { MediaAsset } from "./types";

const THUMB_COUNT = 4;
const THUMB_WIDTH = 160;
const THUMB_HEIGHT = 90;

function createAssetId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
        return crypto.randomUUID();
    }
    return `asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function extractThumbnails(
    sink: VideoSampleSink,
    duration: number,
): Promise<string[]> {
    const thumbs: string[] = [];
    if (typeof document === "undefined" || duration <= 0) return thumbs;

    const canvas = document.createElement("canvas");
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return thumbs;

    for (let i = 0; i < THUMB_COUNT; i++) {
        const ratio = i / Math.max(1, THUMB_COUNT - 1);
        const t = Math.min(
            Math.max(0, duration * ratio * 0.96),
            Math.max(0, duration - 0.05),
        );
        try {
            const sample = await sink.getSample(t);
            if (!sample) continue;
            try {
                ctx.fillStyle = "#000000";
                ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
                const vf = sample.toVideoFrame();
                try {
                    const srcRot = sample.rotation;
                    const swapped = srcRot === 90 || srcRot === 270;
                    const dispW = swapped ? vf.displayHeight : vf.displayWidth;
                    const dispH = swapped ? vf.displayWidth : vf.displayHeight;
                    const srcAspect = dispW / Math.max(1, dispH);
                    const dstAspect = THUMB_WIDTH / THUMB_HEIGHT;
                    let uprightW = THUMB_WIDTH;
                    let uprightH = THUMB_HEIGHT;
                    if (srcAspect > dstAspect) {
                        uprightH = THUMB_WIDTH / srcAspect;
                    } else {
                        uprightW = THUMB_HEIGHT * srcAspect;
                    }
                    ctx.save();
                    ctx.translate(THUMB_WIDTH / 2, THUMB_HEIGHT / 2);
                    if (sample.flip) ctx.scale(-1, 1);
                    if (srcRot !== 0) ctx.rotate((srcRot * Math.PI) / 180);
                    const drawW = swapped ? uprightH : uprightW;
                    const drawH = swapped ? uprightW : uprightH;
                    ctx.drawImage(vf, -drawW / 2, -drawH / 2, drawW, drawH);
                    ctx.restore();
                    thumbs.push(canvas.toDataURL("image/jpeg", 0.65));
                } finally {
                    vf.close();
                }
            } finally {
                sample.close();
            }
        } catch {
            // Skip failed thumbnail timestamps without failing import.
        }
    }
    return thumbs;
}

export async function probeMediaFile(file: File): Promise<MediaAsset> {
    const input = new Input({
        source: new BlobSource(file),
        formats: ALL_FORMATS,
    });

    try {
        const [videoTrack, audioTrack] = await Promise.all([
            input.getPrimaryVideoTrack(),
            input.getPrimaryAudioTrack(),
        ]);

        if (!videoTrack && !audioTrack) {
            throw new Error(
                `「${file.name}」に映像・音声トラックが見つかりませんでした。`,
            );
        }

        let videoCodec: string | null = null;
        let hasVideo = false;
        let width = 0;
        let height = 0;
        let fps = 30;
        let thumbnails: string[] = [];

        if (videoTrack) {
            videoCodec = await videoTrack.getCodecParameterString();
            const canDecodeVideo = await videoTrack.canDecode();
            if (!canDecodeVideo) {
                const isHevc =
                    videoCodec?.startsWith("hvc1") ||
                    videoCodec?.startsWith("hev1");
                if (isHevc) {
                    throw new Error(
                        `「${file.name}」は HEVC (${videoCodec}) 形式ですが、この環境ではハードウェアデコーダが利用できません。iPhone 動画の場合はカメラ設定を「互換性優先 (H.264)」に変更してください。`,
                    );
                }
                throw new Error(
                    `「${file.name}」の映像コーデック (${videoCodec ?? "不明"}) はこのブラウザでデコードできません。`,
                );
            }
            hasVideo = true;
            width = videoTrack.displayWidth || videoTrack.codedWidth;
            height = videoTrack.displayHeight || videoTrack.codedHeight;
            try {
                const stats = await videoTrack.computePacketStats(120);
                if (
                    Number.isFinite(stats.averagePacketRate) &&
                    stats.averagePacketRate > 1
                ) {
                    fps = Math.round(stats.averagePacketRate * 100) / 100;
                }
            } catch {
                // Keep default 30 fps.
            }
        }

        const hasAudio = audioTrack !== null;
        const audioDecodable = audioTrack
            ? await audioTrack.canDecode()
            : false;
        if (!hasVideo && !audioDecodable) {
            throw new Error(
                `「${file.name}」の音声コーデックはこのブラウザでデコードできません。`,
            );
        }

        let duration = 0;
        if (videoTrack) {
            duration = await videoTrack.computeDuration();
        }
        if ((!Number.isFinite(duration) || duration <= 0) && audioTrack) {
            duration = await audioTrack.computeDuration();
        }
        if (!Number.isFinite(duration) || duration <= 0) {
            duration = await input.computeDuration();
        }
        if (!Number.isFinite(duration) || duration <= 0) {
            throw new Error(
                `「${file.name}」の再生時間を取得できませんでした。`,
            );
        }

        if (videoTrack) {
            const sink = new VideoSampleSink(videoTrack);
            thumbnails = await extractThumbnails(sink, duration);
        }

        return {
            id: createAssetId(),
            name: file.name,
            file,
            url: URL.createObjectURL(file),
            sizeBytes: file.size,
            duration,
            hasVideo,
            width,
            height,
            fps,
            videoCodec,
            hasAudio,
            audioDecodable,
            thumbnails,
        };
    } finally {
        input.dispose();
    }
}
