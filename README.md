# jcell

A spreadsheet-like JSON data editor built with SvelteKit + Svelte 5 + Tailwind CSS v4.

Load, view, and edit JSON data across multiple tabs with formula support, typed columns, and foreign key navigation.

## Features

- **Grid editing** — view arrays of objects as spreadsheet tables
- **Tree editing** — edit arbitrary nested JSON in a recursive tree view
- **Keyboard navigation** — arrow keys, Tab, Enter, F2, Delete like a real spreadsheet
- **Formulas** — Excel-style cell formulas (`=SUM(...)`) and column formulas (`={col} * 2`)
- **Typed columns** — string, number, boolean, null, array, ref, formula kinds with validation
- **Foreign key detection** — auto-detect and navigate FK relationships between tabs
- **Ref columns** — explicit FK columns with picker UI and cascade updates
- **Undo/redo** — 10-level history
- **Import/export** — load and save JSON files

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| Arrow keys | Navigate between cells |
| Enter / F2 | Start editing selected cell |
| Tab / Shift+Tab | Commit and move right / left |
| Enter (while editing) | Commit and move down |
| Escape | Cancel edit |
| Delete / Backspace | Clear cell content |
| Any printable char | Start editing with that character |
| Double-click | Edit cell |

## Commands

```bash
npm run dev        # Start dev server
npm run build      # Production build
npm run preview    # Preview production build
npm run check      # TypeScript/Svelte type checking
npm run lint       # Prettier + ESLint check
npm run format     # Auto-format
```

## Stack

- [SvelteKit](https://kit.svelte.dev/) + Svelte 5 runes
- [Tailwind CSS v4](https://tailwindcss.com/)
- [mathjs](https://mathjs.org/) for formula evaluation
