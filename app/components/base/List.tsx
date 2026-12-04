import type { ReactNode } from "react";

export function List({ children }: { children: ReactNode }) {
    return (
        <ul className="list-disc space-y-3 ps-8 marker:text-gray-600">
            {children}
        </ul>
    );
}
