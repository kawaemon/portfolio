import type {
    MediaAsset,
    TimelineClip,
    TimelineTrack,
    TrackKind,
} from "./types";

export const MIN_CLIP_DURATION = 0.1;

export function createId(prefix: string): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
        return crypto.randomUUID();
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

export function createClipsForAsset(
    asset: MediaAsset,
    tracks: readonly TimelineTrack[],
    existingClips: readonly TimelineClip[],
    placement?: { startTime?: number; targetTrackId?: string },
): TimelineClip[] {
    const videoLayers = tracks.filter((t) => t.kind === "video").reverse();
    const audioLayers = tracks.filter((t) => t.kind === "audio");

    let defaultVideoTrack = videoLayers[0]?.id ?? "v1";
    let defaultAudioTrack = audioLayers[0]?.id ?? "a1";

    if (placement?.targetTrackId) {
        const vIdx = videoLayers.findIndex(
            (t) => t.id === placement.targetTrackId,
        );
        if (vIdx >= 0) {
            defaultVideoTrack = videoLayers[vIdx].id;
            if (audioLayers.length > 0) {
                defaultAudioTrack =
                    audioLayers[Math.min(vIdx, audioLayers.length - 1)].id;
            }
        } else {
            const aIdx = audioLayers.findIndex(
                (t) => t.id === placement.targetTrackId,
            );
            if (aIdx >= 0) {
                defaultAudioTrack = audioLayers[aIdx].id;
                if (videoLayers.length > 0) {
                    defaultVideoTrack =
                        videoLayers[Math.min(aIdx, videoLayers.length - 1)].id;
                }
            }
        }
    }

    const trackEnd = (trackId: string) =>
        existingClips
            .filter((c) => c.trackId === trackId)
            .reduce(
                (max, c) =>
                    Math.max(max, c.startTime + (c.trimEnd - c.trimStart)),
                0,
            );

    const hasBoth = asset.hasVideo && asset.hasAudio && asset.audioDecodable;
    const startTime =
        placement?.startTime !== undefined
            ? Math.max(0, placement.startTime)
            : hasBoth
              ? Math.max(
                    trackEnd(defaultVideoTrack),
                    trackEnd(defaultAudioTrack),
                )
              : asset.hasVideo
                ? trackEnd(defaultVideoTrack)
                : trackEnd(defaultAudioTrack);

    const roundedStart = round2(startTime);
    const roundedEnd = round2(asset.duration);
    const groupId = hasBoth ? createId("grp") : undefined;
    const created: TimelineClip[] = [];

    if (asset.hasVideo) {
        created.push({
            id: createId("clip"),
            assetId: asset.id,
            trackId: defaultVideoTrack,
            kind: "video",
            groupId,
            startTime: roundedStart,
            trimStart: 0,
            trimEnd: roundedEnd,
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            rotation: 0,
            volume: 1,
        });
    }
    if (asset.hasAudio && asset.audioDecodable) {
        created.push({
            id: createId("clip"),
            assetId: asset.id,
            trackId: defaultAudioTrack,
            kind: "audio",
            groupId,
            startTime: roundedStart,
            trimStart: 0,
            trimEnd: roundedEnd,
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            rotation: 0,
            volume: 1,
        });
    }
    return created;
}

export function moveClipInTracks(
    clips: readonly TimelineClip[],
    tracks: readonly TimelineTrack[],
    clipId: string,
    trackId: string,
    startTime: number,
): TimelineClip[] {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return [...clips];
    const rawDelta = startTime - target.startTime;

    if (!target.groupId) {
        return clips.map((c) =>
            c.id === clipId
                ? { ...c, trackId, startTime: Math.max(0, startTime) }
                : c,
        );
    }

    const videoLayers = tracks.filter((t) => t.kind === "video").reverse();
    const audioLayers = tracks.filter((t) => t.kind === "audio");
    const layersFor = (kind: TrackKind) =>
        kind === "video" ? videoLayers : audioLayers;

    const targetLayers = layersFor(target.kind);
    const oldLayerIdx = targetLayers.findIndex((t) => t.id === target.trackId);
    const newLayerIdx = targetLayers.findIndex((t) => t.id === trackId);
    const layerDelta =
        oldLayerIdx >= 0 && newLayerIdx >= 0 ? newLayerIdx - oldLayerIdx : 0;

    const groupClips = clips.filter((c) => c.groupId === target.groupId);
    const minStart = Math.min(...groupClips.map((c) => c.startTime));
    const delta = Math.max(-minStart, rawDelta);

    return clips.map((c) => {
        if (c.groupId !== target.groupId) return c;
        let nextTrackId = c.trackId;
        if (c.id === clipId) {
            nextTrackId = trackId;
        } else if (layerDelta !== 0) {
            const peerLayers = layersFor(c.kind);
            const peerIdx = peerLayers.findIndex((t) => t.id === c.trackId);
            if (peerIdx >= 0 && peerLayers.length > 0) {
                const clampedIdx = Math.min(
                    peerLayers.length - 1,
                    Math.max(0, peerIdx + layerDelta),
                );
                nextTrackId = peerLayers[clampedIdx].id;
            }
        }
        return {
            ...c,
            trackId: nextTrackId,
            startTime: round2(Math.max(0, c.startTime + delta)),
        };
    });
}

