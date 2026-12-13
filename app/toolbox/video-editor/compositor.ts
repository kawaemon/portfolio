import type {
    CompositorBackend,
    CompositorPreference,
    ScaleFitMode,
} from "./types";

interface GpuAdapterInfoLike {
    vendor?: string;
    architecture?: string;
    description?: string;
    isFallbackAdapter?: boolean;
}

interface GpuAdapterLike {
    info?: GpuAdapterInfoLike;
    isFallbackAdapter?: boolean;
    requestDevice(): Promise<GpuDeviceLike>;
}

interface GpuDeviceLike {
    queue: {
        writeBuffer(
            buffer: unknown,
            offset: number,
            data: ArrayBufferView,
        ): void;
        submit(commandBuffers: readonly unknown[]): void;
    };
    createShaderModule(desc: { code: string }): unknown;
    createRenderPipeline(desc: unknown): GpuRenderPipelineLike;
    createSampler(desc: unknown): unknown;
    createBuffer(desc: { size: number; usage: number }): GpuBufferLike;
    importExternalTexture(desc: { source: VideoFrame }): unknown;
    createBindGroup(desc: unknown): unknown;
    createCommandEncoder(): GpuCommandEncoderLike;
    destroy?: () => void;
}

interface GpuRenderPipelineLike {
    getBindGroupLayout(index: number): unknown;
}

interface GpuBufferLike {
    destroy(): void;
}

interface GpuCommandEncoderLike {
    beginRenderPass(desc: unknown): {
        setPipeline(pipeline: unknown): void;
        setBindGroup(index: number, group: unknown): void;
        draw(vertexCount: number): void;
        end(): void;
    };
    finish(): unknown;
}

interface GpuCanvasContextLike {
    configure(config: {
        device: GpuDeviceLike;
        format: string;
        alphaMode: "opaque" | "premultiplied";
    }): void;
    getCurrentTexture(): { createView(): unknown };
    unconfigure?: () => void;
}

interface NavigatorGpuLike {
    requestAdapter(): Promise<GpuAdapterLike | null>;
    getPreferredCanvasFormat(): string;
}

const GPU_BUFFER_USAGE_UNIFORM = 0x0040;
const GPU_BUFFER_USAGE_COPY_DST = 0x0008;

const SHADER_WGSL = /* wgsl */ `
struct LayerUniform {
    rect: vec4f,
    params: vec4f, // x: opacity, y: cos(rad), z: sin(rad), w: dstAspect
    srcMeta: vec4f, // x: rotQuarter (0,1,2,3), y: flip (0|1), z: 0, w: 0
};
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var tex: texture_external;
@group(0) @binding(2) var<uniform> u: LayerUniform;

struct VertexOut {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
};

@vertex fn vs(@builtin(vertex_index) idx: u32) -> VertexOut {
    let quad = array(
        vec2f(0.0, 0.0),
        vec2f(1.0, 0.0),
        vec2f(0.0, 1.0),
        vec2f(0.0, 1.0),
        vec2f(1.0, 0.0),
        vec2f(1.0, 1.0),
    );
    let q = quad[idx];
    let center = u.rect.xy + u.rect.zw * 0.5;
    let local = (q - vec2f(0.5, 0.5)) * u.rect.zw;
    let aspect = u.params.w;
    let px = vec2f(local.x * aspect, local.y);
    let c = u.params.y;
    let s = u.params.z;
    let rot = vec2f(px.x * c - px.y * s, px.x * s + px.y * c);
    let xy = center + vec2f(rot.x / aspect, rot.y);

    // Apply inverse of sourceFlip & sourceRotation to sample UV.
    var u0 = q.x;
    let v0 = q.y;
    if (u.srcMeta.y > 0.5) {
        u0 = 1.0 - u0;
    }
    let rq = i32(round(u.srcMeta.x));
    var uv = vec2f(u0, v0);
    if (rq == 1) {
        uv = vec2f(v0, 1.0 - u0);
    } else if (rq == 2) {
        uv = vec2f(1.0 - u0, 1.0 - v0);
    } else if (rq == 3) {
        uv = vec2f(1.0 - v0, u0);
    }

    return VertexOut(vec4f(xy.x * 2.0 - 1.0, 1.0 - xy.y * 2.0, 0.0, 1.0), uv);
}

@fragment fn fs(v: VertexOut) -> @location(0) vec4f {
    let c = textureSampleBaseClampToEdge(tex, samp, v.uv);
    return vec4f(c.rgb, c.a * u.params.x);
}
`;

