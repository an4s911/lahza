// What a new note can be for: books, courses and projects, and the people they belong to. Pure.

/** A page as the context list sees it. Links are page names. */
export interface ContextPage {
	path: string;
	name: string;
	aliases: string[];
	/** Its category, such as "Course" or "Person". */
	category: string;
	teacher?: string;
	book?: string;
	owner?: string;
	team?: string;
}

export interface Entry {
	/** "page": a note for it. "narrow": shows only what belongs to this person or company. */
	type: "page" | "narrow";
	name: string;
	/** Shown next to the name, such as "Course · Teacher". */
	detail: string;
	/** What the search looks at. */
	search: string;
	/** Paths a note must link to, to count as one for this entry. */
	targets: string[];
	/** What a new note for it gets. */
	properties: { topics: string[]; people: string[] };
	/** The person or company it belongs to, for narrowing. */
	belongsTo: string[];
	/** Path of the page itself. */
	path: string;
}

export const ME = "Me";
export const CATEGORY = {
	book: "Book",
	course: "Course",
	project: "Project",
	person: "Person",
	company: "Company",
} as const;

/** Builds the list from the pages, most recently used first. `used` maps a path to when a note last linked it. */
export function contextEntries(pages: ContextPage[], lastUsed: (targets: string[]) => number): Entry[] {
	const byName = new Map<string, ContextPage>();
	for (const p of pages) byName.set(p.name.toLowerCase(), p);
	const find = (name?: string) => (name ? byName.get(name.toLowerCase()) : undefined);
	const isPerson = (p?: ContextPage) => p?.category === CATEGORY.person;
	const entries: Entry[] = [];

	for (const p of pages) {
		const search = [p.name, ...p.aliases];
		if (p.category === CATEGORY.book) {
			entries.push({ type: "page", name: p.name, detail: "Book", search: search.join(" "), targets: [p.path], properties: { topics: [p.name], people: [] }, belongsTo: [], path: p.path });
		} else if (p.category === CATEGORY.course) {
			const book = find(p.book);
			const teacher = find(p.teacher);
			if (book && teacher) {
				// A pair course: the note links the book and the teacher, and the course page collects those notes.
				entries.push({
					type: "page",
					name: p.name,
					detail: "Course",
					search: [...search, ...book.aliases, ...teacher.aliases].join(" "),
					targets: [book.path, teacher.path],
					properties: { topics: [book.name], people: [teacher.name] },
					belongsTo: [teacher.name],
					path: p.path,
				});
			} else {
				entries.push({
					type: "page",
					name: p.name,
					detail: teacher ? `Course · ${teacher.name}` : "Course",
					search: [...search, ...(teacher ? [teacher.name] : [])].join(" "),
					targets: [p.path],
					properties: { topics: [p.name], people: teacher ? [teacher.name] : [] },
					belongsTo: teacher ? [teacher.name] : [],
					path: p.path,
				});
			}
		} else if (p.category === CATEGORY.project) {
			const owner = find(p.owner);
			const mine = !p.owner || p.owner.toLowerCase() === ME.toLowerCase();
			const topics = [p.name];
			const people: string[] = [];
			if (!mine && p.owner) (isPerson(owner) ? people : topics).push(owner?.name ?? p.owner);
			if (p.team && !topics.includes(p.team)) topics.push(find(p.team)?.name ?? p.team);
			const who = [mine ? "" : (owner?.name ?? p.owner ?? ""), p.team ?? ""].filter(Boolean);
			entries.push({
				type: "page",
				name: p.name,
				detail: ["Project", ...who].join(" · "),
				search: [...search, ...who].join(" "),
				targets: [p.path],
				properties: { topics, people },
				belongsTo: [mine ? ME : (owner?.name ?? p.owner ?? ""), p.team ?? ""].filter(Boolean),
				path: p.path,
			});
		}
	}

	// Teachers, owners and teams, to narrow the list down to theirs.
	const owners = new Map<string, number>();
	for (const e of entries) for (const b of e.belongsTo) owners.set(b, (owners.get(b) ?? 0) + 1);
	for (const [name, count] of owners) {
		const p = find(name);
		if (!p || name === ME) continue;
		entries.push({
			type: "narrow",
			name: p.name,
			detail: `${count} ${count === 1 ? "course or project" : "courses and projects"}`,
			search: [p.name, ...p.aliases].join(" "),
			targets: [p.path],
			properties: { topics: [], people: [] },
			belongsTo: [],
			path: p.path,
		});
	}

	const when = new Map(entries.map((e) => [e, e.type === "page" ? lastUsed(e.targets) : 0]));
	return entries.sort((a, b) => (when.get(b) ?? 0) - (when.get(a) ?? 0) || (a.type === b.type ? 0 : a.type === "page" ? -1 : 1) || a.name.localeCompare(b.name));
}

/** Only what belongs to this person or company. */
export function narrowTo(entries: Entry[], owner: string): Entry[] {
	return entries.filter((e) => e.type === "page" && e.belongsTo.includes(owner));
}

/** A pair course's name. */
export function courseName(book: string, teacher: string): string {
	return `${book} · ${teacher}`;
}

/** Properties as links, ready for a note's frontmatter. Empty ones are left out. */
export function asLinks(properties: { topics: string[]; people: string[] }): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const [key, names] of Object.entries(properties)) if (names.length) out[key] = names.map((n) => `[[${n}]]`);
	return out;
}

/**
 * A pair course's new name after its book or teacher changed, or null to keep its name.
 * Only a pair still named after its book and teacher follows them; one renamed by hand keeps its name.
 */
export function pairRename(current: string, before: string | undefined, after: string | null): string | null {
	return after && before && current === before && after !== before ? after : null;
}
