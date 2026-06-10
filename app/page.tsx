"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  CAMERA_MAX,
  CAMERA_MIN,
  DEFAULT_SHAPE_COLOR,
  GRID_SIZE,
  STROKE,
  estimateSetLength,
  getNearestConnectorSnap,
  getPortAwareConnectorSnap,
  getShapeSets,
  opsToPath,
  randomSeed,
  snap,
} from "./lib/whiteboard";
import type { BoxShapeType, Camera, Draft, FlowMode, LineEnding, Shape, Tool } from "./lib/whiteboard";

type BoardState = { past: Shape[][]; present: Shape[]; future: Shape[][] };
type BoardAction = { type: "setShapes"; payload: Shape[] } | { type: "undo" } | { type: "redo" };
type PresenterState = { shapes: Shape[]; camera: Camera; flowMode: FlowMode; updatedAt: number };
type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type Interaction =
  | { kind: "none" }
  | { kind: "pan"; startClientX: number; startClientY: number; startCamera: Camera }
  | { kind: "move"; shapeIds: string[]; startPoint: { x: number; y: number }; startShapes: Shape[] }
  | { kind: "resize"; shapeId: string; handle: ResizeHandle; startPoint: { x: number; y: number }; startShapes: Shape[] };
type LabelEditor = { shapeId: string; value: string } | null;

const PRESENTER_KEY = "sketchflow.presenter.state.v1";
const PRESENTER_CHANNEL = "sketchflow.presenter.channel.v1";
const CONNECTOR_SNAP_DISTANCE = 44;
const COLOR_OPTIONS = [
  { value: "#111111", label: "Black" },
  { value: "#2563eb", label: "Blue" },
  { value: "#16a34a", label: "Green" },
  { value: "#dc2626", label: "Red" },
  { value: "#9333ea", label: "Purple" },
  { value: "#f59e0b", label: "Amber" },
];

const initialBoardState: BoardState = { past: [], present: [], future: [] };

const isBoxShape = (shape: Shape): shape is Extract<Shape, { type: BoxShapeType }> =>
  shape.type !== "line" && shape.type !== "text";

function boardReducer(state: BoardState, action: BoardAction): BoardState {
  if (action.type === "setShapes") return { past: [...state.past, state.present], present: action.payload, future: [] };
  if (action.type === "undo") {
    if (!state.past.length) return state;
    const previous = state.past[state.past.length - 1];
    return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future] };
  }
  if (action.type === "redo") {
    if (!state.future.length) return state;
    const next = state.future[0];
    return { past: [...state.past, state.present], present: next, future: state.future.slice(1) };
  }
  return state;
}

function getPointerPosition(event: React.PointerEvent<SVGSVGElement>, camera: Camera) {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: (event.clientX - rect.left - camera.x) / camera.scale, y: (event.clientY - rect.top - camera.y) / camera.scale };
}

