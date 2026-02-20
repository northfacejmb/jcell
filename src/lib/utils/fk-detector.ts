import type { JsonObject, JsonPrimitive, Tab } from '$lib/stores/workbook.svelte';

export interface FkRef {
	tabId: string;
	tabName: string;
	rowIdx: number;
	row: JsonObject;
}

export function detectFk(value: JsonPrimitive, tabs: Tab[], currentTabId: string): FkRef | null {
	if (value === null || value === undefined || value === '') return null;
	const strVal = String(value);
	for (const tab of tabs) {
		if (tab.id === currentTabId) continue;
		if (!Array.isArray(tab.data)) continue;
		for (let rowIdx = 0; rowIdx < tab.data.length; rowIdx++) {
			const row = tab.data[rowIdx];
			if (row && typeof row === 'object' && !Array.isArray(row) && 'id' in row) {
				if (String((row as JsonObject).id) === strVal) {
					return { tabId: tab.id, tabName: tab.name, rowIdx, row: row as JsonObject };
				}
			}
		}
	}
	return null;
}
