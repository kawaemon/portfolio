"use client";

import Lightbox, { type Slide } from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import Slideshow from "yet-another-react-lightbox/plugins/slideshow";
import Video from "yet-another-react-lightbox/plugins/video";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";
import styles from "./SlideshowLightbox.module.css";

export type TransitionMode = "slide" | "fade" | "zoom" | "none";

export interface SlideshowLightboxProps {
    open: boolean;
    close: () => void;
    slides: readonly Slide[];
    transition: TransitionMode;
    intervalMs: number;
    transitionMs: number;
}

export default function SlideshowLightbox({
    open,
    close,
    slides,
    transition,
    intervalMs,
    transitionMs,
}: SlideshowLightboxProps) {
    const className = [
        styles.fitScreen,
        transition === "fade" && styles.fade,
        transition === "zoom" && styles.zoom,
    ]
        .filter(Boolean)
        .join(" ");

    const swipeDuration = transition === "slide" ? transitionMs : 0;

    return (
        <Lightbox
            open={open}
            close={close}
            slides={slides}
            className={className}
            carousel={{ padding: 0 }}
            plugins={[Slideshow, Fullscreen, Counter, Video]}
            slideshow={{ autoplay: true, delay: intervalMs }}
            animation={{
                swipe: swipeDuration,
                navigation: swipeDuration,
                fade: 250,
            }}
            styles={{
                root: {
                    "--yarl__slideshow_transition_duration": `${transitionMs}ms`,
                },
            }}
        />
    );
}
