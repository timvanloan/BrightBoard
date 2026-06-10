# How to Use Brightboard

Brightboard is a sketch-style whiteboard app for quickly building system and product diagrams.

## 1) Start the app

1. Install dependencies:
   - `npm install`
2. Start the dev server:
   - `npm run dev`
3. Open:
   - [http://localhost:3000](http://localhost:3000)

## 2) Basic workflow

- Pick a tool from the top toolbar (or use a keyboard shortcut).
- Click and drag on the canvas to draw shapes.
- Use the line tool to connect shapes.
- Select any object to move it, then drag corner/edge handles to resize.
- Double-click a shape, line, or text object to edit its label.

## 3) Canvas controls

- **Pan:** trackpad/mouse middle-drag (or standard browser pan gesture).
- **Zoom:** mouse wheel or trackpad scroll while cursor is over the canvas.
- **Grid:** always visible to help align drawings.

## 4) Toolbar options

- **Color:** change selected shape/line/text color via swatches.
- **Line Ends:** set connector arrows (`None`, `Start`, `End`, `Both`).
- **Flow:** choose default auto-flow direction (`Left to Right`, `Top to Bottom`, etc.).
- **Open Presenter:** launches a clean presentation view in a separate window.

## 5) Keyboard shortcuts

### Core

- `?` Toggle shortcut cheat sheet
- `Esc` Close dialogs/editors
- `Cmd/Ctrl+K` Open "Type to sketch"
- `Cmd/Ctrl+Z` Undo
- `Shift+Cmd/Ctrl+Z` or `Cmd/Ctrl+Y` Redo
- `Cmd/Ctrl+C` Copy selection
- `Cmd/Ctrl+V` Paste selection
- `Delete` / `Backspace` Delete selection
- `P` Open presenter window

### Drawing tools

- `F` Rectangle
- `G` Circle/Oval
- `Q` Triangle
- `R` Bracket Left
- `L` Connector line
- `T` Text

### Domain/system shapes

- `K` Customer
- `C` Community
- `B` Business Logic
- `S` Security
- `U` UX/Channels/Experiences
- `I` Innovation
- `E` Speed
- `O` ROI
- `A` Availability
- `V` Value in Market
- `J` LLM
- `Y` Agent
- `H` Agent Harness
- `X` Claude Code
- `Z` Cloud
- `D` Data Lake
- `N` Integration
- `M` MCP
- `W` Winning

## 6) Presenter mode

- Open with `P` or the **Open Presenter** button.
- Presenter mode is useful for sharing a clean, read-only version of the board while editing in the main window.

## 7) Tips

- Use labels to make shape intent explicit.
- Use consistent colors for related components.
- Use flow direction + line endings together for cleaner storytelling.
