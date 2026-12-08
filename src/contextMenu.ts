// Ctrl+N: "New note for…". Picks a book, course or project, makes a new one, or a note of a category.

import { type App, Modal, prepareFuzzySearch, Setting, SuggestModal, type TFile } from "obsidian";
import { asLinks, CATEGORY, type ContextPage, contextEntries, courseName, type Entry, ME, narrowTo } from "./contexts.ts";
import { KindMenu } from "./menus.ts";
import type { Notes } from "./notes.ts";
import type { LahzaSettings, NoteKind } from "./settings.ts";

type Row =
	| { type: "plain" }
	| { type: "content" }
	| { type: "create"; name: string }
	| { type: "kind"; kind: NoteKind }
	| Entry;

/** Fuzzy match on the search text: letters in order, gaps allowed. Best first. */
function rank<T>(query: string, items: T[], text: (item: T) => string): T[] {
	if (!query.trim()) return items;
	const match = prepareFuzzySearch(query.trim());
	return items
		.map((item, i) => ({ item, i, score: match(text(item))?.score }))
		.filter((r) => r.score !== undefined)
		.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.i - b.i)
		.map((r) => r.item);
}

/** Ctrl+N and Ctrl+P move through the list, as in the editor's completion. */
function vimKeys(modal: SuggestModal<unknown>): void {
	const chooser = (modal as any).chooser;
	modal.scope.register(["Ctrl"], "n", () => (chooser?.moveDown?.(new KeyboardEvent("keydown")), false));
	modal.scope.register(["Ctrl"], "p", () => (chooser?.moveUp?.(new KeyboardEvent("keydown")), false));
}

export class ContextMenu extends SuggestModal<Row> {
	private host: ContextHost;
	private entries: Entry[];
	private owner: string | null = null;

	constructor(app: App, host: ContextHost) {
		super(app);
		this.host = host;
		this.entries = host.entries();
		this.setPlaceholder("New note for… (Enter on nothing: a plain note)");
		this.setInstructions([
			{ command: "↵", purpose: "new note" },
			{ command: "tab", purpose: "only theirs" },
			{ command: "ctrl n/p", purpose: "move" },
			{ command: "esc", purpose: "close" },
		]);
		vimKeys(this as SuggestModal<unknown>);
		this.scope.register([], "Tab", () => {
			const row = (this as any).chooser?.values?.[(this as any).chooser?.selectedItem] as Row | undefined;
			if (row && row.type === "narrow") this.narrow(row.name);
			return false;
		});
	}

	private narrow(owner: string): void {
		this.owner = owner;
		this.setPlaceholder(`New note for… (${owner}'s)`);
		this.inputEl.value = "";
		this.inputEl.dispatchEvent(new Event("input"));
	}

	getSuggestions(query: string): Row[] {
		const pool: Row[] = this.owner ? narrowTo(this.entries, this.owner) : this.entries;
		// Typed: the categories too, such as "Study Note" for a note that isn't for anything.
		const kinds: Row[] = query.trim() && !this.owner ? this.host.kinds().map((kind) => ({ type: "kind", kind })) : [];
		const found = rank(query, [...pool, ...kinds], (r) => (r.type === "kind" ? r.kind.name : (r as Entry).search));
		const rows: Row[] = [];
		if (!query.trim() && !this.owner) rows.push({ type: "plain" });
		rows.push(...found);
		const typed = query.trim().toLowerCase();
		// Only when nothing is typed, or the search is for it; first when its name is typed.
		if (!this.owner && rank(query, [0], () => "Content note video podcast article youtube link").length) {
			if (typed && "content note".startsWith(typed)) rows.unshift({ type: "content" });
			else rows.push({ type: "content" });
		}
		const exact =
			this.entries.some((e) => e.name.toLowerCase() === typed) ||
			this.host.kinds().some((k) => k.name.toLowerCase() === typed) ||
			(!this.owner && (typed === "content" || typed === "content note"));
		if (query.trim() && !exact) rows.push({ type: "create", name: query.trim() });
		return rows;
	}

	renderSuggestion(row: Row, el: HTMLElement): void {
		el.addClass("lahza-context");
		const name = el.createDiv({ attr: { dir: "auto" } });
		const detail = el.createDiv({ cls: "lahza-context-detail" });
		if (row.type === "plain") (name.setText("Plain note"), detail.setText("No book, course or project"));
		else if (row.type === "content") (name.setText("Content note"), detail.setText("A video, podcast or article, with its link"));
		else if (row.type === "create") (name.setText(`Create "${row.name}"…`), detail.setText("A new book, course, project, person or company"));
		else if (row.type === "kind") (name.setText(row.kind.name), detail.setText(row.kind.category ? "Category" : "Note"));
		else (name.setText(row.name), detail.setText(row.type === "narrow" ? `${row.detail} · Tab to see them` : row.detail));
	}