export function trimClipWithGroup(
    clips: readonly TimelineClip[],
    assetsById: ReadonlyMap<string, MediaAsset>,
    clipId: string,
    startTime: number,
    trimStart: number,
    trimEnd: number,
): TimelineClip[] {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return [...clips];

    if (!target.groupId) {
        return clips.map((c) =>
            c.id === clipId
                ? {
                      ...c,
                      startTime: Math.max(0, startTime),
                      trimStart,
                      trimEnd,
                  }
                : c,
        );
    }

    const dStart = startTime - target.startTime;
    const dTrimStart = trimStart - target.trimStart;
    const dTrimEnd = trimEnd - target.trimEnd;

    return clips.map((c) => {
        if (c.groupId !== target.groupId) return c;
        if (c.id === clipId) {
            return {
                ...c,
                startTime: Math.max(0, startTime),
                trimStart,
                trimEnd,
            };
        }
        const asset = assetsById.get(c.assetId);
        const maxDur = asset ? asset.duration : c.trimEnd;
        const nextStart = round2(Math.max(0, c.startTime + dStart));
        const nextTrimStart = round2(
            Math.max(
                0,
                Math.min(
                    c.trimEnd - MIN_CLIP_DURATION,
                    c.trimStart + dTrimStart,
                ),
            ),
        );
        const nextTrimEnd = round2(
            Math.min(
                maxDur,
                Math.max(
                    nextTrimStart + MIN_CLIP_DURATION,
                    c.trimEnd + dTrimEnd,
                ),
            ),
        );
        return {
            ...c,
            startTime: nextStart,
            trimStart: nextTrimStart,
            trimEnd: nextTrimEnd,
        };
    });
}

export function splitClipsAtTime(
    clips: readonly TimelineClip[],
    targetClipIds: ReadonlySet<string>,
    splitAt: number,
): { clips: TimelineClip[]; lastCreatedId: string | null } {
    const roundedSplit = round2(splitAt);
    const rightGroupMap = new Map<string, string>();
    let lastCreatedId: string | null = null;
    const next: TimelineClip[] = [];

    for (const c of clips) {
        if (!targetClipIds.has(c.id)) {
            next.push(c);
            continue;
        }
        const offset = roundedSplit - c.startTime;
        const splitSrc = round2(c.trimStart + offset);
        const secondId = createId("clip");
        lastCreatedId = secondId;

        let rightGroupId: string | undefined;
        if (c.groupId) {
            rightGroupId = rightGroupMap.get(c.groupId);
            if (!rightGroupId) {
                rightGroupId = createId("grp");
                rightGroupMap.set(c.groupId, rightGroupId);
            }
        }

        next.push(
            { ...c, trimEnd: splitSrc },
            {
                ...c,
                id: secondId,
                groupId: rightGroupId,
                startTime: roundedSplit,
                trimStart: splitSrc,
            },
        );
    }

    return { clips: next, lastCreatedId };
}

export function deleteClipsWithGroups(
    clips: readonly TimelineClip[],
    selectedClipIds: readonly string[],
): TimelineClip[] {
    const directIds = new Set(selectedClipIds);
    const groupIds = new Set(
        clips
            .filter((c) => directIds.has(c.id) && c.groupId)
            .map((c) => c.groupId as string),
    );
    return clips.filter(
        (c) => !directIds.has(c.id) && !(c.groupId && groupIds.has(c.groupId)),
    );
}

export function duplicateClipWithGroup(
    clips: readonly TimelineClip[],
    clipId: string,
): TimelineClip[] {
    const src = clips.find((c) => c.id === clipId);
    if (!src) return [...clips];
    const groupMembers = src.groupId
        ? clips.filter((c) => c.groupId === src.groupId)
        : [src];
    const minStart = Math.min(...groupMembers.map((c) => c.startTime));
    const maxEnd = Math.max(
        ...groupMembers.map((c) => c.startTime + (c.trimEnd - c.trimStart)),
    );
    const shift = maxEnd - minStart;
    const newGroupId = src.groupId ? createId("grp") : undefined;
    const copies = groupMembers.map((c) => ({
        ...c,
        id: createId("clip"),
        groupId: newGroupId,
        startTime: round2(c.startTime + shift),
    }));
    return [...clips, ...copies];
}

export function groupClips(
    clips: readonly TimelineClip[],
    clipIds: readonly string[],
): TimelineClip[] {
    if (clipIds.length < 2) return [...clips];
    const newGroupId = createId("grp");
    const idSet = new Set(clipIds);
    return clips.map((c) =>
        idSet.has(c.id) ? { ...c, groupId: newGroupId } : c,
    );
}

export function ungroupClips(
    clips: readonly TimelineClip[],
    groupId: string,
): TimelineClip[] {
    return clips.map((c) =>
        c.groupId === groupId ? { ...c, groupId: undefined } : c,
    );
}

export function toggleTrackFlag(
    tracks: readonly TimelineTrack[],
    trackId: string,
): TimelineTrack[] {
    return tracks.map((t) => {
        if (t.id !== trackId) return t;
        return t.kind === "video"
            ? { ...t, hidden: !t.hidden }
            : { ...t, muted: !t.muted };
    });
}

export function addTrack(
    tracks: readonly TimelineTrack[],
    kind: TrackKind,
): TimelineTrack[] {
    const count = tracks.filter((t) => t.kind === kind).length;
    const nextNum = count + 1;
    const newTrack: TimelineTrack = {
        id: `${kind === "video" ? "v" : "a"}${nextNum}-${Date.now().toString(36)}`,
        kind,
        name: `${kind === "video" ? "V" : "A"}${nextNum}`,
    };
    return kind === "video" ? [newTrack, ...tracks] : [...tracks, newTrack];
}
