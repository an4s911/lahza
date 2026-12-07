// Turning selected text into decisions, to-dos and links. Pure.

import { fold } from "./names.ts";

export interface Piece {
	/** Offsets in the selected text. */
	from: number;
	to: number;
	text: string;
}

const MARKER = /^\s*(?:>\s?)*(?:[-*+]\s+|\d+[.)]\s+)?(?:\[.\]\s+)?(?:#+\s+)?/;

/** Each selected line without its bullet, box or heading mark. */
export function pieces(selected: string): Piece[] {
	const found: Piece[] = [];
	let start = 0;
	for (const line of selected.split("\n")) {
		const skip = MARKER.exec(line)![0].length;
		const text = line.slice(skip).trimEnd();
		if (text) found.push({ from: start + skip, to: start + skip + text.length, text });
		start += line.length + 1;
	}
	return found;
}

/** The text as you read it: no link brackets, bold or code marks. */
export function plain(text: string): string {
	return text
		.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[*`]|~~|==/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** A link that still reads like the text did. */
export function linkFor(name: string, text: string): string {
	const label = plain(text).replace(/[[\]|]/g, "");
	// Upper and lower case don't matter in links.
	return label.toLowerCase() === name.toLowerCase() ? `[[${label}]]` : `[[${name}|${label}]]`;
}

export interface Named {
	/** The page's title and its other names. */
	names: string[];
}

/** Pages the text can mean: those with exactly this name, otherwise those with all its words in one name. */
export function matchNames<T extends Named>(text: string, pages: T[]): T[] {
	const query = fold(plain(text)).replace(/['’]s$/, "").trim();
	if (!query) return [];
	const exact = pages.filter((p) => p.names.some((n) => fold(n) === query));
	if (exact.length) return exact;
	const words = query.split(/\s+/);
	return pages.filter((p) =>
		p.names.some((n) => {
			const own = fold(n).split(/[^\p{L}\p{N}]+/u);
			return words.every((w) => own.includes(w));
		}),
	);
}

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const capitals = (text: string) => text.replace(/(^|\s)\p{Ll}/gu, (letter) => letter.toUpperCase());