	onChooseSuggestion(row: Row): void {
		const { host } = this;
		if (row.type === "plain") host.run(host.startNote({}));
		else if (row.type === "content") host.run(host.startContent());
		else if (row.type === "create") host.create(row.name);
		else if (row.type === "kind") host.run(host.startKind(row.kind));
		else if (row.type === "narrow") window.setTimeout(() => new ContextMenu(this.app, host).openFor(row.name), 0);
		else host.run(host.startNote(asLinks(row.properties)));
	}

	openFor(owner: string): void {
		this.open();
		this.narrow(owner);
	}
}

/** What the menu needs from the plugin. */
export interface ContextHost {
	entries(): Entry[];
	/** Note kinds to offer as categories; the content kind has its own row. */
	kinds(): NoteKind[];
	startKind(kind: NoteKind): Promise<void>;
	startNote(properties: Record<string, unknown>): Promise<void>;
	startContent(): Promise<void>;
	create(name: string): void;
	run(work: Promise<void>): void;
}

interface Choice {
	label: string;
	detail?: string;
	/** A page, a name for a new one, or null for "none". */
	value: TFile | { create: string; category: string } | null;
}

/** Picks one page, offers to make it, or to skip. */
class Pick extends SuggestModal<Choice> {
	private choices: Choice[];
	private extra: (query: string) => Choice[];
	private done: (choice: Choice | undefined) => void;
	private chosen = false;
	/** The first page stays above "none". */
	first: boolean;

	constructor(app: App, title: string, choices: Choice[], extra: (query: string) => Choice[], done: (choice: Choice | undefined) => void) {
		super(app);
		this.choices = choices;
		this.extra = extra;
		this.done = done;
		this.first = false;
		this.setPlaceholder(title);
		vimKeys(this as SuggestModal<unknown>);
	}

	getSuggestions(query: string): Choice[] {
		const extra = this.extra(query.trim());
		const found = rank(query, this.choices, (c) => `${c.label} ${c.detail ?? ""}`);
		// Nothing typed: "none" comes first, so Enter skips. Typed: the matches first.
		if (!query.trim()) return this.first ? [found[0], ...extra.filter((c) => c.value === null), ...found.slice(1)] : [...extra.filter((c) => c.value === null), ...found];
		// Typing the "none" option's words (skip, no team…) puts it first.
		const none = extra.filter((c) => c.value === null);
		const noneFirst = rank(query, none, (c) => c.label);
		if (noneFirst.length) return [...noneFirst, ...found, ...extra.filter((c) => c.value !== null)];
		return [...found, ...extra];
	}

	renderSuggestion(choice: Choice, el: HTMLElement): void {
		el.addClass("lahza-context");
		el.createDiv({ text: choice.label, attr: { dir: "auto" } });
		if (choice.detail) el.createDiv({ cls: "lahza-context-detail", text: choice.detail });
	}

	onChooseSuggestion(choice: Choice): void {
		this.chosen = true;
		this.done(choice);
	}

	onClose(): void {
		super.onClose();
		// Escape stops the whole flow; wait for a choice to land first.
		window.setTimeout(() => !this.chosen && this.done(undefined), 0);
	}
}

/** A name, typed. */
class NameModal extends Modal {
	private done: (name: string | undefined) => void;
	private title: string;

	constructor(app: App, title: string, done: (name: string | undefined) => void) {
		super(app);
		this.title = title;
		this.done = done;
	}

	onOpen(): void {
		this.setTitle(this.title);
		let value = "";
		let sent = false;
		const send = () => {
			if (sent || !value.trim()) return;
			sent = true;
			this.close();
			this.done(value.trim());
		};
		new Setting(this.contentEl).addText((t) => {
			t.onChange((v) => (value = v));
			t.inputEl.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), send()));
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		this.onClose = () => !sent && this.done(undefined);
	}
}

/** Making a new book, course, project, person or company, then a note for it. */
export class Creator {
	private app: App;
	private notes: Notes;
	private settings: () => LahzaSettings;
	private startNote: (properties: Record<string, unknown>) => Promise<void>;
	/** Pages made in this flow, before Obsidian has read them. */
	private made = new Map<string, string>();

	constructor(app: App, notes: Notes, settings: () => LahzaSettings, startNote: (properties: Record<string, unknown>) => Promise<void>) {
		this.app = app;
		this.notes = notes;
		this.settings = settings;
		this.startNote = startNote;
	}

	private kind(category: string): NoteKind | undefined {
		return this.settings().kinds.find((k) => k.category === category);
	}

	/** Asks what it is by letter, then the links it needs. */
	pickKind(name: string): void {
		const kinds = [CATEGORY.book, CATEGORY.course, CATEGORY.project, CATEGORY.person, CATEGORY.company]
			.map((c) => this.kind(c))
			.filter((k): k is NoteKind => Boolean(k));
		new KindMenu(this.app, kinds, null, (kind) => this.make(kind.category ?? "", name).catch((e) => this.notes.report(e)), `"${name}" is a…`).open();
	}

