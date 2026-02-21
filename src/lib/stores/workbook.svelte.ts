import { cloneDeep } from 'lodash-es';
import employeesData from '$lib/data/employees.json';
import departmentsData from '$lib/data/departments.json';
import configData from '$lib/data/config.json';

export type JsonPrimitive = string | number | boolean | null | undefined;
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;
export interface JsonObject {
	[key: string]: JsonValue;
}
export type JsonArray = JsonValue[];

export type ColumnTypeKind = 'string' | 'number' | 'boolean' | 'null' | 'array' | 'ref' | 'formula';

export type ArrayValidation =
	| { type: 'enum'; values: string[] }
	| { type: 'ref'; tabName: string; col: string };

export interface ColumnConstraints {
	unique?: boolean;
	locked?: boolean;
	phantom?: boolean; // derived FK column — not exported in JSON
	allowedValues?: string[];
	range?: { min?: number; max?: number };
}

export interface ColumnTypeSpec {
	kind: ColumnTypeKind;
	validation?: ArrayValidation; // array kind only
	refTarget?: { tabName: string; col: string }; // ref kind only
	constraints?: ColumnConstraints;
}

export interface Tab {
	id: string;
	name: string;
	data: JsonValue;
	formulas: Record<string, string>;
	columnFormulas: Record<string, string>;
	columnTypes: Record<string, ColumnTypeSpec>;
	viewMode?: 'grid' | 'tree';
}

export function inferColumnTypes(data: JsonValue): Record<string, ColumnTypeSpec> {
	if (!Array.isArray(data) || data.length === 0) return {};
	const cols = new Set<string>();
	for (const row of data) {
		if (row && typeof row === 'object' && !Array.isArray(row)) {
			Object.keys(row as JsonObject).forEach((k) => cols.add(k));
		}
	}
	const result: Record<string, ColumnTypeSpec> = {};
	for (const col of cols) {
		const values = (data as JsonObject[])
			.filter((row) => row && typeof row === 'object' && !Array.isArray(row))
			.map((row) => row[col]);
		const nonEmpty = values.filter((v) => v !== null && v !== undefined && v !== '');
		if (nonEmpty.length === 0) continue;
		if (nonEmpty.every((v) => typeof v === 'boolean')) {
			result[col] = { kind: 'boolean' };
		} else if (nonEmpty.every((v) => Array.isArray(v))) {
			result[col] = { kind: 'array' };
		} else if (
			nonEmpty.every(
				(v) => typeof v === 'number' || (typeof v === 'string' && v !== '' && !isNaN(Number(v)))
			)
		) {
			result[col] = { kind: 'number' };
		}
		// string and mixed: leave untyped
		if (col === 'id') {
			result[col] = {
				...(result[col] ?? { kind: 'string' }),
				constraints: { unique: true, locked: true }
			};
		}
	}
	return result;
}

const MAX_HISTORY = 10;

function makeId(): string {
	return Math.random().toString(36).slice(2, 9);
}

class WorkbookStore {
	tabs = $state<Tab[]>([]);
	activeTabId = $state<string>('');
	viewMode = $state<'grid' | 'tree'>('grid');
	private history = $state<Tab[][]>([]);
	private future = $state<Tab[][]>([]);
	selectedCell = $state<{ tabId: string; row: number; col: string } | null>(null);
	highlightedRow = $state<{ tabId: string; rowIdx: number } | null>(null);
	formulaCaptureMode = $state(false);
	capturedColRef = $state<string | null>(null);

	get activeTab(): Tab | undefined {
		return this.tabs.find((t) => t.id === this.activeTabId);
	}

	get canUndo(): boolean {
		return this.history.length > 0;
	}

	get canRedo(): boolean {
		return this.future.length > 0;
	}

	private snapshot(): void {
		this.history = [...this.history.slice(-(MAX_HISTORY - 1)), cloneDeep(this.tabs)];
		this.future = [];
	}

