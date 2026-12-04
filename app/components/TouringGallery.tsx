"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

const TouringLightbox = dynamic(() => import("./TouringLightbox"), {
    ssr: false,
});

export function TouringGallery() {
    const [open, setOpen] = useState<boolean | null>(null);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="underline cursor-pointer"
            >
                ツーリング
            </button>
            {open !== null && (
                <TouringLightbox open={open} close={() => setOpen(false)} />
            )}
        </>
    );
}