	/** From the command palette: no name typed yet. */
	ask(category: string): void {
		new NameModal(this.app, `New ${category.toLowerCase()}`, (name) => name && this.make(category, name).catch((e) => this.notes.report(e))).open();
	}

	private pick(title: string, categories: string[], query: string, none: string, first?: string): Promise<Choice | undefined> {
		const choices: Choice[] = categories.flatMap((c) => this.notes.pages(c).map(({ file }) => ({ label: file.basename, detail: c, value: file })));
		// A page that should lead the list, such as Me for whose project it is.
		const lead = choices.findIndex((c) => c.label === first);
		if (lead > 0) choices.unshift(...choices.splice(lead, 1));
		const extra = (q: string): Choice[] => [
			...(q && !choices.some((c) => c.label.toLowerCase() === q.toLowerCase())
				? categories.filter((c) => c !== CATEGORY.course).map((c) => ({ label: `New ${c.toLowerCase()}: ${q}`, value: { create: q, category: c } }))
				: []),
			{ label: none, value: null },
		];
		return new Promise((resolve) => {
			const modal = new Pick(this.app, title, choices, extra, resolve);
			modal.first = lead >= 0;
			modal.open();
			if (query) {
				modal.inputEl.value = query;
				modal.inputEl.dispatchEvent(new Event("input"));
			}
		});
	}

	/** The page's name: an existing one, or a new page made now. */
	private async page(choice: Choice | undefined): Promise<string | null | undefined> {
		if (choice === undefined) return undefined;
		if (choice.value === null) return null;
		if ("create" in choice.value) return (await this.makePage(choice.value.category, choice.value.create, {})).basename;
		return choice.value.basename;
	}

	private async makePage(category: string, name: string, properties: Record<string, unknown>): Promise<TFile> {
		const kind = this.kind(category);
		if (!kind) throw new Error(`No template for ${category}`);
		const free = this.notes.freeName(name);
		this.made.set(free, category);
		return this.notes.create(this.notes.path(kind.folder, free), await this.notes.content(kind.template, free, properties));
	}

	private async make(category: string, name: string): Promise<void> {
		const link = (n: string) => `[[${n}]]`;
		if (category === CATEGORY.course) {
			const book = await this.page(await this.pick("Which book? (or none)", [CATEGORY.book], name, "No book: a course with its own name"));
			if (book === undefined) return;
			const teacher = await this.page(await this.pick("Who teaches it? (or nobody)", [CATEGORY.person], "", "No teacher"));
			if (teacher === undefined) return;
			if (book && teacher) {
				const course = await this.makePage(category, courseName(book, teacher), { book: link(book), teacher: link(teacher) });
				return this.startFor([this.contextOf(course.basename, category, { book, teacher }), ...this.known(book, teacher)]);
			}
			if (book) return this.startNote({ topics: [link(book)] });
			const course = await this.makePage(category, name, teacher ? { teacher: link(teacher) } : {});
			return this.startFor([this.contextOf(course.basename, category, { teacher: teacher ?? undefined }), ...this.known(teacher)]);
		}
		if (category === CATEGORY.project) {
			const owner = await this.page(await this.pick("Whose project? (Me for your own)", [CATEGORY.person, CATEGORY.company], "", "Skip", ME));
			if (owner === undefined) return;
			const team = await this.page(await this.pick("Built as part of which team? (or none)", [CATEGORY.company], "", "No team"));
			if (team === undefined) return;
			const props: Record<string, unknown> = {};
			if (owner) props.owner = link(owner);
			if (team) props.team = link(team);
			const project = await this.makePage(category, name, props);
			return this.startFor([this.contextOf(project.basename, category, { owner: owner ?? undefined, team: team ?? undefined }), ...this.known(owner, team)]);
		}
		const page = await this.makePage(category, name, {});
		if (category === CATEGORY.person) return this.startNote({ people: [link(page.basename)] });
		return this.startNote({ topics: [link(page.basename)] });
	}

	private contextOf(name: string, category: string, links: Partial<ContextPage>): ContextPage {
		return { path: `${name}.md`, name, aliases: [], category, ...links };
	}

	/** The linked pages, so a new project knows whether its owner is a person or a company. */
	private known(...names: (string | null | undefined)[]): ContextPage[] {
		return names
			.filter((n): n is string => Boolean(n) && n !== ME)
			.map((n) => {
				const file = this.app.metadataCache.getFirstLinkpathDest(n, "");
				const category = this.made.get(n) ?? [CATEGORY.person, CATEGORY.company, CATEGORY.book].find((c) => file && this.notes.inCategory(file, c));
				return { path: file?.path ?? `${n}.md`, name: n, aliases: [], category: category ?? CATEGORY.person };
			});
	}

	private startFor(pages: ContextPage[]): Promise<void> {
		const entry = contextEntries(pages, () => 0).find((e) => e.type === "page" && e.name === pages[0].name);
		return this.startNote(entry ? asLinks(entry.properties) : {});
	}
}
