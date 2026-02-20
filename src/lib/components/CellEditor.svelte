<script lang="ts">
	interface Props {
		value: string;
		isFormula?: boolean;
		oncommit: (value: string) => void;
		oncancel: () => void;
	}

	let { value: initialValue, isFormula = false, oncommit, oncancel }: Props = $props();

	let value = $state(initialValue);
	let isFormulaMode = $derived(isFormula || value.startsWith('='));

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			oncommit(value);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		}
	}

	function handleInput(e: Event) {
		value = (e.target as HTMLInputElement).value;
	}
</script>

<!-- svelte-ignore a11y_autofocus -->
<input
	{value}
	autofocus
	oninput={handleInput}
	onkeydown={handleKeydown}
	onblur={() => oncommit(value)}
	class="w-full bg-white px-1 py-0.5 text-sm outline outline-2 outline-offset-0 {isFormulaMode
		? 'text-blue-700 outline-blue-500'
		: 'text-gray-900 outline-blue-400'}"
/>
