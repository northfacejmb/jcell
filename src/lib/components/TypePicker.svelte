<script lang="ts">
	import { workbook, type ColumnTypeSpec, type ColumnTypeKind, type ArrayValidation, type ColumnConstraints } from '$lib/stores/workbook.svelte';

	interface Props {
		col: string;
		tabId: string;
		anchor: DOMRect;
		currentSpec: ColumnTypeSpec | undefined;
		onclose: () => void;
	}

	let { col, tabId, anchor, currentSpec, onclose }: Props = $props();

	type ValidationMode = 'none' | 'enum' | 'ref';

	let kind = $state<ColumnTypeKind>(currentSpec?.kind ?? 'string');
	let validationMode = $state<ValidationMode>(
		currentSpec?.validation?.type === 'enum'
			? 'enum'
			: currentSpec?.validation?.type === 'ref'
				? 'ref'
				: 'none'
	);
	let enumValues = $state(
		currentSpec?.validation?.type === 'enum' ? currentSpec.validation.values.join(', ') : ''
	);
	let arrayRefTabName = $state(
		currentSpec?.validation?.type === 'ref' ? currentSpec.validation.tabName : ''
	);
	let arrayRefCol = $state(
		currentSpec?.validation?.type === 'ref' ? currentSpec.validation.col : ''
	);
	let refTabName = $state(currentSpec?.refTarget?.tabName ?? '');
	let refCol = $state(currentSpec?.refTarget?.col ?? '');
	let formulaText = $state(
		currentSpec?.kind === 'formula' ? (workbook.tabs.find(t => t.id === tabId)?.columnFormulas[col] ?? '') : ''
	);
	let unique = $state(currentSpec?.constraints?.unique ?? false);
	let locked = $state(currentSpec?.constraints?.locked ?? false);
	let allowedValuesText = $state(currentSpec?.constraints?.allowedValues?.join(', ') ?? '');
	let rangeMin = $state(currentSpec?.constraints?.range?.min?.toString() ?? '');
	let rangeMax = $state(currentSpec?.constraints?.range?.max?.toString() ?? '');

	const top = $derived(anchor.bottom + 4);
	const left = $derived(anchor.left);

	const otherTabs = $derived(workbook.tabs.filter((t) => t.id !== tabId));

	const arrayRefTabColumns = $derived.by(() => {
		const t = workbook.tabs.find((tab) => tab.name === arrayRefTabName);
		if (!t || !Array.isArray(t.data) || t.data.length === 0) return [];
		const first = t.data[0];
		if (!first || typeof first !== 'object' || Array.isArray(first)) return [];
		return Object.keys(first as Record<string, unknown>);
	});

	const refTabColumns = $derived.by(() => {
		const t = workbook.tabs.find((tab) => tab.name === refTabName);
		if (!t || !Array.isArray(t.data) || t.data.length === 0) return [];
		const first = t.data[0];
		if (!first || typeof first !== 'object' || Array.isArray(first)) return [];
		return Object.keys(first as Record<string, unknown>);
	});

	const kinds: { value: ColumnTypeKind; label: string; title: string }[] = [
		{ value: 'string', label: 'abc', title: 'String' },
		{ value: 'number', label: '#', title: 'Number' },
		{ value: 'boolean', label: 't/f', title: 'Boolean' },
		{ value: 'null', label: '∅', title: 'Null' },
		{ value: 'array', label: '[·]', title: 'Array' },
		{ value: 'ref', label: '→', title: 'Reference' },
		{ value: 'formula', label: 'fx', title: 'Formula' }
	];

	function buildSpec(): ColumnTypeSpec {
		const spec: ColumnTypeSpec = { kind };
		if (kind === 'array' && validationMode !== 'none') {
			if (validationMode === 'enum') {
				const values = enumValues.split(',').map((v) => v.trim()).filter(Boolean);
				if (values.length > 0) spec.validation = { type: 'enum', values };
			} else if (validationMode === 'ref' && arrayRefTabName && arrayRefCol) {
				spec.validation = { type: 'ref', tabName: arrayRefTabName, col: arrayRefCol };
			}
		}
		if (kind === 'ref' && refTabName && refCol) {
			spec.refTarget = { tabName: refTabName, col: refCol };
		}
		const constraints: ColumnConstraints = {};
		let hasConstraints = false;
		if (unique) { constraints.unique = true; hasConstraints = true; }
		if (locked) { constraints.locked = true; hasConstraints = true; }
		if ((kind === 'string' || kind === 'number') && allowedValuesText.trim()) {
			const vals = allowedValuesText.split(',').map((v) => v.trim()).filter(Boolean);
			if (vals.length > 0) { constraints.allowedValues = vals; hasConstraints = true; }
		}
		if (kind === 'number' && (rangeMin !== '' || rangeMax !== '')) {
			const range: { min?: number; max?: number } = {};
			if (rangeMin !== '' && !isNaN(Number(rangeMin))) range.min = Number(rangeMin);
			if (rangeMax !== '' && !isNaN(Number(rangeMax))) range.max = Number(rangeMax);
			constraints.range = range;
			hasConstraints = true;
		}
		if (hasConstraints) spec.constraints = constraints;
		return spec;
	}

	function applyKind(k: ColumnTypeKind) {
		kind = k;
		workbook.setColumnType(tabId, col, buildSpec());
	}

	function applyValidation() {
		workbook.setColumnType(tabId, col, buildSpec());
	}

	function applyFormula() {
		workbook.setColumnFormula(tabId, col, formulaText);
	}

	function clearType() {
		workbook.setColumnType(tabId, col, null);
		onclose();
	}

	$effect(() => {
		function handleKey(e: KeyboardEvent) {
			if (e.key === 'Escape') onclose();
		}
		function handleClickOutside(e: MouseEvent) {
			const el = document.getElementById('type-picker');
			if (el && !el.contains(e.target as Node)) onclose();
		}
		document.addEventListener('keydown', handleKey);
		const timer = setTimeout(() => {
			document.addEventListener('click', handleClickOutside);
		}, 0);
		return () => {
			document.removeEventListener('keydown', handleKey);
			clearTimeout(timer);
			document.removeEventListener('click', handleClickOutside);
		};
	});
