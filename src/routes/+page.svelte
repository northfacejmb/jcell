<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';
	import Toolbar from '$lib/components/Toolbar.svelte';
	import TabBar from '$lib/components/TabBar.svelte';
	import FormulaBar from '$lib/components/FormulaBar.svelte';
	import GridView from '$lib/components/GridView.svelte';
	import TreeView from '$lib/components/TreeView.svelte';

	const activeTab = $derived(workbook.activeTab);
	const isArrayData = $derived(Array.isArray(activeTab?.data));
	const isTreeMode = $derived(workbook.viewMode === 'tree');
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.metaKey && !e.shiftKey && e.key === 'z') {
			e.preventDefault();
			workbook.undo();
		} else if (e.metaKey && e.shiftKey && e.key === 'z') {
			e.preventDefault();
			workbook.redo();
		}
	}}
/>

<div class="flex h-screen flex-col">
	<Toolbar />
	{#if !isTreeMode && isArrayData}
		<FormulaBar />
	{/if}
	<div class="min-h-0 flex-1 overflow-hidden">
		{#if isTreeMode}
			<!-- Unified tree view: all tabs stacked, no tab bar -->
			<div class="h-full overflow-auto p-4 font-mono text-sm">
				{#each workbook.tabs as tab (tab.id)}
					<div class="mb-6">
						<div class="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{tab.name}</div>
						<TreeView tabId={tab.id} />
					</div>
				{/each}
			</div>
		{:else if activeTab}
			{#if isArrayData && (activeTab.viewMode === 'grid' || activeTab.viewMode === undefined)}
				<GridView tabId={activeTab.id} />
			{:else}
				<TreeView tabId={activeTab.id} />
			{/if}
		{/if}
	</div>
	{#if !isTreeMode}
		<TabBar />
	{/if}
</div>