function worldToScreen(point: { x: number; y: number }, camera: Camera) {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

function normalizeDraft(draft: Draft, ending: LineEnding): Shape | null {
  if (draft.type === "line") {
    if (Math.abs(draft.x2 - draft.x1) < 2 && Math.abs(draft.y2 - draft.y1) < 2) return null;
    return { id: crypto.randomUUID(), ...draft, ending, seed: randomSeed(), color: draft.color ?? DEFAULT_SHAPE_COLOR };
  }
  const x = Math.min(draft.x, draft.x + draft.width);
  const y = Math.min(draft.y, draft.y + draft.height);
  const width = Math.abs(draft.width);
  const height = Math.abs(draft.height);
  if (width < 4 || height < 4) return null;
  return { id: crypto.randomUUID(), type: draft.type, x, y, width, height, seed: randomSeed(), label: "", color: draft.color ?? DEFAULT_SHAPE_COLOR };
}

function pointInShape(shape: Shape, point: { x: number; y: number }) {
  if (shape.type === "text") {
    const width = Math.max(120, shape.value.length * 14);
    return point.x >= shape.x - 6 && point.x <= shape.x + width && point.y >= shape.y - 30 && point.y <= shape.y + 8;
  }
  if (shape.type === "line") {
    const minX = Math.min(shape.x1, shape.x2) - 8;
    const maxX = Math.max(shape.x1, shape.x2) + 8;
    const minY = Math.min(shape.y1, shape.y2) - 8;
    const maxY = Math.max(shape.y1, shape.y2) + 8;
    return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
  }
  const xMin = Math.min(shape.x, shape.x + shape.width);
  const xMax = Math.max(shape.x, shape.x + shape.width);
  const yMin = Math.min(shape.y, shape.y + shape.height);
  const yMax = Math.max(shape.y, shape.y + shape.height);
  return point.x >= xMin && point.x <= xMax && point.y >= yMin && point.y <= yMax;
}

function getResizeHandle(shape: Shape, point: { x: number; y: number }): ResizeHandle | null {
  if (!isBoxShape(shape)) return null;
  const x = shape.x;
  const y = shape.y;
  const w = shape.width;
  const h = shape.height;
  const handles: Array<{ type: ResizeHandle; x: number; y: number }> = [
    { type: "nw", x, y },
    { type: "n", x: x + w / 2, y },
    { type: "ne", x: x + w, y },
    { type: "e", x: x + w, y: y + h / 2 },
    { type: "se", x: x + w, y: y + h },
    { type: "s", x: x + w / 2, y: y + h },
    { type: "sw", x, y: y + h },
    { type: "w", x, y: y + h / 2 },
  ];
  const hit = handles.find((handle) => Math.abs(point.x - handle.x) <= 10 && Math.abs(point.y - handle.y) <= 10);
  return hit?.type ?? null;
}

function HandwrittenText({
  text,
  x,
  y,
  fontSize,
  fill,
  className,
  textAnchor,
  dominantBaseline,
}: {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fill?: string;
  className?: string;
  textAnchor?: "start" | "middle" | "end";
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
  shape: Extract<Shape, { type: BoxShapeType }>;
  fill: string;
}) {
  const { x, y, width: w, height: h } = shape;
  const common = {
    fontFamily: "var(--font-handwriting)",
    fill,
  } as const;
  return (
    <g className="pointer-events-none select-none">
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
  shape: Extract<Shape, { type: BoxShapeType }>;
}) {
  const { x, y, width: w, height: h } = shape;
  const red = "#dc2626";
  const common = {
    fontFamily: "var(--font-handwriting)",
    fill: red,
    fontWeight: 700,
    fontStyle: "italic",
  } as const;
  return (
    <g className="pointer-events-none select-none">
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

function getBoxLabelFontSize(shape: Extract<Shape, { type: BoxShapeType }>, text: string) {
  const lines = (text || "").split("\n");
  const longestLine = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const widthBudget = Math.max(24, shape.width - 20);
  const heightBudget = Math.max(24, shape.height - 20);
  const sizeByWidth = widthBudget / Math.max(1, longestLine * 0.62);
  const sizeByHeight = heightBudget / Math.max(1, lines.length * 1.35);
  return Math.max(20, Math.min(56, Math.min(sizeByWidth + 4, sizeByHeight + 4)));
}

function shouldRenderLabelBelow(shape: Extract<Shape, { type: BoxShapeType }>) {
  void shape;
  return true;
}

function getBoxLabelLayout(shape: Extract<Shape, { type: BoxShapeType }>) {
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

export default function Home() {
  const [tool, setTool] = useState<Tool>("rectangle");
  const [flowMode, setFlowMode] = useState<FlowMode>("lr");
  const [lineEnding, setLineEnding] = useState<LineEnding>("end");
  const [board, dispatch] = useReducer(boardReducer, initialBoardState);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [animateIds, setAnimateIds] = useState<Record<string, boolean>>({});
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandValue, setCommandValue] = useState("");
  const [camera, setCamera] = useState<Camera>({ x: 160, y: 120, scale: 1 });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [interaction, setInteraction] = useState<Interaction>({ kind: "none" });
  const [transientShapes, setTransientShapes] = useState<Shape[] | null>(null);
  const [labelEditor, setLabelEditor] = useState<LabelEditor>(null);
  const [clipboard, setClipboard] = useState<Shape[]>([]);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [selectedColor, setSelectedColor] = useState(DEFAULT_SHAPE_COLOR);
  const presenterChannelRef = useRef<BroadcastChannel | null>(null);

  const shapes = board.present;
  const activeShapes = transientShapes ?? shapes;

  const commitShapes = useCallback((nextShapes: Shape[]) => dispatch({ type: "setShapes", payload: nextShapes }), []);

  const animateNew = useCallback((ids: string[]) => {
    setAnimateIds((prev) => {
      const next = { ...prev };
      ids.forEach((id) => (next[id] = true));
      return next;
    });
    window.setTimeout(() => setAnimateIds({}), 1800);
  }, []);

  const upsertShapes = useCallback(
    (nextShapes: Shape[], animate = false) => {
      commitShapes(nextShapes);
      if (animate) animateNew(nextShapes.map((s) => s.id).filter((id) => !shapes.some((old) => old.id === id)));
    },
    [animateNew, commitShapes, shapes],
  );

  const applyColorToSelection = useCallback(
    (color: string) => {
      setSelectedColor(color);
      if (!selectedIds.length) return;
      const source = transientShapes ?? shapes;
      const next = source.map((shape) => (selectedIds.includes(shape.id) ? { ...shape, color } : shape));
      setTransientShapes(null);
      commitShapes(next);
    },
    [commitShapes, selectedIds, shapes, transientShapes],
  );

  const updateShape = useCallback(
    (shapeId: string, updater: (shape: Shape) => Shape, commit = true) => {
      const source = transientShapes ?? shapes;
      const next = source.map((shape) => (shape.id === shapeId ? updater(shape) : shape));
      if (commit) {
        setTransientShapes(null);
        commitShapes(next);
      } else {
        setTransientShapes(next);
      }
    },
    [commitShapes, shapes, transientShapes],
  );

  const getSnappedPoint = useCallback(
    (point: { x: number; y: number }, otherPoint?: { x: number; y: number }, role?: "source" | "target") => {
      if (otherPoint && role) {
        const portAware = getPortAwareConnectorSnap(activeShapes, point, otherPoint, role, CONNECTOR_SNAP_DISTANCE, flowMode);
        if (portAware) return portAware.point;
      }
      const nearest = getNearestConnectorSnap(activeShapes, point, CONNECTOR_SNAP_DISTANCE);
      return nearest ? nearest.point : point;
    },
    [activeShapes, flowMode],
  );

  const publishPresenterState = useCallback(
    (nextShapes: Shape[], nextCamera: Camera) => {
      const payload: PresenterState = { shapes: nextShapes, camera: nextCamera, flowMode, updatedAt: Date.now() };
      localStorage.setItem(PRESENTER_KEY, JSON.stringify(payload));
      presenterChannelRef.current?.postMessage(payload);
    },
    [flowMode],
  );

  useEffect(() => {
    presenterChannelRef.current = new BroadcastChannel(PRESENTER_CHANNEL);
    return () => presenterChannelRef.current?.close();
  }, []);

  useEffect(() => publishPresenterState(activeShapes, camera), [activeShapes, camera, publishPresenterState]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      const isTypingContext = activeTag === "input" || activeTag === "textarea";
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setLabelEditor(null);
        setShowShortcuts(false);
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }
      if (isTypingContext || commandOpen || labelEditor) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "c" && selectedIds.length) {
        event.preventDefault();
        setClipboard(shapes.filter((shape) => selectedIds.includes(shape.id)));
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "v" && clipboard.length) {
        event.preventDefault();
        const pasted = clipboard.map((shape) => {
          const id = crypto.randomUUID();
          if (shape.type === "line") {
            return { ...shape, id, x1: shape.x1 + 24, y1: shape.y1 + 24, x2: shape.x2 + 24, y2: shape.y2 + 24 };
          }
          if (shape.type === "text") {
            return { ...shape, id, x: shape.x + 24, y: shape.y + 24 };
          }
          return { ...shape, id, x: shape.x + 24, y: shape.y + 24 };
        });
        upsertShapes([...shapes, ...pasted], true);
        setSelectedIds(pasted.map((shape) => shape.id));
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selectedIds.length) {
        event.preventDefault();
        const next = shapes.filter((shape) => !selectedIds.includes(shape.id));
        commitShapes(next);
        setSelectedIds([]);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && key === "z") return dispatch({ type: event.shiftKey ? "redo" : "undo" });
      if ((event.metaKey || event.ctrlKey) && key === "y") return dispatch({ type: "redo" });
      if (key === "s") setTool("security");
      if (key === "f") setTool("rectangle");
      if (key === "g") setTool("ellipse");
      if (key === "q") setTool("triangle");
      if (key === "r") setTool("bracketLeft");
      if (key === "l") setTool("line");
      if (key === "t") setTool("text");
      if (key === "k") setTool("customer");
      if (key === "h") setTool("agentHarness");
      if (key === "y") setTool("agent");
      if (key === "c") setTool("community");
      if (key === "b") setTool("businessLogic");
      if (key === "u") setTool("uxChannels");
      if (key === "i") setTool("innovation");
      if (key === "e") setTool("speed");
      if (key === "o") setTool("roi");
      if (key === "a") setTool("availability");
      if (key === "v") setTool("valueInMarket");
      if (key === "j") setTool("llm");
      if (key === "z") setTool("cloud");
      if (key === "x") setTool("claudeCode");
      if (key === "d") setTool("dataLake");
      if (key === "n") setTool("integration");
      if (key === "m") setTool("mcp");
      if (key === "w") setTool("winning");
      if (key === "p") window.open("/presenter", "sketchflow-presenter");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clipboard, commandOpen, commitShapes, labelEditor, selectedIds, shapes, upsertShapes]);

  const startLabelEdit = useCallback((shape: Shape) => {
    if (shape.type === "line") return;
    if (shape.type === "text") {
      setLabelEditor({ shapeId: shape.id, value: shape.value });
      return;
    }
    setLabelEditor({ shapeId: shape.id, value: shape.label ?? "" });
  }, []);

  const commitLabel = useCallback(
    (shapeId: string, value: string) => {
      updateShape(
        shapeId,
        (shape) => {
          if (shape.type === "text") return { ...shape, value };
          if (!isBoxShape(shape)) return shape;
          return { ...shape, label: value.trim() ? value : "" };
        },
        true,
      );
      setLabelEditor(null);
    },
    [updateShape],
  );

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    const point = getPointerPosition(event, camera);
    if (tool === "select") {
      const hit = [...activeShapes].reverse().find((shape) => pointInShape(shape, point));
      if (!hit) {
        setSelectedIds([]);
        setInteraction({ kind: "pan", startClientX: event.clientX, startClientY: event.clientY, startCamera: camera });
        return;
      }
      if (event.shiftKey) {
        setSelectedIds((prev) => (prev.includes(hit.id) ? prev.filter((id) => id !== hit.id) : [...prev, hit.id]));
        return;
      }

      const nextSelection = selectedIds.includes(hit.id) ? selectedIds : [hit.id];
      setSelectedIds(nextSelection);
      if (!event.shiftKey) setSelectedColor(hit.color ?? DEFAULT_SHAPE_COLOR);
      const resizeHandle = nextSelection.length === 1 ? getResizeHandle(hit, point) : null;
      if (resizeHandle && nextSelection.length === 1) {
        setInteraction({
          kind: "resize",
          shapeId: hit.id,
          handle: resizeHandle,
          startPoint: point,
          startShapes: activeShapes,
        });
      } else {
        setInteraction({ kind: "move", shapeIds: nextSelection, startPoint: point, startShapes: activeShapes });
      }
      return;
    }

    if (tool === "text") {
      const textShape: Shape = { id: crypto.randomUUID(), type: "text", x: point.x, y: point.y, value: "", color: selectedColor };
      upsertShapes([...shapes, textShape], true);
      setSelectedIds([textShape.id]);
      setTool("select");
      // Defer opening the editor so the new shape is committed first and focus is reliable.
      window.setTimeout(() => startLabelEdit(textShape), 0);
      return;
    }

    if (tool === "line") {
      const startPoint = getSnappedPoint(point);
      setDraft({
        type: "line",
        x1: startPoint.x,
        y1: startPoint.y,
        x2: startPoint.x,
        y2: startPoint.y,
        ending: lineEnding,
        style: "direct",
        color: selectedColor,
      });
      return;
    }

    setDraft({
      type: tool as Draft["type"],
      x: point.x,
      y: point.y,
      width: 0,
      height: 0,
      color: tool === "winning" ? "#dc2626" : selectedColor,
    } as Draft);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (interaction.kind === "pan") {
      const dx = event.clientX - interaction.startClientX;
      const dy = event.clientY - interaction.startClientY;
      setCamera({ ...interaction.startCamera, x: interaction.startCamera.x + dx, y: interaction.startCamera.y + dy });
      return;
    }

    const point = getPointerPosition(event, camera);
    if (interaction.kind === "move") {
      const dx = point.x - interaction.startPoint.x;
      const dy = point.y - interaction.startPoint.y;
      const next = interaction.startShapes.map((shape) => {
        if (!interaction.shapeIds.includes(shape.id)) return shape;
        if (shape.type === "line") return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy };
        if (shape.type === "text") return { ...shape, x: shape.x + dx, y: shape.y + dy };
        return { ...shape, x: shape.x + dx, y: shape.y + dy };
      });
      setTransientShapes(next);
      return;
    }

    if (interaction.kind === "resize") {
      const dx = point.x - interaction.startPoint.x;
      const dy = point.y - interaction.startPoint.y;
      const next = interaction.startShapes.map((shape) => {
        if (shape.id !== interaction.shapeId || !isBoxShape(shape)) return shape;
        let { x, y, width, height } = shape;
        if (interaction.handle.includes("e")) width = Math.max(40, shape.width + dx);
        if (interaction.handle.includes("s")) height = Math.max(40, shape.height + dy);
        if (interaction.handle.includes("w")) {
          x = shape.x + dx;
          width = Math.max(40, shape.width - dx);
        }
        if (interaction.handle.includes("n")) {
          y = shape.y + dy;
          height = Math.max(40, shape.height - dy);
        }
        return { ...shape, x: snap(x), y: snap(y), width: snap(width), height: snap(height) };
      });
      setTransientShapes(next);
      return;
    }

    if (!draft) return;
    if (draft.type === "line") {
      const endPoint = getSnappedPoint(point, { x: draft.x1, y: draft.y1 }, "target");
      setDraft({ ...draft, x2: endPoint.x, y2: endPoint.y });
      return;
    }
    setDraft({ ...draft, width: point.x - draft.x, height: point.y - draft.y });
  };

  const handlePointerUp = () => {
    if (interaction.kind !== "none") {
      if (transientShapes) commitShapes(transientShapes);
      setTransientShapes(null);
      setInteraction({ kind: "none" });
      return;
    }

    if (!draft) return;
    let finalized: Draft = draft;
    if (draft.type === "line") {
      const snappedStart = getSnappedPoint({ x: draft.x1, y: draft.y1 }, { x: draft.x2, y: draft.y2 }, "source");
      const snappedEnd = getSnappedPoint({ x: draft.x2, y: draft.y2 }, snappedStart, "target");
      finalized = { ...draft, x1: snappedStart.x, y1: snappedStart.y, x2: snappedEnd.x, y2: snappedEnd.y };
    }
    const shape = normalizeDraft(finalized, lineEnding);
    if (shape) {
      upsertShapes([...shapes, shape], true);
      setSelectedIds([shape.id]);
      setTool("select");
      if (isBoxShape(shape) || shape.type === "text") startLabelEdit(shape);
    }
    setDraft(null);
  };

  const handleDoubleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const point = {
      x: (event.clientX - rect.left - camera.x) / camera.scale,
      y: (event.clientY - rect.top - camera.y) / camera.scale,
    };
    const hit = [...visibleShapes].reverse().find((shape) => pointInShape(shape, point));
    if (!hit || hit.type === "line") return;
    setSelectedIds([hit.id]);
    setSelectedColor(hit.color ?? DEFAULT_SHAPE_COLOR);
    setTool("select");
    startLabelEdit(hit);
  };

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const zoomFactor = event.deltaY > 0 ? 0.92 : 1.08;
    setCamera((prev) => {
      const scale = Math.max(CAMERA_MIN, Math.min(CAMERA_MAX, prev.scale * zoomFactor));
      const worldX = (sx - prev.x) / prev.scale;
      const worldY = (sy - prev.y) / prev.scale;
      return { scale, x: sx - worldX * scale, y: sy - worldY * scale };
    });
  };

  const visibleShapes = (draft
    ? ([...activeShapes, normalizeDraft(draft, lineEnding)].filter(Boolean) as Shape[])
    : activeShapes);
  const selectedShapes = visibleShapes.filter((shape) => selectedIds.includes(shape.id));
  const selectedShape = selectedShapes.length === 1 ? selectedShapes[0] : null;

  const runCommand = () => {
    const raw = commandValue.trim();
    if (!raw) return;
    const point = { x: snap(180 + shapes.length * 36), y: snap(150 + shapes.length * 24) };
    const box = /add (box|rectangle|rect)(?: labeled)? ['"](.+)['"]/.exec(raw);
    if (box) {
      const shape: Shape = { id: crypto.randomUUID(), type: "rectangle", x: point.x, y: point.y, width: 220, height: 120, seed: randomSeed(), label: box[2], color: selectedColor };
      upsertShapes([...shapes, shape], true);
    }
    setCommandValue("");
    setCommandOpen(false);
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-white text-slate-900">
      <div className="pointer-events-none fixed left-0 top-0 z-30 flex w-full justify-center p-4">
        <div className="pointer-events-auto flex max-w-[1280px] flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 text-sm shadow-md backdrop-blur">
          {[
            { id: "select", label: "Select" }, { id: "rectangle", label: "Rect (F)" }, { id: "ellipse", label: "Circle (G)" },
            { id: "triangle", label: "Triangle (Q)" }, { id: "bracketRight", label: "Bracket >" }, { id: "bracketLeft", label: "Bracket < (R)" },
            { id: "bracketUp", label: "Bracket ^" }, { id: "bracketDown", label: "Bracket v" }, { id: "line", label: "Line (L)" }, { id: "storage", label: "Storage" },
            { id: "customer", label: "Customer (K)" }, { id: "community", label: "Community (C)" }, { id: "businessLogic", label: "Business Logic (B)" },
            { id: "security", label: "Security (S)" }, { id: "uxChannels", label: "UX/Channels (U)" }, { id: "innovation", label: "Innovation (I)" },
            { id: "speed", label: "Speed (E)" }, { id: "roi", label: "ROI (O)" }, { id: "availability", label: "Availability (A)" },
            { id: "valueInMarket", label: "Value in Market (V)" }, { id: "llm", label: "LLM (J)" }, { id: "agent", label: "Agent (Y)" }, { id: "agentHarness", label: "Agent Harness (H)" },
            { id: "claudeCode", label: "Claude Code (X)" },
            { id: "cloud", label: "Cloud (Z)" }, { id: "dataLake", label: "Data Lake (D)" }, { id: "winning", label: "Winning (W)" }, { id: "integration", label: "Integration (N)" },
            { id: "mcp", label: "MCP (M)" }, { id: "text", label: "Text (T)" },
          ].map((item) => (
            <button key={item.id} onClick={() => setTool(item.id as Tool)} className={`rounded-lg px-3 py-1.5 transition ${tool === item.id ? "bg-blue-600 text-white" : "hover:bg-slate-100"}`}>{item.label}</button>
          ))}
          <label className="ml-2 text-xs text-slate-600">Color</label>
          <div className="flex items-center gap-1 rounded border border-slate-300 bg-white px-1 py-0.5">
            {COLOR_OPTIONS.map((color) => (
              <button
                key={color.value}
                title={color.label}
                onClick={() => applyColorToSelection(color.value)}
                className={`h-5 w-5 rounded-full border border-slate-300 ${selectedColor === color.value ? "ring-2 ring-slate-500 ring-offset-1" : ""}`}
                style={{ backgroundColor: color.value }}
              />
            ))}
          </div>
          <label className="ml-2 text-xs text-slate-600">Line Ends</label>
          <select value={lineEnding} onChange={(event) => setLineEnding(event.target.value as LineEnding)} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
            <option value="none">None</option><option value="start">Start</option><option value="end">End</option><option value="both">Both</option>
          </select>
          <label className="ml-2 text-xs text-slate-600">Flow</label>
          <select value={flowMode} onChange={(event) => setFlowMode(event.target.value as FlowMode)} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
            <option value="lr">Left to Right</option><option value="tb">Top to Bottom</option><option value="rl">Right to Left</option><option value="bt">Bottom to Top</option>
          </select>
          <button onClick={() => window.open("/presenter", "sketchflow-presenter")} className="ml-1 rounded-lg bg-slate-900 px-3 py-1.5 text-white hover:bg-black">Open Presenter (P)</button>
        </div>
      </div>

      <svg className="h-full w-full touch-none" onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={handlePointerUp} onWheel={handleWheel} onDoubleClick={handleDoubleClick}>
        <defs>
          <pattern id="grid" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
            <path d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`} fill="none" stroke="rgba(30,58,138,0.05)" />
          </pattern>
        </defs>
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
          <rect x={-30000} y={-30000} width={60000} height={60000} fill="url(#grid)" />
          {visibleShapes.map((shape) => {
            if (shape.type === "text") {
              return (
                <motion.g key={shape.id} initial={animateIds[shape.id] ? { opacity: 0, y: shape.y - 6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
                  <HandwrittenText text={shape.value || " "} x={shape.x} y={shape.y} fontSize={38} fill={shape.color ?? DEFAULT_SHAPE_COLOR} className="select-none" />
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
                    initial={animateIds[shape.id] ? { strokeDasharray: `${lineLength} ${lineLength}`, strokeDashoffset: lineLength } : false}
                    animate={{ strokeDashoffset: 0, strokeDasharray: `${lineLength * 2} 0` }}
                    transition={{ duration: 1.1, ease: "linear" }}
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
                        initial={animateIds[shape.id] ? { opacity: 0, strokeDasharray: `${segLength} ${segLength}`, strokeDashoffset: segLength } : false}
                        animate={{ opacity: 1, strokeDashoffset: 0, strokeDasharray: `${segLength * 2} 0` }}
                        transition={{ duration: 0.2, delay: 1.05, ease: "linear" }}
                      />
                    );
                  })}
                </g>
              );
            }

            const paths = getShapeSets(shape, visibleShapes, flowMode).map((set, index) => {
              const length = estimateSetLength(set);
              return (
                <motion.path
                  key={`${shape.id}-${index}`}
                  d={opsToPath(set.ops)}
                  fill="none"
                  stroke={shape.color ?? STROKE}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={animateIds[shape.id] ? { strokeDasharray: `${length} ${length}`, strokeDashoffset: length } : false}
                  animate={{ strokeDashoffset: 0, strokeDasharray: `${length * 2} 0` }}
                  transition={{ duration: 1.1, ease: "easeInOut", delay: index * 0.05 }}
                />
              );
            });

            if (!isBoxShape(shape)) return paths;
            const hasLabel = Boolean(shape.label?.trim());
            const labelLayout = getBoxLabelLayout(shape);
            const labelFontSize = labelLayout.isOutside
              ? Math.max(22, Math.min(40, shape.width / 6 + 4))
              : getBoxLabelFontSize(shape, shape.label ?? "");
            return (
              <g key={shape.id}>
                {paths}
                {shape.type === "uxChannels" && (
                  <UxChannelsLettering shape={shape} fill={shape.color ?? DEFAULT_SHAPE_COLOR} />
                )}
                {shape.type === "winning" && <WinningLettering shape={shape} />}
                {hasLabel && (
                  <HandwrittenText
                    text={shape.label ?? ""}
                    x={labelLayout.x}
                    y={labelLayout.y}
                    textAnchor={labelLayout.textAnchor}
                    dominantBaseline={labelLayout.dominantBaseline}
                    fontSize={labelFontSize}
                    className="pointer-events-none fill-slate-700"
                  />
                )}
              </g>
            );
          })}

          {selectedShapes.map((shape) => {
            if (shape.type === "line") {
              const minX = Math.min(shape.x1, shape.x2);
              const minY = Math.min(shape.y1, shape.y2);
              return (
                <rect
                  key={`sel-${shape.id}`}
                  x={minX - 6}
                  y={minY - 6}
                  width={Math.abs(shape.x2 - shape.x1) + 12}
                  height={Math.abs(shape.y2 - shape.y1) + 12}
                  fill="none"
                  stroke="rgba(37,99,235,0.7)"
                  strokeDasharray="6 4"
                />
              );
            }
            if (shape.type === "text") {
              return (
                <rect
                  key={`sel-${shape.id}`}
                  x={shape.x - 8}
                  y={shape.y - 34}
                  width={Math.max(120, (shape.value || "").length * 14) + 16}
                  height={44}
                  fill="none"
                  stroke="rgba(37,99,235,0.7)"
                  strokeDasharray="6 4"
                />
              );
            }
            return (
              <rect
                key={`sel-${shape.id}`}
                x={shape.x}
                y={shape.y}
                width={shape.width}
                height={shape.height}
                fill="none"
                stroke="rgba(37,99,235,0.7)"
                strokeDasharray="6 4"
              />
            );
          })}

          {selectedShape && isBoxShape(selectedShape) && (
            <g>
              {[
                { x: selectedShape.x, y: selectedShape.y },
                { x: selectedShape.x + selectedShape.width / 2, y: selectedShape.y },
                { x: selectedShape.x + selectedShape.width, y: selectedShape.y },
                { x: selectedShape.x + selectedShape.width, y: selectedShape.y + selectedShape.height / 2 },
                { x: selectedShape.x + selectedShape.width, y: selectedShape.y + selectedShape.height },
                { x: selectedShape.x + selectedShape.width / 2, y: selectedShape.y + selectedShape.height },
                { x: selectedShape.x, y: selectedShape.y + selectedShape.height },
                { x: selectedShape.x, y: selectedShape.y + selectedShape.height / 2 },
              ].map((p, i) => (
                <rect
                  key={i}
                  x={p.x - 5}
                  y={p.y - 5}
                  width={10}
                  height={10}
                  fill="white"
                  stroke="rgba(37,99,235,0.85)"
                />
              ))}
            </g>
          )}
        </g>
      </svg>

      {labelEditor && (() => {
        const shape = activeShapes.find((s) => s.id === labelEditor.shapeId);
        if (!shape) return null;
        const inputWidth =
          shape.type === "text"
            ? 240
            : shape.type === "line"
              ? 240
              : Math.max(80, Math.min(320, shape.width - 16));
        const labelLayout = shape.type !== "line" && shape.type !== "text" ? getBoxLabelLayout(shape) : null;
        const labelBelow = shape.type !== "line" && shape.type !== "text" && shouldRenderLabelBelow(shape);
        const inputWidthPx = Math.max(100, Math.round(inputWidth * camera.scale));
        const x =
          shape.type === "text"
            ? shape.x - 6
            : shape.type === "line"
              ? (shape.x1 + shape.x2) / 2 - inputWidth / 2
              : shape.type === "bracketLeft"
                ? shape.x + shape.width + 12
                : shape.type === "bracketRight"
                  ? shape.x - shape.width - 20
              : shape.x + Math.max(8, (shape.width - inputWidth) / 2);
        const y =
          shape.type === "text"
            ? shape.y - 32
            : shape.type === "line"
              ? (shape.y1 + shape.y2) / 2 - 20
              : shape.type === "bracketLeft" || shape.type === "bracketRight"
                ? shape.y + shape.height / 2 - 16
              : labelBelow
                ? shape.y + shape.height + 10
                : shape.y + Math.max(10, shape.height / 2 - 16);
        const screenPos = worldToScreen({ x, y }, camera);
        const shapeLabelSize =
          shape.type === "line" || shape.type === "text"
            ? 20
            : labelLayout?.isOutside
              ? Math.max(18, Math.min(36, shape.width / 6))
              : getBoxLabelFontSize(shape, labelEditor.value);
        return (
          <form className="absolute z-40" style={{ left: screenPos.x, top: screenPos.y }} onSubmit={(event) => { event.preventDefault(); commitLabel(labelEditor.shapeId, labelEditor.value); }}>
            <input
              autoFocus
              value={labelEditor.value}
              onChange={(event) => setLabelEditor((prev) => (prev ? { ...prev, value: event.target.value } : prev))}
              onBlur={() => commitLabel(labelEditor.shapeId, labelEditor.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-base text-slate-800 shadow-sm outline-none"
              style={{
                fontFamily: "var(--font-handwriting)",
                width: `${shape.type === "line" || shape.type === "text" ? inputWidthPx : Math.max(100, Math.round((shape as Extract<Shape, { type: BoxShapeType }>).width * camera.scale - 20))}px`,
                fontSize: `${Math.max(18, Math.round(shapeLabelSize * camera.scale))}px`,
              }}
              placeholder="Type label..."
            />
          </form>
        );
      })()}


      {commandOpen && (
        <div className="absolute inset-0 z-50 flex items-start justify-center bg-black/20 pt-20">
          <form className="w-[760px] rounded-xl border border-slate-300 bg-white p-4 shadow-lg" onSubmit={(event) => { event.preventDefault(); runCommand(); }}>
            <input autoFocus value={commandValue} onChange={(event) => setCommandValue(event.target.value)} placeholder='Try: Add box labeled "Database"' className="w-full rounded-md border border-slate-200 px-3 py-2 outline-none focus:border-blue-500" />
          </form>
        </div>
      )}

      {showShortcuts && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/35 px-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-300 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Keyboard Shortcuts</h2>
              <button
                onClick={() => setShowShortcuts(false)}
                className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm text-slate-700">
              <div><span className="font-medium">?</span> Toggle cheat sheet</div>
              <div><span className="font-medium">Esc</span> Close dialogs/editors</div>
              <div><span className="font-medium">Cmd/Ctrl+K</span> Type to sketch</div>
              <div><span className="font-medium">Cmd/Ctrl+Z</span> Undo</div>
              <div><span className="font-medium">Shift+Cmd/Ctrl+Z</span> Redo</div>
              <div><span className="font-medium">Cmd/Ctrl+Y</span> Redo</div>
              <div><span className="font-medium">Cmd/Ctrl+C</span> Copy selection</div>
              <div><span className="font-medium">Cmd/Ctrl+V</span> Paste selection</div>
              <div><span className="font-medium">Delete / Backspace</span> Delete selection</div>
              <div><span className="font-medium">P</span> Open presenter window</div>
              <div><span className="font-medium">F</span> Rectangle</div>
              <div><span className="font-medium">G</span> Circle/Oval</div>
              <div><span className="font-medium">Q</span> Triangle</div>
              <div><span className="font-medium">R</span> Bracket Left</div>
              <div><span className="font-medium">Bracket buttons</span> Right/Up/Down</div>
              <div><span className="font-medium">K</span> Customer</div>
              <div><span className="font-medium">H</span> Agent Harness</div>
              <div><span className="font-medium">C</span> Community</div>
              <div><span className="font-medium">B</span> Business Logic</div>
              <div><span className="font-medium">U</span> UX/Channels/Experiences</div>
              <div><span className="font-medium">I</span> Innovation</div>
              <div><span className="font-medium">E</span> Speed</div>
              <div><span className="font-medium">O</span> ROI</div>
              <div><span className="font-medium">A</span> Availability</div>
              <div><span className="font-medium">V</span> Value in Market</div>
              <div><span className="font-medium">J</span> LLM</div>
              <div><span className="font-medium">L</span> Connector line</div>
              <div><span className="font-medium">S</span> Security</div>
              <div><span className="font-medium">W</span> Winning</div>
              <div><span className="font-medium">T</span> Text tool</div>
              <div><span className="font-medium">Color swatches</span> Change object color</div>
              <div><span className="font-medium">Y/X/Z/D/N/M</span> Agent/Claude Code/Cloud/Data Lake/Integration/MCP</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
