/** Continuing lists with vim's `o` and `O`. */

const ITEM = /^(\s*(?:>\s?)*\s*)([-*+]|\d+[.)])(\s+)(\[.\](?:\s|$))?/;

/** Whether a line sits in the properties at the top or in a code block. */
export function inCodeOrProperties(lines: string[], line: number): boolean {
	let fence = "";
	for (let i = 0; i < line; i++) {
		const text = lines[i];
		if (i === 0 && text === "---") fence = "---";
		else if (fence === "---") fence = text === "---" ? "" : fence;
		else {
			const mark = /^\s*(?:>\s?)*(?:[-*+]\s+)?(```+|~~~+)/.exec(text)?.[1];
			if (mark && !fence) fence = mark;
			else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = "";
		}
	}
	return fence !== "";
}

/** What a new list item next to this line starts with, or null if it isn't a list item. */
export function itemPrefix(line: string): string | null {
	const m = ITEM.exec(line);
	return m && m[1] + m[2] + m[3] + (m[4] ? "[ ] " : "");
}
