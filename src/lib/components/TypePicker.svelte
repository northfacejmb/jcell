<script lang="ts">
	import { workbook, type ColumnTypeSpec, type ColumnTypeKind, type ArrayValidation } from '$lib/stores/workbook.svelte';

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
	let refTabName = $state(
		currentSpec?.validation?.type === 'ref' ? currentSpec.validation.tabName : ''
	);
	let refCol = $state(
		currentSpec?.validation?.type === 'ref' ? currentSpec.validation.col : ''
	);

	const top = $derived(anchor.bottom + 4);
	const left = $derived(anchor.left);

	const otherTabs = $derived(workbook.tabs.filter((t) => t.id !== tabId));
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
		{ value: 'array', label: '[·]', title: 'Array' }
	];

	function buildSpec(): ColumnTypeSpec {
		const spec: ColumnTypeSpec = { kind };
		if (kind === 'array' && validationMode !== 'none') {
			if (validationMode === 'enum') {
				const values = enumValues
					.split(',')
					.map((v) => v.trim())
					.filter(Boolean);
				if (values.length > 0) {
					spec.validation = { type: 'enum', values };
				}
			} else if (validationMode === 'ref' && refTabName && refCol) {
				spec.validation = { type: 'ref', tabName: refTabName, col: refCol };
			}
		}
		return spec;
	}

	function applyKind(k: ColumnTypeKind) {
		kind = k;
		workbook.setColumnType(tabId, col, buildSpec());
	}

	function applyValidation() {
		workbook.setColumnType(tabId, col, buildSpec());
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
		<div class="mb-3 flex gap-1">
			{#each kinds as k (k.value)}
				<button
					class="flex-1 rounded px-2 py-1 text-xs font-mono font-semibold transition-colors {kind === k.value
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
						<label class="flex items-center gap-1 text-xs cursor-pointer">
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
				{/if}
			</div>
		{/if}

		<button
			class="w-full rounded border border-red-200 px-2 py-1 text-xs text-red-500 hover:bg-red-50"
			onclick={clearType}
		>Clear type</button>
	</div>
</div>
