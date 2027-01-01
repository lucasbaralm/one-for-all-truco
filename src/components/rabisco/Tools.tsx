"use client";

import { useEffect } from "react";
import { Eraser, PaintBucket, Trash2, Undo2 } from "lucide-react";
import { COLOR_NAMES, ERASER, INK_COLORS, INK_SIZES } from "@/lib/rabisco/ink";
import type { Sketch } from "./sketch";

export interface Tool {
  color: number;
  /** Index in INK_SIZES. */
  size: number;
  bucket: boolean;
}
export const FIRST_TOOL: Tool = { color: 1, size: 1, bucket: false };

/** The pencil case of whoever is drawing: colors, widths, eraser, bucket, undo and clear. */
export function Tools({ tool, onTool, sketch }: { tool: Tool; onTool: (tool: Tool) => void; sketch: Sketch }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        sketch.draw({ k: "undo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sketch]);

  const erasing = tool.color === ERASER && !tool.bucket;
  return (
    <div className="rab-tools" data-rab-tools="">
      <div className="rab-palette" role="group" aria-label="Cores">
        {INK_COLORS.map((hex, i) => (
          <button
            key={hex}
            type="button"
            // The first color is the paper itself: with the pen it is the eraser, with the bucket it paints white.
            aria-label={i === ERASER ? "Branco" : COLOR_NAMES[i]}
            title={i === ERASER ? "Branco" : COLOR_NAMES[i]}
            aria-pressed={tool.color === i}
            onClick={() => onTool({ ...tool, color: i })}
            className="rab-color"
            style={{ background: hex }}
            data-rab-color={i}
          />
        ))}
      </div>
      <div className="rab-buttons">
        {INK_SIZES.map((_, i) => (
          <button key={i} type="button" aria-label={`Ponta ${i + 1}`} aria-pressed={!tool.bucket && tool.size === i} onClick={() => onTool({ ...tool, size: i, bucket: false })} className="rab-tool" data-rab-size={i}>
            <span className="rounded-full bg-current" style={{ width: 4 + i * 5, height: 4 + i * 5 }} />
          </button>
        ))}
        <button type="button" aria-label="Borracha" title="Borracha" aria-pressed={erasing} onClick={() => onTool({ ...tool, color: ERASER, bucket: false })} className="rab-tool" data-rab-tool="eraser">
          <Eraser className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Balde de tinta" title="Balde de tinta" aria-pressed={tool.bucket} onClick={() => onTool({ ...tool, bucket: !tool.bucket })} className="rab-tool" data-rab-tool="bucket">
          <PaintBucket className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" onClick={() => sketch.draw({ k: "undo" })} className="rab-tool" data-rab-tool="undo">
          <Undo2 className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Limpar tudo" title="Limpar tudo (dá pra desfazer)" onClick={() => sketch.draw({ k: "clear" })} className="rab-tool" data-rab-tool="clear">
          <Trash2 className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
