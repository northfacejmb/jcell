import {
	inferColumnTypes,
	type JsonValue,
	type JsonObject,
	type Tab
} from '$lib/stores/workbook.svelte';

function makeId(): string {
	return Math.random().toString(36).slice(2, 9);
}

function isPlainObject(v: JsonValue): v is JsonObject {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isArrayOfObjects(v: JsonValue): v is JsonObject[] {
	return Array.isArray(v) && v.length > 0 && v.every(isPlainObject);
}

function makeTab(name: string, rows: JsonObject[]): Tab {
	return {
		id: makeId(),
		name,
		data: rows,
		formulas: {},
		columnFormulas: {},
		columnTypes: inferColumnTypes(rows)
	};
}

function detectParentKey(rows: JsonObject[]): string {
	const candidates = ['id', 'code', 'name', 'slug'];
	for (const key of candidates) {
		if (rows.some((r) => r[key] !== undefined && r[key] !== null)) return key;
	}
	// Fall back to first primitive-valued key found across all rows
	for (const row of rows) {
		for (const [k, v] of Object.entries(row)) {
			if (v !== null && v !== undefined && !isPlainObject(v) && !Array.isArray(v)) return k;
		}
	}
	return '__index';
}

function extractArrayTabs(tabName: string, rows: JsonObject[]): Tab[] {
	const parentKey = detectParentKey(rows);
	const subTabData: Record<string, JsonObject[]> = {};
	const mainRows: JsonObject[] = [];

	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		const parentVal = parentKey === '__index' ? i : (row[parentKey] ?? i);
		const mainRow: JsonObject = {};

		for (const [field, value] of Object.entries(row)) {
			if (isPlainObject(value)) {
				if (!subTabData[field]) subTabData[field] = [];
				subTabData[field].push({ [parentKey]: parentVal, ...(value as JsonObject) });
			} else if (isArrayOfObjects(value as JsonValue)) {
				if (!subTabData[field]) subTabData[field] = [];
				for (const item of value as JsonObject[]) {
					subTabData[field].push({ [parentKey]: parentVal, ...item });
				}
			} else {
				mainRow[field] = value;
			}
		}
		mainRows.push(mainRow);
	}

	const tabs: Tab[] = [makeTab(tabName, mainRows)];
	for (const [subName, subRows] of Object.entries(subTabData)) {
		const subTab = makeTab(`${tabName}.${subName}`, subRows);
		subTab.columnTypes[parentKey] = {
			kind: 'ref',
			refTarget: { tabName, col: parentKey },
			constraints: { locked: true, phantom: true }
		};
		tabs.push(subTab);
	}
	return tabs;
}

export function normalizeJsonToTabs(fileName: string, data: JsonValue): Tab[] {
	if (isArrayOfObjects(data)) {
		return extractArrayTabs(fileName, data as JsonObject[]);
	}

	if (isPlainObject(data)) {
		const tabs: Tab[] = [];
		const scalarObj: JsonObject = {};

		for (const [key, value] of Object.entries(data as JsonObject)) {
			if (isArrayOfObjects(value)) {
				tabs.push(...extractArrayTabs(key, value as JsonObject[]));
			} else {
				scalarObj[key] = value;
			}
		}

		if (Object.keys(scalarObj).length > 0) {
			tabs.unshift(makeTab(fileName, [scalarObj]));
		}

		if (tabs.length > 0) return tabs;
	}

	// Fallback: single tab with raw data
	const id = makeId();
	return [{ id, name: fileName, data, formulas: {}, columnFormulas: {}, columnTypes: {} }];
}
