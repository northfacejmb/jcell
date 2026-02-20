<script lang="ts">
	import { workbook } from '$lib/stores/workbook.svelte';

	interface Props {
		value: string;
		isFormula?: boolean;
		oncommit: (value: string) => void;
		oncancel: () => void;
	}

	let { value: initialValue, isFormula = false, oncommit, oncancel }: Props = $props();

	let value = $state(initialValue);
	let isFormulaMode = $derived(isFormula || value.startsWith('='));
	let el = $state<HTMLInputElement | undefined>();

	$effect(() => {
		el?.focus();
	});

	// Drive capture mode from this editor's formula state
	$effect(() => {
		console.log('🤖 CellEditor captureMode:', isFormulaMode, 'value:', value);
		workbook.formulaCaptureMode = isFormulaMode;
		return () => { workbook.formulaCaptureMode = false; };
	});

	// Insert captured col ref at cursor
	$effect(() => {
		const col = workbook.capturedColRef;
		console.log('🤖 CellEditor capturedColRef effect, col:', col, 'el:', !!el);
		if (!col || !el) return;
		const insertion = `{${col}}`;
		const start = el.selectionStart ?? value.length;
		const end = el.selectionEnd ?? value.length;
		value = value.slice(0, start) + insertion + value.slice(end);
		workbook.capturedColRef = null;
		const pos = start + insertion.length;
		setTimeout(() => {
			el?.focus();
			el?.setSelectionRange(pos, pos);
		}, 0);
	});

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

<input
	bind:this={el}
	{value}
	oninput={handleInput}
	onkeydown={handleKeydown}
	onblur={() => oncommit(value)}
	class="w-full bg-white px-1 py-0.5 text-sm outline outline-2 outline-offset-0 {isFormulaMode
		? 'text-blue-700 outline-blue-500'
		: 'text-gray-900 outline-blue-400'}"
/>
