# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

You are able to use the Svelte MCP server, where you have access to comprehensive Svelte 5 and SvelteKit documentation. Here's how to use the available tools effectively:

## Available MCP Tools:

### 1. list-sections

Use this FIRST to discover all available documentation sections. Returns a structured list with titles, use_cases, and paths.
When asked about Svelte or SvelteKit topics, ALWAYS use this tool at the start of the chat to find relevant sections.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
After calling the list-sections tool, you MUST analyze the returned documentation sections (especially the use_cases field) and then use the get-documentation tool to fetch ALL documentation sections that are relevant for the user's task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
You MUST use this tool whenever writing Svelte code before sending it to the user. Keep calling it until no issues or suggestions are returned.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
After completing the code, ask the user if they want a playground link. Only call this tool after user confirmation and NEVER if code was written to files in their project.

---

## Project Overview

**jcell** is a spreadsheet-like JSON data editor built with SvelteKit + Svelte 5 + Tailwind CSS v4. It allows viewing and editing JSON data across multiple tabs, with formula support, typed columns, and FK (foreign key) navigation between tabs.

## Commands

```bash
npm run dev          # Start dev server
npm run build        # Production build
npm run preview      # Preview production build
npm run check        # svelte-check TypeScript/Svelte type checking
npm run check:watch  # Type checking in watch mode
npm run lint         # Prettier + ESLint check
npm run format       # Auto-format with Prettier
```

No test runner is configured.

## Architecture

### State: `src/lib/stores/workbook.svelte.ts`

The single source of truth. A singleton `WorkbookStore` class using Svelte 5 `$state` runes manages:
- `tabs: Tab[]` — each tab has `id`, `name`, `data: JsonValue`, `formulas`, `columnFormulas`, `columnTypes`
- `activeTabId`, `selectedCell`, `highlightedRow`
- `formulaCaptureMode` / `capturedColRef` — when active, clicking a column header captures its name into a formula
- Undo/redo history (max 10 snapshots via `cloneDeep`)
- `cascadeRefUpdate()` — when a cell value changes, propagates the update to all `ref`-typed columns pointing at it

**Tab data shapes:**
- Array of objects → rendered as `GridView` (spreadsheet)
- Any other JSON → rendered as `TreeView`

### Formula Engine: `src/lib/utils/formula-engine.ts`

Two evaluation modes:
- **Column formulas** (`evalColumnFormula`): `={colName} * 2` — `{col}` tokens are replaced with the row's value. Supports chained column references (cycle detection at depth 10).
- **Cell formulas** (`evalFormula`): Excel-style functions (SUM, AVG, etc.) mapped to mathjs equivalents. Supports cross-tab references like `departments.budget` resolved via `resolvePath`.

`materializeTab()` produces a clean export (strips phantom columns, applies all formulas).

### FK Detection: `src/lib/utils/fk-detector.ts`

Auto-detects foreign keys by checking if a cell value matches any `id` field in another tab. Explicit `ref`-typed columns skip auto-detection and use their declared `refTarget`.

### Column Type System

`ColumnTypeSpec` has a `kind`: `string | number | boolean | null | array | ref | formula`

- `ref` kind: points to another tab+column; enables a picker and FK navigation
- `formula` kind: entire column is computed; read-only in grid
- `array` kind: values stored as arrays; rendered as chips; edited with `ArrayEditor`
- `constraints.locked`: cell is read-only (but ref+locked still allows FK navigation)
- `constraints.phantom`: derived column not exported in JSON (used for auto-added FK display columns)
- `constraints.unique` / `allowedValues` / `range`: validation enforced in `GridView`

### Component Hierarchy

```
+page.svelte
├── Toolbar.svelte        — import/export JSON, undo/redo buttons
├── FormulaBar.svelte     — shows/edits formula for selected cell; formula capture mode toggle
├── GridView.svelte       — table for array-of-objects data; handles all cell interaction
│   ├── CellEditor        — inline text input for editing
│   ├── ValuePickerEditor — dropdown for ref/allowedValues columns
│   ├── ArrayEditor       — multi-select for array columns
│   ├── FkPopover         — shows linked row details on FK click; navigate-to button
│   ├── TypePicker        — set/clear column type, constraints, and ref target
│   └── NewColumnPopover  — add a new column with optional type
├── TreeView.svelte       — recursive tree editor for non-array JSON data
└── TabBar.svelte         — add/remove/switch tabs
```

### Data Flow

1. `workbook` store holds all mutable state
2. Components read reactively via `$derived`/`$derived.by`
3. Edits go through `workbook.setCell()`, `setFormula()`, `setColumnFormula()`, etc. — each calls `snapshot()` first for undo
4. Formula values are computed on-the-fly in `getCellValue()` (not stored back in `data`)
5. Export via Toolbar serializes tabs using `materializeTab()` to resolve formulas and drop phantom columns

### Path Aliases

`$lib` → `src/lib`

### Seed Data

`src/lib/data/employees.json`, `departments.json`, `config.json` are loaded at module init in `workbook.svelte.ts` as the default workbook state.
