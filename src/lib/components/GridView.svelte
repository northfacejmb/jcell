<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import {
		workbook,
		type JsonObject,
		type JsonValue,
		type JsonPrimitive
	} from '$lib/stores/workbook.svelte';
	import { evalFormula, evalColumnFormula } from '$lib/utils/formula-engine';
	import { detectFk, type FkRef } from '$lib/utils/fk-detector';
	import CellEditor from './CellEditor.svelte';
	import FkPopover from './FkPopover.svelte';

	interface Props {
		tabId: string;
	}

	let { tabId }: Props = $props();

	let editingCell = $state<{ row: number; col: string } | null>(null);
	let openFkCell = $state<{ row: number; col: string; anchor: DOMRect; fkRef: FkRef } | null>(null);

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

	function getCellValue(row: number, col: string): string {
		if (!tab) return '';
		// Column formula takes precedence
		if (tab.columnFormulas[col]) {
			const rowData = rows[row];
			if (!rowData) return '';
			return String(evalColumnFormula(tab.columnFormulas[col], rowData));
		}
		const key = getCellKey(row, col);
		if (tab.formulas[key]) {
			const result = evalFormula(tab.formulas[key], {
				tabs: workbook.tabs,
				activeTab: tab
			});
			return String(result);
		}
		const rowData = rows[row];
		if (!rowData) return '';
		const val = rowData[col];
		if (Array.isArray(val)) return `[${val.join(', ')}]`;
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
		console.log('🤖 cell mousedown', col, 'captureMode:', workbook.formulaCaptureMode);
		if (workbook.formulaCaptureMode) {
			e.preventDefault(); // keep input focused
			workbook.capturedColRef = col;
			console.log('🤖 set capturedColRef:', col);
		}
	}

	function handleCellClick(e: MouseEvent, rowIdx: number, col: string) {
		if (workbook.formulaCaptureMode) return;
		if (editingCell?.row === rowIdx && editingCell?.col === col) return;
		const fkRef = getFkRef(rowIdx, col);
		if (fkRef) {
			const anchor = (e.currentTarget as HTMLElement).getBoundingClientRect();
			openFkCell = { row: rowIdx, col, anchor, fkRef };
		} else if (isColumnFormula(col)) {
			// Select cell so FormulaBar shows the column formula — no inline edit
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
		} else {
			if (tab.formulas[key]) {
				workbook.setFormula(tabId, key, '');
			}
			const num = Number(value);
			const parsed: JsonValue = value === '' ? '' : !isNaN(num) && value !== '' ? num : value;
			workbook.setCell(tabId, row, col, parsed);
		}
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
							{col}{#if isColFormula && !workbook.formulaCaptureMode}<span
									class="ml-1 text-xs font-normal text-teal-400">fx</span
								>{/if}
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
						<td
							class="relative border border-gray-200 p-0"
							onmousedown={(e) => handleCellMousedown(e, col)}
							onclick={(e) => !isEditing && handleCellClick(e, rowIdx, col)}
							ondblclick={() => handleCellDblClick(rowIdx, col)}
						>
							{#if isEditing}
								<CellEditor
									value={getEditValue(rowIdx, col)}
									{isFormula}
									oncommit={(v) => commitEdit(rowIdx, col, v)}
									oncancel={cancelEdit}
								/>
							{:else}
								<span
									class="block cursor-pointer px-2 py-1 {isFormula
										? 'text-blue-600'
										: fkRef
											? 'text-teal-700 underline decoration-teal-400 underline-offset-2'
											: 'text-gray-800'}"
								>
									{getCellValue(rowIdx, col)}{#if fkRef}<span class="ml-0.5 text-xs text-teal-400"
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
