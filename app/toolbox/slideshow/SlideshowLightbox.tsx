"use client";

import Lightbox, {
    ControllerContext,
    PLUGIN_SLIDESHOW,
    createModule,
    useController,
    useLightboxDispatch,
    useLightboxState,
    type ComponentProps,
    type PluginProps,
    type Slide,
} from "yet-another-react-lightbox";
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
    shuffle: boolean;
    transition: TransitionMode;
    intervalMs: number;
    transitionMs: number;
}

export default function SlideshowLightbox({
    open,
    close,
    slides,
    shuffle,
    transition,
    intervalMs,
    transitionMs,
}: SlideshowLightboxProps) {
    const className = [
        styles.fitScreen,
        shuffle && transition === "slide" && styles.randomSlide,
        transition === "fade" && styles.fade,
        transition === "zoom" && styles.zoom,
    ]
        .filter(Boolean)
        .join(" ");

    const swipeDuration = transition === "slide" && !shuffle ? transitionMs : 0;

    return (
        <Lightbox
            open={open}
            close={close}
            slides={slides}
            className={className}
            carousel={{ padding: 0 }}
            plugins={[
                Slideshow,
                ...(shuffle ? [RandomSlideshow] : []),
                Fullscreen,
                Counter,
                Video,
            ]}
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

function RandomSlideshow({ addParent }: PluginProps) {
    addParent(
        PLUGIN_SLIDESHOW,
        createModule("random-slideshow", RandomSlideshowController),
    );
}

function RandomSlideshowController({ children }: ComponentProps) {
    const controller = useController();
    const dispatch = useLightboxDispatch();
    const { slides } = useLightboxState();

    function next() {
        if (slides.length < 2) return;
        // Jump directly so the random distance does not multiply swipe duration.
        dispatch({
            type: "swipe",
            increment: 1 + Math.floor(Math.random() * (slides.length - 1)),
            duration: 0,
        });
    }

    return (
        <ControllerContext value={{ ...controller, next }}>
            {children}
        </ControllerContext>
    );
}
