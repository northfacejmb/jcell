import type { Tab, JsonValue } from '$lib/stores/workbook.svelte';

export function resolvePath(path: string, tabs: Tab[]): JsonValue {
	// "departments.budget" → [500000, 200000]
	// "departments.budget[0]" → 500000
	// "config.limits.tabs" → 5
	const parts = path.split('.');
	const tabName = parts[0];
	const tab = tabs.find((t) => t.name.toLowerCase() === tabName.toLowerCase());
	if (!tab) return undefined;

	if (parts.length === 1) return tab.data;

	// Check if last part has array index like "budget[0]"
	const rest = parts.slice(1);
	let current: JsonValue = tab.data;

	for (const part of rest) {
		const arrayMatch = part.match(/^(.+)\[(\d+)\]$/);
		if (arrayMatch) {
			const key = arrayMatch[1];
			const idx = parseInt(arrayMatch[2]);
			if (Array.isArray(current)) {
				// "departments.budget[0]" → extract column first, then index
				const col = current
					.map((item) =>
						item && typeof item === 'object' && !Array.isArray(item)
							? (item as Record<string, JsonValue>)[key]
							: undefined
					)
					.filter((v) => v !== undefined);
				current = col[idx];
			} else if (current && typeof current === 'object' && !Array.isArray(current)) {
				// "config.arr[0]" → get the property then index
				current = (current as Record<string, JsonValue>)[key];
				if (Array.isArray(current)) {
					current = current[idx];
				} else {
					return undefined;
				}
			} else {
				return undefined;
			}
		} else {
			if (Array.isArray(current)) {
				// Map across array: "departments.budget" → extract budget from each dept
				current = current
					.map((item) => {
						if (item && typeof item === 'object' && !Array.isArray(item)) {
							return (item as Record<string, JsonValue>)[part];
						}
						return undefined;
					})
					.filter((v) => v !== undefined);
			} else if (current && typeof current === 'object' && !Array.isArray(current)) {
				current = (current as Record<string, JsonValue>)[part];
			} else {
				return undefined;
			}
		}
	}

	return current;
}
