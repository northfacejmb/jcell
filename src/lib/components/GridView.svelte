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

	interface Props {
		tabId: string;
	}

	let { tabId }: Props = $props();

	let editingCell = $state<{ row: number; col: string } | null>(null);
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
		// Boolean: click toggles directly
		if (typeSpec?.kind === 'boolean' && !isFormulaCell(rowIdx, col)) {
			const val = rows[rowIdx]?.[col];
			workbook.setCell(tabId, rowIdx, col, !val);
			return;
		}
		const fkRef = getFkRef(rowIdx, col);
		if (fkRef) {
			const anchor = (e.currentTarget as HTMLElement).getBoundingClientRect();
			openFkCell = { row: rowIdx, col, anchor, fkRef };
		} else if (isColumnFormula(col)) {
			openFkCell = null;
			workbook.selectedCell = { tabId, row: rowIdx, col };
		} else {
			openFkCell = null;
			startEdit(rowIdx, col);
		}
	}

	function handleCellDblClick(rowIdx: number, col: string) {
		openFkCell = null;
		startEdit(rowIdx, col);
	}

	function startEdit(row: number, col: string) {
		editingCell = { row, col };
		workbook.selectedCell = { tabId, row, col };
	}

	function commitEdit(row: number, col: string, value: string) {
		if (!tab) return;
		const key = getCellKey(row, col);
		if (value.startsWith('=')) {
			if (/\{[^}]+\}/.test(value)) {
				workbook.setColumnFormula(tabId, col, value);
			} else {
				workbook.setFormula(tabId, key, value);
			}
			editingCell = null;
			return;
		}
		// Type validation
		const typeSpec = getTypeSpec(col);
		if (typeSpec) {
			const kind = typeSpec.kind;
			if (kind === 'number') {
				if (value !== '' && isNaN(Number(value))) return; // block
			} else if (kind === 'boolean') {
				if (!['true', 'false', '1', '0', ''].includes(value.toLowerCase())) return; // block
			} else if (kind === 'null') {
				if (value !== '') return; // block
			}
			// array with no validation: parse comma-separated
			if (kind === 'array') {
				if (tab.formulas[key]) workbook.setFormula(tabId, key, '');
				const arr = value.split(',').map((s) => s.trim()).filter(Boolean);
				workbook.setCell(tabId, row, col, arr);
				editingCell = null;
				return;
			}
		}
		if (tab.formulas[key]) {
			workbook.setFormula(tabId, key, '');
		}
		const num = Number(value);
		const parsed: JsonValue = value === '' ? '' : !isNaN(num) && value !== '' ? num : value;
		workbook.setCell(tabId, row, col, parsed);
		editingCell = null;
	}

	function commitArrayEdit(row: number, col: string, value: string[]) {
		workbook.setCell(tabId, row, col, value);
		editingCell = null;
	}

	function cancelEdit() {
		editingCell = null;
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

	let addingColumn = $state(false);
	let newColName = $state('');
	let newColInput = $state<HTMLInputElement | undefined>(undefined);

	function startAddColumn() {
		newColName = '';
		addingColumn = true;
		setTimeout(() => newColInput?.focus(), 0);
	}

	function commitAddColumn() {
		const name = newColName.trim();
		if (name && tab && !columns.includes(name)) {
			workbook.addColumn(tabId, name);
		}
		addingColumn = false;
		newColName = '';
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
		array: 'bg-purple-100 text-purple-700'
	};

	const kindBadgeLabel: Record<string, string> = {
		string: 'abc',
		number: '#',
		boolean: 't/f',
		null: '∅',
		array: '[·]'
	};
</script>

<div class="h-full overflow-auto">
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
								{col}{#if isColFormula && !workbook.formulaCaptureMode}<span
										class="text-xs font-normal text-teal-400">fx</span
									>{/if}
								{#if typeSpec}
									<button
										class="rounded px-1 py-0 font-mono text-xs leading-tight {kindBadgeStyle[typeSpec.kind] ?? 'bg-gray-100 text-gray-500'} hover:opacity-80"
										title="Column type: {typeSpec.kind}"
										onclick={(e) => openTypePickerForCol(e, col)}
									>{kindBadgeLabel[typeSpec.kind] ?? typeSpec.kind}</button>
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
					{#if addingColumn}
						<input
							bind:this={newColInput}
							bind:value={newColName}
							class="w-24 rounded border border-teal-400 px-1 py-0.5 text-xs outline-none"
							placeholder="col name"
							onkeydown={(e) => {
								if (e.key === 'Enter') commitAddColumn();
								if (e.key === 'Escape') { addingColumn = false; newColName = ''; }
							}}
							onblur={commitAddColumn}
						/>
					{:else}
						<button
							class="rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-700"
							onclick={startAddColumn}
							title="Add column"
						>+</button>
					{/if}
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
						{@const fkRef = !isFormula ? getFkRef(rowIdx, col) : null}
						{@const typeSpec = getTypeSpec(col)}
						{@const rawVal = rows[rowIdx]?.[col]}
						<td
							class="relative border border-gray-200 p-0"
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
								{:else}
									<CellEditor
										value={getEditValue(rowIdx, col)}
										{isFormula}
										{typeSpec}
										oncommit={(v) => commitEdit(rowIdx, col, v)}
										oncancel={cancelEdit}
									/>
								{/if}
							{:else if typeSpec?.kind === 'boolean'}
								<span class="block cursor-pointer px-2 py-1">
									<input
										type="checkbox"
										checked={!!rawVal}
										class="pointer-events-none"
										readonly
									/>
								</span>
							{:else if typeSpec?.kind === 'array' && Array.isArray(rawVal)}
								<span class="flex flex-wrap gap-0.5 px-2 py-1 cursor-pointer">
									{#each rawVal as chip (chip)}
										<span class="rounded-full bg-purple-100 px-2 py-0 text-xs text-purple-700">{String(chip)}</span>
									{/each}
								</span>
							{:else}
								<span
									class="block cursor-pointer px-2 py-1 {isFormula
										? 'text-blue-600'
										: fkRef
											? 'text-teal-700 underline decoration-teal-400 underline-offset-2'
											: typeSpec?.kind === 'number'
												? 'text-right text-gray-800'
												: 'text-gray-800'}"
								>
									{getCellDisplayString(rowIdx, col)}{#if fkRef}<span class="ml-0.5 text-xs text-teal-400"
											>↗</span
										>{/if}
								</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
			<tr>
				<td
					colspan={columns.length + 2}
					class="border border-gray-200 px-2 py-1"
				>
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