</script>

<div
	id="type-picker"
	class="fixed z-50 w-72 rounded-lg border border-gray-200 bg-white shadow-lg"
	style="top: {top}px; left: {left}px;"
>
	<div class="p-3">
		<div class="mb-2 text-xs font-semibold tracking-wide text-gray-400 uppercase">Column type: {col}</div>
		<div class="mb-3 flex flex-wrap gap-1">
			{#each kinds as k (k.value)}
				<button
					class="rounded px-2 py-1 text-xs font-mono font-semibold transition-colors {kind === k.value
						? 'bg-gray-700 text-white'
						: 'bg-gray-100 text-gray-600 hover:bg-gray-200'}"
					title={k.title}
					onclick={() => applyKind(k.value)}
				>{k.label}</button>
			{/each}
		</div>

		{#if kind === 'array'}
			<div class="mb-3 space-y-2">
				<div class="text-xs font-medium text-gray-500">Validation</div>
				<div class="flex gap-2">
					{#each [['none', 'None'], ['enum', 'Inline list'], ['ref', 'From tab']] as [mode, label] (mode)}
						<label class="flex cursor-pointer items-center gap-1 text-xs">
							<input
								type="radio"
								name="validation-mode"
								value={mode}
								checked={validationMode === mode}
								onchange={() => { validationMode = mode as ValidationMode; applyValidation(); }}
								class="accent-gray-700"
							/>
							{label}
						</label>
					{/each}
				</div>
				{#if validationMode === 'enum'}
					<textarea
						class="w-full rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-blue-400"
						rows="2"
						placeholder="TypeScript, Rust, Go, CSS"
						value={enumValues}
						oninput={(e) => { enumValues = (e.target as HTMLTextAreaElement).value; applyValidation(); }}
					></textarea>
				{:else if validationMode === 'ref'}
					<div class="flex gap-1">
						<select
							class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
							value={arrayRefTabName}
							onchange={(e) => { arrayRefTabName = (e.target as HTMLSelectElement).value; arrayRefCol = ''; applyValidation(); }}
						>
							<option value="">Tab…</option>
							{#each otherTabs as t (t.id)}
								<option value={t.name}>{t.name}</option>
							{/each}
						</select>
						<select
							class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
							value={arrayRefCol}
							onchange={(e) => { arrayRefCol = (e.target as HTMLSelectElement).value; applyValidation(); }}
							disabled={!arrayRefTabName}
						>
							<option value="">Column…</option>
							{#each arrayRefTabColumns as c (c)}
								<option value={c}>{c}</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>
		{:else if kind === 'ref'}
			<div class="mb-3 space-y-2">
				<div class="text-xs font-medium text-gray-500">Points to</div>
				<div class="flex gap-1">
					<select
						class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
						value={refTabName}
						onchange={(e) => { refTabName = (e.target as HTMLSelectElement).value; refCol = ''; applyValidation(); }}
					>
						<option value="">Tab…</option>
						{#each otherTabs as t (t.id)}
							<option value={t.name}>{t.name}</option>
						{/each}
					</select>
					<select
						class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
						value={refCol}
						onchange={(e) => { refCol = (e.target as HTMLSelectElement).value; applyValidation(); }}
						disabled={!refTabName}
					>
						<option value="">Column…</option>
						{#each refTabColumns as c (c)}
							<option value={c}>{c}</option>
						{/each}
					</select>
				</div>
			</div>
		{:else if kind === 'formula'}
			<div class="mb-3 space-y-1">
				<div class="text-xs font-medium text-gray-500">Formula (applies to all rows)</div>
				<input
					class="w-full rounded border border-gray-300 px-2 py-1 font-mono text-xs text-blue-700 outline-none focus:border-blue-400"
					placeholder="={col} * 1.1"
					value={formulaText}
					oninput={(e) => { formulaText = (e.target as HTMLInputElement).value; applyFormula(); }}
					onkeydown={(e) => { if (e.key === 'Enter') onclose(); }}
				/>
				<p class="text-xs text-gray-400">Use <code class="font-mono">{'{col}'}</code> to reference other columns</p>
			</div>
		{/if}

		<div class="mt-3 border-t border-gray-100 pt-2 space-y-2">
			<div class="text-xs font-medium text-gray-500">Constraints</div>
			<div class="flex gap-3">
				<label class="flex cursor-pointer items-center gap-1 text-xs">
					<input
						type="checkbox"
						checked={unique}
						onchange={() => { unique = !unique; applyValidation(); }}
						class="accent-gray-700"
					/>
					Unique
				</label>
				<label class="flex cursor-pointer items-center gap-1 text-xs">
					<input
						type="checkbox"
						checked={locked}
						onchange={() => { locked = !locked; applyValidation(); }}
						class="accent-gray-700"
					/>
					Locked
				</label>
			</div>
			{#if kind === 'string' || kind === 'number'}
				<div>
					<label class="mb-1 block text-xs text-gray-500">Allowed values</label>
					<textarea
						class="w-full rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-blue-400"
						rows="2"
						placeholder="red, green, blue"
						value={allowedValuesText}
						oninput={(e) => { allowedValuesText = (e.target as HTMLTextAreaElement).value; applyValidation(); }}
					></textarea>
				</div>
			{/if}
			{#if kind === 'number'}
				<div class="flex items-center gap-2">
					<span class="text-xs text-gray-500">Range</span>
					<input
						class="w-16 rounded border border-gray-300 px-1 py-0.5 text-xs outline-none focus:border-blue-400"
						placeholder="Min"
						value={rangeMin}
						oninput={(e) => { rangeMin = (e.target as HTMLInputElement).value; applyValidation(); }}
					/>
					<span class="text-xs text-gray-400">–</span>
					<input
						class="w-16 rounded border border-gray-300 px-1 py-0.5 text-xs outline-none focus:border-blue-400"
						placeholder="Max"
						value={rangeMax}
						oninput={(e) => { rangeMax = (e.target as HTMLInputElement).value; applyValidation(); }}
					/>
				</div>
			{/if}
		</div>

		<button
			class="mt-2 w-full rounded border border-red-200 px-2 py-1 text-xs text-red-500 hover:bg-red-50"
			onclick={clearType}
		>Clear type</button>
	</div>
</div>
