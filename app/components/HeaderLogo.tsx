"use client";

import { useState } from "react";
import styles from "./Header.module.css";

export function HeaderLogo() {
    const [animating, setAnimating] = useState(false);
    const begin = () => setAnimating(true);

    return (
        <button
            type="button"
            aria-label="ロゴを回転"
            onMouseEnter={begin}
            onClick={begin}
            className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300"
        >
            <svg
                aria-hidden="true"
                className="h-48 w-48 md:h-64 md:w-64"
                viewBox="0 0 100 100"
            >
                <g className={styles.logo}>
                    <polygon
                        className={animating ? styles.rotateOnHover : undefined}
                        points="50,5 95,50 50,95 5,50"
                        stroke="currentColor"
                        strokeWidth="1"
                        fill="none"
                        onAnimationEnd={() => setAnimating(false)}
                    />
                </g>
            </svg>
        </button>
    );
}
