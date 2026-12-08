// The "To-dos" section at the end of a note: adding to it, reading it, and ticking its to-dos. Pure.
// Only checkboxes under this heading count. Other checkboxes, like a shopping list, are left alone.

export const TODO_HEADING = "## To-dos";

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const IS_TODOS = /^to-?dos$/i;
const BOX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s+)(.*)$/;
const FENCE = /^\s*(```|~~~)/;

export interface NoteTodo {
	/** Line in the file, from 0. */
	line: number;
	text: string;
	done: boolean;
}

/** First line of the section and the line after it, or null when the note has none. */
function section(lines: string[]): { start: number; end: number } | null {
	let start = -1;
	let level = 0;
	let fenced = false;
	for (let i = 0; i < lines.length; i++) {
		if (FENCE.test(lines[i])) fenced = !fenced;
		if (fenced) continue;
		const h = HEADING.exec(lines[i]);
		if (!h) continue;
		if (start >= 0 && h[1].length <= level) return { start, end: i };
		if (start < 0 && IS_TODOS.test(h[2])) {
			start = i;
			level = h[1].length;
		}
	}
	return start >= 0 ? { start, end: lines.length } : null;
}

/** The to-dos under the "To-dos" heading. */
export function noteTodos(content: string): NoteTodo[] {
	const lines = content.split("\n");
	const at = section(lines);
	if (!at) return [];
	const out: NoteTodo[] = [];
	for (let i = at.start + 1; i < at.end; i++) {
		const m = BOX.exec(lines[i]);
		if (m && m[4].trim()) out.push({ line: i, text: m[4].trim(), done: m[2] !== " " });
	}
	return out;
}

/** Adds to-dos at the end of the section, which is made at the end of the note if it isn't there. */
export function addNoteTodos(content: string, items: string[]): string {
	if (!items.length) return content;
	const added = items.map((t) => `- [ ] ${t}`);
	const lines = content.split("\n");
	const at = section(lines);
	if (!at) return `${content.replace(/\s+$/, "")}\n\n${TODO_HEADING}\n${added.join("\n")}\n`;
	let last = at.start;
	for (let i = at.start + 1; i < at.end; i++) if (lines[i].trim()) last = i;
	lines.splice(last + 1, 0, ...added);
	return lines.join("\n");
}

/** Ticks or unticks a to-do. Found by its text, so a note edited since still gets the right line. */
export function tickNoteTodo(content: string, todo: { line: number; text: string }, done: boolean): string | null {
	const lines = content.split("\n");
	const matches = (i: number) => BOX.exec(lines[i] ?? "")?.[4].trim() === todo.text;
	let i = matches(todo.line) ? todo.line : -1;
	if (i < 0) i = noteTodos(content).find((t) => t.text === todo.text)?.line ?? -1;
	if (i < 0) return null;
	lines[i] = lines[i].replace(BOX, (_all, open: string, _mark: string, close: string, text: string) => `${open}${done ? "x" : " "}${close}${text}`);
	return lines.join("\n");
}
