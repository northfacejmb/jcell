<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { workbook, type JsonObject } from '$lib/stores/workbook.svelte';

	const cell = $derived(workbook.selectedCell);
	const tab = $derived(workbook.activeTab);

	const cellAddress = $derived(() => {
		if (!cell) return '';
		const cols = getColumns();
		const colIndex = cols.indexOf(cell.col);
		const colLetter = colIndex >= 0 ? String.fromCharCode(65 + colIndex) : cell.col;
		return `${colLetter}${cell.row + 1}`;
	});

	const cellValue = $derived(() => {
		if (!cell || !tab) return '';
		const key = `${cell.row}:${cell.col}`;
		if (tab.formulas[key]) return tab.formulas[key];
		if (Array.isArray(tab.data)) {
			const row = (tab.data as JsonObject[])[cell.row];
			if (row && typeof row === 'object') {
				const val = row[cell.col];
				if (val === null || val === undefined) return '';
				return String(val);
			}
		}
		return '';
	});

	let editing = $state(false);
	let editVal = $state('');

	function getColumns(): string[] {
		if (!tab || !Array.isArray(tab.data)) return [];
		const cols = new SvelteSet<string>();
		for (const row of tab.data as JsonObject[]) {
			if (row && typeof row === 'object') Object.keys(row).forEach((k) => cols.add(k));
		}
		return Array.from(cols);
	}

	function startEdit() {
		editVal = cellValue();
		editing = true;
	}

	function commit() {
		if (!cell || !tab) {
			editing = false;
			return;
		}
		const key = `${cell.row}:${cell.col}`;
		if (editVal.startsWith('=')) {
			workbook.setFormula(tab.id, key, editVal);
		} else {
			if (tab.formulas[key]) workbook.setFormula(tab.id, key, '');
			const num = Number(editVal);
			const parsed = !isNaN(num) && editVal !== '' ? num : editVal;
			workbook.setCell(tab.id, cell.row, cell.col, parsed);
		}
		editing = false;
	}
</script>

<div class="flex h-9 items-center gap-2 border-b border-gray-200 bg-white px-2">
	<span
		class="w-10 shrink-0 rounded border border-gray-200 px-1 py-0.5 text-center font-mono text-xs text-gray-500"
	>
		{cellAddress()}
	</span>
	<span class="text-sm text-gray-400">fx</span>
	{#if cell}
		{#if editing}
			<input
				value={editVal}
				autofocus
				oninput={(e) => (editVal = (e.target as HTMLInputElement).value)}
				onkeydown={(e) => {
					if (e.key === 'Enter') commit();
					if (e.key === 'Escape') {
						editing = false;
					}
				}}
				onblur={commit}
				class="flex-1 border-none bg-transparent text-sm outline-none {editVal.startsWith('=')
					? 'text-blue-700'
					: 'text-gray-800'}"
			/>
		{:else}
			<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
			<span
				class="flex-1 cursor-text text-sm {cellValue().startsWith('=')
					? 'text-blue-700'
					: 'text-gray-800'}"
				onclick={startEdit}
			>
				{cellValue()}
			</span>
		{/if}
	{:else}
		<span class="flex-1 text-sm text-gray-400">Select a cell</span>
	{/if}
</div>
