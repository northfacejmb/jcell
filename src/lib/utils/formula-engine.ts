import { evaluate } from 'mathjs';
import { resolvePath } from './json-path';
import type { Tab, JsonPrimitive } from '$lib/stores/workbook.svelte';

export interface EvalContext {
	tabs: Tab[];
	activeTab: Tab;
}

export function evalFormula(formula: string, context: EvalContext): JsonPrimitive | '#ERR' {
	try {
		// Strip leading "="
		const raw = formula.startsWith('=') ? formula.slice(1) : formula;

		// Normalize Excel-style uppercase functions to mathjs equivalents
		const functionMap: Record<string, string> = {
			SUM: 'sum',
			AVG: 'mean',
			AVERAGE: 'mean',
			MIN: 'min',
			MAX: 'max',
			COUNT: 'count',
			IF: 'if',
			CONCAT: 'concat',
			ABS: 'abs',
			ROUND: 'round',
			FLOOR: 'floor',
			CEIL: 'ceil',
			SQRT: 'sqrt',
			POW: 'pow',
			MOD: 'mod',
			LOG: 'log',
			EXP: 'exp'
		};
		const expr = raw.replace(
			/\b([A-Z][A-Z0-9]*)\s*(?=\()/g,
			(_, fn) => functionMap[fn] ?? fn.toLowerCase()
		);

		// Build scope from active tab columns if data is array of objects
		const scope: Record<string, unknown> = {};

		if (Array.isArray(context.activeTab.data)) {
			const rows = context.activeTab.data as Record<string, JsonPrimitive>[];
			// Get all column names
			const cols = new Set<string>();
			for (const row of rows) {
				if (row && typeof row === 'object') {
					Object.keys(row).forEach((k) => cols.add(k));
				}
			}
			// Build column arrays
			for (const col of cols) {
				scope[col] = rows
					.map((row) => (row && typeof row === 'object' ? row[col] : undefined))
					.filter((v) => v !== undefined && typeof v === 'number');
			}
		}

		// Replace cross-tab refs like "departments.budget" or "config.limits.tabs"
		// Find patterns like word.word (possibly with [n] index)
		// Match tab.prop, tab.prop.nested, tab.prop[n] — no trailing \b since ] is non-word
		const crossTabPattern = /\b([a-zA-Z_]\w*\.[a-zA-Z_][\w.]*(?:\[\d+\])?)/g;
		let processedExpr = expr;
		const crossTabRefs = new Set<string>();

		let match: RegExpExecArray | null;
		while ((match = crossTabPattern.exec(expr)) !== null) {
			const ref = match[1];
			const tabName = ref.split('.')[0].toLowerCase();
			// Only treat as cross-tab if it matches a tab name
			if (context.tabs.some((t) => t.name.toLowerCase() === tabName)) {
				crossTabRefs.add(ref);
			}
		}

		for (const ref of crossTabRefs) {
			const value = resolvePath(ref, context.tabs);
			const varName = ref.replace(/[.[\]]/g, '_');
			scope[varName] = value;
			processedExpr = processedExpr.replace(
				new RegExp(ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
				varName
			);
		}

		const result = evaluate(processedExpr, scope);

		if (typeof result === 'number') return result;
		if (typeof result === 'string') return result;
		if (typeof result === 'boolean') return result;
		// mathjs DenseMatrix or array result
		if (Array.isArray(result)) return JSON.stringify(result);
		if (result && typeof result === 'object' && typeof result.toNumber === 'function') {
			return result.toNumber();
		}
		if (result && typeof result === 'object' && typeof result.valueOf === 'function') {
			const v = result.valueOf();
			if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
		}
		return String(result);
	} catch {
		return '#ERR';
	}
}