	setCell(tabId: string, rowIndex: number, col: string, value: JsonValue): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab) return;
		if (Array.isArray(tab.data)) {
			const row = tab.data[rowIndex] as JsonObject;
			if (row && typeof row === 'object') {
				const oldValue = row[col];
				row[col] = value;
				if (String(oldValue) !== String(value) && oldValue !== undefined) {
					this.cascadeRefUpdate(tab.name, col, oldValue, value);
				}
			}
		}
	}

	private cascadeRefUpdate(
		tabName: string,
		col: string,
		oldValue: JsonValue,
		newValue: JsonValue
	): void {
		const oldStr = String(oldValue);
		for (const tab of this.tabs) {
			for (const [refCol, spec] of Object.entries(tab.columnTypes)) {
				if (
					spec.kind === 'ref' &&
					spec.refTarget?.tabName === tabName &&
					spec.refTarget?.col === col
				) {
					if (!Array.isArray(tab.data)) continue;
					for (const row of tab.data) {
						if (row && typeof row === 'object' && !Array.isArray(row)) {
							const r = row as JsonObject;
							if (String(r[refCol]) === oldStr) r[refCol] = newValue;
						}
					}
				}
			}
		}
	}

	setFormula(tabId: string, key: string, formula: string): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab) return;
		if (formula === '') {
			delete tab.formulas[key];
		} else {
			tab.formulas[key] = formula;
		}
	}

	setTreeValue(tabId: string, path: string[], value: JsonValue): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab) return;
		let current = tab.data as JsonObject;
		for (let i = 0; i < path.length - 1; i++) {
			current = current[path[i]] as JsonObject;
		}
		current[path[path.length - 1]] = value;
	}

	setColumnType(tabId: string, col: string, spec: ColumnTypeSpec | null): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab) return;
		if (spec === null) {
			// Clearing a formula type also clears the column formula
			if (tab.columnTypes[col]?.kind === 'formula') {
				delete tab.columnFormulas[col];
			}
			delete tab.columnTypes[col];
		} else {
			tab.columnTypes[col] = spec;
		}
	}

	setColumnFormula(tabId: string, col: string, formula: string): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab) return;
		if (formula === '') {
			delete tab.columnFormulas[col];
		} else {
			tab.columnFormulas[col] = formula;
		}
	}

	renameColumn(tabId: string, oldName: string, newName: string): void {
		if (!newName || oldName === newName) return;
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab || !Array.isArray(tab.data)) return;
		// Rename the key in every row
		for (const row of tab.data) {
			if (row && typeof row === 'object' && !Array.isArray(row)) {
				const r = row as JsonObject;
				if (oldName in r) {
					r[newName] = r[oldName];
					delete r[oldName];
				}
			}
		}
		// Move column formula to new key
		if (tab.columnFormulas[oldName]) {
			tab.columnFormulas[newName] = tab.columnFormulas[oldName];
			delete tab.columnFormulas[oldName];
		}
		// Move column type to new key
		if (tab.columnTypes[oldName]) {
			tab.columnTypes[newName] = tab.columnTypes[oldName];
			delete tab.columnTypes[oldName];
		}
		// Rewrite {oldName} → {newName} in all column formulas
		const oldRef = new RegExp(`\\{${oldName}\\}`, 'g');
		for (const key of Object.keys(tab.columnFormulas)) {
			tab.columnFormulas[key] = tab.columnFormulas[key].replace(oldRef, `{${newName}}`);
		}
		// Same for per-cell formulas
		for (const key of Object.keys(tab.formulas)) {
			tab.formulas[key] = tab.formulas[key].replace(oldRef, `{${newName}}`);
		}
	}

	addRow(tabId: string): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab || !Array.isArray(tab.data)) return;
		const template = tab.data[0];
		const newRow: JsonObject = {};
		if (template && typeof template === 'object' && !Array.isArray(template)) {
			for (const key of Object.keys(template as JsonObject)) {
				newRow[key] = '';
			}
		}
		(tab.data as JsonObject[]).push(newRow);
	}

	addColumn(tabId: string, name: string): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab || !Array.isArray(tab.data)) return;
		for (const row of tab.data) {
			if (row && typeof row === 'object' && !Array.isArray(row)) {
				(row as JsonObject)[name] = '';
			}
		}
	}

	loadWorkbook(tabs: Tab[]): void {
		this.history = [];
		this.future = [];
		this.selectedCell = null;
		this.highlightedRow = null;
		this.tabs = tabs;
		this.activeTabId = tabs[0]?.id ?? '';
	}

	addTab(name: string, data: JsonValue, columnTypes?: Record<string, ColumnTypeSpec>): void {
		const id = makeId();
		this.tabs = [
			...this.tabs,
			{ id, name, data, formulas: {}, columnFormulas: {}, columnTypes: columnTypes ?? {} }
		];
		this.activeTabId = id;
	}

	removeTab(id: string): void {
		if (this.tabs.length <= 1) return;
		this.snapshot();
		this.tabs = this.tabs.filter((t) => t.id !== id);
		if (this.activeTabId === id) {
			this.activeTabId = this.tabs[0].id;
		}
	}

	undo(): void {
		if (this.history.length === 0) return;
		this.future = [cloneDeep(this.tabs), ...this.future];
		const prev = this.history[this.history.length - 1];
		this.history = this.history.slice(0, -1);
		this.tabs = prev;
		if (!this.tabs.find((t) => t.id === this.activeTabId)) {
			this.activeTabId = this.tabs[0]?.id ?? '';
		}
	}

	redo(): void {
		if (this.future.length === 0) return;
		this.history = [...this.history, cloneDeep(this.tabs)];
		const next = this.future[0];
		this.future = this.future.slice(1);
		this.tabs = next;
	}

	setTabViewMode(tabId: string, mode: 'grid' | 'tree'): void {
		const tab = this.tabs.find((t) => t.id === tabId);
		if (tab) tab.viewMode = mode;
	}

	deleteTreeNode(tabId: string, path: string[]): void {
		this.snapshot();
		const tab = this.tabs.find((t) => t.id === tabId);
		if (!tab || path.length === 0) return;
		let current: JsonValue = tab.data;
		for (let i = 0; i < path.length - 1; i++) {
			if (current === null || typeof current !== 'object') return;
			current = (current as JsonObject)[path[i]];
		}
		const lastKey = path[path.length - 1];
		if (Array.isArray(current)) {
			const idx = parseInt(lastKey);
			if (!isNaN(idx)) (current as JsonValue[]).splice(idx, 1);
		} else if (current && typeof current === 'object') {
			delete (current as JsonObject)[lastKey];
		}
	}
}

const workbook = new WorkbookStore();

// Seed with default tabs
workbook.tabs = [
	{
		id: makeId(),
		name: 'employees',
		data: cloneDeep(employeesData) as JsonValue,
		formulas: {},
		columnFormulas: {},
		columnTypes: { id: { kind: 'number', constraints: { unique: true, locked: true } } }
	},
	{
		id: makeId(),
		name: 'departments',
		data: cloneDeep(departmentsData) as JsonValue,
		formulas: {},
		columnFormulas: {},
		columnTypes: { id: { kind: 'string', constraints: { unique: true, locked: true } } }
	},
	{
		id: makeId(),
		name: 'config',
		data: cloneDeep(configData) as JsonValue,
		formulas: {},
		columnFormulas: {},
		columnTypes: {}
	}
];
workbook.activeTabId = workbook.tabs[0].id;

export { workbook };
