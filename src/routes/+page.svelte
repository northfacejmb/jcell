<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';
	import Toolbar from '$lib/components/Toolbar.svelte';
	import TabBar from '$lib/components/TabBar.svelte';
	import FormulaBar from '$lib/components/FormulaBar.svelte';
	import GridView from '$lib/components/GridView.svelte';
	import TreeView from '$lib/components/TreeView.svelte';

	const activeTab = $derived(workbook.activeTab);
	const isGrid = $derived(Array.isArray(activeTab?.data));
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
	<FormulaBar />
	<div class="min-h-0 flex-1 overflow-hidden">
		{#if activeTab}
			{#if isGrid}
				<GridView tabId={activeTab.id} />
			{:else}
				<TreeView tabId={activeTab.id} />
			{/if}
		{/if}
	</div>
	<TabBar />
</div>