export interface CompositorLayer {
    frame: VideoFrame;
    sourceRotation?: 0 | 90 | 180 | 270;
    sourceFlip?: boolean;
    opacity: number;
    x: number;
    y: number;
    scale: number;
    rotation: number;
}

export interface FrameCompositor {
    readonly backend: CompositorBackend;
    drawLayers(layers: readonly CompositorLayer[]): void;
    capture(timestampUs: number, durationUs: number): VideoFrame;
    dispose(): void;
}

function getNavigatorGpu(): NavigatorGpuLike | null {
    if (typeof navigator === "undefined") return null;
    const nav = navigator as Navigator & { gpu?: NavigatorGpuLike };
    return nav.gpu ?? null;
}

function computeLayerRect(
    srcW: number,
    srcH: number,
    dstW: number,
    dstH: number,
    mode: ScaleFitMode,
    xOffset: number,
    yOffset: number,
    scale: number,
): [number, number, number, number] {
    let rw = 1;
    let rh = 1;
    if (mode !== "fill" && srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0) {
        const srcAspect = srcW / srcH;
        const dstAspect = dstW / dstH;
        if (mode === "cover") {
            if (srcAspect > dstAspect) {
                rw = srcAspect / dstAspect;
            } else {
                rh = dstAspect / srcAspect;
            }
        } else if (srcAspect > dstAspect) {
            rh = dstAspect / srcAspect;
        } else {
            rw = srcAspect / dstAspect;
        }
    }
    const s = Math.max(0.05, scale);
    const w = rw * s;
    const h = rh * s;
    const rx = (1 - w) / 2 + xOffset;
    const ry = (1 - h) / 2 + yOffset;
    return [rx, ry, w, h];
}

function createCanvas2dCompositor(
    width: number,
    height: number,
    scaleMode: ScaleFitMode,
): FrameCompositor {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        throw new Error("Canvas2D コンテキストを作成できませんでした。");
    }

    return {
        backend: "canvas2d",
        drawLayers(layers: readonly CompositorLayer[]) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, width, height);
            for (const layer of layers) {
                const alpha = Math.min(1, Math.max(0, layer.opacity));
                if (alpha <= 0) continue;
                const srcRot = layer.sourceRotation ?? 0;
                const swapped = srcRot === 90 || srcRot === 270;
                const dispW = swapped
                    ? layer.frame.displayHeight
                    : layer.frame.displayWidth;
                const dispH = swapped
                    ? layer.frame.displayWidth
                    : layer.frame.displayHeight;
                const [rx, ry, rw, rh] = computeLayerRect(
                    dispW,
                    dispH,
                    width,
                    height,
                    scaleMode,
                    layer.x,
                    layer.y,
                    layer.scale,
                );
                ctx.save();
                ctx.globalAlpha = alpha;
                const uprightW = rw * width;
                const uprightH = rh * height;
                const cx = (rx + rw / 2) * width;
                const cy = (ry + rh / 2) * height;
                ctx.translate(cx, cy);
                if (layer.rotation !== 0) {
                    ctx.rotate((layer.rotation * Math.PI) / 180);
                }
                if (layer.sourceFlip) {
                    ctx.scale(-1, 1);
                }
                if (srcRot !== 0) {
                    ctx.rotate((srcRot * Math.PI) / 180);
                }
                const drawW = swapped ? uprightH : uprightW;
                const drawH = swapped ? uprightW : uprightH;
                ctx.drawImage(
                    layer.frame,
                    -drawW / 2,
                    -drawH / 2,
                    drawW,
                    drawH,
                );
                ctx.restore();
            }
            ctx.globalAlpha = 1;
        },
        capture(timestampUs: number, durationUs: number) {
            return new VideoFrame(canvas, {
                timestamp: timestampUs,
                duration: durationUs,
            });
        },
        dispose() {
            // Nothing to explicitly release for OffscreenCanvas 2D.
        },
    };
}

