<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Plus, X } from 'lucide-svelte';

	const tabs = $derived(workbook.tabs);
	const activeId = $derived(workbook.activeTabId);
</script>

<div class="flex h-9 items-center gap-0 border-t border-gray-200 bg-gray-50 px-2">
	{#each tabs as tab (tab.id)}
		<div class="group relative flex items-center border-r border-gray-200">
			<button
				type="button"
				class="flex items-center gap-1 px-3 py-1.5 pr-6 text-sm transition-colors
					{tab.id === activeId
					? '-mt-px border-t-2 border-t-blue-500 bg-white font-medium text-gray-900'
					: 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'}"
				onclick={() => (workbook.activeTabId = tab.id)}
			>
				{tab.name}
			</button>
			{#if tabs.length > 1}
				<button
					type="button"
					class="absolute right-1 rounded p-0.5 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-gray-200"
					onclick={() => workbook.removeTab(tab.id)}
				>
					<X size={12} />
				</button>
			{/if}
		</div>
	{/each}
	<Button
		variant="ghost"
		size="icon"
		class="ml-1 h-7 w-7"
		onclick={() => workbook.addTab('New Tab', {})}
	>
		<Plus size={14} />
	</Button>
</div>
