<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { workbook, type JsonObject } from '$lib/stores/workbook.svelte';

	const cell = $derived(workbook.selectedCell);
	const tab = $derived(workbook.activeTab);

	const columnFormula = $derived(
		cell && tab ? (tab.columnFormulas[cell.col] ?? '') : ''
	);

	const isColFormula = $derived(!!columnFormula);

	const cellAddress = $derived(() => {
		if (!cell) return '';
		if (isColFormula) return cell.col;
		const cols = getColumns();
		const colIndex = cols.indexOf(cell.col);
		const colLetter = colIndex >= 0 ? String.fromCharCode(65 + colIndex) : cell.col;
		return `${colLetter}${cell.row + 1}`;
	});

	const cellValue = $derived(() => {
		if (!cell || !tab) return '';
		if (isColFormula) return columnFormula;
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
	let inputEl = $state<HTMLInputElement | undefined>(undefined);

	// Enter/exit capture mode based on whether we're editing a formula
	$effect(() => {
		const newMode = editing && editVal.startsWith('=');
		console.log('🤖 formulaCaptureMode:', newMode, 'editing:', editing, 'editVal:', editVal);
		workbook.formulaCaptureMode = newMode;
	});

	// When GridView inserts a col ref, splice it into the input at the cursor
	$effect(() => {
		const col = workbook.capturedColRef;
		console.log('🤖 capturedColRef effect fired, col:', col, 'inputEl:', !!inputEl);
		if (!col || !inputEl) return;
		const insertion = `{${col}}`;
		const start = inputEl.selectionStart ?? editVal.length;
		const end = inputEl.selectionEnd ?? editVal.length;
		console.log('🤖 inserting', insertion, 'at', start, '-', end);
		editVal = editVal.slice(0, start) + insertion + editVal.slice(end);
		workbook.capturedColRef = null;
		const pos = start + insertion.length;
		setTimeout(() => {
			inputEl?.focus();
			inputEl?.setSelectionRange(pos, pos);
		}, 0);
	});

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
		if (isColFormula || editVal.startsWith('=')) {
			// Commit as column formula — applies to all rows
			workbook.setColumnFormula(tab.id, cell.col, editVal.startsWith('=') ? editVal : '');
		} else {
			const key = `${cell.row}:${cell.col}`;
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
		class="w-16 shrink-0 rounded border border-gray-200 px-1 py-0.5 text-center font-mono text-xs {isColFormula
			? 'border-teal-300 text-teal-600'
			: 'text-gray-500'}"
		title={isColFormula ? 'Column formula — applies to all rows' : ''}
	>
		{cellAddress()}
	</span>
	<span class="text-sm text-gray-400">fx</span>
	{#if cell}
		{#if editing}
			<input
				bind:this={inputEl}
				value={editVal}
				autofocus
				oninput={(e) => (editVal = (e.target as HTMLInputElement).value)}
				onkeydown={(e) => {
					if (e.key === 'Enter') commit();
					if (e.key === 'Escape') {
						editing = false;
						workbook.formulaCaptureMode = false;
					}
				}}
				onblur={commit}
				class="flex-1 border-none bg-transparent text-sm outline-none {editVal.startsWith('=')
					? 'text-blue-700'
					: 'text-gray-800'}"
			/>
			{#if workbook.formulaCaptureMode}
				<span class="shrink-0 text-xs text-blue-400 italic">click a column to insert ref</span>
			{/if}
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
		<span class="flex-1 text-sm text-gray-400">Select a cell to add a column formula</span>
	{/if}
</div>
