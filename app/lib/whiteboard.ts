"use client";

import rough from "roughjs";
import type { Op, OpSet, Options } from "roughjs/bin/core";

export type Tool =
  | "select"
  | "rectangle"
  | "ellipse"
  | "triangle"
  | "bracketRight"
  | "bracketLeft"
  | "bracketUp"
  | "bracketDown"
  | "line"
  | "text"
  | "customer"
  | "community"
  | "businessLogic"
  | "security"
  | "uxChannels"
  | "winning"
  | "innovation"
  | "speed"
  | "roi"
  | "availability"
  | "valueInMarket"
  | "llm"
  | "storage"
  | "agent"
  | "agentHarness"
  | "claudeCode"
  | "cloud"
  | "dataLake"
  | "integration"
  | "mcp";

export type LineEnding = "none" | "start" | "end" | "both";
export type LineStyle = "orthogonal" | "direct";

export type BoxShapeType =
  | "rectangle"
  | "ellipse"
  | "triangle"
  | "bracketRight"
  | "bracketLeft"
  | "bracketUp"
  | "bracketDown"
  | "customer"
  | "community"
  | "businessLogic"
  | "security"
  | "uxChannels"
  | "winning"
  | "innovation"
  | "speed"
  | "roi"
  | "availability"
  | "valueInMarket"
  | "llm"
  | "storage"
  | "agent"
  | "agentHarness"
  | "claudeCode"
  | "cloud"
  | "dataLake"
  | "integration"
  | "mcp";

export type Shape =
  | {
      id: string;
      type: BoxShapeType;
      x: number;
      y: number;
      width: number;
      height: number;
      label?: string;
      seed: number;
      color?: string;
    }
  | {
      id: string;
      type: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      ending: LineEnding;
      style?: LineStyle;
      seed: number;
      color?: string;
    }
  | {
      id: string;
      type: "text";
      x: number;
      y: number;
      value: string;
      color?: string;
    };

export type Draft =
  | { type: BoxShapeType; x: number; y: number; width: number; height: number; color?: string }
  | { type: "line"; x1: number; y1: number; x2: number; y2: number; ending: LineEnding; style?: LineStyle; color?: string };

export type Camera = { x: number; y: number; scale: number };
export type ConnectorPoint = { x: number; y: number };
export type ConnectorSide = "top" | "right" | "bottom" | "left";
export type ConnectorSnap = { shapeId: string; point: ConnectorPoint; distance: number };
export type ConnectorRole = "source" | "target";
export type FlowMode = "lr" | "tb" | "rl" | "bt";
type ConnectorCandidate = { shapeId: string; point: ConnectorPoint; side: ConnectorSide; distance: number };

export const GRID_SIZE = 16;
export const STROKE = "#111111";
export const DEFAULT_SHAPE_COLOR = "#111111";
export const CAMERA_MIN = 0.25;
export const CAMERA_MAX = 2.5;

const ARROW_HEAD_SIZE = 16;
const roughGenerator = rough.generator();

export function snap(value: number) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

export function randomSeed() {
  return Math.floor(Math.random() * 100000);
}

export function opsToPath(ops: Op[]) {
  let d = "";
  for (const op of ops) {
    const data = op.data;
    if (op.op === "move") d += `M ${data[0]} ${data[1]} `;
    if (op.op === "lineTo") d += `L ${data[0]} ${data[1]} `;
    if (op.op === "bcurveTo") d += `C ${data[0]} ${data[1]}, ${data[2]} ${data[3]}, ${data[4]} ${data[5]} `;
  }
  return d.trim();
}

export function estimateSetLength(set: OpSet) {
  return Math.max(
    80,
    set.ops.reduce((sum, op) => {
      if (op.op === "lineTo") return sum + 25;
      if (op.op === "bcurveTo") return sum + 40;
      return sum + 5;
    }, 0),
  );
}

function baseOptions(seed: number, color = DEFAULT_SHAPE_COLOR): Options {
  return {
    roughness: 1.5,
    bowing: 2,
    seed,
    stroke: color,
    strokeWidth: 2.4,
    disableMultiStroke: false,
  };
}

function getArrowAt(x: number, y: number, angle: number, seed: number, color = DEFAULT_SHAPE_COLOR): OpSet[] {
  const left = angle + Math.PI - Math.PI / 7;
  const right = angle + Math.PI + Math.PI / 7;
  const options = { ...baseOptions(seed, color), disableMultiStroke: true };
  return [
    ...roughGenerator
      .line(x, y, x + ARROW_HEAD_SIZE * Math.cos(left), y + ARROW_HEAD_SIZE * Math.sin(left), options)
      .sets,
    ...roughGenerator
      .line(x, y, x + ARROW_HEAD_SIZE * Math.cos(right), y + ARROW_HEAD_SIZE * Math.sin(right), options)
      .sets,
  ];
}

type Segment = { x1: number; y1: number; x2: number; y2: number };
type BoxBounds = { xMin: number; xMax: number; yMin: number; yMax: number };

function getBounds(shape: Exclude<Shape, { type: "line" | "text" }>): BoxBounds {
  const xMin = Math.min(shape.x, shape.x + shape.width);
  const xMax = Math.max(shape.x, shape.x + shape.width);
  const yMin = Math.min(shape.y, shape.y + shape.height);
  const yMax = Math.max(shape.y, shape.y + shape.height);
  return { xMin, xMax, yMin, yMax };
}

function getSegmentAngle(segment: Segment) {
  return Math.atan2(segment.y2 - segment.y1, segment.x2 - segment.x1);
}

