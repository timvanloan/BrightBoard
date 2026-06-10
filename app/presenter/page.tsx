"use client";

import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SHAPE_COLOR, GRID_SIZE, STROKE, estimateSetLength, getShapeSets, opsToPath } from "../lib/whiteboard";
import type { Camera, FlowMode, Shape } from "../lib/whiteboard";

type PresenterState = {
  shapes: Shape[];
  camera: Camera;
  flowMode: FlowMode;
  updatedAt: number;
};

const PRESENTER_KEY = "sketchflow.presenter.state.v1";
const PRESENTER_CHANNEL = "sketchflow.presenter.channel.v1";

function HandwrittenText({
  text,
  x,
  y,
  fontSize,
  fill,
  textAnchor,
  className,
  dominantBaseline,
}: {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fill?: string;
  textAnchor?: "start" | "middle" | "end";
  className?: string;
  dominantBaseline?: "auto" | "middle" | "hanging" | "central";
}) {
  return (
    <motion.text
      x={x}
      y={y}
      textAnchor={textAnchor}
      dominantBaseline={dominantBaseline}
      className={className}
      style={{ fontFamily: "var(--font-handwriting)", fontSize, fill }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: Math.max(0.25, Math.min(0.8, text.length * 0.03)), ease: "easeOut" }}
    >
      {text}
    </motion.text>
  );
}

function UxChannelsLettering({
  shape,
  fill,
}: {
  shape: Exclude<Shape, { type: "line" | "text" }>;
  fill: string;
}) {
  const { x, y, width: w, height: h } = shape;
  const common = { fontFamily: "var(--font-handwriting)", fill } as const;
  return (
    <g className="select-none">
      <text x={x + w * 0.14} y={y + h * 0.135} fontSize={Math.max(8, w * 0.04)} style={common}>
        react
      </text>
      <text x={x + w * 0.89} y={y + h * 0.565} fontSize={Math.max(8, w * 0.045)} textAnchor="middle" style={common}>
        hi!
      </text>
    </g>
  );
}

function WinningLettering({
  shape,
}: {
  shape: Exclude<Shape, { type: "line" | "text" }>;
}) {
  const { x, y, width: w, height: h } = shape;
  const common = { fontFamily: "var(--font-handwriting)", fill: "#dc2626", fontWeight: 700, fontStyle: "italic" } as const;
  return (
    <g className="select-none">
      <text x={x + w * 0.08} y={y + h * 0.4} fontSize={Math.max(20, w * 0.095)} style={common}>
        Stop rebuilding the engine.
      </text>
      <text
        x={x + w * 0.08}
        y={y + h * 0.74}
        fontSize={Math.max(20, w * 0.095)}
        textDecoration="underline"
        style={common}
      >
        Start winning the race.
      </text>
    </g>
  );
}

function getBoxLabelFontSize(shape: Exclude<Shape, { type: "line" | "text" }>, text: string) {
  const lines = (text || "").split("\n");
  const longestLine = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const widthBudget = Math.max(24, shape.width - 20);
  const heightBudget = Math.max(24, shape.height - 20);
  const sizeByWidth = widthBudget / Math.max(1, longestLine * 0.62);
  const sizeByHeight = heightBudget / Math.max(1, lines.length * 1.35);
  return Math.max(20, Math.min(56, Math.min(sizeByWidth + 4, sizeByHeight + 4)));
}

function getBoxLabelLayout(shape: Exclude<Shape, { type: "line" | "text" }>) {
  if (shape.type === "bracketLeft") {
    return {
      x: shape.x + shape.width + 20,
      y: shape.y + shape.height / 2,
      textAnchor: "start" as const,
      dominantBaseline: "middle" as const,
      isOutside: true,
    };
  }
  if (shape.type === "bracketRight") {
    return {
      x: shape.x - shape.width - 8,
      y: shape.y + shape.height / 2,
      textAnchor: "start" as const,
      dominantBaseline: "middle" as const,
      isOutside: true,
    };
  }
  return {
    x: shape.x + shape.width / 2,
    y: shape.y + shape.height + 20,
    textAnchor: "middle" as const,
    dominantBaseline: "hanging" as const,
    isOutside: true,
  };
}

function getArrowHeadLines(shape: Extract<Shape, { type: "line" }>) {
  const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
  const size = 14;
  const build = (x: number, y: number, heading: number) => {
    const left = heading + Math.PI - Math.PI / 7;
    const right = heading + Math.PI + Math.PI / 7;
    return [
      { x1: x, y1: y, x2: x + size * Math.cos(left), y2: y + size * Math.sin(left) },
      { x1: x, y1: y, x2: x + size * Math.cos(right), y2: y + size * Math.sin(right) },
    ];
  };
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (shape.ending === "end" || shape.ending === "both") segments.push(...build(shape.x2, shape.y2, angle));
  if (shape.ending === "start" || shape.ending === "both")
    segments.push(...build(shape.x1, shape.y1, angle + Math.PI));
  return segments;
}

