<script lang="ts">
	import type { FkRef } from '$lib/utils/fk-detector';
	import { workbook, type JsonPrimitive } from '$lib/stores/workbook.svelte';
	import FkPicker from './FkPicker.svelte';

	interface Props {
		fkRef: FkRef;
		anchor: DOMRect;
		sourceTabId: string;
		sourceRowIdx: number;
		sourceCol: string;
		onclose: () => void;
	}

	let { fkRef, anchor, sourceTabId, sourceRowIdx, sourceCol, onclose }: Props = $props();

	let showPicker = $state(false);
	const targetTab = $derived(workbook.tabs.find((t) => t.id === fkRef.tabId));
	const top = $derived(anchor.bottom + 4);
	const left = $derived(anchor.left);

	function navigateTo() {
		workbook.activeTabId = fkRef.tabId;
		workbook.highlightedRow = { tabId: fkRef.tabId, rowIdx: fkRef.rowIdx };
		onclose();
	}

	function handlePick(value: JsonPrimitive) {
		workbook.setCell(sourceTabId, sourceRowIdx, sourceCol, value);
		onclose();
	}

	$effect(() => {
		function handleKey(e: KeyboardEvent) {
			if (e.key === 'Escape') onclose();
		}
		function handleClickOutside(e: MouseEvent) {
			const el = document.getElementById('fk-popover');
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
	id="fk-popover"
	class="fixed z-50 w-64 rounded-lg border border-gray-200 bg-white shadow-lg"
	style="top: {top}px; left: {left}px;"
>
	<div class="p-3">
		<div class="mb-2 text-xs font-semibold tracking-wide text-gray-400 uppercase">
			{fkRef.tabName}
		</div>
		<dl class="mb-3 space-y-1">
			{#each Object.entries(fkRef.row) as [key, val] (key)}
				<div class="flex gap-2 text-sm">
					<dt class="w-24 shrink-0 text-gray-500">{key}</dt>
					<dd class="truncate font-mono text-gray-800">{String(val)}</dd>
				</div>
			{/each}
		</dl>
		<div class="flex gap-2">
			<button
				class="flex-1 rounded bg-teal-600 px-2 py-1 text-xs text-white hover:bg-teal-700"
				onclick={navigateTo}
			>
				Go to {fkRef.tabName} →
			</button>
			<button
				class="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
				onclick={() => (showPicker = !showPicker)}
			>
				Change…
			</button>
		</div>
		{#if showPicker && targetTab}
			<div class="mt-2">
				<FkPicker {targetTab} onselect={handlePick} />
			</div>
		{/if}
	</div>
</div>
