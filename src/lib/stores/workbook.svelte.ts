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

export interface Tab {
	id: string;
	name: string;
	data: JsonValue;
	formulas: Record<string, string>;
}

const MAX_HISTORY = 10;

function makeId(): string {
	return Math.random().toString(36).slice(2, 9);
}

class WorkbookStore {
	tabs = $state<Tab[]>([]);
	activeTabId = $state<string>('');
	private history = $state<Tab[][]>([]);
	private future = $state<Tab[][]>([]);
	selectedCell = $state<{ tabId: string; row: number; col: string } | null>(null);
	highlightedRow = $state<{ tabId: string; rowIdx: number } | null>(null);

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
				row[col] = value;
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

	addTab(name: string, data: JsonValue): void {
		const id = makeId();
		this.tabs = [...this.tabs, { id, name, data, formulas: {} }];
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
}

const workbook = new WorkbookStore();

// Seed with default tabs
workbook.tabs = [
	{ id: makeId(), name: 'employees', data: cloneDeep(employeesData) as JsonValue, formulas: {} },
	{
		id: makeId(),
		name: 'departments',
		data: cloneDeep(departmentsData) as JsonValue,
		formulas: {}
	},
	{ id: makeId(), name: 'config', data: cloneDeep(configData) as JsonValue, formulas: {} }
];
workbook.activeTabId = workbook.tabs[0].id;

export { workbook };