export default function PresenterPage() {
  const [payload, setPayload] = useState<PresenterState>(() => {
    if (typeof window !== "undefined") {
      const fromStorage = localStorage.getItem(PRESENTER_KEY);
      if (fromStorage) {
        try {
          return JSON.parse(fromStorage) as PresenterState;
        } catch {
          return { shapes: [], camera: { x: 160, y: 120, scale: 1 }, flowMode: "lr", updatedAt: 0 };
        }
      }
    }
    return { shapes: [], camera: { x: 160, y: 120, scale: 1 }, flowMode: "lr", updatedAt: 0 };
  });

  useEffect(() => {
    const channel = new BroadcastChannel(PRESENTER_CHANNEL);
    channel.onmessage = (event: MessageEvent<PresenterState>) => setPayload(event.data);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PRESENTER_KEY || !event.newValue) return;
      try {
        setPayload(JSON.parse(event.newValue));
      } catch {
        // Ignore malformed state.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      channel.close();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const shapes = useMemo(() => payload.shapes, [payload.shapes]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-white">
      <svg className="h-full w-full">
        <defs>
          <pattern id="grid" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
            <path d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`} fill="none" stroke="rgba(30,58,138,0.05)" />
          </pattern>
        </defs>
        <g transform={`translate(${payload.camera.x} ${payload.camera.y}) scale(${payload.camera.scale})`}>
          <rect x={-30000} y={-30000} width={60000} height={60000} fill="url(#grid)" />
          {shapes.map((shape) => {
            if (shape.type === "text") {
              return (
                <motion.g
                  key={shape.id}
                  initial={{ opacity: 0, y: shape.y - 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <HandwrittenText
                    text={shape.value}
                    x={shape.x}
                    y={shape.y}
                    fontSize={38}
                    fill={shape.color ?? DEFAULT_SHAPE_COLOR}
                    className="select-none"
                  />
                </motion.g>
              );
            }

            if (shape.type === "line") {
              const lineLength = Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1);
              const arrows = getArrowHeadLines(shape);
              return (
                <g key={shape.id}>
                  <motion.line
                    x1={shape.x1}
                    y1={shape.y1}
                    x2={shape.x2}
                    y2={shape.y2}
                    stroke={shape.color ?? STROKE}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    initial={{ strokeDasharray: `${lineLength} ${lineLength}`, strokeDashoffset: lineLength }}
                    animate={{ strokeDashoffset: 0, strokeDasharray: `${lineLength * 2} 0` }}
                    transition={{ duration: 1.2, ease: "linear" }}
                  />
                  {arrows.map((seg, idx) => {
                    const segLength = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
                    return (
                      <motion.line
                        key={`${shape.id}-arrow-${idx}`}
                        x1={seg.x1}
                        y1={seg.y1}
                        x2={seg.x2}
                        y2={seg.y2}
                        stroke={shape.color ?? STROKE}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        initial={{ opacity: 0, strokeDasharray: `${segLength} ${segLength}`, strokeDashoffset: segLength }}
                        animate={{ opacity: 1, strokeDashoffset: 0, strokeDasharray: `${segLength * 2} 0` }}
                        transition={{ duration: 0.2, delay: 1.05, ease: "linear" }}
                      />
                    );
                  })}
                </g>
              );
            }

            const paths = getShapeSets(shape, shapes, payload.flowMode ?? "lr").map((set, index) => {
              const d = opsToPath(set.ops);
              const length = estimateSetLength(set);
              return (
                <motion.path
                  key={`${shape.id}-${index}`}
                  d={d}
                  fill="none"
                  stroke={shape.color ?? STROKE}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ strokeDasharray: `${length} ${length}`, strokeDashoffset: length }}
                  animate={{ strokeDashoffset: 0, strokeDasharray: `${length * 2} 0` }}
                  transition={{ duration: 1.2, ease: "easeInOut", delay: index * 0.06 }}
                />
              );
            });

            return (
              <g key={shape.id}>
                {paths}
                {shape.type === "uxChannels" && (
                  <UxChannelsLettering shape={shape} fill={shape.color ?? DEFAULT_SHAPE_COLOR} />
                )}
                {shape.type === "winning" && <WinningLettering shape={shape} />}
                {Boolean(shape.label?.trim()) && (
                  (() => {
                    const labelLayout = getBoxLabelLayout(shape);
                    return (
                  <HandwrittenText
                    text={shape.label ?? ""}
                    x={labelLayout.x}
                    y={labelLayout.y}
                    textAnchor={labelLayout.textAnchor}
                    dominantBaseline={labelLayout.dominantBaseline}
                    fontSize={
                      labelLayout.isOutside
                        ? Math.max(22, Math.min(40, shape.width / 6 + 4))
                        : getBoxLabelFontSize(shape, shape.label ?? "")
                    }
                    className="fill-slate-700"
                  />
                    );
                  })()
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