function getLineSets(shape: Extract<Shape, { type: "line" }>, allShapes: Shape[], flowMode: FlowMode) {
  void allShapes;
  void flowMode;
  const segments = [{ x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2 }];
  const sets: OpSet[] = [];

  const strokeColor = shape.color ?? DEFAULT_SHAPE_COLOR;
  segments.forEach((segment, index) => {
    const options = { ...baseOptions(shape.seed + index, strokeColor), disableMultiStroke: true };
    sets.push(
      ...roughGenerator
        .line(segment.x1, segment.y1, segment.x2, segment.y2, options)
        .sets,
    );
  });

  const firstSegment = segments[0];
  const lastSegment = segments[segments.length - 1];

  if (shape.ending === "end" || shape.ending === "both") {
    sets.push(...getArrowAt(shape.x2, shape.y2, getSegmentAngle(lastSegment), shape.seed + 10, strokeColor));
  }
  if (shape.ending === "start" || shape.ending === "both") {
    sets.push(
      ...getArrowAt(shape.x1, shape.y1, getSegmentAngle(firstSegment) + Math.PI, shape.seed + 11, strokeColor),
    );
  }
  return sets;
}

function getBoxSets(shape: Extract<Shape, { type: BoxShapeType }>) {
  const options = baseOptions(shape.seed, shape.color ?? DEFAULT_SHAPE_COLOR);
  const { x, y, width: w, height: h } = shape;

  if (shape.type === "rectangle") return roughGenerator.rectangle(x, y, w, h, options).sets;
  if (shape.type === "ellipse") return roughGenerator.ellipse(x + w / 2, y + h / 2, Math.abs(w), Math.abs(h), options).sets;
  if (shape.type === "triangle") {
    const points: [number, number][] = [
      [x + w * 0.5, y],
      [x + w, y + h],
      [x, y + h],
    ];
    return roughGenerator.polygon(points, options).sets;
  }

  if (shape.type === "bracketRight") {
    return roughGenerator.linearPath(
      [
        [x + w * 0.2, y + h * 0.1],
        [x + w * 0.2, y + h * 0.9],
        [x + w * 0.8, y + h * 0.9],
        [x + w * 0.8, y + h * 0.8],
        [x + w * 0.34, y + h * 0.8],
        [x + w * 0.34, y + h * 0.2],
        [x + w * 0.8, y + h * 0.2],
        [x + w * 0.8, y + h * 0.1],
        [x + w * 0.2, y + h * 0.1],
      ],
      options,
    ).sets;
  }

  if (shape.type === "bracketLeft") {
    return roughGenerator.linearPath(
      [
        [x + w * 0.8, y + h * 0.1],
        [x + w * 0.8, y + h * 0.9],
        [x + w * 0.2, y + h * 0.9],
        [x + w * 0.2, y + h * 0.8],
        [x + w * 0.66, y + h * 0.8],
        [x + w * 0.66, y + h * 0.2],
        [x + w * 0.2, y + h * 0.2],
        [x + w * 0.2, y + h * 0.1],
        [x + w * 0.8, y + h * 0.1],
      ],
      options,
    ).sets;
  }

  if (shape.type === "bracketDown") {
    return roughGenerator.linearPath(
      [
        [x + w * 0.1, y + h * 0.2],
        [x + w * 0.9, y + h * 0.2],
        [x + w * 0.9, y + h * 0.8],
        [x + w * 0.8, y + h * 0.8],
        [x + w * 0.8, y + h * 0.34],
        [x + w * 0.2, y + h * 0.34],
        [x + w * 0.2, y + h * 0.8],
        [x + w * 0.1, y + h * 0.8],
        [x + w * 0.1, y + h * 0.2],
      ],
      options,
    ).sets;
  }

  if (shape.type === "bracketUp") {
    return roughGenerator.linearPath(
      [
        [x + w * 0.1, y + h * 0.8],
        [x + w * 0.9, y + h * 0.8],
        [x + w * 0.9, y + h * 0.2],
        [x + w * 0.8, y + h * 0.2],
        [x + w * 0.8, y + h * 0.66],
        [x + w * 0.2, y + h * 0.66],
        [x + w * 0.2, y + h * 0.2],
        [x + w * 0.1, y + h * 0.2],
        [x + w * 0.1, y + h * 0.8],
      ],
      options,
    ).sets;
  }

  if (shape.type === "customer") {
    const headSize = Math.min(w, h) * 0.34;
    const headCx = x + w * 0.5;
    const headCy = y + h * 0.26;
    const bodyY = y + h * 0.5;
    return [
      ...roughGenerator.ellipse(headCx, headCy, headSize, headSize, options).sets,
      ...roughGenerator.curve(
        [
          [x + w * 0.2, y + h * 0.86],
          [x + w * 0.28, bodyY],
          [x + w * 0.72, bodyY],
          [x + w * 0.8, y + h * 0.86],
        ],
        options,
      ).sets,
    ];
  }

  if (shape.type === "community") {
    const headSize = Math.min(w, h) * 0.24;
    return [
      // Center person
      ...roughGenerator.ellipse(x + w * 0.5, y + h * 0.3, headSize, headSize, options).sets,
      ...roughGenerator.curve(
        [
          [x + w * 0.36, y + h * 0.84],
          [x + w * 0.4, y + h * 0.58],
          [x + w * 0.6, y + h * 0.58],
          [x + w * 0.64, y + h * 0.84],
        ],
        options,
      ).sets,
      // Left person
      ...roughGenerator.ellipse(x + w * 0.28, y + h * 0.4, headSize * 0.9, headSize * 0.9, options).sets,
      ...roughGenerator.curve(
        [
          [x + w * 0.14, y + h * 0.86],
          [x + w * 0.18, y + h * 0.64],
          [x + w * 0.34, y + h * 0.64],
          [x + w * 0.38, y + h * 0.86],
        ],
        options,
      ).sets,
      // Right person
      ...roughGenerator.ellipse(x + w * 0.72, y + h * 0.4, headSize * 0.9, headSize * 0.9, options).sets,
      ...roughGenerator.curve(
        [
          [x + w * 0.62, y + h * 0.86],
          [x + w * 0.66, y + h * 0.64],
          [x + w * 0.82, y + h * 0.64],
          [x + w * 0.86, y + h * 0.86],
        ],
        options,
      ).sets,
    ];
  }

  if (shape.type === "businessLogic") {
    return [
      // Main checklist board
      ...roughGenerator.rectangle(x + w * 0.12, y + h * 0.16, w * 0.76, h * 0.68, options).sets,
      // Checklist lines
      ...roughGenerator.line(x + w * 0.34, y + h * 0.32, x + w * 0.78, y + h * 0.32, options).sets,
      ...roughGenerator.line(x + w * 0.34, y + h * 0.5, x + w * 0.78, y + h * 0.5, options).sets,
      ...roughGenerator.line(x + w * 0.34, y + h * 0.68, x + w * 0.78, y + h * 0.68, options).sets,
      // Checkbox outlines
      ...roughGenerator.rectangle(x + w * 0.2, y + h * 0.27, w * 0.08, h * 0.1, options).sets,
      ...roughGenerator.rectangle(x + w * 0.2, y + h * 0.45, w * 0.08, h * 0.1, options).sets,
      ...roughGenerator.rectangle(x + w * 0.2, y + h * 0.63, w * 0.08, h * 0.1, options).sets,
      // Check marks
      ...roughGenerator.line(x + w * 0.215, y + h * 0.32, x + w * 0.236, y + h * 0.34, options).sets,
      ...roughGenerator.line(x + w * 0.236, y + h * 0.34, x + w * 0.266, y + h * 0.29, options).sets,
      ...roughGenerator.line(x + w * 0.215, y + h * 0.5, x + w * 0.236, y + h * 0.52, options).sets,
      ...roughGenerator.line(x + w * 0.236, y + h * 0.52, x + w * 0.266, y + h * 0.47, options).sets,
      ...roughGenerator.line(x + w * 0.215, y + h * 0.68, x + w * 0.236, y + h * 0.7, options).sets,
      ...roughGenerator.line(x + w * 0.236, y + h * 0.7, x + w * 0.266, y + h * 0.65, options).sets,
    ];
  }

  if (shape.type === "security") {
    const shieldSize = Math.min(w * 0.54, h * 0.6);
    const shieldHalfW = shieldSize * 0.42;
    const shieldTopY = y + h * 0.26;
    const shieldMidY = shieldTopY + shieldSize * 0.5;
    const shieldBottomY = shieldTopY + shieldSize * 0.98;
    const shieldCx = x + w * 0.5;
    const shieldPath = [
      `M ${shieldCx} ${shieldTopY}`,
      `L ${shieldCx + shieldHalfW} ${shieldTopY + shieldSize * 0.16}`,
      `L ${shieldCx + shieldHalfW} ${shieldMidY}`,
      `Q ${shieldCx + shieldHalfW} ${shieldTopY + shieldSize * 0.78}, ${shieldCx} ${shieldBottomY}`,
      `Q ${shieldCx - shieldHalfW} ${shieldTopY + shieldSize * 0.78}, ${shieldCx - shieldHalfW} ${shieldMidY}`,
      `L ${shieldCx - shieldHalfW} ${shieldTopY + shieldSize * 0.16}`,
      "Z",
    ].join(" ");
    return [
      // Outer secure service box
      ...roughGenerator.rectangle(x + w * 0.12, y + h * 0.14, w * 0.76, h * 0.72, options).sets,
      // Shield icon
      ...roughGenerator.path(shieldPath, options).sets,
      // Check mark inside shield
      ...roughGenerator.line(shieldCx - shieldSize * 0.16, shieldTopY + shieldSize * 0.5, shieldCx - shieldSize * 0.04, shieldTopY + shieldSize * 0.64, options).sets,
      ...roughGenerator.line(shieldCx - shieldSize * 0.04, shieldTopY + shieldSize * 0.64, shieldCx + shieldSize * 0.2, shieldTopY + shieldSize * 0.34, options).sets,
    ];
  }

  if (shape.type === "uxChannels") {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    return [
      // Center hub (dark filled square via dense hatch)
      ...roughGenerator.rectangle(cx - w * 0.035, cy - h * 0.05, w * 0.07, h * 0.1, {
        ...options,
        fill: shape.color ?? DEFAULT_SHAPE_COLOR,
        fillStyle: "solid",
      }).sets,

      // Four spokes radiating from hub
      ...roughGenerator.line(cx - w * 0.04, cy - h * 0.05, x + w * 0.37, y + h * 0.33, options).sets,
      ...roughGenerator.line(cx + w * 0.04, cy - h * 0.05, x + w * 0.63, y + h * 0.33, options).sets,
      ...roughGenerator.line(cx - w * 0.04, cy + h * 0.05, x + w * 0.37, y + h * 0.67, options).sets,
      ...roughGenerator.line(cx + w * 0.04, cy + h * 0.05, x + w * 0.63, y + h * 0.67, options).sets,

      // Top-left web browser window ("www" text added in render layer)
      ...roughGenerator.rectangle(x + w * 0.12, y + h * 0.08, w * 0.26, h * 0.22, options).sets,
      ...roughGenerator.line(x + w * 0.12, y + h * 0.15, x + w * 0.38, y + h * 0.15, options).sets,
      ...roughGenerator.rectangle(x + w * 0.16, y + h * 0.18, w * 0.18, h * 0.08, options).sets,
      ...roughGenerator.line(x + w * 0.16, y + h * 0.18, x + w * 0.34, y + h * 0.26, options).sets,
      ...roughGenerator.line(x + w * 0.34, y + h * 0.18, x + w * 0.16, y + h * 0.26, options).sets,
      ...roughGenerator.line(x + w * 0.16, y + h * 0.28, x + w * 0.25, y + h * 0.28, options).sets,
      ...roughGenerator.line(x + w * 0.27, y + h * 0.28, x + w * 0.34, y + h * 0.28, options).sets,

      // Top-right cartoon iPhone (rounded body, notch, screen, home bar)
      ...roughGenerator.path(
        [
          `M ${x + w * 0.645} ${y + h * 0.06}`,
          `Q ${x + w * 0.62} ${y + h * 0.06}, ${x + w * 0.62} ${y + h * 0.1}`,
          `L ${x + w * 0.62} ${y + h * 0.3}`,
          `Q ${x + w * 0.62} ${y + h * 0.34}, ${x + w * 0.645} ${y + h * 0.34}`,
          `L ${x + w * 0.775} ${y + h * 0.34}`,
          `Q ${x + w * 0.8} ${y + h * 0.34}, ${x + w * 0.8} ${y + h * 0.3}`,
          `L ${x + w * 0.8} ${y + h * 0.1}`,
          `Q ${x + w * 0.8} ${y + h * 0.06}, ${x + w * 0.775} ${y + h * 0.06}`,
          "Z",
        ].join(" "),
        options,
      ).sets,
      // Notch
      ...roughGenerator.line(x + w * 0.685, y + h * 0.075, x + w * 0.735, y + h * 0.075, options).sets,
      // Screen area
      ...roughGenerator.rectangle(x + w * 0.64, y + h * 0.095, w * 0.14, h * 0.21, options).sets,
      // Home indicator bar
      ...roughGenerator.line(x + w * 0.685, y + h * 0.325, x + w * 0.735, y + h * 0.325, options).sets,

      // Bottom-left filled hashtag "#" (two slanted vertical bars, two slanted horizontal bars)
      ...(() => {
        const hashFill = { ...options, fill: shape.color ?? DEFAULT_SHAPE_COLOR, fillStyle: "hachure" };
        const ax = x + w * 0.16; // left edge of hashtag region
        const aw = w * 0.2; // width of hashtag region
        const ay = y + h * 0.6; // top edge
        const ah = h * 0.26; // height
        const slant = aw * 0.12; // horizontal slant offset
        const barT = aw * 0.16; // bar thickness
        // helper to build a slanted vertical bar
        const vBar = (vx: number) =>
          roughGenerator.polygon(
            [
              [vx + slant, ay],
              [vx + slant + barT, ay],
              [vx + barT, ay + ah],
              [vx, ay + ah],
            ],
            hashFill,
          ).sets;
        // helper to build a slanted horizontal bar
        const hBar = (hy: number) =>
          roughGenerator.polygon(
            [
              [ax, hy + barT * 0.5],
              [ax + aw, hy - barT * 0.5],
              [ax + aw, hy - barT * 0.5 + barT],
              [ax, hy + barT * 0.5 + barT],
            ],
            hashFill,
          ).sets;
        return [
          ...vBar(ax + aw * 0.28),
          ...vBar(ax + aw * 0.58),
          ...hBar(ay + ah * 0.3),
          ...hBar(ay + ah * 0.62),
        ];
      })(),

      // Bottom-right primary chat bubble with three dots
      ...roughGenerator.path(
        [
          `M ${x + w * 0.62} ${y + h * 0.66}`,
          `Q ${x + w * 0.61} ${y + h * 0.57}, ${x + w * 0.7} ${y + h * 0.57}`,
          `L ${x + w * 0.78} ${y + h * 0.57}`,
          `Q ${x + w * 0.87} ${y + h * 0.57}, ${x + w * 0.87} ${y + h * 0.66}`,
          `Q ${x + w * 0.87} ${y + h * 0.74}, ${x + w * 0.78} ${y + h * 0.74}`,
          `L ${x + w * 0.72} ${y + h * 0.74}`,
          `L ${x + w * 0.68} ${y + h * 0.81}`,
          `L ${x + w * 0.69} ${y + h * 0.74}`,
          `Q ${x + w * 0.62} ${y + h * 0.74}, ${x + w * 0.62} ${y + h * 0.66}`,
          "Z",
        ].join(" "),
        options,
      ).sets,
      ...roughGenerator.circle(x + w * 0.7, y + h * 0.655, h * 0.013, { ...options, fill: shape.color ?? DEFAULT_SHAPE_COLOR, fillStyle: "solid" }).sets,
      ...roughGenerator.circle(x + w * 0.74, y + h * 0.655, h * 0.013, { ...options, fill: shape.color ?? DEFAULT_SHAPE_COLOR, fillStyle: "solid" }).sets,
      ...roughGenerator.circle(x + w * 0.78, y + h * 0.655, h * 0.013, { ...options, fill: shape.color ?? DEFAULT_SHAPE_COLOR, fillStyle: "solid" }).sets,

      // Bottom-right secondary "hi!" bubble (text in render layer)
      ...roughGenerator.path(
        [
          `M ${x + w * 0.82} ${y + h * 0.56}`,
          `Q ${x + w * 0.83} ${y + h * 0.5}, ${x + w * 0.89} ${y + h * 0.5}`,
          `Q ${x + w * 0.96} ${y + h * 0.5}, ${x + w * 0.96} ${y + h * 0.56}`,
          `Q ${x + w * 0.96} ${y + h * 0.62}, ${x + w * 0.89} ${y + h * 0.62}`,
          `L ${x + w * 0.86} ${y + h * 0.67}`,
          `L ${x + w * 0.87} ${y + h * 0.62}`,
          `Q ${x + w * 0.82} ${y + h * 0.62}, ${x + w * 0.82} ${y + h * 0.56}`,
          "Z",
        ].join(" "),
        options,
      ).sets,
    ];
  }

  if (shape.type === "winning") {
    return [];
  }

  if (shape.type === "innovation") {
    const bulbCx = x + w * 0.5;
    const bulbCy = y + h * 0.42;
    const bulbW = w * 0.56;
    const bulbH = h * 0.52;
    return [
      // Lit bulb glass
      ...roughGenerator.ellipse(bulbCx, bulbCy, bulbW, bulbH, options).sets,
      // Bulb neck + base
      ...roughGenerator.line(x + w * 0.42, y + h * 0.66, x + w * 0.42, y + h * 0.76, options).sets,
      ...roughGenerator.line(x + w * 0.58, y + h * 0.66, x + w * 0.58, y + h * 0.76, options).sets,
      ...roughGenerator.rectangle(x + w * 0.38, y + h * 0.76, w * 0.24, h * 0.14, options).sets,
      // Screw hatches at base
      ...roughGenerator.line(x + w * 0.4, y + h * 0.79, x + w * 0.6, y + h * 0.79, options).sets,
      ...roughGenerator.line(x + w * 0.4, y + h * 0.83, x + w * 0.6, y + h * 0.83, options).sets,
      ...roughGenerator.line(x + w * 0.4, y + h * 0.87, x + w * 0.6, y + h * 0.87, options).sets,
      // Filament
      ...roughGenerator.line(x + w * 0.45, y + h * 0.52, x + w * 0.55, y + h * 0.52, options).sets,
      ...roughGenerator.line(x + w * 0.45, y + h * 0.52, x + w * 0.5, y + h * 0.58, options).sets,
      ...roughGenerator.line(x + w * 0.55, y + h * 0.52, x + w * 0.5, y + h * 0.58, options).sets,
      ...roughGenerator.curve(
        [
          [x + w * 0.44, y + h * 0.58],
          [x + w * 0.48, y + h * 0.55],
          [x + w * 0.52, y + h * 0.61],
          [x + w * 0.56, y + h * 0.58],
        ],
        options,
      ).sets,
      // Rays kept outside the bulb silhouette.
      ...roughGenerator.line(x + w * 0.5, y + h * 0.02, x + w * 0.5, y + h * 0.11, options).sets,
      ...roughGenerator.line(x + w * 0.28, y + h * 0.06, x + w * 0.35, y + h * 0.13, options).sets,
      ...roughGenerator.line(x + w * 0.72, y + h * 0.06, x + w * 0.65, y + h * 0.13, options).sets,
      ...roughGenerator.line(x + w * 0.1, y + h * 0.26, x + w * 0.2, y + h * 0.31, options).sets,
      ...roughGenerator.line(x + w * 0.9, y + h * 0.26, x + w * 0.8, y + h * 0.31, options).sets,
      ...roughGenerator.line(x + w * 0.1, y + h * 0.52, x + w * 0.21, y + h * 0.5, options).sets,
      ...roughGenerator.line(x + w * 0.9, y + h * 0.52, x + w * 0.79, y + h * 0.5, options).sets,
    ];
  }

  if (shape.type === "speed") {
    const tipX = x + w * 0.9;
    const bodyTop = y + h * 0.32;
    const bodyBottom = y + h * 0.62;
    return [
      // Forward arrow body.
      ...roughGenerator.path(
        [
          `M ${x + w * 0.14} ${bodyTop}`,
          `L ${x + w * 0.58} ${bodyTop}`,
          `L ${x + w * 0.58} ${y + h * 0.2}`,
          `L ${tipX} ${y + h * 0.47}`,
          `L ${x + w * 0.58} ${y + h * 0.74}`,
          `L ${x + w * 0.58} ${bodyBottom}`,
          `L ${x + w * 0.14} ${bodyBottom}`,
          "Z",
        ].join(" "),
        options,
      ).sets,
      // Wheels.
      ...roughGenerator.circle(x + w * 0.3, y + h * 0.78, h * 0.2, options).sets,
      ...roughGenerator.circle(x + w * 0.56, y + h * 0.78, h * 0.2, options).sets,
      // Wheel motion accents.
      ...roughGenerator.arc(x + w * 0.3, y + h * 0.78, h * 0.28, h * 0.28, Math.PI * 1.2, Math.PI * 1.9, false, options).sets,
      ...roughGenerator.arc(x + w * 0.56, y + h * 0.78, h * 0.28, h * 0.28, Math.PI * 1.2, Math.PI * 1.9, false, options).sets,
    ];
  }

  if (shape.type === "roi") {
    return [
      // Central dollar sign.
      ...roughGenerator.path(
        [
          `M ${x + w * 0.6} ${y + h * 0.28}`,
          `Q ${x + w * 0.39} ${y + h * 0.2}, ${x + w * 0.39} ${y + h * 0.4}`,
          `Q ${x + w * 0.39} ${y + h * 0.52}, ${x + w * 0.56} ${y + h * 0.57}`,
          `Q ${x + w * 0.72} ${y + h * 0.63}, ${x + w * 0.67} ${y + h * 0.78}`,
          `Q ${x + w * 0.6} ${y + h * 0.89}, ${x + w * 0.42} ${y + h * 0.8}`,
        ].join(" "),
        options,
      ).sets,
      // Two vertical bars through the "$".
      ...roughGenerator.line(x + w * 0.49, y + h * 0.2, x + w * 0.49, y + h * 0.88, options).sets,
      ...roughGenerator.line(x + w * 0.53, y + h * 0.2, x + w * 0.53, y + h * 0.88, options).sets,
    ];
  }

  if (shape.type === "availability") {
    const lockBodyX = x + w * 0.2;
    const lockBodyY = y + h * 0.42;
    const lockBodyW = w * 0.6;
    const lockBodyH = h * 0.46;
    return [
      // Thick shackle.
      ...roughGenerator.arc(x + w * 0.5, y + h * 0.43, w * 0.54, h * 0.52, Math.PI, Math.PI * 2, false, options).sets,
      ...roughGenerator.arc(x + w * 0.5, y + h * 0.43, w * 0.42, h * 0.4, Math.PI, Math.PI * 2, false, options).sets,
      ...roughGenerator.line(x + w * 0.25, y + h * 0.43, x + w * 0.25, y + h * 0.54, options).sets,
      ...roughGenerator.line(x + w * 0.75, y + h * 0.43, x + w * 0.75, y + h * 0.54, options).sets,
      // Lock body.
      ...roughGenerator.rectangle(lockBodyX, lockBodyY, lockBodyW, lockBodyH, options).sets,
      // Heart symbol indicating health.
      ...roughGenerator.path(
        [
          `M ${x + w * 0.5} ${y + h * 0.66}`,
          `C ${x + w * 0.46} ${y + h * 0.6}, ${x + w * 0.38} ${y + h * 0.61}, ${x + w * 0.39} ${y + h * 0.7}`,
          `C ${x + w * 0.4} ${y + h * 0.77}, ${x + w * 0.47} ${y + h * 0.8}, ${x + w * 0.5} ${y + h * 0.83}`,
          `C ${x + w * 0.53} ${y + h * 0.8}, ${x + w * 0.6} ${y + h * 0.77}, ${x + w * 0.61} ${y + h * 0.7}`,
          `C ${x + w * 0.62} ${y + h * 0.61}, ${x + w * 0.54} ${y + h * 0.6}, ${x + w * 0.5} ${y + h * 0.66}`,
          "Z",
        ].join(" "),
        options,
      ).sets,
    ];
  }

  if (shape.type === "valueInMarket") {
    return [
      // Baseline
      ...roughGenerator.line(x + w * 0.16, y + h * 0.82, x + w * 0.86, y + h * 0.82, options).sets,
      // Three vertical bars of increasing height
      ...roughGenerator.rectangle(x + w * 0.22, y + h * 0.62, w * 0.14, h * 0.2, options).sets,
      ...roughGenerator.rectangle(x + w * 0.44, y + h * 0.48, w * 0.14, h * 0.34, options).sets,
      ...roughGenerator.rectangle(x + w * 0.66, y + h * 0.3, w * 0.14, h * 0.52, options).sets,
    ];
  }

  if (shape.type === "llm") {
    const bubblePath = [
      `M ${x + w * 0.14} ${y + h * 0.24}`,
      `Q ${x + w * 0.14} ${y + h * 0.14}, ${x + w * 0.24} ${y + h * 0.14}`,
      `L ${x + w * 0.76} ${y + h * 0.14}`,
      `Q ${x + w * 0.86} ${y + h * 0.14}, ${x + w * 0.86} ${y + h * 0.24}`,
      `L ${x + w * 0.86} ${y + h * 0.62}`,
      `Q ${x + w * 0.86} ${y + h * 0.72}, ${x + w * 0.76} ${y + h * 0.72}`,
      `L ${x + w * 0.48} ${y + h * 0.72}`,
      `L ${x + w * 0.34} ${y + h * 0.88}`,
      `L ${x + w * 0.36} ${y + h * 0.72}`,
      `L ${x + w * 0.24} ${y + h * 0.72}`,
      `Q ${x + w * 0.14} ${y + h * 0.72}, ${x + w * 0.14} ${y + h * 0.62}`,
      "Z",
    ].join(" ");
    const sparkleCx = x + w * 0.5;
    const sparkleCy = y + h * 0.43;
    return [
      // Language-focused container
      ...roughGenerator.path(bubblePath, options).sets,
      // Sparkle inside bubble
      ...roughGenerator.line(sparkleCx, sparkleCy - h * 0.11, sparkleCx, sparkleCy + h * 0.11, options).sets,
      ...roughGenerator.line(sparkleCx - w * 0.11, sparkleCy, sparkleCx + w * 0.11, sparkleCy, options).sets,
      ...roughGenerator.line(
        sparkleCx - w * 0.08,
        sparkleCy - h * 0.08,
        sparkleCx + w * 0.08,
        sparkleCy + h * 0.08,
        options,
      ).sets,
      ...roughGenerator.line(
        sparkleCx - w * 0.08,
        sparkleCy + h * 0.08,
        sparkleCx + w * 0.08,
        sparkleCy - h * 0.08,
        options,
      ).sets,
    ];
  }

  if (shape.type === "storage") {
    const topY = y + h * 0.2;
    const bottomY = y + h * 0.8;
    const sideLeftX = x;
    const sideRightX = x + w;
    return [
      // Top cap
      ...roughGenerator.ellipse(x + w / 2, topY, w, h * 0.35, options).sets,
      // Side walls only (no horizontal line through top cap)
      ...roughGenerator.line(sideLeftX, topY, sideLeftX, bottomY, options).sets,
      ...roughGenerator.line(sideRightX, topY, sideRightX, bottomY, options).sets,
      // Bottom cap (front half)
      ...roughGenerator.arc(x + w / 2, bottomY, w, h * 0.35, 0, Math.PI, false, options).sets,
    ];
  }

  if (shape.type === "agent") {
    const badgePath = [
      `M ${x + w * 0.24} ${y + h * 0.16}`,
      `L ${x + w * 0.68} ${y + h * 0.16}`,
      `Q ${x + w * 0.82} ${y + h * 0.16}, ${x + w * 0.82} ${y + h * 0.3}`,
      `L ${x + w * 0.82} ${y + h * 0.74}`,
      `Q ${x + w * 0.82} ${y + h * 0.88}, ${x + w * 0.68} ${y + h * 0.88}`,
      `L ${x + w * 0.3} ${y + h * 0.88}`,
      `Q ${x + w * 0.16} ${y + h * 0.88}, ${x + w * 0.16} ${y + h * 0.74}`,
      `L ${x + w * 0.16} ${y + h * 0.24}`,
      `Q ${x + w * 0.16} ${y + h * 0.16}, ${x + w * 0.24} ${y + h * 0.16}`,
      "Z",
    ].join(" ");
    return [
      // AI badge (inspired by reference icon)
      ...roughGenerator.path(badgePath, options).sets,
      // Larger sparkles to the left
      ...roughGenerator.linearPath(
        [
          [x + w * 0.0, y + h * 0.28],
          [x + w * 0.08, y + h * 0.38],
          [x + w * 0.16, y + h * 0.28],
          [x + w * 0.08, y + h * 0.18],
          [x + w * 0.0, y + h * 0.28],
        ],
        options,
      ).sets,
      ...roughGenerator.linearPath(
        [
          [x + w * 0.1, y + h * 0.06],
          [x + w * 0.14, y + h * 0.12],
          [x + w * 0.18, y + h * 0.06],
          [x + w * 0.14, y],
          [x + w * 0.1, y + h * 0.06],
        ],
        options,
      ).sets,
    ];
  }

  if (shape.type === "agentHarness") {
    // Outer rectangular container.
    const frameX = x + w * 0.06;
    const frameY = y + h * 0.08;
    const frameW = w * 0.88;
    const frameH = h * 0.84;
    const badgeW = frameW * 0.28;
    const badgeH = frameH * 0.3;
    const topCx = frameX + frameW * 0.5;
    const topCy = frameY + frameH * 0.27;
    const leftCx = frameX + frameW * 0.28;
    const leftCy = frameY + frameH * 0.68;
    const rightCx = frameX + frameW * 0.72;
    const rightCy = frameY + frameH * 0.68;
    const makeAgentBadgePath = (cx: number, cy: number, bw: number, bh: number) =>
      [
        `M ${cx - bw * 0.33} ${cy - bh * 0.42}`,
        `L ${cx + bw * 0.19} ${cy - bh * 0.42}`,
        `Q ${cx + bw * 0.36} ${cy - bh * 0.42}, ${cx + bw * 0.36} ${cy - bh * 0.24}`,
        `L ${cx + bw * 0.36} ${cy + bh * 0.3}`,
        `Q ${cx + bw * 0.36} ${cy + bh * 0.46}, ${cx + bw * 0.19} ${cy + bh * 0.46}`,
        `L ${cx - bw * 0.24} ${cy + bh * 0.46}`,
        `Q ${cx - bw * 0.38} ${cy + bh * 0.46}, ${cx - bw * 0.38} ${cy + bh * 0.3}`,
        `L ${cx - bw * 0.38} ${cy - bh * 0.3}`,
        `Q ${cx - bw * 0.38} ${cy - bh * 0.42}, ${cx - bw * 0.33} ${cy - bh * 0.42}`,
        "Z",
      ].join(" ");

    const topBadge = makeAgentBadgePath(topCx, topCy, badgeW, badgeH);
    const leftBadge = makeAgentBadgePath(leftCx, leftCy, badgeW, badgeH);
    const rightBadge = makeAgentBadgePath(rightCx, rightCy, badgeW, badgeH);

    return [
      // Platform box.
      ...roughGenerator.rectangle(frameX, frameY, frameW, frameH, options).sets,
      // Three connected agent badges, similar topology to the reference icon.
      ...roughGenerator.path(topBadge, options).sets,
      ...roughGenerator.path(leftBadge, options).sets,
      ...roughGenerator.path(rightBadge, options).sets,
      ...roughGenerator.line(topCx - badgeW * 0.18, topCy + badgeH * 0.37, leftCx + badgeW * 0.14, leftCy - badgeH * 0.33, options).sets,
      ...roughGenerator.line(topCx + badgeW * 0.18, topCy + badgeH * 0.37, rightCx - badgeW * 0.14, rightCy - badgeH * 0.33, options).sets,
      ...roughGenerator.line(leftCx + badgeW * 0.3, leftCy + badgeH * 0.34, rightCx - badgeW * 0.3, rightCy + badgeH * 0.34, options).sets,
      // AI sparkles near each inner box corner.
      ...roughGenerator.linearPath(
        [
          [topCx + badgeW * 0.33, topCy - badgeH * 0.48],
          [topCx + badgeW * 0.49, topCy - badgeH * 0.16],
          [topCx + badgeW * 0.65, topCy - badgeH * 0.48],
          [topCx + badgeW * 0.49, topCy - badgeH * 0.8],
          [topCx + badgeW * 0.33, topCy - badgeH * 0.48],
        ],
        options,
      ).sets,
      ...roughGenerator.linearPath(
        [
          [leftCx + badgeW * 0.33, leftCy - badgeH * 0.48],
          [leftCx + badgeW * 0.49, leftCy - badgeH * 0.16],
          [leftCx + badgeW * 0.65, leftCy - badgeH * 0.48],
          [leftCx + badgeW * 0.49, leftCy - badgeH * 0.8],
          [leftCx + badgeW * 0.33, leftCy - badgeH * 0.48],
        ],
        options,
      ).sets,
      ...roughGenerator.linearPath(
        [
          [rightCx + badgeW * 0.33, rightCy - badgeH * 0.48],
          [rightCx + badgeW * 0.49, rightCy - badgeH * 0.16],
          [rightCx + badgeW * 0.65, rightCy - badgeH * 0.48],
          [rightCx + badgeW * 0.49, rightCy - badgeH * 0.8],
          [rightCx + badgeW * 0.33, rightCy - badgeH * 0.48],
        ],
        options,
      ).sets,
    ];
  }

  if (shape.type === "claudeCode") {
    return [
      // Terminal/body frame.
      ...roughGenerator.rectangle(x, y + h * 0.06, w, h * 0.88, options).sets,
      // Prompt chevron ">".
      ...roughGenerator.line(x + w * 0.2, y + h * 0.34, x + w * 0.34, y + h * 0.5, options).sets,
      ...roughGenerator.line(x + w * 0.2, y + h * 0.66, x + w * 0.34, y + h * 0.5, options).sets,
      // Underscore/cursor line.
      ...roughGenerator.line(x + w * 0.42, y + h * 0.64, x + w * 0.78, y + h * 0.64, options).sets,
      // Small notch/header marker.
      ...roughGenerator.line(x + w * 0.12, y + h * 0.2, x + w * 0.3, y + h * 0.2, options).sets,
    ];
  }

  if (shape.type === "cloud") {
    // Single closed silhouette for a puffy cartoon cloud.
    const cloudPath = [
      `M ${x + w * 0.12} ${y + h * 0.68}`,
      `C ${x + w * 0.08} ${y + h * 0.52}, ${x + w * 0.18} ${y + h * 0.42}, ${x + w * 0.3} ${y + h * 0.44}`,
      `C ${x + w * 0.32} ${y + h * 0.28}, ${x + w * 0.46} ${y + h * 0.2}, ${x + w * 0.58} ${y + h * 0.3}`,
      `C ${x + w * 0.7} ${y + h * 0.18}, ${x + w * 0.86} ${y + h * 0.28}, ${x + w * 0.84} ${y + h * 0.46}`,
      `C ${x + w * 0.95} ${y + h * 0.5}, ${x + w * 0.96} ${y + h * 0.66}, ${x + w * 0.82} ${y + h * 0.72}`,
      `L ${x + w * 0.2} ${y + h * 0.72}`,
      "Z",
    ].join(" ");
    return roughGenerator.path(cloudPath, options).sets;
  }

  if (shape.type === "dataLake") {
    const topY = y + h * 0.24;
    const bottomY = y + h * 0.8;
    const innerLeft = x + w * 0.14;
    const innerRight = x + w * 0.86;
    return [
      // Data-store silhouette (similar to storage icon)
      ...roughGenerator.ellipse(x + w / 2, topY, w, h * 0.34, options).sets,
      ...roughGenerator.line(x, topY, x, bottomY, options).sets,
      ...roughGenerator.line(x + w, topY, x + w, bottomY, options).sets,
      ...roughGenerator.arc(x + w / 2, bottomY, w, h * 0.34, 0, Math.PI, false, options).sets,
      // Internal waves (lake texture)
      ...roughGenerator.curve(
        [
          [innerLeft, y + h * 0.5],
          [x + w * 0.28, y + h * 0.42],
          [x + w * 0.42, y + h * 0.54],
          [x + w * 0.58, y + h * 0.46],
          [x + w * 0.72, y + h * 0.58],
          [innerRight, y + h * 0.5],
        ],
        options,
      ).sets,
      ...roughGenerator.curve(
        [
          [innerLeft, y + h * 0.68],
          [x + w * 0.28, y + h * 0.6],
          [x + w * 0.44, y + h * 0.72],
          [x + w * 0.58, y + h * 0.64],
          [x + w * 0.72, y + h * 0.76],
          [innerRight, y + h * 0.68],
        ],
        options,
      ).sets,
    ];
  }

  if (shape.type === "integration") {
    const points: [number, number][] = [
      [x + w * 0.5, y],
      [x + w, y + h * 0.5],
      [x + w * 0.5, y + h],
      [x, y + h * 0.5],
    ];
    return [
      ...roughGenerator.polygon(points, options).sets,
      ...roughGenerator.line(x + w * 0.15, y + h * 0.5, x - w * 0.15, y + h * 0.5, options).sets,
      ...roughGenerator.line(x + w * 0.85, y + h * 0.5, x + w * 1.15, y + h * 0.5, options).sets,
    ];
  }

  if (shape.type === "mcp") {
    return [
      ...roughGenerator.rectangle(x, y + h * 0.15, w, h * 0.75, options).sets,
      ...roughGenerator.rectangle(x + w * 0.2, y, w * 0.2, h * 0.18, options).sets,
      ...roughGenerator.rectangle(x + w * 0.6, y, w * 0.2, h * 0.18, options).sets,
      ...roughGenerator.circle(x + w * 0.26, y + h * 0.55, h * 0.14, options).sets,
      ...roughGenerator.circle(x + w * 0.5, y + h * 0.55, h * 0.14, options).sets,
      ...roughGenerator.circle(x + w * 0.74, y + h * 0.55, h * 0.14, options).sets,
    ];
  }

  return [];
}

