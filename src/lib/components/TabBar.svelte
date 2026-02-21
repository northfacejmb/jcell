<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Plus, X } from 'lucide-svelte';

	const tabs = $derived(workbook.tabs);
	const activeId = $derived(workbook.activeTabId);

	function getParentName(name: string): string | null {
		const dot = name.indexOf('.');
		if (dot === -1) return null;
		const parentName = name.slice(0, dot);
		return tabs.some((t) => t.name === parentName) ? parentName : null;
	}

	const groups = $derived.by(() => {
		const childIds = new Set(tabs.filter((t) => getParentName(t.name)).map((t) => t.id));
		return tabs
			.filter((t) => !childIds.has(t.id))
			.map((parent) => ({
				tab: parent,
				children: tabs.filter((t) => getParentName(t.name) === parent.name)
			}));
	});
</script>

<div class="flex h-9 items-center gap-0 border-t border-gray-200 bg-gray-50 px-2">
	{#each groups as group (group.tab.id)}
		<div
			class="flex items-end {group.children.length
				? 'rounded-t border border-b-0 border-gray-200 bg-gray-50'
				: ''}"
		>
			<!-- Parent tab -->
			<div class="group relative flex items-center border-r border-gray-200">
				<button
					type="button"
					class="flex items-center gap-1 px-3 py-1.5 pr-6 text-sm transition-colors
						{group.tab.id === activeId
						? '-mt-px border-t-2 border-t-blue-500 bg-white font-medium text-gray-900'
						: 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'}"
					onclick={() => (workbook.activeTabId = group.tab.id)}
				>
					{group.tab.name}
				</button>
				{#if tabs.length > 1}
					<button
						type="button"
						class="absolute right-1 rounded p-0.5 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-gray-200"
						onclick={() => workbook.removeTab(group.tab.id)}
					>
						<X size={12} />
					</button>
				{/if}
			</div>
			<!-- Child tabs -->
			{#each group.children as child (child.id)}
				<div class="group relative flex items-center border-r border-gray-200">
					<button
						type="button"
						class="flex items-center gap-1 px-3 py-1.5 pr-6 text-xs transition-colors
							{child.id === activeId
							? '-mt-px border-t-2 border-t-blue-400 bg-white font-medium text-gray-700'
							: 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'}"
						onclick={() => (workbook.activeTabId = child.id)}
					>
						{child.name.slice(child.name.indexOf('.') + 1)}
					</button>
					{#if tabs.length > 1}
						<button
							type="button"
							class="absolute right-1 rounded p-0.5 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-gray-200"
							onclick={() => workbook.removeTab(child.id)}
						>
							<X size={12} />
						</button>
					{/if}
				</div>
			{/each}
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
