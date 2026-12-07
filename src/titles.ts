// A note still named only with its date gets its first words as the title. Pure.

import { cleanTitle } from "./naming.ts";

/** "6th Dec 2026" or "6th Dec 2026 1621": a name nobody has typed in yet. */
const DATE_ONLY = /^(\d{1,2}(?:st|nd|rd|th) [A-Z][a-z]{2} \d{4})(?: \d{4})?$/;
const WORDS = 6;

/** The new name, or null to leave the name as it is. */
export function firstWordsName(basename: string, body: string): string | null {
	const date = DATE_ONLY.exec(basename);
	if (!date) return null;
	const line = body
		.split("\n")
		.map((l) => l
			.replace(/!\[\[[^\]]*\]\]/g, "")
			.replace(/\[\[([^\]|]*)\|?([^\]]*)\]\]/g, (_m, target: string, shown: string) => shown || target)
			.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/^\s*(?:#+|[-*+]|\d+[.)]|>|- \[.\])\s*/, "")
			.replace(/[*_`~=]/g, "")
			.trim())
		.find((l) => /[\p{L}\p{N}]/u.test(l));
	if (!line) return null;
	const words = cleanTitle(line.split(/\s+/).slice(0, WORDS).join(" "));
	if (!words) return null;
	return `${date[1]} ${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}