export function getShapeSets(shape: Shape, allShapes: Shape[], flowMode: FlowMode): OpSet[] {
  if (shape.type === "line") return getLineSets(shape, allShapes, flowMode);
  if (shape.type === "text") return [];
  return getBoxSets(shape);
}

function connectorDistance(a: ConnectorPoint, b: ConnectorPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function getConnectorPoints(shape: Exclude<Shape, { type: "line" | "text" }>): Array<ConnectorPoint & { side: ConnectorSide }> {
  const { xMin, xMax, yMin, yMax } = getBounds(shape);
  const cx = (xMin + xMax) / 2;
  const cy = (yMin + yMax) / 2;

  return [
    { x: cx, y: yMin, side: "top" },
    { x: xMax, y: cy, side: "right" },
    { x: cx, y: yMax, side: "bottom" },
    { x: xMin, y: cy, side: "left" },
  ];
}

export function getNearestConnectorSnap(
  shapes: Shape[],
  point: ConnectorPoint,
  snapDistance: number,
): ConnectorSnap | null {
  let best: ConnectorSnap | null = null;
  for (const shape of shapes) {
    if (shape.type === "text" || shape.type === "line") continue;
    const connectors = getConnectorPoints(shape);
    for (const connector of connectors) {
      const distance = connectorDistance(connector, point);
      if (distance > snapDistance) continue;
      if (!best || distance < best.distance) {
        best = { shapeId: shape.id, point: connector, distance };
      }
    }
  }
  return best;
}

function connectorPreferenceScore(
  side: ConnectorSide,
  role: ConnectorRole,
  point: ConnectorPoint,
  otherPoint: ConnectorPoint,
  flowMode: FlowMode,
) {
  const dx = otherPoint.x - point.x;
  const dy = otherPoint.y - point.y;

  const sourceTargetByFlow: Record<FlowMode, { source: ConnectorSide; target: ConnectorSide }> = {
    lr: { source: "right", target: "left" },
    rl: { source: "left", target: "right" },
    tb: { source: "bottom", target: "top" },
    bt: { source: "top", target: "bottom" },
  };

  const flowPreferred = sourceTargetByFlow[flowMode][role];
  if (side === flowPreferred) return 0;

  const relationPreferred: ConnectorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";
  if (side === relationPreferred) return 1;

  if (flowMode === "lr" || flowMode === "rl") {
    return side === "top" || side === "bottom" ? 2 : 3;
  }
  return side === "left" || side === "right" ? 2 : 3;
}

export function getPortAwareConnectorSnap(
  shapes: Shape[],
  point: ConnectorPoint,
  otherPoint: ConnectorPoint,
  role: ConnectorRole,
  snapDistance: number,
  flowMode: FlowMode,
): ConnectorSnap | null {
  const candidates: ConnectorCandidate[] = [];
  for (const shape of shapes) {
    if (shape.type === "text" || shape.type === "line") continue;
    const connectors = getConnectorPoints(shape);
    for (const connector of connectors) {
      const distance = connectorDistance(connector, point);
      if (distance <= snapDistance) {
        candidates.push({
          shapeId: shape.id,
          point: { x: connector.x, y: connector.y },
          side: connector.side,
          distance,
        });
      }
    }
  }

  if (!candidates.length) return null;

  candidates.sort((a, b) => {
    const aScore = connectorPreferenceScore(a.side, role, a.point, otherPoint, flowMode);
    const bScore = connectorPreferenceScore(b.side, role, b.point, otherPoint, flowMode);
    if (aScore !== bScore) return aScore - bScore;
    return a.distance - b.distance;
  });

  const best = candidates[0];
  return { shapeId: best.shapeId, point: best.point, distance: best.distance };
}

