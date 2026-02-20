<script lang="ts">
	import { workbook, type ArrayValidation } from '$lib/stores/workbook.svelte';

	interface Props {
		value: string[];
		validation: ArrayValidation | undefined;
		tabId: string;
		oncommit: (value: string[]) => void;
		oncancel: () => void;
	}

	let { value, validation, tabId, oncommit, oncancel }: Props = $props();

	let selected = $state(new Set<string>(value));
	let freeText = $state(value.join(', '));
	let inputEl = $state<HTMLInputElement | undefined>();

	$effect(() => {
		inputEl?.focus();
	});

	const allowedValues = $derived.by<string[]>(() => {
		if (!validation) return [];
		if (validation.type === 'enum') return validation.values;
		if (validation.type === 'ref') {
			const t = workbook.tabs.find((tab) => tab.name === validation.tabName);
			if (!t || !Array.isArray(t.data)) return [];
			const seen = new Set<string>();
			for (const row of t.data) {
				if (row && typeof row === 'object' && !Array.isArray(row)) {
					const v = (row as Record<string, unknown>)[validation.col];
					if (v !== null && v !== undefined) seen.add(String(v));
				}
			}
			return Array.from(seen);
		}
		return [];
	});

	function toggleChip(v: string) {
		const next = new Set(selected);
		if (next.has(v)) next.delete(v);
		else next.add(v);
		selected = next;
	}

	function commit() {
		if (validation) {
			oncommit(Array.from(selected));
		} else {
			const arr = freeText
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
			oncommit(arr);
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') { e.preventDefault(); commit(); }
		if (e.key === 'Escape') { e.preventDefault(); oncancel(); }
	}
</script>

<div
	role="group"
	class="flex flex-wrap items-center gap-1 bg-white px-1 py-0.5 outline outline-2 outline-offset-0 outline-blue-400"
	onkeydown={handleKeydown}
>
	{#if validation && allowedValues.length > 0}
		{#each allowedValues as v (v)}
			<button
				class="rounded-full px-2 py-0 text-xs transition-colors {selected.has(v)
					? 'bg-purple-600 text-white'
					: 'bg-gray-100 text-gray-600 hover:bg-gray-200'}"
				onclick={() => toggleChip(v)}
			>{v}</button>
		{/each}
		<button
			class="ml-1 rounded bg-purple-600 px-2 py-0.5 text-xs text-white hover:bg-purple-700"
			onclick={commit}
		>✓</button>
		<button
			class="rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-500 hover:bg-gray-50"
			onclick={oncancel}
		>✕</button>
	{:else}
		<input
			bind:this={inputEl}
			class="flex-1 min-w-0 bg-transparent text-sm outline-none text-gray-900"
			bind:value={freeText}
			onkeydown={handleKeydown}
			onblur={commit}
			placeholder="value1, value2, …"
		/>
	{/if}
</div>
