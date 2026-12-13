"use client";

import { useEffect } from "react";
import {
    LuCopy,
    LuLink2,
    LuRotateCw,
    LuScissors,
    LuTrash2,
    LuUnlink2,
} from "react-icons/lu";

interface ClipContextMenuProps {
    x: number;
    y: number;
    canSplit: boolean;
    canGroup: boolean;
    isGrouped: boolean;
    isVideo: boolean;
    onSplit: () => void;
    onDuplicate: () => void;
    onGroup: () => void;
    onUngroup: () => void;
    onResetTransform: () => void;
    onDelete: () => void;
    onClose: () => void;
}

export function ClipContextMenu({
    x,
    y,
    canSplit,
    canGroup,
    isGrouped,
    isVideo,
    onSplit,
    onDuplicate,
    onGroup,
    onUngroup,
    onResetTransform,
    onDelete,
    onClose,
}: ClipContextMenuProps) {
    useEffect(() => {
        function handlePointerDown(e: globalThis.PointerEvent) {
            if (e.button === 2) return;
            onClose();
        }
        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") onClose();
        }
        window.addEventListener("pointerdown", handlePointerDown);
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("pointerdown", handlePointerDown);
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [onClose]);

    return (
        <div
            role="menu"
            onPointerDown={(e) => e.stopPropagation()}
            style={{ left: `${x}px`, top: `${y}px` }}
            className="fixed z-50 min-w-44 rounded-md border border-gray-700 bg-gray-900 py-1 text-xs text-gray-200 shadow-lg"
        >
            <button
                type="button"
                role="menuitem"
                disabled={!canSplit}
                onClick={() => {
                    onSplit();
                    onClose();
                }}
                className="flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left hover:bg-gray-800 disabled:cursor-not-allowed disabled:text-gray-600 disabled:hover:bg-transparent"
            >
                <span className="inline-flex items-center gap-2">
                    <LuScissors className="h-3.5 w-3.5" />
                    再生位置で分割
                </span>
                <span className="font-mono text-gray-500">S</span>
            </button>
            <button
                type="button"
                role="menuitem"
                onClick={() => {
                    onDuplicate();
                    onClose();
                }}
                className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-800"
            >
                <LuCopy className="h-3.5 w-3.5" />
                <span>複製</span>
            </button>
            {canGroup && (
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        onGroup();
                        onClose();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-800"
                >
                    <LuLink2 className="h-3.5 w-3.5" />
                    <span>グループ化</span>
                </button>
            )}
            {isGrouped && (
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        onUngroup();
                        onClose();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-800"
                >
                    <LuUnlink2 className="h-3.5 w-3.5" />
                    <span>グループ解除</span>
                </button>
            )}
            {isVideo && (
                <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                        onResetTransform();
                        onClose();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-800"
                >
                    <LuRotateCw className="h-3.5 w-3.5" />
                    <span>変形をリセット</span>
                </button>
            )}
            <hr className="my-1 border-gray-800" />
            <button
                type="button"
                role="menuitem"
                onClick={() => {
                    onDelete();
                    onClose();
                }}
                className="flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-red-300 hover:bg-gray-800"
            >
                <span className="inline-flex items-center gap-2">
                    <LuTrash2 className="h-3.5 w-3.5" />
                    削除
                </span>
                <span className="font-mono text-gray-500">Del</span>
            </button>
        </div>
    );
}
