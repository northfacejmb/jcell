<script lang="ts">
	import TreeView from './TreeView.svelte';
	import {
		workbook,
		type JsonValue,
		type JsonObject,
		type ColumnTypeSpec,
		type JsonPrimitive
	} from '$lib/stores/workbook.svelte';
	import { ChevronRight, ChevronDown, Plus, X } from 'lucide-svelte';
	import { evalColumnFormula, evalFormula } from '$lib/utils/formula-engine';
	import { detectFk, type FkRef } from '$lib/utils/fk-detector';
	import FkPopover from './FkPopover.svelte';
	import ArrayEditor from './ArrayEditor.svelte';
	import ValuePickerEditor from './ValuePickerEditor.svelte';
	import NewColumnPopover from './NewColumnPopover.svelte';

	interface Props {
		tabId: string;
		data?: JsonValue;
		path?: string[];
		depth?: number;
	}

	let { tabId, data = undefined, path = [], depth = 0 }: Props = $props();

	const tab = $derived(workbook.tabs.find((t) => t.id === tabId));
	const currentData = $derived(data !== undefined ? data : tab?.data);
	const isArr = $derived(Array.isArray(currentData));

	// True when root tab data is an array (grid-capable)
	const rootIsGrid = $derived(Array.isArray(tab?.data));
	// Row index when rendering a specific row's properties (path=['0'])
	const rowIndex = $derived(rootIsGrid && path.length === 1 ? parseInt(path[0]) : -1);
	const isRowLevel = $derived(rowIndex >= 0);

	let expanded = $state<Record<string, boolean>>({});
	let editingKey = $state<string | null>(null);
	let editValue = $state('');
	let addingHere = $state(false);
	let newKey = $state('');
	let newValue = $state('');
	let keyInputEl = $state<HTMLInputElement | undefined>(undefined);
	let valInputEl = $state<HTMLInputElement | undefined>(undefined);
	let openFkCell = $state<{ col: string; rowIdx: number; anchor: DOMRect; fkRef: FkRef } | null>(
		null
	);
	let newColAnchor = $state<DOMRect | null>(null);

	// Auto-expand first level on mount
	let hasAutoExpanded = false;
	$effect(() => {
		if (hasAutoExpanded || depth !== 0 || !currentData || typeof currentData !== 'object') return;
		hasAutoExpanded = true;
		for (const key of Object.keys(currentData as JsonObject)) {
			expanded[key] = true;
		}
	});

	// Auto-expand + highlight row when navigated to via FK
	$effect(() => {
		const hr = workbook.highlightedRow;
		if (!hr || hr.tabId !== tabId || depth !== 0) return;
		expanded[String(hr.rowIdx)] = true;
		const timer = setTimeout(() => {
			workbook.highlightedRow = null;
		}, 2000);
		return () => clearTimeout(timer);
	});

	const entries = $derived.by((): [string, JsonValue][] => {
		if (!currentData || typeof currentData !== 'object') return [];
		if (Array.isArray(currentData)) {
			return (currentData as JsonValue[]).map((v, i) => [String(i), v]);
		}
		return Object.entries(currentData as JsonObject);
	});

	// ── Grid-level helpers ────────────────────────────────────────────────────

	function getTypeSpec(col: string): ColumnTypeSpec | undefined {
		return isRowLevel ? tab?.columnTypes[col] : undefined;
	}

	function isFormulaCol(col: string): boolean {
		return !!tab?.columnFormulas[col];
	}

	function isFormulaCell(col: string): boolean {
		if (!tab || !isRowLevel) return false;
		return isFormulaCol(col) || !!tab.formulas[`${rowIndex}:${col}`];
	}

	function getCellValue(col: string): JsonValue {
		if (!tab || !isRowLevel) return (currentData as JsonObject)?.[col];
		if (tab.columnFormulas[col]) {
			return evalColumnFormula(
				tab.columnFormulas[col],
				currentData as JsonObject,
				tab.columnFormulas
			);
		}
		const key = `${rowIndex}:${col}`;
		if (tab.formulas[key]) {
			return evalFormula(tab.formulas[key], {
				tabs: workbook.tabs,
				activeTab: tab,
				rowData: currentData as JsonObject
			});
		}
		return (currentData as JsonObject)?.[col];
	}

	function getRefFkRef(val: JsonValue, refTarget: { tabName: string; col: string }): FkRef | null {
		if (val === null || val === undefined || val === '') return null;
		const refTab = workbook.tabs.find((t) => t.name === refTarget.tabName);
		if (!refTab || !Array.isArray(refTab.data)) return null;
		const strVal = String(val);
		for (let i = 0; i < refTab.data.length; i++) {
			const row = refTab.data[i];
			if (
				row &&
				typeof row === 'object' &&
				!Array.isArray(row) &&
				String((row as JsonObject)[refTarget.col]) === strVal
			) {
				return { tabId: refTab.id, tabName: refTab.name, rowIdx: i, row: row as JsonObject };
			}
		}
		return null;
	}

	function getFkRef(col: string, val: JsonValue): FkRef | null {
		if (!isRowLevel || isFormulaCell(col)) return null;
		const typeSpec = getTypeSpec(col);
		if (typeSpec?.kind === 'ref' && typeSpec.refTarget) return getRefFkRef(val, typeSpec.refTarget);
		if (typeSpec) return null;
		if (val === null || Array.isArray(val) || typeof val === 'object') return null;
		return detectFk(val as JsonPrimitive, workbook.tabs, tabId);
	}

	function isValueValid(val: JsonValue, spec: ColumnTypeSpec): boolean {
		const empty = val === null || val === undefined || val === '';
		if (empty) return spec.kind === 'null' || spec.kind === 'string';
		switch (spec.kind) {
			case 'string':
				if (Array.isArray(val) || typeof val === 'object') return false;
				break;
			case 'number':
				if (typeof val !== 'number' && (typeof val !== 'string' || isNaN(Number(val))))
					return false;
				break;
			case 'boolean':
				if (typeof val !== 'boolean') return false;
				break;
			case 'null':
				return false;
			case 'array':
				if (!Array.isArray(val)) return false;
				break;
			case 'ref': {
				if (!spec.refTarget) break;
				const refTab = workbook.tabs.find((t) => t.name === spec.refTarget!.tabName);
				if (!refTab || !Array.isArray(refTab.data)) return false;
				return refTab.data.some(
					(r) =>
						r &&
						typeof r === 'object' &&
						!Array.isArray(r) &&
						String((r as JsonObject)[spec.refTarget!.col]) === String(val)
				);
			}
		}
		const c = spec.constraints;
		if (c?.allowedValues?.length && !Array.isArray(val) && !c.allowedValues.includes(String(val)))
			return false;
		if (c?.range) {
			const n = typeof val === 'number' ? val : Number(val);
			if (!isNaN(n)) {
				if (c.range.min !== undefined && n < c.range.min) return false;
				if (c.range.max !== undefined && n > c.range.max) return false;
			}
		}
		return true;
	}

	function usePicker(spec: ColumnTypeSpec | undefined): boolean {
		return !!(spec?.kind === 'ref' && spec.refTarget) || !!(spec?.constraints?.allowedValues?.length);
	}

	function getPickerOptions(spec: ColumnTypeSpec): string[] {
		if (spec.kind === 'ref' && spec.refTarget) {
			const t = workbook.tabs.find((t) => t.name === spec.refTarget!.tabName);
			if (!t || !Array.isArray(t.data)) return [];
			const seen = new Set<string>();
			for (const row of t.data as JsonObject[]) {
				if (row && typeof row === 'object') {
					const v = row[spec.refTarget!.col];
					if (v != null) seen.add(String(v));
				}
			}
			return Array.from(seen);
		}
		return spec.constraints?.allowedValues ?? [];
	}

	// ── Editing ───────────────────────────────────────────────────────────────

	function startEdit(key: string) {
		openFkCell = null;
		editingKey = key;
		if (isRowLevel && tab) {
			const cellKey = `${rowIndex}:${key}`;
			if (tab.formulas[cellKey]) editValue = tab.formulas[cellKey];
			else if (tab.columnFormulas[key]) editValue = tab.columnFormulas[key];
			else {
				const val = (currentData as JsonObject)?.[key];
				editValue =
					val === null || val === undefined ? '' : Array.isArray(val) ? val.join(', ') : String(val);
			}
			workbook.selectedCell = { tabId, row: rowIndex, col: key };
		} else {
			const val = (currentData as JsonObject)?.[key];
			editValue = val === null || val === undefined ? '' : String(val);
		}
	}

	function commitEditGrid(key: string) {
		if (!tab) return;
		const typeSpec = getTypeSpec(key);
		const c = typeSpec?.constraints;
		const val = editValue;

		if (c?.allowedValues?.length && !c.allowedValues.includes(val)) {
			editingKey = null;
			return;
		}
		if (c?.range) {
			const n = Number(val);
			if (
				!isNaN(n) &&
				val !== '' &&
				((c.range.min !== undefined && n < c.range.min) ||
					(c.range.max !== undefined && n > c.range.max))
			) {
				editingKey = null;
				return;
			}
		}
		const cellKey = `${rowIndex}:${key}`;
		if (val.startsWith('=')) {
			if (/\{[^}]+\}/.test(val)) workbook.setColumnFormula(tabId, key, val);
			else workbook.setFormula(tabId, cellKey, val);
			editingKey = null;
			return;
		}
		if (typeSpec?.kind === 'number' && val !== '' && isNaN(Number(val))) {
			editingKey = null;
			return;
		}
		if (
			typeSpec?.kind === 'boolean' &&
			!['true', 'false', '1', '0', ''].includes(val.toLowerCase())
		) {
			editingKey = null;
			return;
		}
		if (typeSpec?.kind === 'ref' && typeSpec.refTarget && val !== '') {
			const { tabName, col: refCol } = typeSpec.refTarget;
			const refTab = workbook.tabs.find((t) => t.name === tabName);
			const exists =
				refTab &&
				Array.isArray(refTab.data) &&
				refTab.data.some(
					(r) =>
						r &&
						typeof r === 'object' &&
						!Array.isArray(r) &&
						String((r as JsonObject)[refCol]) === val
				);
			if (!exists) {
				editingKey = null;
				return;
			}
		}
		if (tab.formulas[cellKey]) workbook.setFormula(tabId, cellKey, '');
		const num = Number(val);
		const parsed: JsonValue = val === '' ? '' : !isNaN(num) && val !== '' ? num : val;
		workbook.setCell(tabId, rowIndex, key, parsed);
		editingKey = null;
	}

	function commitEditTree(key: string) {
		workbook.setTreeValue(tabId, [...path, key], parseValue(editValue));
		editingKey = null;
	}

	function parseValue(v: string): JsonValue {
		if (v === 'null') return null;
		if (v === 'true') return true;
		if (v === 'false') return false;
		if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1);
		const n = Number(v);
		if (!isNaN(n) && v !== '') return n;
		return v;
	}

	function handleValueClick(e: MouseEvent, key: string, rawVal: JsonValue) {
		if (!isRowLevel) {
			startEdit(key);
			return;
		}
		workbook.selectedCell = { tabId, row: rowIndex, col: key };
		const typeSpec = getTypeSpec(key);

		if (typeSpec?.constraints?.locked) {
			if (typeSpec.kind === 'ref' && typeSpec.refTarget) {
				const fkRef = getFkRef(key, rawVal);
				if (fkRef) {
					openFkCell = {
						col: key,
						rowIdx: rowIndex,
						anchor: (e.currentTarget as HTMLElement).getBoundingClientRect(),
						fkRef
					};
				}
			}
			return;
		}
		if (typeSpec?.kind === 'formula' || isFormulaCol(key)) return;
		if (typeSpec?.kind === 'boolean' && !isFormulaCell(key)) {
			workbook.setCell(tabId, rowIndex, key, !rawVal);
			return;
		}
		if (usePicker(typeSpec)) {
			startEdit(key);
			return;
		}
		const fkRef = getFkRef(key, rawVal);
		if (fkRef) {
			openFkCell = {
				col: key,
				rowIdx: rowIndex,
				anchor: (e.currentTarget as HTMLElement).getBoundingClientRect(),
				fkRef
			};
			return;
		}
		startEdit(key);
	}

	function deleteNode(key: string) {
		workbook.deleteTreeNode(tabId, [...path, key]);
	}

	function toggle(key: string) {
		expanded[key] = !expanded[key];
	}

	function startAdd() {
		addingHere = true;
		newKey = '';
		newValue = '';
		setTimeout(() => {
			if (isArr) valInputEl?.focus();
			else keyInputEl?.focus();
		}, 0);
	}

	function commitAdd() {
		const targetKey = isArr ? String((currentData as JsonValue[]).length) : newKey.trim();
		if (!isArr && !targetKey) {
			addingHere = false;
			return;
		}
		workbook.setTreeValue(tabId, [...path, targetKey], parseValue(newValue));
		addingHere = false;
		newKey = '';
		newValue = '';
	}

	// ── Display helpers ───────────────────────────────────────────────────────

	function isPrimitive(val: JsonValue): boolean {
		return val === null || typeof val !== 'object';
	}

	function valueColor(val: JsonValue): string {
		if (val === null) return 'text-gray-400 italic';
		if (typeof val === 'boolean') return 'text-purple-600';
		if (typeof val === 'number') return 'text-blue-600';
		return 'text-green-700';
	}

	function displayValue(val: JsonValue): string {
		if (val === null) return 'null';
		if (typeof val === 'string') return `"${val}"`;
		return String(val);
	}

	function typeHint(val: JsonValue): string {
		if (Array.isArray(val)) return `[${val.length}]`;
		if (val && typeof val === 'object') return `{${Object.keys(val as object).length}}`;
		return '';
	}

	// Preview text shown on collapsed array-item rows
	function rowPreview(val: JsonValue): string {
		if (typeof val !== 'object' || val === null || Array.isArray(val)) return '';
		const obj = val as JsonObject;
		const preview = obj['name'] ?? obj['title'] ?? obj['label'] ?? null;
		return preview != null ? String(preview) : '';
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

<div class={depth === 0 ? 'h-full overflow-auto p-4 font-mono text-sm' : 'font-mono text-sm'}>
	{#if depth === 0 && !currentData}
		<span class="text-sm text-gray-400">No data</span>
	{:else}
		{#each entries as [key, value] (key)}
			{@const typeSpec = getTypeSpec(key)}
			{@const rawVal = isRowLevel ? (currentData as JsonObject)?.[key] : value}
			{@const displayVal = isRowLevel ? getCellValue(key) : value}
			{@const formula = isRowLevel && isFormulaCell(key)}
			{@const locked = !!(typeSpec?.constraints?.locked)}
			{@const phantom = !!(typeSpec?.constraints?.phantom)}
			{@const invalid =
				isRowLevel && typeSpec && typeSpec.kind !== 'formula'
					? !isValueValid(rawVal, typeSpec)
					: false}
			{@const isHighlightedRow =
				depth === 0 &&
				rootIsGrid &&
				workbook.highlightedRow?.tabId === tabId &&
				workbook.highlightedRow?.rowIdx === parseInt(key)}
			{@const preview = rowPreview(value)}

			<div class="group my-px">
				{#if isRowLevel && (Array.isArray(rawVal) || typeSpec?.kind === 'array')}
					<!-- ── Array-typed column (chips) ─────────────────────────────── -->
					<div class="flex items-start gap-1 rounded px-1 py-0.5 hover:bg-gray-50">
						<div class="flex shrink-0 items-center gap-1 pt-0.5 select-none">
							<span class="text-gray-500">{key}:</span>
							<span class="rounded bg-purple-100 px-1 py-0 font-mono text-xs leading-tight text-purple-700">[·]</span>
						</div>
						{#if editingKey === key}
							<ArrayEditor
								value={Array.isArray(rawVal) ? (rawVal as JsonValue[]).map(String) : []}
								validation={typeSpec?.validation}
								{tabId}
								oncommit={(v) => {
									workbook.setCell(tabId, rowIndex, key, v);
									editingKey = null;
								}}
								oncancel={() => (editingKey = null)}
							/>
						{:else}
							<button
								class="flex min-w-0 flex-1 flex-wrap gap-0.5 rounded px-1 py-0.5 text-left hover:bg-gray-100"
								onclick={() => startEdit(key)}
							>
								{#if Array.isArray(rawVal) && rawVal.length > 0}
									{#each rawVal as chip (chip)}
										<span class="rounded-full bg-purple-100 px-2 py-0 text-xs text-purple-700">{String(chip)}</span>
									{/each}
								{:else}
									<span class="text-xs italic text-gray-400">empty</span>
								{/if}
							</button>
						{/if}
						<button
							class="invisible ml-auto shrink-0 rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-400 group-hover:visible"
							onclick={() => deleteNode(key)}
							title="Delete"
						><X size={12} /></button>
					</div>
				{:else if isPrimitive(value)}
					<!-- ── Primitive value ─────────────────────────────────────────── -->
					{@const fkRef = !formula && editingKey !== key ? getFkRef(key, rawVal) : null}
					<div
						class="flex items-center gap-1 rounded px-1 py-0.5 {invalid
							? 'bg-red-50'
							: 'hover:bg-gray-50'}"
					>
						<!-- Key label with badges -->
						<span class="flex shrink-0 items-center gap-1 select-none {phantom ? 'opacity-60' : ''}">
							<span class="text-gray-500">{key}:</span>
							{#if typeSpec}
								<span class="rounded px-1 py-0 font-mono text-xs leading-tight {kindBadgeStyle[typeSpec.kind] ?? 'bg-gray-100 text-gray-500'}">{kindBadgeLabel[typeSpec.kind] ?? typeSpec.kind}</span>
							{/if}
							{#if formula}<span class="text-xs text-teal-500">fx</span>{/if}
							{#if phantom}<span class="text-xs text-teal-400" title="Derived">↑</span>{/if}
							{#if locked && typeSpec?.kind !== 'ref'}<span class="text-xs">🔒</span>{/if}
						</span>

						<!-- Value -->
						{#if editingKey === key}
							{#if typeSpec && usePicker(typeSpec)}
								<ValuePickerEditor
									value={String(rawVal ?? '')}
									options={getPickerOptions(typeSpec)}
									oncommit={(v) => {
										workbook.setCell(tabId, rowIndex, key, v);
										editingKey = null;
									}}
									oncancel={() => (editingKey = null)}
								/>
							{:else}
								<!-- svelte-ignore a11y_autofocus -->
								<input
									class="min-w-0 flex-1 rounded border border-blue-400 bg-white px-1 py-0 font-mono text-sm outline-none"
									value={editValue}
									autofocus
									oninput={(e) => (editValue = (e.target as HTMLInputElement).value)}
									onkeydown={(e) => {
										if (e.key === 'Enter') isRowLevel ? commitEditGrid(key) : commitEditTree(key);
										if (e.key === 'Escape') editingKey = null;
									}}
									onblur={() => (isRowLevel ? commitEditGrid(key) : commitEditTree(key))}
								/>
							{/if}
						{:else if typeSpec?.kind === 'boolean'}
							<button
								aria-label="Toggle {key}"
								class="flex-1 text-left {locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}"
								onclick={() => !locked && workbook.setCell(tabId, rowIndex, key, !rawVal)}
							>
								<input type="checkbox" checked={!!rawVal} class="pointer-events-none" readonly />
							</button>
						{:else}
							<button
								class="min-w-0 flex-1 truncate rounded px-1 text-left font-mono {locked
									? 'cursor-not-allowed opacity-60'
									: formula
										? 'text-blue-600 hover:bg-gray-100'
										: fkRef
											? 'text-teal-700 underline decoration-teal-400 underline-offset-2 hover:bg-gray-100'
											: invalid
												? 'text-red-600 hover:bg-gray-100'
												: valueColor(displayVal) + ' hover:bg-gray-100'}"
								onclick={(e) => handleValueClick(e, key, rawVal)}
							>
								{displayValue(displayVal)}{#if fkRef && !invalid}<span class="ml-0.5 text-xs text-teal-400">↗</span>{/if}{#if invalid}<span class="ml-0.5 text-xs text-red-400">⚠</span>{/if}
							</button>
						{/if}

						{#if !locked && !phantom}
							<button
								class="invisible ml-auto shrink-0 rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-400 group-hover:visible"
								onclick={() => deleteNode(key)}
								title="Delete"
							><X size={12} /></button>
						{/if}
					</div>
				{:else}
					<!-- ── Collapsible object / array node ─────────────────────────── -->
					<div>
						<div
							class="flex items-center gap-1 rounded px-1 py-0.5 {isHighlightedRow
								? 'bg-yellow-100 ring-1 ring-inset ring-yellow-400'
								: 'hover:bg-gray-50'}"
						>
							<button
								class="flex min-w-0 flex-1 items-center gap-1 text-left"
								onclick={() => toggle(key)}
							>
								<span class="shrink-0 text-gray-400">
									{#if expanded[key]}<ChevronDown size={13} />{:else}<ChevronRight size={13} />{/if}
								</span>
								{#if rootIsGrid && depth === 0}
									{#if preview}
										<span class="font-medium text-gray-800">{preview}</span>
										<span class="text-xs text-gray-400">#{key}</span>
									{:else}
										<span class="text-gray-700">{key}</span>
									{/if}
								{:else}
									<span class="text-gray-700">{key}</span>
									{#if typeSpec}
										<span class="rounded px-1 py-0 font-mono text-xs leading-tight {kindBadgeStyle[typeSpec.kind] ?? ''}">{kindBadgeLabel[typeSpec.kind] ?? typeSpec.kind}</span>
									{/if}
									{#if preview}<span class="ml-0.5 text-gray-400">— {preview}</span>{/if}
								{/if}
								<span class="ml-0.5 text-xs text-gray-400">{typeHint(value)}</span>
							</button>
							<button
								class="invisible ml-auto shrink-0 rounded p-0.5 text-gray-300 hover:bg-red-50 hover:text-red-400 group-hover:visible"
								onclick={() => deleteNode(key)}
								title="Delete"
							><X size={12} /></button>
						</div>
						{#if expanded[key]}
							<div class="ml-4 border-l-2 border-gray-300 pl-2">
								<TreeView {tabId} data={value} path={[...path, key]} depth={depth + 1} />
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/each}

		<!-- ── Bottom controls ─────────────────────────────────────────────── -->
		{#if depth === 0 && rootIsGrid}
			<!-- Grid array: Add row + Add column -->
			<div class="mt-2 flex gap-2">
				<button
					class="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-600"
					onclick={() => workbook.addRow(tabId)}
				>
					<Plus size={11} />
					Add row
				</button>
				<button
					class="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-600"
					onclick={(e) => {
						newColAnchor = (e.currentTarget as HTMLElement).getBoundingClientRect();
					}}
				>
					<Plus size={11} />
					Add column
				</button>
			</div>
		{:else if currentData !== null && typeof currentData === 'object' && !isRowLevel}
			<!-- Generic object/array: inline add form -->
			<div class="mt-1">
				{#if addingHere}
					<div class="flex items-center gap-1 rounded border border-dashed border-gray-300 px-2 py-1">
						{#if !isArr}
							<input
								bind:this={keyInputEl}
								class="w-20 shrink-0 rounded border border-gray-300 px-1 py-0 text-xs outline-none focus:border-blue-400"
								placeholder="key"
								bind:value={newKey}
								onkeydown={(e) => {
									if (e.key === 'Enter') valInputEl?.focus();
									if (e.key === 'Escape') addingHere = false;
								}}
							/>
							<span class="text-gray-400">:</span>
						{/if}
						<input
							bind:this={valInputEl}
							class="min-w-0 flex-1 rounded border border-gray-300 px-1 py-0 text-xs outline-none focus:border-blue-400"
							placeholder="value"
							bind:value={newValue}
							onkeydown={(e) => {
								if (e.key === 'Enter') commitAdd();
								if (e.key === 'Escape') addingHere = false;
							}}
						/>
						<button
							class="shrink-0 rounded px-1 py-0 text-xs text-blue-600 hover:bg-blue-50"
							onclick={commitAdd}
						>Add</button>
						<button
							class="shrink-0 rounded px-1 py-0 text-xs text-gray-400 hover:bg-gray-100"
							onclick={() => (addingHere = false)}
						>✕</button>
					</div>
				{:else}
					<button
						class="flex items-center gap-1 rounded px-1 py-0.5 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-600"
						onclick={startAdd}
					>
						<Plus size={11} />
						{isArr ? 'Add item' : 'Add property'}
					</button>
				{/if}
			</div>
		{/if}
	{/if}
</div>

{#if openFkCell}
	<FkPopover
		fkRef={openFkCell.fkRef}
		anchor={openFkCell.anchor}
		sourceTabId={tabId}
		sourceRowIdx={openFkCell.rowIdx}
		sourceCol={openFkCell.col}
		onclose={() => (openFkCell = null)}
	/>
{/if}

{#if newColAnchor}
	<NewColumnPopover {tabId} anchor={newColAnchor} onclose={() => (newColAnchor = null)} />
{/if}
