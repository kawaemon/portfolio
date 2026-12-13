import type { Slide } from "yet-another-react-lightbox";
import { normalizePngExif } from "./png";

const IMAGE_EXTENSIONS = new Set([
    "jpg",
    "jpeg",
    "png",
    "gif",
    "webp",
    "avif",
    "bmp",
    "svg",
    "ico",
]);

const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

const VIDEO_MIME_BY_EXT: Record<string, string> = {
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    m4v: "video/mp4",
    ogv: "video/ogg",
};

const collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: "base",
});

function getExtension(name: string): string {
    const dot = name.lastIndexOf(".");
    return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

function getMediaKind(file: File): "image" | "video" | null {
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    const ext = getExtension(file.name);
    if (IMAGE_EXTENSIONS.has(ext)) return "image";
    if (VIDEO_EXTENSIONS.has(ext)) return "video";
    return null;
}

export interface LoadedSlides {
    slides: Slide[];
    imageCount: number;
    videoCount: number;
    sourceLabel: string | null;
    cleanup: () => void;
}

function detectSourceLabel(files: readonly File[]): string | null {
    const folders = new Set(
        files
            .map((file) => {
                const slash = file.webkitRelativePath.indexOf("/");
                return slash > 0 ? file.webkitRelativePath.slice(0, slash) : "";
            })
            .filter(Boolean),
    );
    if (folders.size === 1) {
        const [folder] = folders;
        return `フォルダ: ${folder}`;
    }
    if (files.length === 1) {
        return files[0].name;
    }
    return null;
}

export async function buildSlidesFromFiles(
    files: readonly File[],
    fallbackSourceLabel?: string | null,
    signal?: AbortSignal,
): Promise<LoadedSlides> {
    const supported = files
        .map((file) => ({ file, kind: getMediaKind(file) }))
        .filter(
            (item): item is { file: File; kind: "image" | "video" } =>
                item.kind !== null,
        )
        .toSorted((a, b) =>
            collator.compare(
                a.file.webkitRelativePath || a.file.name,
                b.file.webkitRelativePath || b.file.name,
            ),
        );

    const urls: string[] = [];
    let imageCount = 0;
    let videoCount = 0;

    const cleanup = () => {
        for (const url of urls) URL.revokeObjectURL(url);
    };
    const slides: Slide[] = [];

    try {
        for (const { file, kind } of supported) {
            signal?.throwIfAborted();
            const source =
                kind === "image" &&
                (file.type === "image/png" || getExtension(file.name) === "png")
                    ? await normalizePngExif(file, signal)
                    : file;
            signal?.throwIfAborted();
            const src = URL.createObjectURL(source);
            urls.push(src);

            if (kind === "video") {
                videoCount += 1;
                const ext = getExtension(file.name);
                slides.push({
                    type: "video",
                    sources: [
                        {
                            src,
                            type:
                                file.type ||
                                VIDEO_MIME_BY_EXT[ext] ||
                                "video/mp4",
                        },
                    ],
                    autoPlay: true,
                    muted: true,
                    controls: true,
                    playsInline: true,
                });
            } else {
                imageCount += 1;
                slides.push({ src, alt: file.name });
            }
        }
    } catch (error) {
        cleanup();
        throw error;
    }

    const sourceLabel =
        detectSourceLabel(supported.map(({ file }) => file)) ??
        fallbackSourceLabel ??
        null;

    return {
        slides,
        imageCount,
        videoCount,
        sourceLabel,
        cleanup,
    };
}

function readAllDirectoryEntries(
    reader: FileSystemDirectoryReader,
): Promise<FileSystemEntry[]> {
    return new Promise((resolve, reject) => {
        const entries: FileSystemEntry[] = [];
        const readNext = () => {
            reader.readEntries((batch) => {
                if (batch.length === 0) {
                    resolve(entries);
                } else {
                    entries.push(...batch);
                    readNext();
                }
            }, reject);
        };
        readNext();
    });
}

async function collectFilesFromEntry(entry: FileSystemEntry): Promise<File[]> {
    if (entry.isFile) {
        const fileEntry = entry as FileSystemFileEntry;
        return new Promise((resolve, reject) => {
            fileEntry.file((file) => resolve([file]), reject);
        });
    }
    if (entry.isDirectory) {
        const dirEntry = entry as FileSystemDirectoryEntry;
        const entries = await readAllDirectoryEntries(dirEntry.createReader());
        const nested = await Promise.all(
            entries.map((child) => collectFilesFromEntry(child)),
        );
        return nested.flat();
    }
    return [];
}

export function shuffleSlides<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

export async function extractFilesFromDataTransfer(
    dataTransfer: DataTransfer,
): Promise<{ files: File[]; sourceLabel: string | null }> {
    const items = Array.from(dataTransfer.items);
    const entries = items
        .map((item) => item.webkitGetAsEntry?.() ?? null)
        .filter((entry): entry is FileSystemEntry => entry !== null);

    if (entries.length > 0) {
        const nested = await Promise.all(
            entries.map((entry) => collectFilesFromEntry(entry)),
        );
        const sourceLabel =
            entries.length === 1 && entries[0].isDirectory
                ? `フォルダ: ${entries[0].name}`
                : null;
        return { files: nested.flat(), sourceLabel };
    }

    return { files: Array.from(dataTransfer.files), sourceLabel: null };
}
