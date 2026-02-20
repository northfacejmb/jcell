<script lang="ts">
	interface Props {
		value: string;
		options: string[];
		oncommit: (v: string) => void;
		oncancel: () => void;
	}

	let { value, options, oncommit, oncancel }: Props = $props();

	let search = $state('');
	let el = $state<HTMLInputElement | undefined>();

	$effect(() => {
		el?.focus();
	});

	const filtered = $derived(
		search === ''
			? options
			: options.filter((o) => o.toLowerCase().includes(search.toLowerCase()))
	);

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			if (filtered.length > 0) oncommit(filtered[0]);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		}
	}
</script>

<div class="absolute left-0 top-0 z-50 w-full min-w-40 rounded border border-blue-400 bg-white shadow-lg">
	<input
		bind:this={el}
		bind:value={search}
		onkeydown={handleKeydown}
		class="w-full border-b border-gray-200 px-2 py-1 text-sm outline-none"
		placeholder="Search…"
	/>
	<ul class="max-h-48 overflow-y-auto">
		{#each filtered as opt (opt)}
			<li>
				<button
					class="w-full px-2 py-1 text-left text-sm hover:bg-blue-50 {opt === value ? 'bg-blue-100 font-medium' : ''}"
					onmousedown={(e) => { e.preventDefault(); oncommit(opt); }}
				>{opt}</button>
			</li>
		{:else}
			<li class="px-2 py-1 text-xs text-gray-400">No options</li>
		{/each}
	</ul>
</div>
