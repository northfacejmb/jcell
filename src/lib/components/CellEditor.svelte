<script lang="ts">
	import { workbook, type ColumnTypeSpec, type JsonObject } from '$lib/stores/workbook.svelte';

	interface Props {
		value: string;
		isFormula?: boolean;
		typeSpec?: ColumnTypeSpec;
		oncommit: (value: string) => void;
		oncancel: () => void;
		onnavigate?: (dir: 'up' | 'down' | 'left' | 'right') => void;
	}

	let { value: initialValue, isFormula = false, typeSpec, oncommit, oncancel, onnavigate }: Props = $props();

	let value = $state(initialValue);
	let isFormulaMode = $derived(isFormula || value.startsWith('='));
	let el = $state<HTMLInputElement | undefined>();
	let userModified = $state(false);
	let validationError = $state(false);
	let committed = $state(false);

	$effect(() => {
		el?.focus();
	});

	$effect(() => {
		workbook.formulaCaptureMode = userModified && isFormulaMode;
		return () => { workbook.formulaCaptureMode = false; };
	});

	$effect(() => {
		const col = workbook.capturedColRef;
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

	function validate(v: string): boolean {
		if (!typeSpec || v.startsWith('=')) return true;
		const kind = typeSpec.kind;
		if (kind === 'number') {
			if (v !== '' && isNaN(Number(v))) return false;
			if (v !== '' && typeSpec.constraints?.range) {
				const n = Number(v);
				const { min, max } = typeSpec.constraints.range;
				if (min !== undefined && n < min) return false;
				if (max !== undefined && n > max) return false;
			}
			return true;
		}
		if (kind === 'boolean') return ['true', 'false', '1', '0', ''].includes(v.toLowerCase());
		if (kind === 'null') return v === '';
		if (kind === 'ref' && typeSpec.refTarget) {
			if (v === '') return true;
			const { tabName, col } = typeSpec.refTarget;
			const refTab = workbook.tabs.find((t) => t.name === tabName);
			if (!refTab || !Array.isArray(refTab.data)) return false;
			return refTab.data.some(
				(row) =>
					row &&
					typeof row === 'object' &&
					!Array.isArray(row) &&
					String((row as JsonObject)[col]) === v
			);
		}
		return true;
	}

	function tryCommit(dir?: 'up' | 'down' | 'left' | 'right') {
		if (committed) return;
		if (validate(value)) {
			committed = true;
			validationError = false;
			oncommit(value);
			if (dir) onnavigate?.(dir);
		} else {
			validationError = true;
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Tab') {
			e.preventDefault();
			tryCommit(e.shiftKey ? 'left' : 'right');
		} else if (e.key === 'Enter') {
			e.preventDefault();
			tryCommit('down');
		} else if (e.key === 'Escape') {
			e.preventDefault();
			oncancel();
		}
	}

	function handleInput(e: Event) {
		userModified = true;
		validationError = false;
		value = (e.target as HTMLInputElement).value;
	}
</script>

<input
	bind:this={el}
	{value}
	oninput={handleInput}
	onkeydown={handleKeydown}
	onblur={() => tryCommit()}
	class="w-full bg-white px-1 py-0.5 text-sm outline outline-2 outline-offset-0 {validationError
		? 'text-red-700 outline-red-500'
		: isFormulaMode
			? 'text-blue-700 outline-blue-500'
			: 'text-gray-900 outline-blue-400'}"
/>
