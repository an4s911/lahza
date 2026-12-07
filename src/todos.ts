// The weekly to-do list: its name, adding to it, and keeping ticked to-dos below the open ones. Pure.

import { startOfWeek } from "./dateQuery.ts";

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[(.)\](?=\s|$))?/;

/** "2026-W49". A week that starts on Saturday or Sunday gets the number of the Monday in it. */
export function weekName(now: Date, weekStart: number): string {
	const start = startOfWeek(now, weekStart);
	const toMonday = (8 - weekStart) % 7;
	const thursday = new Date(start.getFullYear(), start.getMonth(), start.getDate() + toMonday + 3);
	const year = thursday.getFullYear();
	const days = Math.round((Date.UTC(year, thursday.getMonth(), thursday.getDate()) - Date.UTC(year, 0, 1)) / 86400000);
	return `${year}-W${String(Math.floor(days / 7) + 1).padStart(2, "0")}`;
}

const box = (line: string) => ITEM.exec(line)?.[2];
const indent = (line: string) => /^\s*/.exec(line)![0].length;

/** Last line of the item that starts at `at`, with everything indented under it. */
function itemEnd(lines: string[], at: number): number {
	let end = at;
	while (end + 1 < lines.length && lines[end + 1].trim() && indent(lines[end + 1]) > indent(lines[at])) end++;
	return end;
}

/** First lines of the items in the same list as `at`, which may be nested. */
function siblings(lines: string[], at: number): number[] {
	const depth = indent(lines[at]);
	const inList = (i: number) => {
		const line = lines[i];
		return Boolean(line?.trim()) && (indent(line) > depth || (indent(line) === depth && ITEM.test(line)));
	};
	let first = at;
	while (inList(first - 1)) first--;
	const found: number[] = [];
	for (let i = first; inList(i); i++) if (indent(lines[i]) === depth) found.push(i);
	return found;
}

export interface Move {
	/** First and last line to move. */
	from: number;
	to: number;
	/** The line they go in front of. */
	before: number;
}

/** Where a to-do goes after its box changed: right below the open ones. Null if it can stay. */
export function settle(lines: string[], at: number): Move | null {
	const state = box(lines[at]);
	if (state === undefined) return null;
	const all = siblings(lines, at);
	const open = all.filter((i) => i !== at && box(lines[i]) === " ");
	const to = itemEnd(lines, at);
	const before = open.length ? itemEnd(lines, open[open.length - 1]) + 1 : all[0];
	if (before === at || before === to + 1) return null;
	// A ticked to-do below the open ones is fine where it is.
	if (state !== " " && before < at) return null;
	return { from: at, to, before };
}

/** Adds a to-do below the open ones, or fills an empty one. */
export function addTodo(content: string, text: string): string {
	const lines = content.split("\n");
	const todo = `- [ ] ${text}`;
	const empty = lines.findIndex((l) => /^- \[ \]\s*$/.test(l));
	if (empty >= 0) lines[empty] = todo;
	else {
		let open = -1;
		lines.forEach((l, i) => {
			if (/^- \[ \]/.test(l)) open = i;
		});
		const first = lines.findIndex((l) => /^- \[.\]/.test(l));
		if (open >= 0) lines.splice(itemEnd(lines, open) + 1, 0, todo);
		else if (first >= 0) lines.splice(first, 0, todo);
		else return `${content.replace(/\n*$/, "")}\n${todo}\n`;
	}
	return lines.join("\n");
}

/** Takes an open to-do off the list again. */
export function removeTodo(content: string, text: string): string {
	const lines = content.split("\n");
	const at = lines.lastIndexOf(`- [ ] ${text}`);
	if (at >= 0) lines.splice(at, 1);
	return lines.join("\n");
}

/** The new text with the one to-do that was ticked or unticked in its place. */
export function settleChange(old: string, now: string): string {
	const before = old.split("\n");
	const lines = now.split("\n");
	const changed = lines.flatMap((line, i) => (line === before[i] ? [] : [i]));
	if (before.length !== lines.length || changed.length !== 1) return now;
	const at = changed[0];
	if (box(lines[at]) === undefined || box(before[at]) === undefined || (box(lines[at]) === " ") === (box(before[at]) === " ")) return now;
	const move = settle(lines, at);
	if (!move) return now;
	const part = lines.splice(move.from, move.to - move.from + 1);
	lines.splice(move.before > move.from ? move.before - part.length : move.before, 0, ...part);
	return lines.join("\n");
}
