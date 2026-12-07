import { type ChangeSpec, EditorState, type Extension, type Transaction } from "@codemirror/state";
import { settle } from "./todos.ts";

const TODO = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\](?:\s.*)?)$/;

/** The line whose box was just ticked or unticked, or null. Only that may have changed. */
function toggled(tr: Transaction): number | null {
	if (!tr.docChanged || tr.isUserEvent("undo") || tr.isUserEvent("redo") || tr.newDoc.lines !== tr.startState.doc.lines) return null;
	let at: number | null = null;
	let several = false;
	tr.changes.iterChanges((_fromA, _toA, from, to) => {
		const line = tr.newDoc.lineAt(from);
		several ||= at !== null || to > line.to;
		at = line.number;
	});
	if (several || at === null) return null;
	const before = TODO.exec(tr.startState.doc.line(at).text);
	const after = TODO.exec(tr.newDoc.line(at).text);
	if (!before || !after || before[1] !== after[1] || before[3] !== after[3]) return null;
	return (before[2] === " ") !== (after[2] === " ") ? at : null;
}

/** In notes with the given tag, ticked to-dos move below the open ones, in the same undo step. */
export function tickOrder(tag: () => string): Extension {
	return EditorState.transactionFilter.of((tr) => {
		const line = toggled(tr);
		if (line === null) return tr;
		const doc = tr.newDoc;
		const properties = /^---\n[\s\S]*?\n---/.exec(doc.sliceString(0, 2000))?.[0] ?? "";
		if (!properties.split(/[\s,[\]"'#]+/).includes(tag())) return tr;
		const move = settle(doc.toString().split("\n"), line - 1);
		if (!move) return tr;
		const first = doc.line(move.from + 1);
		const last = doc.line(move.to + 1);
		const text = doc.sliceString(first.from, last.to);
		const cut: ChangeSpec = last.to < doc.length ? { from: first.from, to: last.to + 1 } : { from: first.from - 1, to: last.to };
		const paste: ChangeSpec =
			move.before < doc.lines ? { from: doc.line(move.before + 1).from, insert: `${text}\n` } : { from: doc.length, insert: `\n${text}` };
		return [tr, { changes: [cut, paste], sequential: true }];
	});
}