function createWebGpuCompositor(
    device: GpuDeviceLike,
    format: string,
    width: number,
    height: number,
    scaleMode: ScaleFitMode,
): FrameCompositor {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext(
        "webgpu",
    ) as unknown as GpuCanvasContextLike | null;
    if (!ctx) {
        throw new Error("WebGPU コンテキストを作成できませんでした。");
    }
    ctx.configure({ device, format, alphaMode: "opaque" });

    const shaderModule = device.createShaderModule({ code: SHADER_WGSL });
    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shaderModule },
        fragment: {
            module: shaderModule,
            targets: [
                {
                    format,
                    blend: {
                        color: {
                            srcFactor: "src-alpha",
                            dstFactor: "one-minus-src-alpha",
                            operation: "add",
                        },
                        alpha: {
                            srcFactor: "one",
                            dstFactor: "one-minus-src-alpha",
                            operation: "add",
                        },
                    },
                },
            ],
        },
    });
    const sampler = device.createSampler({
        magFilter: "linear",
        minFilter: "linear",
    });

    const uniformPool: GpuBufferLike[] = [];
    function getUniformBuffer(index: number): GpuBufferLike {
        while (uniformPool.length <= index) {
            uniformPool.push(
                device.createBuffer({
                    size: 48,
                    usage: GPU_BUFFER_USAGE_UNIFORM | GPU_BUFFER_USAGE_COPY_DST,
                }),
            );
        }
        return uniformPool[index];
    }

    return {
        backend: "webgpu",
        drawLayers(layers: readonly CompositorLayer[]) {
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginRenderPass({
                colorAttachments: [
                    {
                        view: ctx.getCurrentTexture().createView(),
                        loadOp: "clear",
                        storeOp: "store",
                        clearValue: [0, 0, 0, 1],
                    },
                ],
            });
            pass.setPipeline(pipeline);

            for (let i = 0; i < layers.length; i++) {
                const layer = layers[i];
                const alpha = Math.min(1, Math.max(0, layer.opacity));
                if (alpha <= 0) continue;

                const srcRot = layer.sourceRotation ?? 0;
                const swapped = srcRot === 90 || srcRot === 270;
                const dispW = swapped
                    ? layer.frame.displayHeight
                    : layer.frame.displayWidth;
                const dispH = swapped
                    ? layer.frame.displayWidth
                    : layer.frame.displayHeight;

                const [rx, ry, rw, rh] = computeLayerRect(
                    dispW,
                    dispH,
                    width,
                    height,
                    scaleMode,
                    layer.x,
                    layer.y,
                    layer.scale,
                );
                const buf = getUniformBuffer(i);
                const rad = (layer.rotation * Math.PI) / 180;
                const aspect = width / Math.max(1, height);
                const rotQuarter = Math.round(srcRot / 90) % 4;
                device.queue.writeBuffer(
                    buf,
                    0,
                    new Float32Array([
                        rx,
                        ry,
                        rw,
                        rh,
                        alpha,
                        Math.cos(rad),
                        Math.sin(rad),
                        aspect,
                        rotQuarter,
                        layer.sourceFlip ? 1 : 0,
                        0,
                        0,
                    ]),
                );

                const externalTex = device.importExternalTexture({
                    source: layer.frame,
                });
                const bindGroup = device.createBindGroup({
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [
                        { binding: 0, resource: sampler },
                        { binding: 1, resource: externalTex },
                        { binding: 2, resource: { buffer: buf } },
                    ],
                });
                pass.setBindGroup(0, bindGroup);
                pass.draw(6);
            }

            pass.end();
            device.queue.submit([encoder.finish()]);
        },
        capture(timestampUs: number, durationUs: number) {
            return new VideoFrame(canvas, {
                timestamp: timestampUs,
                duration: durationUs,
            });
        },
        dispose() {
            for (const buf of uniformPool) {
                buf.destroy();
            }
            ctx.unconfigure?.();
        },
    };
}

