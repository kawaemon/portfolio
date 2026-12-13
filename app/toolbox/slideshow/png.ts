export async function normalizePngExif(
    file: File,
    signal?: AbortSignal,
): Promise<Blob> {
    const signature = new DataView(await file.slice(0, 8).arrayBuffer());
    if (
        signature.byteLength !== 8 ||
        signature.getUint32(0) !== 0x89504e47 ||
        signature.getUint32(4) !== 0x0d0a1a0a
    )
        return file;

    let imageDataOffset: number | undefined;
    let exif: { start: number; end: number } | undefined;
    let offset = 8;

    while (offset + 12 <= file.size) {
        signal?.throwIfAborted();
        const header = new DataView(
            await file.slice(offset, offset + 8).arrayBuffer(),
        );
        const length = header.getUint32(0);
        const type = header.getUint32(4);
        const end = offset + length + 12;
        if (end > file.size) return file;
        if (offset === 8 && (type !== 0x49484452 || length !== 13)) return file;

        if (type === 0x49444154 && imageDataOffset === undefined) {
            imageDataOffset = offset;
        } else if (type === 0x65584966) {
            if (exif) return file;
            exif = { start: offset, end };
        } else if (type === 0x49454e44) {
            if (
                length !== 0 ||
                !exif ||
                imageDataOffset === undefined ||
                exif.start < imageDataOffset
            )
                return file;

            // Chrome ignores PNG rotation metadata after IDAT, so move it before.
            return new Blob(
                [
                    file.slice(0, imageDataOffset),
                    file.slice(exif.start, exif.end),
                    file.slice(imageDataOffset, exif.start),
                    file.slice(exif.end),
                ],
                { type: "image/png" },
            );
        }
        offset = end;
    }
    return file;
}
