<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		value?: string;
		placeholder?: string;
		class?: string;
		onchange?: (e: Event) => void;
		onkeydown?: (e: KeyboardEvent) => void;
		onblur?: (e: FocusEvent) => void;
		onfocus?: (e: FocusEvent) => void;
		autofocus?: boolean;
	}

	let {
		value = $bindable(''),
		placeholder = '',
		class: className = '',
		onchange,
		onkeydown,
		onblur,
		onfocus,
		autofocus = false
	}: Props = $props();
</script>

<!-- svelte-ignore a11y_autofocus -->
<input
	bind:value
	{placeholder}
	{autofocus}
	{onchange}
	{onkeydown}
	{onblur}
	{onfocus}
	class={cn(
		'flex h-8 w-full rounded-md border border-gray-200 bg-white px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-gray-400 focus-visible:ring-1 focus-visible:ring-blue-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
/>
