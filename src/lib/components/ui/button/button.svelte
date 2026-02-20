<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		variant?: 'default' | 'ghost' | 'outline';
		size?: 'default' | 'sm' | 'icon';
		disabled?: boolean;
		class?: string;
		onclick?: (e: MouseEvent) => void;
		children?: import('svelte').Snippet;
	}

	let {
		variant = 'default',
		size = 'default',
		disabled = false,
		class: className = '',
		onclick,
		children
	}: Props = $props();

	const base =
		'inline-flex items-center justify-center rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-50 cursor-pointer';

	const variants = {
		default: 'bg-blue-600 text-white hover:bg-blue-700',
		ghost: 'hover:bg-gray-100 hover:text-gray-900 text-gray-600',
		outline: 'border border-gray-200 bg-white hover:bg-gray-50 text-gray-700'
	};

	const sizes = {
		default: 'h-9 px-4 py-2 text-sm',
		sm: 'h-7 px-3 text-xs',
		icon: 'h-8 w-8'
	};
</script>

<button
	type="button"
	{disabled}
	{onclick}
	class={cn(base, variants[variant], sizes[size], className)}
>
	{#if children}{@render children()}{/if}
</button>
