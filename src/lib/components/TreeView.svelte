<script lang="ts">
	import TreeView from './TreeView.svelte';
	import { workbook, type JsonValue, type JsonObject } from '$lib/stores/workbook.svelte';

	interface Props {
		tabId: string;
		data?: JsonValue;
		path?: string[];
		depth?: number;
	}

	let { tabId, data = undefined, path = [], depth = 0 }: Props = $props();

	const tab = $derived(workbook.tabs.find((t) => t.id === tabId));
	const currentData = $derived(data !== undefined ? data : tab?.data);

	let expanded = $state<Record<string, boolean>>({});
	let editing = $state<string | null>(null);
	let editValue = $state('');

	function toggle(key: string) {
		expanded[key] = !expanded[key];
	}

	function startEdit(key: string, value: JsonValue) {
		editing = key;
		editValue = value === null || value === undefined ? '' : String(value);
	}

	function commitEdit(key: string) {
		const newPath = [...path, key];
		const num = Number(editValue);
		let parsed: JsonValue;
		if (editValue === 'true') parsed = true;
		else if (editValue === 'false') parsed = false;
		else if (editValue === 'null') parsed = null;
		else if (!isNaN(num) && editValue !== '') parsed = num;
		else parsed = editValue;
		workbook.setTreeValue(tabId, newPath, parsed);
		editing = null;
	}

	function cancelEdit() {
		editing = null;
	}

	function isPrimitive(val: JsonValue): boolean {
		return val === null || val === undefined || typeof val !== 'object';
	}

	const entries = $derived(() => {
		if (!currentData || typeof currentData !== 'object') return [];
		return Object.entries(currentData as JsonObject);
	});
</script>

<div class={depth === 0 ? 'p-4' : ''}>
	{#each entries() as [key, value] (key)}
		<div class="my-0.5" style="padding-left: {depth * 16}px">
			{#if isPrimitive(value)}
				<div class="flex items-center gap-2 rounded px-2 py-0.5 hover:bg-gray-50">
					<span class="min-w-24 text-sm font-medium text-gray-600">{key}</span>
					<span class="text-gray-400">:</span>
					{#if editing === key}
						<!-- svelte-ignore a11y_autofocus -->
						<input
							value={editValue}
							autofocus
							oninput={(e) => (editValue = (e.target as HTMLInputElement).value)}
							onkeydown={(e) => {
								if (e.key === 'Enter') commitEdit(key);
								if (e.key === 'Escape') cancelEdit();
							}}
							onblur={() => commitEdit(key)}
							class="flex-1 rounded border border-blue-400 bg-white px-1 py-0.5 text-sm outline-none"
						/>
					{:else}
						<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
						<span
							class="flex-1 cursor-pointer rounded px-1 py-0.5 text-sm {typeof value === 'boolean'
								? 'text-purple-600'
								: typeof value === 'number'
									? 'text-blue-600'
									: value === null
										? 'text-gray-400 italic'
										: 'text-green-700'} hover:bg-gray-100"
							onclick={() => startEdit(key, value)}
						>
							{value === null ? 'null' : String(value)}
						</span>
					{/if}
				</div>
			{:else}
				<div>
					<button
						class="flex items-center gap-1 rounded px-2 py-0.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
						onclick={() => toggle(key)}
					>
						<span class="text-xs text-gray-400">{expanded[key] ? '▼' : '▶'}</span>
						<span>{key}</span>
						<span class="ml-1 text-xs text-gray-400">
							{Array.isArray(value) ? `[${value.length}]` : '{...}'}
						</span>
					</button>
					{#if expanded[key]}
						<TreeView {tabId} data={value} path={[...path, key]} depth={depth + 1} />
					{/if}
				</div>
			{/if}
		</div>
	{/each}
</div>
