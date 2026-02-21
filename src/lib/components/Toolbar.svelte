<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';
	import { normalizeJsonToTabs } from '$lib/utils/json-normalizer';
	import { materializeTab } from '$lib/utils/formula-engine';
	import { Button } from '$lib/components/ui/button';
	import { Separator } from '$lib/components/ui/separator';
	import { Undo2, Redo2, Upload, Download, FileDown, Table, ListTree } from 'lucide-svelte';

	const activeTab = $derived(workbook.activeTab);
	const isArrayData = $derived(Array.isArray(activeTab?.data));
	const viewMode = $derived(workbook.viewMode);

	let fileInput: HTMLInputElement;
	let importError = $state('');

	function handleImport(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;
		importError = '';
		const reader = new FileReader();
		reader.onload = (ev) => {
			try {
				const data = JSON.parse(ev.target?.result as string);
				const name = file.name.replace(/\.json$/, '');
				const tabs = normalizeJsonToTabs(name, data);
				workbook.loadWorkbook(tabs);
			} catch {
				importError = 'Invalid JSON file';
			}
		};
		reader.readAsText(file);
		// Reset so same file can be re-imported
		(e.target as HTMLInputElement).value = '';
	}

	function exportTab() {
		const tab = workbook.activeTab;
		if (!tab) return;
		const data = Array.isArray(tab.data) ? materializeTab(tab, workbook.tabs) : tab.data;
		download(`${tab.name}.json`, JSON.stringify(data, null, 2));
	}

	function exportWorkbook() {
		const obj: Record<string, unknown> = {};
		for (const tab of workbook.tabs) {
			obj[tab.name] = Array.isArray(tab.data)
				? materializeTab(tab, workbook.tabs)
				: tab.data;
		}
		download('workbook.json', JSON.stringify(obj, null, 2));
	}

	function download(filename: string, content: string) {
		const blob = new Blob([content], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<div class="flex h-10 items-center gap-1 border-b border-gray-200 bg-white px-2">
	<span class="mr-2 text-sm font-semibold text-gray-700">jcell</span>
	<Separator orientation="vertical" class="h-5" />

	<Button
		variant="ghost"
		size="sm"
		disabled={!workbook.canUndo}
		onclick={() => workbook.undo()}
		class="gap-1"
	>
		<Undo2 size={14} />
		Undo
	</Button>
	<Button
		variant="ghost"
		size="sm"
		disabled={!workbook.canRedo}
		onclick={() => workbook.redo()}
		class="gap-1"
	>
		<Redo2 size={14} />
		Redo
	</Button>

	<Separator orientation="vertical" class="h-5" />

	<Button variant="ghost" size="sm" onclick={() => fileInput.click()} class="gap-1">
		<Upload size={14} />
		Import
	</Button>
	<input bind:this={fileInput} type="file" accept=".json" class="hidden" onchange={handleImport} />

	<Button variant="ghost" size="sm" onclick={exportTab} class="gap-1">
		<Download size={14} />
		Export Tab
	</Button>
	<Button variant="ghost" size="sm" onclick={exportWorkbook} class="gap-1">
		<FileDown size={14} />
		Export All
	</Button>

	<Separator orientation="vertical" class="h-5" />
	<div class="flex overflow-hidden rounded border border-gray-200">
		<button
			class="rounded-none border-r border-gray-200 px-2 py-1 hover:bg-gray-50 {viewMode === 'grid' ? 'bg-gray-100 text-gray-900' : 'text-gray-400'}"
			onclick={() => (workbook.viewMode = 'grid')}
			title="Grid view"
		>
			<Table size={14} />
		</button>
		<button
			class="rounded-none px-2 py-1 hover:bg-gray-50 {viewMode === 'tree' ? 'bg-gray-100 text-gray-900' : 'text-gray-400'}"
			onclick={() => (workbook.viewMode = 'tree')}
			title="Tree view"
		>
			<ListTree size={14} />
		</button>
	</div>

	{#if importError}
		<span class="ml-2 text-xs text-red-500">{importError}</span>
	{/if}
</div>
