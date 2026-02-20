<script lang="ts">
	import {
		workbook,
		type ColumnTypeKind,
		type ColumnTypeSpec,
		type ArrayValidation,
		type ColumnConstraints
	} from '$lib/stores/workbook.svelte';

	interface Props {
		tabId: string;
		anchor: DOMRect;
		onclose: () => void;
	}

	let { tabId, anchor, onclose }: Props = $props();

	let name = $state('');
	let kind = $state<ColumnTypeKind>('string');
	let nameInput = $state<HTMLInputElement | undefined>();

	// Array validation
	type ValidationMode = 'none' | 'enum' | 'ref';
	let validationMode = $state<ValidationMode>('none');
	let enumValues = $state('');
	let arrayRefTabName = $state('');
	let arrayRefCol = $state('');

	// Ref target
	let refTabName = $state('');
	let refCol = $state('');

	// Formula
	let formulaText = $state('');

	// Constraints
	let unique = $state(false);
	let locked = $state(false);
	let allowedValuesText = $state('');
	let rangeMin = $state('');
	let rangeMax = $state('');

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

	$effect(() => {
		nameInput?.focus();
	});

	$effect(() => {
		if (name.trim() === 'id') {
			unique = true;
			locked = true;
		}
	});

	$effect(() => {
		function handleKey(e: KeyboardEvent) {
			if (e.key === 'Escape') onclose();
		}
		function handleClickOutside(e: MouseEvent) {
			const el = document.getElementById('new-col-popover');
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

	function buildSpec(): ColumnTypeSpec {
		const spec: ColumnTypeSpec = { kind };
		if (kind === 'array' && validationMode !== 'none') {
			if (validationMode === 'enum') {
				const values = enumValues.split(',').map((v) => v.trim()).filter(Boolean);
				if (values.length > 0) spec.validation = { type: 'enum', values } satisfies ArrayValidation;
			} else if (validationMode === 'ref' && arrayRefTabName && arrayRefCol) {
				spec.validation = { type: 'ref', tabName: arrayRefTabName, col: arrayRefCol } satisfies ArrayValidation;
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

	function create() {
		const trimmed = name.trim();
		if (!trimmed) return;
		workbook.addColumn(tabId, trimmed);
		workbook.setColumnType(tabId, trimmed, buildSpec());
		if (kind === 'formula' && formulaText.trim()) {
			workbook.setColumnFormula(tabId, trimmed, formulaText.trim());
		}
		onclose();
	}
</script>

<div
	id="new-col-popover"
	class="fixed z-50 w-80 rounded-lg border border-gray-200 bg-white shadow-lg"
	style="top: {top}px; left: {left}px;"
>
	<div class="p-3 space-y-3">
		<div class="text-xs font-semibold tracking-wide text-gray-400 uppercase">New column</div>

		<div>
			<label class="mb-1 block text-xs font-medium text-gray-500">Column name</label>
			<input
				bind:this={nameInput}
				bind:value={name}
				class="w-full rounded border border-gray-300 px-2 py-1 text-sm outline-none focus:border-blue-400"
				placeholder="column name"
				onkeydown={(e) => { if (e.key === 'Enter' && name.trim()) create(); }}
			/>
		</div>

		<div>
			<label class="mb-1 block text-xs font-medium text-gray-500">Type</label>
			<div class="flex flex-wrap gap-1">
				{#each kinds as k (k.value)}
					<button
						class="rounded px-2 py-1 text-xs font-mono font-semibold transition-colors {kind === k.value
							? 'bg-gray-700 text-white'
							: 'bg-gray-100 text-gray-600 hover:bg-gray-200'}"
						title={k.title}
						onclick={() => (kind = k.value)}
					>{k.label}</button>
				{/each}
			</div>
		</div>

		{#if kind === 'array'}
			<div class="space-y-2">
				<div class="text-xs font-medium text-gray-500">Validation</div>
				<div class="flex gap-2">
					{#each [['none', 'None'], ['enum', 'Inline list'], ['ref', 'From tab']] as [mode, label] (mode)}
						<label class="flex cursor-pointer items-center gap-1 text-xs">
							<input
								type="radio"
								name="nc-validation-mode"
								value={mode}
								checked={validationMode === mode}
								onchange={() => (validationMode = mode as ValidationMode)}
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
						placeholder="TypeScript, Rust, Go"
						bind:value={enumValues}
					></textarea>
				{:else if validationMode === 'ref'}
					<div class="flex gap-1">
						<select
							class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
							bind:value={arrayRefTabName}
							onchange={() => (arrayRefCol = '')}
						>
							<option value="">Tab…</option>
							{#each otherTabs as t (t.id)}
								<option value={t.name}>{t.name}</option>
							{/each}
						</select>
						<select
							class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
							bind:value={arrayRefCol}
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
			<div class="space-y-2">
				<div class="text-xs font-medium text-gray-500">Points to</div>
				<div class="flex gap-1">
					<select
						class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
						bind:value={refTabName}
						onchange={() => (refCol = '')}
					>
						<option value="">Tab…</option>
						{#each otherTabs as t (t.id)}
							<option value={t.name}>{t.name}</option>
						{/each}
					</select>
					<select
						class="flex-1 rounded border border-gray-300 px-1 py-1 text-xs outline-none focus:border-blue-400"
						bind:value={refCol}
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
			<div class="space-y-1">
				<div class="text-xs font-medium text-gray-500">Formula (applies to all rows)</div>
				<input
					class="w-full rounded border border-gray-300 px-2 py-1 font-mono text-xs text-blue-700 outline-none focus:border-blue-400"
					placeholder="={col} * 1.1"
					bind:value={formulaText}
				/>
				<p class="text-xs text-gray-400">Use <code class="font-mono">{'{col}'}</code> to reference other columns</p>
			</div>
		{/if}

		<div class="border-t border-gray-100 pt-2 space-y-2">
			<div class="text-xs font-medium text-gray-500">Constraints</div>
			<div class="flex gap-3">
				<label class="flex cursor-pointer items-center gap-1 text-xs">
					<input type="checkbox" bind:checked={unique} class="accent-gray-700" />
					Unique
				</label>
				<label class="flex cursor-pointer items-center gap-1 text-xs">
					<input type="checkbox" bind:checked={locked} class="accent-gray-700" />
					Locked
				</label>
			</div>
			{#if kind === 'string' || kind === 'number'}
				<div>
					<label class="mb-1 block text-xs text-gray-500">Allowed values (comma-separated)</label>
					<textarea
						class="w-full rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-blue-400"
						rows="2"
						placeholder="red, green, blue"
						bind:value={allowedValuesText}
					></textarea>
				</div>
			{/if}
			{#if kind === 'number'}
				<div class="flex items-center gap-2">
					<span class="text-xs text-gray-500">Range</span>
					<input
						class="w-16 rounded border border-gray-300 px-1 py-0.5 text-xs outline-none focus:border-blue-400"
						placeholder="Min"
						bind:value={rangeMin}
					/>
					<span class="text-xs text-gray-400">–</span>
					<input
						class="w-16 rounded border border-gray-300 px-1 py-0.5 text-xs outline-none focus:border-blue-400"
						placeholder="Max"
						bind:value={rangeMax}
					/>
				</div>
			{/if}
		</div>

		<div class="flex justify-between pt-1">
			<button
				class="rounded px-3 py-1 text-xs text-gray-500 hover:bg-gray-100"
				onclick={onclose}
			>Cancel</button>
			<button
				class="rounded bg-gray-700 px-3 py-1 text-xs text-white hover:bg-gray-800 disabled:opacity-40"
				disabled={!name.trim()}
				onclick={create}
			>Create column →</button>
		</div>
	</div>
</div>
