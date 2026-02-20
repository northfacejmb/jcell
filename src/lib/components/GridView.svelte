<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { workbook, type JsonObject, type JsonValue } from '$lib/stores/workbook.svelte';
	import { evalFormula } from '$lib/utils/formula-engine';
	import CellEditor from './CellEditor.svelte';

	interface Props {
		tabId: string;
	}

	let { tabId }: Props = $props();

	let editingCell = $state<{ row: number; col: string } | null>(null);

	const tab = $derived(workbook.tabs.find((t) => t.id === tabId));

	const rows = $derived(() => {
		if (!tab || !Array.isArray(tab.data)) return [];
		return tab.data as JsonObject[];
	});

	const columns = $derived(() => {
		const cols = new SvelteSet<string>();
		for (const row of rows()) {
			if (row && typeof row === 'object') {
				Object.keys(row).forEach((k) => cols.add(k));
			}
		}
		return Array.from(cols);
	});

	function getCellKey(row: number, col: string): string {
		return `${row}:${col}`;
	}

	function getCellValue(row: number, col: string): string {
		if (!tab) return '';
		const key = getCellKey(row, col);
		if (tab.formulas[key]) {
			const result = evalFormula(tab.formulas[key], {
				tabs: workbook.tabs,
				activeTab: tab
			});
			return String(result);
		}
		const rowData = rows()[row];
		if (!rowData) return '';
		const val = rowData[col];
		if (Array.isArray(val)) return `[${val.join(', ')}]`;
		if (val === null || val === undefined) return '';
		return String(val);
	}

	function isFormulaCell(row: number, col: string): boolean {
		if (!tab) return false;
		return !!tab.formulas[getCellKey(row, col)];
	}

	function getEditValue(row: number, col: string): string {
		if (!tab) return '';
		const key = getCellKey(row, col);
		if (tab.formulas[key]) return tab.formulas[key];
		const rowData = rows()[row];
		if (!rowData) return '';
		const val = rowData[col];
		if (val === null || val === undefined) return '';
		return String(val);
	}

	function startEdit(row: number, col: string) {
		editingCell = { row, col };
		workbook.selectedCell = { tabId, row, col };
	}

	function commitEdit(row: number, col: string, value: string) {
		if (!tab) return;
		const key = getCellKey(row, col);
		if (value.startsWith('=')) {
			workbook.setFormula(tabId, key, value);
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
</script>

<div class="h-full overflow-auto">
	<table class="w-full border-collapse text-sm">
		<thead class="sticky top-0 z-10 bg-gray-100">
			<tr>
				<th
					class="w-10 border border-gray-300 bg-gray-100 px-2 py-1 text-center text-xs text-gray-500"
					>#</th
				>
				{#each columns() as col (col)}
					<th
						class="min-w-24 border border-gray-300 bg-gray-100 px-2 py-1 text-left font-medium text-gray-700"
					>
						{col}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows() as _row, rowIdx (rowIdx)}
				<tr class="hover:bg-blue-50">
					<td class="border border-gray-200 px-2 py-1 text-center text-xs text-gray-400">
						{rowIdx + 1}
					</td>
					{#each columns() as col (col)}
						{@const isEditing = editingCell?.row === rowIdx && editingCell?.col === col}
						{@const isFormula = isFormulaCell(rowIdx, col)}
						<td
							class="relative border border-gray-200 p-0"
							onclick={() => !isEditing && startEdit(rowIdx, col)}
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
										: 'text-gray-800'}"
								>
									{getCellValue(rowIdx, col)}
								</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
