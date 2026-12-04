import Link from "next/link";
import { FiTwitter, FiGithub, FiKey, FiTool } from "react-icons/fi";

import styles from "./Header.module.css";
import { HeaderLogo } from "./HeaderLogo";
import { ExternalLink } from "./base/ExternalLink";

export function Header() {
    return (
        <header className="w-full h-screen space-y-6 flex flex-col items-center justify-center bg-gray-900 text-white">
            <HeaderLogo />

            <div
                className={`space-y-6 flex flex-col items-center justify-center ${styles.rest}`}
            >
                <h1 className="text-4xl font-bold md:text-6xl">かわえもん</h1>
                <p className="text-xl" style={{ marginTop: "1rem" }}>
                    大学生 デベロッパ
                </p>

                <ul className="flex flex-row gap-x-4">
                    <li>
                        <ExternalLink
                            href="https://twitter.com/kawason0708"
                            label="かわえもんの Twitter アカウントへのリンク"
                        >
                            <FiTwitter size={30} aria-hidden="true" />
                        </ExternalLink>
                    </li>
                    <li>
                        <ExternalLink
                            href="https://github.com/kawaemon"
                            label="かわえもんの GitHub アカウントへのリンク"
                        >
                            <FiGithub size={30} aria-hidden="true" />
                        </ExternalLink>
                    </li>
                    <li>
                        <ExternalLink
                            href="https://keybase.io/kawaemon"
                            label="かわえもんの Keybase アカウントへのリンク"
                        >
                            <FiKey size={30} aria-hidden="true" />
                        </ExternalLink>
                    </li>
                    <li>
                        <Link
                            href="/toolbox"
                            aria-label="Toolbox"
                            title="Toolbox"
                        >
                            <FiTool size={30} aria-hidden="true" />
                        </Link>
                    </li>
                </ul>
            </div>
        </header>
    );
}
