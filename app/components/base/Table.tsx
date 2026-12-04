import type { ReactNode } from "react";

type Props = { children: Array<[string, ReactNode]>; className?: string };

export function Table({ children, className }: Props) {
    return (
        <table className={`w-full ${className ?? ""}`}>
            <tbody>
                {children.map(([k, v], i) => (
                    <tr
                        className={
                            i > 0 ? "border-t border-gray-700" : undefined
                        }
                        key={`${k}-${i}`}
                    >
                        <td className="py-2 w-1/3">{k}</td>
                        <td className="py-2 w-2/3">{v}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
