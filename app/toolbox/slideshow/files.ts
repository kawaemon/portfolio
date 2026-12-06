import type { Slide } from "yet-another-react-lightbox";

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
    cleanup: () => void;
}

export function buildSlidesFromFiles(files: readonly File[]): LoadedSlides {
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

    const slides: Slide[] = supported.map(({ file, kind }) => {
        const src = URL.createObjectURL(file);
        urls.push(src);

        if (kind === "video") {
            videoCount += 1;
            const ext = getExtension(file.name);
            return {
                type: "video",
                sources: [
                    {
                        src,
                        type:
                            file.type || VIDEO_MIME_BY_EXT[ext] || "video/mp4",
                    },
                ],
                autoPlay: true,
                muted: true,
                controls: true,
                playsInline: true,
            };
        }

        imageCount += 1;
        return {
            src,
            alt: file.name,
        };
    });

    return {
        slides,
        imageCount,
        videoCount,
        cleanup: () => {
            for (const url of urls) {
                URL.revokeObjectURL(url);
            }
        },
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

export async function extractFilesFromDataTransfer(
    dataTransfer: DataTransfer,
): Promise<File[]> {
    const items = Array.from(dataTransfer.items);
    const entries = items
        .map((item) => item.webkitGetAsEntry?.() ?? null)
        .filter((entry): entry is FileSystemEntry => entry !== null);

    if (entries.length > 0) {
        const nested = await Promise.all(
            entries.map((entry) => collectFilesFromEntry(entry)),
        );
        return nested.flat();
    }

    return Array.from(dataTransfer.files);
}
