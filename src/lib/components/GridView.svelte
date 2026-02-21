<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import {
		workbook,
		type JsonObject,
		type JsonValue,
		type JsonPrimitive,
		type ColumnTypeSpec
	} from '$lib/stores/workbook.svelte';
	import { evalFormula, evalColumnFormula } from '$lib/utils/formula-engine';
	import { detectFk, type FkRef } from '$lib/utils/fk-detector';
	import CellEditor from './CellEditor.svelte';
	import FkPopover from './FkPopover.svelte';
	import TypePicker from './TypePicker.svelte';
	import ArrayEditor from './ArrayEditor.svelte';
	import NewColumnPopover from './NewColumnPopover.svelte';
	import ValuePickerEditor from './ValuePickerEditor.svelte';

	interface Props {
		tabId: string;
	}

	let { tabId }: Props = $props();

	let editingCell = $state<{ row: number; col: string } | null>(null);
	let editingInitialValue = $state<string | undefined>(undefined);
	let containerEl = $state<HTMLDivElement | undefined>();
	let openFkCell = $state<{ row: number; col: string; anchor: DOMRect; fkRef: FkRef } | null>(null);
	let openTypePicker = $state<{ col: string; anchor: DOMRect } | null>(null);

	const tab = $derived(workbook.tabs.find((t) => t.id === tabId));

	const rows = $derived.by(() => {
		if (!tab || !Array.isArray(tab.data)) return [];
		return tab.data as JsonObject[];
	});

	const columns = $derived.by(() => {
		const cols = new SvelteSet<string>();
		for (const row of rows) {
			if (row && typeof row === 'object') {
				Object.keys(row).forEach((k) => cols.add(k));
			}
		}
		return Array.from(cols);
	});

	// Set of "rowIdx:col" keys whose values fail the declared column type
	const invalidCells = $derived.by(() => {
		if (!tab) return new Set<string>();
		const invalid = new Set<string>();
		for (const [col, spec] of Object.entries(tab.columnTypes)) {
			if (spec.kind === 'formula') continue;
			for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
				const val = rows[rowIdx]?.[col];
				if (!isValueValid(val, spec)) {
					invalid.add(`${rowIdx}:${col}`);
				}
			}
		}
		// Unique constraint violations
		for (const [col, spec] of Object.entries(tab.columnTypes)) {
			if (!spec.constraints?.unique) continue;
			const counts = new Map<string, number>();
			for (const row of rows) {
				const v = row[col];
				if (v != null && v !== '') counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
			}
			for (let i = 0; i < rows.length; i++) {
				const v = rows[i]?.[col];
				if (v != null && v !== '' && (counts.get(String(v)) ?? 0) > 1) invalid.add(`${i}:${col}`);
			}
		}
		return invalid;
	});

	function isValueValid(val: JsonValue, spec: ColumnTypeSpec): boolean {
		const empty = val === null || val === undefined || val === '';
		if (empty) return spec.kind === 'null' || spec.kind === 'string';
		let kindValid = true;
		switch (spec.kind) {
			case 'string':
				kindValid = !Array.isArray(val) && typeof val !== 'object';
				break;
			case 'number':
				kindValid = typeof val === 'number' || (typeof val === 'string' && !isNaN(Number(val)));
				break;
			case 'boolean':
				kindValid = typeof val === 'boolean';
				break;
			case 'null':
				kindValid = false;
				break;
			case 'array':
				kindValid = Array.isArray(val);
				break;
			case 'ref': {
				if (!spec.refTarget) { kindValid = true; break; }
				const { tabName, col: refCol } = spec.refTarget;
				const refTab = workbook.tabs.find((t) => t.name === tabName);
				if (!refTab || !Array.isArray(refTab.data)) { kindValid = false; break; }
				kindValid = refTab.data.some(
					(row) =>
						row &&
						typeof row === 'object' &&
						!Array.isArray(row) &&
						String((row as JsonObject)[refCol]) === String(val)
				);
				break;
			}
		}
		if (!kindValid) return false;
		const c = spec.constraints;
		if (c?.allowedValues?.length && !Array.isArray(val)) {
			if (!c.allowedValues.includes(String(val))) return false;
		}
		if (c?.range) {
			const n = typeof val === 'number' ? val : Number(val);
			if (!isNaN(n)) {
				if (c.range.min !== undefined && n < c.range.min) return false;
				if (c.range.max !== undefined && n > c.range.max) return false;
			}
		}
		return true;
	}

	function getRefFkRef(val: JsonValue, refTarget: { tabName: string; col: string }): FkRef | null {
		if (val === null || val === undefined || val === '') return null;
		const refTab = workbook.tabs.find((t) => t.name === refTarget.tabName);
		if (!refTab || !Array.isArray(refTab.data)) return null;
		const strVal = String(val);
		for (let rowIdx = 0; rowIdx < refTab.data.length; rowIdx++) {
			const row = refTab.data[rowIdx];
			if (
				row &&
				typeof row === 'object' &&
				!Array.isArray(row) &&
				String((row as JsonObject)[refTarget.col]) === strVal
			) {
				return { tabId: refTab.id, tabName: refTab.name, rowIdx, row: row as JsonObject };
			}
		}
		return null;
	}

	$effect(() => {
		const hr = workbook.highlightedRow;
		if (hr?.tabId === tabId) {
			const timer = setTimeout(() => {
				workbook.highlightedRow = null;
			}, 2000);
			return () => clearTimeout(timer);
		}
	});

	function getCellKey(row: number, col: string): string {
		return `${row}:${col}`;
	}

	function getTypeSpec(col: string): ColumnTypeSpec | undefined {
		return tab?.columnTypes[col];
	}

	function getCellValue(row: number, col: string): JsonValue {
		if (!tab) return '';
		if (tab.columnFormulas[col]) {
			const rowData = rows[row];
			if (!rowData) return '';
			return evalColumnFormula(tab.columnFormulas[col], rowData, tab.columnFormulas);
		}
		const key = getCellKey(row, col);
		if (tab.formulas[key]) {
			return evalFormula(tab.formulas[key], { tabs: workbook.tabs, activeTab: tab });
		}
		const rowData = rows[row];
		if (!rowData) return '';
		return rowData[col];
	}

	function getCellDisplayString(row: number, col: string): string {
		const val = getCellValue(row, col);
		if (Array.isArray(val)) return val.map(String).join(', ');
		if (val === null || val === undefined) return '';
		return String(val);
	}

	function isColumnFormula(col: string): boolean {
		return !!tab?.columnFormulas[col];
	}

	function isFormulaCell(row: number, col: string): boolean {
		if (!tab) return false;
		return isColumnFormula(col) || !!tab.formulas[getCellKey(row, col)];
	}

	function getEditValue(row: number, col: string): string {
		if (!tab) return '';
		const key = getCellKey(row, col);
		if (tab.formulas[key]) return tab.formulas[key];
		if (tab.columnFormulas[col]) return tab.columnFormulas[col];
		const rowData = rows[row];
		if (!rowData) return '';
		const val = rowData[col];
		if (val === null || val === undefined) return '';
		if (Array.isArray(val)) return val.join(', ');
		return String(val);
	}

	function getFkRef(rowIdx: number, col: string): FkRef | null {
		if (isFormulaCell(rowIdx, col)) return null;
		const typeSpec = getTypeSpec(col);
		// Explicit ref type — use declared target
		if (typeSpec?.kind === 'ref' && typeSpec.refTarget) {
			return getRefFkRef(rows[rowIdx]?.[col], typeSpec.refTarget);
		}
		// Auto-detect for untyped columns
		if (typeSpec) return null; // typed but not ref — no FK detection
		const val = rows[rowIdx]?.[col];
		if (val === null || val === undefined || Array.isArray(val) || typeof val === 'object')
			return null;
		return detectFk(val as JsonPrimitive, workbook.tabs, tabId);
	}

	function handleCellMousedown(e: MouseEvent, col: string) {
		if (workbook.formulaCaptureMode) {
			e.preventDefault();
			workbook.capturedColRef = col;
		}
	}

	function handleCellClick(e: MouseEvent, rowIdx: number, col: string) {
		if (workbook.formulaCaptureMode) return;
		if (editingCell?.row === rowIdx && editingCell?.col === col) return;
		const typeSpec = getTypeSpec(col);
		// Locked: if it's a ref column, still allow FK navigation; otherwise block
		if (typeSpec?.constraints?.locked) {
			if (typeSpec.kind === 'ref' && typeSpec.refTarget) {
				const fkRef = getFkRef(rowIdx, col);
				if (fkRef) {
					const anchor = (e.currentTarget as HTMLElement).getBoundingClientRect();
					openFkCell = { row: rowIdx, col, anchor, fkRef };
				}
			}
			return;
		}
		// Boolean: click toggles directly
		if (typeSpec?.kind === 'boolean' && !isFormulaCell(rowIdx, col)) {
			const val = rows[rowIdx]?.[col];
			workbook.setCell(tabId, rowIdx, col, !val);
			return;
		}
		// Formula kind: read-only, just select
		if (typeSpec?.kind === 'formula' || isColumnFormula(col)) {
			openFkCell = null;
			workbook.selectedCell = { tabId, row: rowIdx, col };
			return;
		}
		// Ref kind or allowedValues: open picker
		if (usePicker(typeSpec)) {
			openFkCell = null;
			startEdit(rowIdx, col);
			return;
		}
		const fkRef = getFkRef(rowIdx, col);
		if (fkRef) {
			const anchor = (e.currentTarget as HTMLElement).getBoundingClientRect();
			openFkCell = { row: rowIdx, col, anchor, fkRef };
		} else {
			openFkCell = null;
			workbook.selectedCell = { tabId, row: rowIdx, col };
			containerEl?.focus();
		}
	}

	function handleCellDblClick(rowIdx: number, col: string) {
		const typeSpec = getTypeSpec(col);
		if (typeSpec?.constraints?.locked) return; // locked
		if (typeSpec?.kind === 'formula' || isColumnFormula(col)) return; // read-only
		openFkCell = null;
		startEdit(rowIdx, col);
	}

	function usePicker(spec: ColumnTypeSpec | undefined): boolean {
		return (spec?.kind === 'ref' && !!spec.refTarget) ||
			!!(spec?.constraints?.allowedValues?.length);
	}

	function getPickerOptions(spec: ColumnTypeSpec): string[] {
		if (spec.kind === 'ref' && spec.refTarget) return getRefOptions(spec.refTarget);
		return spec.constraints?.allowedValues ?? [];
	}

	function getRefOptions(refTarget: { tabName: string; col: string }): string[] {
		const t = workbook.tabs.find((t) => t.name === refTarget.tabName);
		if (!t || !Array.isArray(t.data)) return [];
		const seen = new Set<string>();
		for (const row of t.data) {
			if (row && typeof row === 'object' && !Array.isArray(row)) {
				const v = (row as JsonObject)[refTarget.col];
				if (v != null) seen.add(String(v));
			}
		}
		return Array.from(seen);
	}

	function startEdit(row: number, col: string) {
		editingInitialValue = undefined;
		editingCell = { row, col };
		workbook.selectedCell = { tabId, row, col };
	}

	function startEditWithChar(row: number, col: string, char: string) {
		const typeSpec = getTypeSpec(col);
		if (typeSpec?.constraints?.locked) return;
		if (typeSpec?.kind === 'formula' || isColumnFormula(col)) return;
		if (usePicker(typeSpec)) { startEdit(row, col); return; }
		editingInitialValue = char;
		editingCell = { row, col };
		workbook.selectedCell = { tabId, row, col };
	}

	function navigateCell(fromRow: number, fromCol: string, dir: 'up' | 'down' | 'left' | 'right') {
		const colIdx = columns.indexOf(fromCol);
		let newRow = fromRow;
		let newColIdx = colIdx;
		if (dir === 'up') newRow = Math.max(0, fromRow - 1);
		if (dir === 'down') newRow = Math.min(rows.length - 1, fromRow + 1);
		if (dir === 'left') newColIdx = Math.max(0, colIdx - 1);
		if (dir === 'right') newColIdx = Math.min(columns.length - 1, colIdx + 1);
		const newCol = columns[newColIdx];
		workbook.selectedCell = { tabId, row: newRow, col: newCol };
		editingCell = null;
		editingInitialValue = undefined;
		containerEl?.focus();
		scrollCellIntoView(newRow, newCol);
	}

	function scrollCellIntoView(row: number, col: string) {
		containerEl
			?.querySelector(`[data-cell="${row}:${col}"]`)
			?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	function handleGridKeydown(e: KeyboardEvent) {
		if (editingCell) return;
		const target = e.target as HTMLElement;
		if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
		const sel = workbook.selectedCell;
		if (!sel || sel.tabId !== tabId) return;

		if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
			e.preventDefault();
			const dir = e.key.replace('Arrow', '').toLowerCase() as 'up' | 'down' | 'left' | 'right';
			navigateCell(sel.row, sel.col, dir);
			return;
		}
		if (e.key === 'Enter' || e.key === 'F2') {
			e.preventDefault();
			startEdit(sel.row, sel.col);
			return;
		}
		if (e.key === 'Tab') {
			e.preventDefault();
			navigateCell(sel.row, sel.col, e.shiftKey ? 'left' : 'right');
			return;
		}
		if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
			e.preventDefault();
			startEditWithChar(sel.row, sel.col, e.key);
			return;
		}
		if (e.key === 'Delete' || e.key === 'Backspace') {
			const typeSpec = getTypeSpec(sel.col);
			if (!typeSpec?.constraints?.locked && !isFormulaCell(sel.row, sel.col)) {
				workbook.setCell(tabId, sel.row, sel.col, '');
			}
		}
	}

	function commitEdit(row: number, col: string, value: string) {
		if (!tab) return;
		const typeSpec = getTypeSpec(col);
		const c = typeSpec?.constraints;
		if (c?.allowedValues?.length && !c.allowedValues.includes(value)) return;
		if (c?.range) {
			const n = Number(value);
			if (!isNaN(n) && value !== '' &&
				((c.range.min !== undefined && n < c.range.min) ||
				(c.range.max !== undefined && n > c.range.max))) return;
		}
		const key = getCellKey(row, col);
		if (value.startsWith('=')) {
			if (/\{[^}]+\}/.test(value)) {
				workbook.setColumnFormula(tabId, col, value);
			} else {
				workbook.setFormula(tabId, key, value);
			}
			editingCell = null;
			editingInitialValue = undefined;
			containerEl?.focus();
			return;
		}
		// Type validation
		if (typeSpec) {
			const kind = typeSpec.kind;
			if (kind === 'number' && value !== '' && isNaN(Number(value))) return;
			if (kind === 'boolean' && !['true', 'false', '1', '0', ''].includes(value.toLowerCase())) return;
			if (kind === 'null' && value !== '') return;
			if (kind === 'ref' && typeSpec.refTarget && value !== '') {
				const { tabName, col: refCol } = typeSpec.refTarget;
				const refTab = workbook.tabs.find((t) => t.name === tabName);
				const exists = refTab && Array.isArray(refTab.data) && refTab.data.some(
					(r) => r && typeof r === 'object' && !Array.isArray(r) &&
						String((r as JsonObject)[refCol]) === value
				);
				if (!exists) return;
			}
			if (kind === 'array') {
				if (tab.formulas[key]) workbook.setFormula(tabId, key, '');
				const arr = value.split(',').map((s) => s.trim()).filter(Boolean);
				workbook.setCell(tabId, row, col, arr);
				editingCell = null;
				editingInitialValue = undefined;
				containerEl?.focus();
				return;
			}
		}
		if (tab.formulas[key]) workbook.setFormula(tabId, key, '');
		const num = Number(value);
		const parsed: JsonValue = value === '' ? '' : !isNaN(num) && value !== '' ? num : value;
		workbook.setCell(tabId, row, col, parsed);
		editingCell = null;
		editingInitialValue = undefined;
		containerEl?.focus();
	}

	function commitArrayEdit(row: number, col: string, value: string[]) {
		workbook.setCell(tabId, row, col, value);
		editingCell = null;
		editingInitialValue = undefined;
		containerEl?.focus();
	}

	function cancelEdit() {
		editingCell = null;
		editingInitialValue = undefined;
		containerEl?.focus();
	}

	let renamingCol = $state<string | null>(null);
	let renameVal = $state('');
	let renameInput = $state<HTMLInputElement | undefined>(undefined);

	function startRenameCol(col: string) {
		if (workbook.formulaCaptureMode) return;
		renamingCol = col;
		renameVal = col;
		setTimeout(() => { renameInput?.focus(); renameInput?.select(); }, 0);
	}

	function commitRenameCol() {
		if (renamingCol) workbook.renameColumn(tabId, renamingCol, renameVal.trim() || renamingCol);
		renamingCol = null;
	}

	let newColAnchor = $state<DOMRect | null>(null);

	function startAddColumn(e: MouseEvent) {
		const th = (e.currentTarget as HTMLElement).closest('th');
		newColAnchor = th ? th.getBoundingClientRect() : (e.currentTarget as HTMLElement).getBoundingClientRect();
	}

	function openTypePickerForCol(e: MouseEvent, col: string) {
		e.stopPropagation();
		const th = (e.currentTarget as HTMLElement).closest('th');
		const anchor = th ? th.getBoundingClientRect() : (e.currentTarget as HTMLElement).getBoundingClientRect();
		openTypePicker = { col, anchor };
	}

	const kindBadgeStyle: Record<string, string> = {
		string: 'bg-gray-200 text-gray-600',
		number: 'bg-blue-100 text-blue-700',
		boolean: 'bg-green-100 text-green-700',
		null: 'bg-gray-100 text-gray-400',
		array: 'bg-purple-100 text-purple-700',
		ref: 'bg-amber-100 text-amber-700',
		formula: 'bg-teal-100 text-teal-700'
	};

	const kindBadgeLabel: Record<string, string> = {
		string: 'abc',
		number: '#',
		boolean: 't/f',
		null: '∅',
		array: '[·]',
		ref: '→',
		formula: 'fx'
	};
