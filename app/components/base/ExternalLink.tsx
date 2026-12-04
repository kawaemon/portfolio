import type { ReactNode } from "react";

interface Props {
    children: ReactNode;
    className?: string;
    href: string;
    label: string;
}

export function ExternalLink(props: Props) {
    return (
        <a
            className={`underline break-keep ${props.className ?? ""}`}
            target="_blank"
            rel="noopener noreferrer"
            href={props.href}
            aria-label={props.label}
        >
            {props.children}
        </a>
    );
}
