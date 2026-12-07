// Spots the people and projects a note mentions, by the names on their pages. Pure.

export interface NamePage {
	path: string;
	kind: "people" | "projects";
	/** The page's title, aliases and keywords. */
	names: string[];
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lowercase, without accents, Arabic vowel marks or invisible direction marks. */
export function fold(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[̀-ًͯ-ٟ‎‏]/g, "")
		.toLowerCase();
}

/** Pages with a name in the text, as whole words. A name shared by two pages of the same kind is ignored. */
export function mentioned(text: string, pages: NamePage[]): NamePage[] {
	const haystack = fold(text);
	const owners = new Map<string, number>();
	const own = (page: NamePage) => new Set(page.names.map((n) => fold(n).trim()).filter((n) => n.length > 1));
	for (const page of pages) for (const name of own(page)) owners.set(`${page.kind}:${name}`, (owners.get(`${page.kind}:${name}`) ?? 0) + 1);
	return pages.filter((page) =>
		[...own(page)].some(
			(name) =>
				owners.get(`${page.kind}:${name}`) === 1 &&
				new RegExp(`(?<![\\p{L}\\p{N}_])${escape(name)}(?![\\p{L}\\p{N}_])`, "u").test(haystack),
		),
	);
}