</script>

<div
	class="h-full overflow-auto outline-none"
	tabindex="0"
	bind:this={containerEl}
	onkeydown={handleGridKeydown}
	role="grid"
	aria-label="Spreadsheet grid"
>
	<table class="w-full border-collapse text-sm">
		<thead class="sticky top-0 z-10 bg-gray-100">
			<tr>
				<th
					class="w-10 border border-gray-300 bg-gray-100 px-2 py-1 text-center text-xs text-gray-500"
					>#</th
				>
				{#each columns as col (col)}
					{@const isColFormula = isColumnFormula(col)}
					{@const typeSpec = getTypeSpec(col)}
					<th
						class="min-w-24 border border-gray-300 bg-gray-100 px-2 py-1 text-left font-medium {workbook.formulaCaptureMode
							? 'cursor-crosshair text-blue-600 hover:bg-blue-100'
							: isColFormula
								? 'text-teal-700'
								: 'text-gray-700'}"
						onmousedown={(e) => {
							if (workbook.formulaCaptureMode) {
								e.preventDefault();
								workbook.capturedColRef = col;
							}
						}}
						ondblclick={() => startRenameCol(col)}
					>
						{#if renamingCol === col}
							<input
								bind:this={renameInput}
								bind:value={renameVal}
								class="w-full rounded border border-blue-400 bg-white px-1 py-0 text-sm font-medium text-gray-800 outline-none"
								onkeydown={(e) => {
									if (e.key === 'Enter') commitRenameCol();
									if (e.key === 'Escape') renamingCol = null;
								}}
								onblur={commitRenameCol}
							/>
						{:else}
							<span class="inline-flex items-center gap-1">
								{col}{#if isColFormula && !workbook.formulaCaptureMode && typeSpec?.kind !== 'formula'}<span
										class="text-xs font-normal text-teal-400">fx</span
									>{/if}
								{#if typeSpec}
									<button
										class="rounded px-1 py-0 font-mono text-xs leading-tight {kindBadgeStyle[typeSpec.kind] ?? 'bg-gray-100 text-gray-500'} hover:opacity-80"
										title="Column type: {typeSpec.kind}"
										onclick={(e) => openTypePickerForCol(e, col)}
									>{kindBadgeLabel[typeSpec.kind] ?? typeSpec.kind}</button>
									{#if typeSpec.constraints?.phantom}
										<span class="text-xs text-teal-400" title="Derived from parent (not exported)">↑</span>
									{:else if typeSpec.constraints?.locked}
										<span class="text-xs text-gray-400" title="Locked">🔒</span>
									{/if}
								{:else}
									<button
										class="rounded px-1 py-0 text-xs text-gray-300 hover:text-gray-500"
										title="Set column type"
										onclick={(e) => openTypePickerForCol(e, col)}
									>+</button>
								{/if}
							</span>
						{/if}
					</th>
				{/each}
				<th class="border border-gray-300 bg-gray-100 px-1 py-1">
					<button
						class="rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-700"
						onclick={startAddColumn}
						title="Add column"
					>+</button>
				</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as _row, rowIdx (rowIdx)}
				{@const isHighlighted =
					workbook.highlightedRow?.tabId === tabId && workbook.highlightedRow?.rowIdx === rowIdx}
				<tr
					class="hover:bg-blue-50 {isHighlighted
						? 'bg-yellow-100 ring-1 ring-yellow-400 ring-inset'
						: ''}"
				>
					<td class="border border-gray-200 px-2 py-1 text-center text-xs text-gray-400">
						{rowIdx + 1}
					</td>
					{#each columns as col (col)}
						{@const isEditing = editingCell?.row === rowIdx && editingCell?.col === col}
						{@const isFormula = isFormulaCell(rowIdx, col)}
						{@const typeSpec = getTypeSpec(col)}
						{@const cellKey = getCellKey(rowIdx, col)}
						{@const isInvalid = invalidCells.has(cellKey)}
						{@const rawVal = rows[rowIdx]?.[col]}
						{@const fkRef = !isFormula && !isEditing ? getFkRef(rowIdx, col) : null}
						{@const isSelected = !isEditing && workbook.selectedCell?.tabId === tabId && workbook.selectedCell?.row === rowIdx && workbook.selectedCell?.col === col}
						<td
							class="relative border p-0 {isSelected ? 'border-blue-500 z-[1]' : 'border-gray-200'} {isInvalid ? 'bg-red-50' : ''}"
							data-cell="{rowIdx}:{col}"
							onmousedown={(e) => handleCellMousedown(e, col)}
							onclick={(e) => !isEditing && handleCellClick(e, rowIdx, col)}
							ondblclick={() => handleCellDblClick(rowIdx, col)}
						>
							{#if isEditing}
								{#if typeSpec?.kind === 'array' && typeSpec.validation}
									<ArrayEditor
										value={Array.isArray(rawVal) ? rawVal.map(String) : []}
										validation={typeSpec.validation}
										{tabId}
										oncommit={(v) => commitArrayEdit(rowIdx, col, v)}
										oncancel={cancelEdit}
									/>
							{:else if typeSpec && usePicker(typeSpec)}
								<ValuePickerEditor
									value={String(rawVal ?? '')}
									options={getPickerOptions(typeSpec)}
									oncommit={(v) => commitEdit(rowIdx, col, v)}
									oncancel={cancelEdit}
								/>
							{:else}
								<CellEditor
									value={editingInitialValue !== undefined ? editingInitialValue : getEditValue(rowIdx, col)}
									{isFormula}
									{typeSpec}
									oncommit={(v) => commitEdit(rowIdx, col, v)}
									oncancel={cancelEdit}
									onnavigate={(dir) => navigateCell(rowIdx, col, dir)}
								/>
							{/if}
						{:else if typeSpec?.kind === 'boolean'}
							<span class="block cursor-pointer px-2 py-1">
								<input type="checkbox" checked={!!rawVal} class="pointer-events-none" readonly />
							</span>
						{:else if typeSpec?.kind === 'array' && Array.isArray(rawVal)}
							<span class="flex flex-wrap gap-0.5 cursor-pointer px-2 py-1">
								{#each rawVal as chip (chip)}
									<span class="rounded-full bg-purple-100 px-2 py-0 text-xs text-purple-700">{String(chip)}</span>
								{/each}
							</span>
						{:else}
							{@const isLocked = typeSpec?.constraints?.locked && !fkRef}
							<span
								class="block px-2 py-1 {isLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} {isInvalid
									? 'text-red-600'
									: isFormula
										? 'text-blue-600'
										: fkRef
											? 'text-teal-700 underline decoration-teal-400 underline-offset-2'
											: typeSpec?.kind === 'number'
												? 'text-right text-gray-800'
												: 'text-gray-800'}"
							>
									{getCellDisplayString(rowIdx, col)}{#if fkRef && !isInvalid}<span
											class="ml-0.5 text-xs text-teal-400">↗</span
										>{/if}{#if isInvalid}<span class="ml-0.5 text-xs text-red-400" title="Value does not match column type">⚠</span>{/if}
								</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
			<tr>
				<td colspan={columns.length + 2} class="border border-gray-200 px-2 py-1">
					<button
						class="text-xs text-gray-400 hover:text-teal-600"
						onclick={() => workbook.addRow(tabId)}
					>+ Add row</button>
				</td>
			</tr>
		</tbody>
	</table>
</div>

{#if openFkCell}
	<FkPopover
		fkRef={openFkCell.fkRef}
		anchor={openFkCell.anchor}
		sourceTabId={tabId}
		sourceRowIdx={openFkCell.row}
		sourceCol={openFkCell.col}
		onclose={() => (openFkCell = null)}
	/>
{/if}

{#if openTypePicker}
	<TypePicker
		col={openTypePicker.col}
		{tabId}
		anchor={openTypePicker.anchor}
		currentSpec={tab?.columnTypes[openTypePicker.col]}
		onclose={() => (openTypePicker = null)}
	/>
{/if}

{#if newColAnchor}
	<NewColumnPopover {tabId} anchor={newColAnchor} onclose={() => (newColAnchor = null)} />
{/if}