let cachedWebGpuState:
    | {
          ok: true;
          device: GpuDeviceLike;
          format: string;
          label: string | null;
      }
    | {
          ok: false;
          label: string | null;
      }
    | null = null;

export async function probeWebGpuCompositor(): Promise<{
    usable: boolean;
    gpuLabel: string | null;
}> {
    if (cachedWebGpuState) {
        return {
            usable: cachedWebGpuState.ok,
            gpuLabel: cachedWebGpuState.label,
        };
    }

    const gpu = getNavigatorGpu();
    if (
        !gpu ||
        typeof VideoFrame === "undefined" ||
        typeof OffscreenCanvas === "undefined"
    ) {
        cachedWebGpuState = { ok: false, label: null };
        return { usable: false, gpuLabel: null };
    }

    let label: string | null = null;
    try {
        const adapter = await gpu.requestAdapter();
        if (!adapter) {
            cachedWebGpuState = { ok: false, label: null };
            return { usable: false, gpuLabel: null };
        }
        const info = adapter.info;
        const parts = [
            info?.vendor,
            info?.architecture,
            info?.description,
        ].filter(Boolean);
        label = parts.length > 0 ? parts.join(" / ") : null;

        const device = await adapter.requestDevice();
        const format = gpu.getPreferredCanvasFormat();

        const testSrc = new OffscreenCanvas(16, 16);
        const testSrcCtx = testSrc.getContext("2d");
        if (!testSrcCtx) throw new Error("2d context unavailable");
        testSrcCtx.fillStyle = "rgb(220, 40, 40)";
        testSrcCtx.fillRect(0, 0, 16, 16);

        const srcFrame = new VideoFrame(testSrc, { timestamp: 0 });
        const comp = createWebGpuCompositor(device, format, 16, 16, "contain");
        let outFrame: VideoFrame | null = null;
        try {
            comp.drawLayers([
                {
                    frame: srcFrame,
                    opacity: 1,
                    x: 0,
                    y: 0,
                    scale: 1,
                    rotation: 0,
                },
            ]);
            outFrame = comp.capture(0, 33333);

            const checkCanvas = new OffscreenCanvas(16, 16);
            const checkCtx = checkCanvas.getContext("2d");
            if (!checkCtx) throw new Error("2d check context unavailable");
            checkCtx.drawImage(outFrame, 0, 0);
            const px = checkCtx.getImageData(8, 8, 1, 1).data;
            const valid = px[0] > 150 && px[1] < 90 && px[2] < 90;
            if (!valid) {
                cachedWebGpuState = { ok: false, label };
                return { usable: false, gpuLabel: label };
            }
        } finally {
            outFrame?.close();
            srcFrame.close();
            comp.dispose();
        }

        cachedWebGpuState = { ok: true, device, format, label };
        return { usable: true, gpuLabel: label };
    } catch {
        cachedWebGpuState = { ok: false, label };
        return { usable: false, gpuLabel: label };
    }
}

export async function createFrameCompositor(
    width: number,
    height: number,
    scaleMode: ScaleFitMode = "contain",
    preference: CompositorPreference = "auto",
): Promise<FrameCompositor> {
    if (preference === "auto") {
        await probeWebGpuCompositor();
        if (cachedWebGpuState?.ok) {
            try {
                return createWebGpuCompositor(
                    cachedWebGpuState.device,
                    cachedWebGpuState.format,
                    width,
                    height,
                    scaleMode,
                );
            } catch {
                // Fall through to Canvas2D.
            }
        }
    }
    return createCanvas2dCompositor(width, height, scaleMode);
}
