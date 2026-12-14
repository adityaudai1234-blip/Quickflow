---
title: Visual Canvas
description: Master the QuickFlow React Flow canvas—adding, connecting, moving, selecting, zooming, panning, minimap controls, and edge management.
---

# Visual Canvas

QuickFlow's workflow editor runs on an interactive **React Flow (`@xyflow/react`)** node-graph canvas designed for clarity, precision, and keyboard accessibility.

![QuickFlow Live Workflow Execution Canvas and Runtime Inspector](/diagrams/quickflow-live-workflow.svg)

---

## Adding Nodes

You can add workflow blocks in three ways:

1. **Drag and Drop**: Open the left **Block Palette**, expand a category (such as *Browser*, *Data Extraction*, *Pagination*, *Transformation*, or *File Operations*), and drag any node directly onto the grid.
2. **Search Palette (`Ctrl+K` / `Cmd+K`)**: Press the search shortcut to open and filter blocks across all **90 node types** by name or keyword.
3. **Duplicate (`Ctrl+D` / `Cmd+D`)**: Select an existing configured node and duplicate it with an offset position.

---

## Connecting Nodes

Every node defines typed **input (`target`)** and **output (`source`)** handles:

| Node Pattern | Output Handles | Semantics |
| :--- | :--- | :--- |
| Standard Actions (`navigate`, `extract_text`, `generate_csv`) | `output` | Proceeds sequentially to the next node. |
| **Condition** (`condition`) | `true`, `false` | Routes to `True` when the rule group passes, otherwise `False`. |
| **Loop** (`loop`) & **Pagination Loop** (`pagination_loop`) | `body`, `complete` | Runs `body` edges on each iteration/page, then exits via `complete` when finished or `break` executes. |
| **Break**, **Continue**, **End** | *(none)* | Terminates loop iteration or ends workflow execution cleanly. |

To create an edge, drag from a source handle on the right/bottom of a block and release over a valid target handle on the next block.

---

## Moving, Snapping & Multi-Selection

- **Move Nodes**: Drag any node card by its header or body; snap-to-grid keeps pipelines aligned cleanly.
- **Single Selection**: Click a node or edge to open its inspector in the right **Properties Panel**.
- **Multi-Selection**: Hold **`Shift`** while dragging a selection box across multiple blocks, or press **`Ctrl+A` / `Cmd+A`** (`select_all`) to select all nodes on the canvas.
- **Copy & Paste**: Copy selected nodes (`Ctrl+C`) and paste (`Ctrl+V`) onto the canvas; pasted nodes receive fresh unique IDs automatically.

---

## Zooming, Panning & Minimap

- **Pan**: Drag on empty canvas space (or use trackpad two-finger scroll).
- **Zoom**: Scroll mouse wheel / pinch zoom, or use canvas zoom controls (`+`, `-`, zoom percentage).
- **Fit View (`Ctrl+Shift+F` / `Cmd+Shift+F`)**: Automatically centers and scales the viewport so every node in the workflow fits inside the screen.
- **Minimap**: The bottom-right minimap previews large multi-branch workflows and supports dragging the viewport rectangle directly.
- **Performance Optimization**: Viewport changes persist cleanly on move end (`onMoveEnd`) to avoid redundant React re-renders during smooth dragging.

---

## Node Deletion & Edge Management

- **Delete Selected (`Delete` / `Backspace`)**: Removes highlighted nodes and automatically cleans up connected edges.
- **Re-wiring Edges**: Click an edge and press `Delete` / `Backspace` to disconnect, or right-click a node for quick context-menu actions (`Duplicate`, `Run Single Node`, `Toggle Breakpoint`, `Delete`).
- **Context Menu Escape**: Press **`Escape`** anytime to dismiss an open canvas context menu or clear active selection.
