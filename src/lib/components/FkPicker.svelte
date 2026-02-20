<script lang="ts">
	import type { Tab, JsonPrimitive, JsonObject } from '$lib/stores/workbook.svelte';

	interface Props {
		targetTab: Tab;
		onselect: (value: JsonPrimitive) => void;
	}

	let { targetTab, onselect }: Props = $props();

	const rows = $derived(Array.isArray(targetTab.data) ? (targetTab.data as JsonObject[]) : []);

	function getLabel(row: JsonObject): string {
		const keys = Object.keys(row);
		const otherKey = keys.find((k) => k !== 'id');
		const id = String(row.id);
		return otherKey ? `${id} — ${String(row[otherKey])}` : id;
	}
</script>

<ul class="max-h-48 overflow-y-auto rounded border border-gray-200 bg-white shadow-sm">
	{#each rows as row, i (i)}
		<li>
			<button
				class="w-full px-3 py-1.5 text-left text-sm hover:bg-teal-50 hover:text-teal-700"
				onclick={() => onselect(row.id as JsonPrimitive)}
			>
				{getLabel(row)}
			</button>
		</li>
	{/each}
</ul>
