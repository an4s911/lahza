import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { getFrontMatterInfo, type KeymapEventHandler, MarkdownView, normalizePath, Notice, Platform, Plugin, Scope, setIcon, TFile } from "obsidian";
import { SelectionActions } from "./actions.ts";
import { calcExtension, closeVariableList, completeVariable } from "./calcEditor.ts";
import { prettyDates } from "./dateFields.ts";
import { CREATED, MODIFIED } from "./dates.ts";
import { dateSearch } from "./dateSearch.ts";
import { ConfirmMenu, KindMenu, PickMenu, SortMenu, type Sorting } from "./menus.ts";
import { ContextMenu, Creator, type ContextHost } from "./contextMenu.ts";
import { CATEGORY, type ContextPage, contextEntries } from "./contexts.ts";
import { cleanTitle, formatDateTime } from "./naming.ts";
import { CoursePairs } from "./coursePairs.ts";
import { Notes } from "./notes.ts";
import { RELATED, RelatedView } from "./related.ts";
import { DayMenu, insertDay, insertPage, insertTime, RelatedMenu, setPage } from "./inNote.ts";
import { dayFrom } from "./dateQuery.ts";
import { type AiTask, DEFAULT_SETTINGS, type LahzaSettings, LahzaSettingTab } from "./settings.ts";
import { plain } from "./selection.ts";
import { tickOrder } from "./tickOrder.ts";
import { settleChange, weekName } from "./todos.ts";
import { foldKeys, listOpenLine, spaceKeys, titleVim, topKeys } from "./vimExtras.ts";
import { navKeys } from "./navKeys.ts";
import { firstWordsName } from "./titles.ts";
import { chat } from "./ai.ts";
import { type ChatMessage, decisionMessages, kindMessages, projectMessages, readItems, readKinds, readProjects, readTitle, titleMessages, todoMessages } from "./aiPrompts.ts";
import { addNoteTodos, noteTodos } from "./noteTodos.ts";
import { registerTodoList } from "./todoList.ts";
import { asLinks } from "./contexts.ts";
import { decisionLinks } from "./decisionLinks.ts";

const LEAVE_DELAY_MS = 2000;

export default class LahzaPlugin extends Plugin {
	settings: LahzaSettings = { ...DEFAULT_SETTINGS };
	notes = new Notes(this.app, () => this.settings);
	pairs = new CoursePairs(this.app, this.notes);
	private actions = new SelectionActions(this);
	private creator = new Creator(this.app, this.notes, () => this.settings, (p) => this.startPlain(p));
	private currentPath: string | null = null;
	/** Note body when it was opened, to tell whether it changed by the time it's left. */
	private openedBodies = new Map<string, string>();
	private vimMapped: string[] = [];
	/** Editor extensions for math; emptied when math is off. */
	private mathExtensions: Extension[] = [];
	/** Ctrl+N / Ctrl+P / Ctrl+E handlers added to each markdown view's keys. */
	private completionKeys = new Map<Scope, KeymapEventHandler[]>();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new LahzaSettingTab(this.app, this));
		this.registerEditorExtension(this.mathExtensions);
		this.registerEditorExtension(tickOrder(() => this.settings.weeklyTag));
		this.applyMathResults();
		this.registerEvent(this.app.workspace.on("layout-change", () => this.addCompletionKeys()));
		this.register(() => this.removeCompletionKeys());

		this.addCommand({
			id: "new-note",
			name: "New note",
			icon: "file-plus",
			callback: () => new KindMenu(this.app, this.settings.kinds, this.settings.plain, (kind) => this.run(this.notes.start(kind))).open(),
		});
		this.addCommand({ id: "new-note-for", name: "New note for…", icon: "file-symlink", callback: () => new ContextMenu(this.app, this.contextHost()).open() });
		this.addCommand({
			id: "set-kind",
			name: "Set what kind of note this is",
			icon: "shapes",
			callback: () => {
				const file = this.app.workspace.getActiveFile();
				if (!file) return new Notice("Open a note first.");
				new KindMenu(this.app, this.settings.kinds, null, (kind) => this.run(this.notes.setKind(file, kind)), `"${file.basename}" is a…`).open();
			},
		});
		this.addCommand({
			id: "course-name",
			name: "Course: name it after its book and teacher",
			icon: "pencil",
			callback: () => this.run(this.pairs.restore(this.app.workspace.getActiveFile())),
		});
		for (const category of [CATEGORY.book, CATEGORY.course, CATEGORY.project]) {
			this.addCommand({ id: `new-${category.toLowerCase()}`, name: `New ${category.toLowerCase()}`, icon: "file-plus", callback: () => this.creator.ask(category) });
		}
		this.addCommand({ id: "ai-title", name: "AI: title and description for this note", icon: "sparkles", callback: () => this.run(this.aiTitle("both")) });
		this.addCommand({ id: "ai-title-only", name: "AI: title for this note", icon: "sparkles", callback: () => this.run(this.aiTitle("title")) });
		this.addCommand({ id: "ai-description", name: "AI: description for this note", icon: "sparkles", callback: () => this.run(this.aiTitle("description")) });
		this.addCommand({ id: "ai-project", name: "AI: suggest a project for this note", icon: "briefcase", callback: () => this.run(this.aiProject()) });
		this.addCommand({ id: "week", name: "Open this week's to-dos", icon: "calendar-check", callback: () => this.run(this.openWeek()) });
		this.addCommand({ id: "sort", name: "Sort notes without a category", icon: "inbox", callback: () => this.run(this.sortNotes()) });
		this.addCommand({ id: "find-decisions", name: "Find decisions in this note", icon: "gavel", callback: () => this.run(this.findDecisions()) });
		this.addCommand({ id: "find-todos", name: "Find to-dos in this note", icon: "list-todo", callback: () => this.run(this.findTodos()) });
		registerTodoList(this);

		const { actions } = this;
		this.registerEditorExtension(actions.extension);
		const onSelection: [string, string, string, () => Promise<void>][] = [
			["d", "decision", "Decision from the selected text or this line", () => actions.decision()],
			["t", "to-do", "Todo from the selected text or this line", () => actions.todo()],
			["n", "person (name)", "Link the selected text to a person", () => actions.page("Person")],
			["j", "project", "Link the selected text to a project", () => actions.page("Project")],
			["l", "link", "Link the selected text to a note", () => actions.anyLink()],
		];
		const icons: Record<string, string> = { d: "gavel", t: "list-checks", n: "user", j: "briefcase", l: "link" };
		for (const [key, label, name, run] of onSelection) {
			this.addCommand({ id: `selection-${label.split(" ")[0]}`, name, icon: icons[key], editorCallback: () => this.run(run()) });
		}
		// The same actions in Obsidian's editor menu: right-click, or "Show context menu" on the phone.
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor) => {
				if (!editor.somethingSelected()) return;
				// Short names, as in the Space menu: "Decision", "To-do", "Person"…
				for (const [key, label, , run] of onSelection) {
					const title = label.replace(/ \(.*\)$/, "").replace(/^./, (c) => c.toUpperCase());
					menu.addItem((item) => item.setSection("lahza").setTitle(title).setIcon(icons[key]).onClick(() => this.run(run())));
				}
			}),
		);

		prettyDates(this);
		dateSearch(this);
		listOpenLine(this);
		foldKeys(this);
		navKeys(this);
		decisionLinks(this);
		spaceKeys(this, onSelection.map(([key, label, , run]) => ({ key, label, run: () => this.run(run()) })));
		topKeys(this, titleVim(this, () => this.vimMapped));

		this.registerView(RELATED, (leaf) => new RelatedView(leaf, this));
		this.registerHoverLinkSource(RELATED, { display: "Related notes", defaultMod: true });
		this.addCommand({ id: "related", name: "Show related notes", icon: "network", callback: () => this.run(this.showRelated()) });

		// To put in the note while typing; also what "/" shows with Slash commands on.
		this.addCommand({ id: "insert-person", name: "Person: link one here", icon: "user", editorCallback: () => insertPage(this, "Person", "people") });
		this.addCommand({ id: "insert-project", name: "Project: link one here", icon: "briefcase", editorCallback: () => insertPage(this, "Project", "topics") });
		this.addCommand({ id: "set-person", name: "Person: set for this note", icon: "user-plus", callback: () => setPage(this, "Person", "people") });
		for (const [id, word] of [["today", "today"], ["tomorrow", "tomorrow"], ["yesterday", "yesterday"]] as const) {
			this.addCommand({
				id: `date-${id}`,
				name: `Date: ${word}`,
				icon: "calendar",
				editorCallback: () => insertDay(this, dayFrom(word, new Date(), this.settings.weekStart)!),
			});
		}
		this.addCommand({ id: "date-pick", name: "Date: pick a day…", icon: "calendar-search", editorCallback: () => new DayMenu(this).open() });
		this.addCommand({ id: "time-now", name: "Now: date and time", icon: "clock", editorCallback: () => insertTime(this) });
		this.addCommand({
			id: "insert-related",
			name: "Related: link a related note here",
			icon: "network",
			editorCallback: (_editor, ctx) => {
				if (ctx.file) new RelatedMenu(this, ctx.file).open();
			},
		});

		// The ribbon: the ☰ menu on the phone, the left strip on the laptop. Each item runs the command of the same name.
		const ribbon: [string, string, string][] = [
			["file-plus", "New note for…", "new-note-for"],
			["calendar-check", "This week's to-dos", "week"],
			["sparkles", "AI: title and description", "ai-title"],
			["gavel", "Find decisions", "find-decisions"],
			["list-todo", "Find to-dos", "find-todos"],
			["network", "Related notes", "related"],
			["inbox", "Sort notes", "sort"],
		];
		for (const [icon, title, command] of ribbon) {
			this.addRibbonIcon(icon, title, () => (this.app as any).commands.executeCommandById(`${this.manifest.id}:${command}`));
		}

		this.app.workspace.onLayoutReady(() => {
			this.pairs.start();
			this.registerEvent(this.app.metadataCache.on("changed", (file) => this.run(this.pairs.changed(file))));
			this.registerEvent(this.app.vault.on("rename", (file, oldPath) => file instanceof TFile && this.pairs.renamed(file, oldPath)));
			this.addHeaderButtons();
			this.decorateEmptyTabs();
			this.registerEvent(this.app.workspace.on("layout-change", () => {
				this.addHeaderButtons();
				this.decorateEmptyTabs();
			}));
			this.applyVimEscape();
			this.addCompletionKeys();
			const active = this.app.workspace.getActiveFile();
			this.currentPath = active?.path ?? null;
			if (active) void this.rememberBody(active);
			this.registerEvent(this.app.workspace.on("file-open", (file) => this.onFileOpen(file)));
			this.keepOrderInReadingView();
			this.registerEvent(this.app.vault.on("delete", (f) => void this.openedBodies.delete(f.path)));
			this.registerEvent(
				this.app.vault.on("rename", (f, oldPath) => {
					if (this.currentPath === oldPath) this.currentPath = f.path;
					const opened = this.openedBodies.get(oldPath);
					if (opened === undefined) return;
					this.openedBodies.delete(oldPath);
					this.openedBodies.set(f.path, opened);
				}),
			);
			// Desktop only waits for these; on mobile the app can be closed without notice.
			this.registerEvent(
				this.app.workspace.on("quit", (tasks) => {
					const view = this.app.workspace.getActiveViewOfType(MarkdownView);
					const file = view?.file;
					if (!view || !file) return;
					tasks.add(async () => {
						await view.save(); // so the latest typing is on disk before the properties change
						await this.stampModified(file);
					});
				}),
			);
		});
	}

	onunload(): void {
		this.unmapVimEscape();
	}

	/** New tabs whose buttons were already changed. */
	private decoratedTabs = new WeakSet<object>();

	/**
	 * On each new (empty) tab: Lahza's buttons first, Obsidian's "Go to file" kept,
	 * and Obsidian's own new note, base and canvas buttons hidden.
	 */
	private decorateEmptyTabs(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("empty")) {
			const view = leaf.view as any;
			if (!view.actionListEl || typeof view.updateActions !== "function" || this.decoratedTabs.has(view)) continue;
			this.decoratedTabs.add(view);
			// Obsidian rebuilds the list when core plugins change, so change it after each rebuild.
			const rebuild = view.updateActions.bind(view);
			view.updateActions = () => {
				rebuild();
				this.fillEmptyTab(view.actionListEl);
			};
			this.fillEmptyTab(view.actionListEl);
		}
	}

	private fillEmptyTab(list: HTMLElement): void {
		for (const icon of ["lucide-square-pen", "lucide-layout-list", "lucide-layout-dashboard"]) {
			list.querySelector(`.empty-state-action .${icon}`)?.closest(".empty-state-action")?.remove();
		}
		const buttons: [string, string, () => unknown][] = [
			["file-plus", "New note for…", () => this.runCommand(`${this.manifest.id}:new-note-for`)],
			["calendar", "Today", () => this.runCommand("daily-notes")],
			["calendar-check", "This week's to-dos", () => this.runCommand(`${this.manifest.id}:week`)],
			["shapes", "Categories", () => this.app.workspace.openLinkText("Categories", "", false)],
		];
		for (const [icon, label, action] of buttons.reverse()) {
			const button = createDiv({ cls: ["text-icon-button", "tappable", "mod-pill", "empty-state-action"], attr: { tabIndex: 0, role: "button" } });
			setIcon(button.createSpan("text-button-icon"), icon);
			button.createSpan({ cls: "text-button-label", text: label });
			button.addEventListener("click", () => void action());
			button.addEventListener("keydown", (e) => {
				if (e.key !== "Enter" && e.key !== " ") return;
				e.preventDefault();
				void action();
			});
			list.prepend(button);
		}
	}

	private runCommand(id: string): void {
		(this.app as any).commands.executeCommandById(id);
	}

	/** Notes that already have the header button. */
	private withHeaderButton = new WeakSet<MarkdownView>();

	/** A button at the top of each note for "Set what kind of note this is" (Alt+T). */
	private addHeaderButtons(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (!(view instanceof MarkdownView) || this.withHeaderButton.has(view)) continue;
			this.withHeaderButton.add(view);
			const person = view.addAction("user-plus", "Person: set for this note", () => setPage(this, "Person", "people"));
			const button = view.addAction("shapes", "Set what kind of note this is", () =>
				(this.app as any).commands.executeCommandById(`${this.manifest.id}:set-kind`),
			);
			this.register(() => (button.remove(), person.remove()));
		}
	}

	/** Settings every device shares. It syncs with the vault; data.json, which holds the key, doesn't. */
	private get sharedPath(): string {
		return normalizePath(`${this.manifest.dir}/settings.json`);
	}

	async loadSettings(): Promise<void> {
		const own: Partial<LahzaSettings> = (await this.loadData())?.settings ?? {};
		const adapter = this.app.vault.adapter;
		let shared: Partial<LahzaSettings> | null = null;
		try {
			if (await adapter.exists(this.sharedPath)) shared = JSON.parse(await adapter.read(this.sharedPath));
		} catch {
			shared = null;
		}
		// The shared file wins; only the key stays on each device.
		const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS, ...own, ...(shared ?? {}), apiKey: own.apiKey ?? "" };
		merged.models = { ...DEFAULT_SETTINGS.models, ...own.models, ...shared?.models };
		// Settings older versions had are dropped.
		for (const key of Object.keys(merged)) if (!(key in DEFAULT_SETTINGS)) delete merged[key];
		this.settings = merged as unknown as LahzaSettings;
		if (!shared) await this.saveSettings();
	}

	async saveSettings(): Promise<void> {
		const { apiKey, ...shared } = this.settings;
		await this.app.vault.adapter.write(this.sharedPath, JSON.stringify(shared, null, "\t"));
		await this.saveData({ settings: { apiKey } });
	}

	private startPlain(properties: Record<string, unknown>): Promise<void> {
		const plainKind = this.settings.plain;
		if (!plainKind) throw new Error("No plain note kind in the settings");
		return this.notes.start(plainKind, properties);
	}

	private contextHost(): ContextHost {
		return {
			entries: () => this.contextEntries(),
			startNote: (p) => this.startPlain(p),
			kinds: () => this.settings.kinds.filter((k) => k.category !== "Content"),
			startKind: (kind) => this.notes.start(kind),
			startContent: async () => {
				const kind = this.settings.kinds.find((k) => k.category === "Content");
				if (!kind) throw new Error("No Content kind in the settings");
				await this.notes.start(kind);
			},
			create: (name) => this.creator.pickKind(name),
			run: (w) => this.run(w),
		};
	}

	/** Books, courses, projects and their people, most recently used first. */
	private contextEntries() {
		const { notes } = this;
		const categories = Object.values(CATEGORY) as string[];
		const pages: ContextPage[] = [];
		for (const file of notes.all()) {
			const category = categories.find((c) => notes.inCategory(file, c));
			if (!category) continue;
			const [name, ...aliases] = notes.names(file);
			pages.push({ path: file.path, name, aliases, category,
				teacher: notes.linkName(file, "teacher"), book: notes.linkName(file, "book"), owner: notes.linkName(file, "owner"), team: notes.linkName(file, "team") });
		}
		// Each note's links in topics and people, with when it was made.
		const uses: [Set<string>, number][] = notes.all().map((f) => [new Set([...notes.linked(f, "topics"), ...notes.linked(f, "people")].map((l) => l.path)), f.stat.ctime]);
		const lastUsed = (targets: string[]) => Math.max(0, ...uses.filter(([links]) => targets.every((t) => links.has(t))).map(([, t]) => t));
		return contextEntries(pages, lastUsed);
	}

	private run(work: Promise<void>): void {
		work.catch((e) => this.notes.report(e));
	}

	// ---- To-dos, decisions and sorting ---------------------------------------

	/** Makes a week's list, with a link to the list before it. */
	async makeWeek(template: string, path: string): Promise<TFile> {
		const name = path.replace(/\.md$/, "");
		const content = await this.notes.content(template, name);
		const before = this.notes
			.all()
			.map((f) => f.basename)
			.filter((n) => /^\d{4}-W\d{2}$/.test(n) && n < name)
			.sort()
			.pop();
		return this.notes.create(path, before ? content.replace(/^Last week:[ \t]*$/m, () => `Last week: [[${before}]]`) : content);
	}

	private async openWeek(): Promise<void> {
		const path = this.notes.path("", weekName(new Date(), this.settings.weekStart));
		const file = this.app.vault.getAbstractFileByPath(path);
		await this.app.workspace
			.getLeaf(false)
			.openFile(file instanceof TFile ? file : await this.makeWeek(this.settings.weeklyTemplate, path));
	}

	/** Notes with no category, tag or topic, and a suggested kind for each. */
	private async sortNotes(): Promise<void> {
		const sortings: Sorting[] = [];
		for (const note of this.notes.all()) {
			const fm = this.app.metadataCache.getFileCache(note)?.frontmatter;
			if (fm?.categories?.length || fm?.topics?.length || this.notes.tags(note).length) continue;
			const text = plain(this.body(await this.app.vault.cachedRead(note)));
			sortings.push({ note, text: text.slice(0, 120), kind: null, full: text } as Sorting & { full: string });
		}
		if (!sortings.length) {
			new Notice("Every note has a category.");
			return;
		}
		// AI suggestions for notes that have text.
		const sendable = sortings.map((s, id) => ({ id, text: (s as Sorting & { full: string }).full })).filter((n) => n.text.trim());
		if (this.settings.apiKey && sendable.length) {
			new Notice("Asking the AI for suggestions…");
			const names = this.settings.kinds.map((k) => k.name);
			try {
				const kinds = readKinds(await this.ask("kinds", kindMessages(sendable, names), 400), names);
				for (const [id, name] of kinds) if (sortings[id]) sortings[id].kind = this.settings.kinds.find((k) => k.name === name) ?? null;
			} catch (e) {
				this.notes.report(e);
			}
		}
		sortings.sort((a, b) => this.notes.date(b.note).localeCompare(this.notes.date(a.note)));
		new SortMenu(this.app, sortings, this.settings.kinds, async (chosen) => {
			for (const { note, kind } of chosen) if (kind) await this.notes.addKind(note, kind);
			new Notice(`Sorted ${chosen.length} ${chosen.length === 1 ? "note" : "notes"}.`);
		}).open();
	}

	/** Reading view changes the file itself, so the editor doesn't see the tick. */
	private keepOrderInReadingView(): void {
		const before = new Map<string, string>();
		const remember = async (file: TFile | null) => {
			if (file && this.notes.tags(file).includes(this.settings.weeklyTag)) before.set(file.path, await this.app.vault.read(file));
		};
		void remember(this.app.workspace.getActiveFile());
		this.registerEvent(this.app.workspace.on("file-open", (file) => this.run(remember(file))));
		const update = async (file: TFile) => {
			const old = before.get(file.path);
			if (old === undefined) return;
			const reading = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (reading?.file === file && reading.getMode() === "preview") await this.app.vault.process(file, (now) => settleChange(old, now));
			before.set(file.path, await this.app.vault.read(file));
		};
		this.registerEvent(this.app.vault.on("modify", (file) => file instanceof TFile && this.run(update(file))));
	}

	/** Decisions the AI finds, other than the ones already made from this note. Each picked one gets its own note. */
	private async findDecisions(): Promise<void> {
		const file = this.app.workspace.getActiveFile();
		if (!file || !this.notes.isNote(file)) return;
		const body = this.body(await this.app.vault.cachedRead(file));
		if (!this.sendable(body)) return;
		const links = this.app.metadataCache.resolvedLinks;
		const taken = this.notes.pages("Decision").filter((p) => links[p.file.path]?.[file.path]).map((p) => p.file.basename);
		new Notice("Asking the AI for decisions…");
		const found = this.items(await this.ask("decisions", decisionMessages(body, taken), 1000), "decisions", taken);
		if (!found.length) return void new Notice(taken.length ? "The AI found no other decisions in this note." : "The AI found no decisions in this note.");
		new PickMenu(this.app, "Decisions in this note", found, "Make decision notes", (chosen) => this.run(this.actions.decisionNotes(file, chosen))).open();
	}

	/** To-dos the AI finds. The picked ones go in the note's "To-dos" section, which the project page lists. */
	private async findTodos(): Promise<void> {
		const file = this.app.workspace.getActiveFile();
		if (!file || !this.notes.isNote(file)) return;
		const body = this.body(await this.app.vault.cachedRead(file));
		if (!this.sendable(body)) return;
		const taken = noteTodos(body).map((t) => t.text);
		new Notice("Asking the AI for to-dos…");
		const found = this.items(await this.ask("todos", todoMessages(body, taken.length > 0), 2000), "todos", taken);
		if (!found.length) return void new Notice(taken.length ? "The AI found no other to-dos in this note." : "The AI found no to-dos in this note.");
		new PickMenu(this.app, "To-dos in this note", found, "Add to the note", (chosen) => {
			if (!chosen.length) return;
			this.run(this.app.vault.process(file, (content) => addNoteTodos(content, chosen)).then(() => {
				new Notice(chosen.length === 1 ? "To-do added." : `${chosen.length} to-dos added.`);
			}));
		}).open();
	}

	// ---- AI, only when you press its key ----------------------------------------

	/** A reply cut off in the middle isn't the same as finding nothing. */
	private items(reply: string, field: "decisions" | "todos", taken: string[]): string[] {
		const items = readItems(reply, field, taken);
		if (!items) throw new Error("The AI's reply was cut off. Try again.");
		return items;
	}

	private ask(task: AiTask, messages: ChatMessage[], maxTokens: number): Promise<string> {
		return chat(this.settings.apiKey, this.settings.models[task] || this.settings.model, messages, maxTokens);
	}

	/** Empty notes aren't sent. */
	private sendable(body: string): boolean {
		if (body.trim()) return true;
		new Notice("This note is empty.");
		return false;
	}

	/** A title, a one-line description, or both. The day stays at the start of a name that has one. */
	private async aiTitle(what: "title" | "description" | "both"): Promise<void> {
		const file = this.app.workspace.getActiveFile();
		if (!file || !this.notes.isNote(file)) return;
		const body = this.body(await this.app.vault.cachedRead(file));
		if (!this.sendable(body)) return;
		new Notice(what === "description" ? "Asking the AI for a description…" : "Asking the AI for a title…");
		const result = readTitle(await this.ask("titles", titleMessages(body), 200));
		if (!result) throw new Error("The AI gave no title.");
		if (what !== "title" && !result.description) throw new Error("The AI gave no description.");
		const day = /^\d{1,2}(?:st|nd|rd|th) [A-Z][a-z]{2} \d{4}/.exec(file.basename)?.[0];
		const fields = [
			...(what !== "description" ? [{ name: "Title", value: day ? `${day} ${result.title}` : result.title }] : []),
			...(what !== "title" ? [{ name: "Description", value: result.description }] : []),
		];
		const save = async (values: string[]) => {
			const title = what !== "description" ? cleanTitle(values[0]) : "";
			const description = what !== "title" ? values[values.length - 1] : "";
			if (description) await this.app.fileManager.processFrontMatter(file, (fm) => (fm.description = description));
			if (title && title !== file.basename) {
				const free = this.notes.freeName(title);
				await this.app.fileManager.renameFile(file, file.parent && file.parent.path !== "/" ? `${file.parent.path}/${free}.md` : `${free}.md`);
			}
			new Notice(title ? `Title: ${title}` : `Description: ${description}`);
		};
		if (this.settings.confirmAi) new ConfirmMenu(this.app, fields, (values) => this.run(save(values))).open();
		else await save(fields.map((f) => f.value));
	}

	/** Suggests projects; the one you pick goes in topics, with its owner and team. */
	private async aiProject(): Promise<void> {
		const file = this.app.workspace.getActiveFile();
		if (!file || !this.notes.isNote(file)) return;
		const body = this.body(await this.app.vault.cachedRead(file));
		if (!this.sendable(body)) return;
		const entries = this.contextEntries().filter((e) => e.type === "page" && e.detail.startsWith("Project"));
		if (!entries.length) return void new Notice("No projects yet.");
		new Notice("Asking the AI for a project…");
		const picked = readProjects(await this.ask("projects", projectMessages(body, entries.map((e) => e.name)), 200), entries.map((e) => e.name));
		if (!picked.length) return void new Notice("The AI found no project that fits.");
		const kinds = picked.map((name, i) => ({ key: String(i + 1), name, template: "", folder: "", date: "" as const }));
		new KindMenu(this.app, kinds, null, (kind) => {
			const entry = entries.find((e) => e.name === kind.name);
			if (!entry) return;
			const add = asLinks(entry.properties);
			this.run(this.app.fileManager.processFrontMatter(file, (fm) => {
				for (const [key, links] of Object.entries(add)) {
					const now: string[] = Array.isArray(fm[key]) ? fm[key] : fm[key] ? [fm[key]] : [];
					fm[key] = [...now, ...links.filter((l) => !now.includes(l))];
				}
			}));
		}, "Which project is this note for?").open();
	}

	private async showRelated(): Promise<void> {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(RELATED)[0] ?? workspace.getRightLeaf(false);
		await leaf?.setViewState({ type: RELATED, active: true });
		if (leaf) await workspace.revealLeaf(leaf);
	}

	// ---- Vim -------------------------------------------------------------

	applyVimEscape(): void {
		this.unmapVimEscape();
		const vim = (window as any).CodeMirrorAdapter?.Vim;
		if (!vim) return;
		this.vimMapped = this.settings.vimEscape
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		for (const keys of this.vimMapped) vim.map(keys, "<Esc>", "insert");
	}

	private unmapVimEscape(): void {
		const vim = (window as any).CodeMirrorAdapter?.Vim;
		for (const keys of this.vimMapped) {
			try {
				vim?.unmap(keys, "insert");
			} catch {
				// Already unmapped.
			}
		}
		this.vimMapped = [];
	}

	// ---- Math --------------------------------------------------------------

	applyMathResults(): void {
		this.mathExtensions.length = 0;
		if (this.settings.mathResults !== "off") {
			this.mathExtensions.push(
				calcExtension({
					insert: () => this.settings.mathResults === "insert",
					cursorTooltips: Platform.isMobile,
				}),
			);
		}
		this.app.workspace.updateOptions();
	}

	/**
	 * Obsidian checks hotkeys before the editor sees a key, so a hotkey on
	 * Ctrl+N (such as a new note command) or Ctrl+E (reading view, by default)
	 * would win over completion. The view's own keys are checked first, so
	 * Ctrl+N / Ctrl+P / Ctrl+E go there: completion takes them when it applies
	 * (Ctrl+E only while the list is open), otherwise they pass on to the
	 * hotkeys as before.
	 */
	private addCompletionKeys(): void {
		const open = new Set<Scope>();
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) continue;
			const scope = view.scope ?? (view.scope = new Scope(this.app.scope));
			open.add(scope);
			if (this.completionKeys.has(scope)) continue;
			const run = { n: (cm: EditorView) => completeVariable(cm, true), p: (cm: EditorView) => completeVariable(cm, false), e: closeVariableList };
			const handlers = (["n", "p", "e"] as const).map((key) =>
				scope.register(["Ctrl"], key, (evt, ctx) => {
					const cm = (view.editor as unknown as { cm?: EditorView }).cm;
					if (this.settings.mathResults !== "off" && cm?.hasFocus && run[key](cm)) return false;
					// Not ours: let the parent keys (and the hotkeys) have it.
					const parent = (scope as unknown as { parent?: Scope }).parent ?? this.app.scope;
					return (parent as unknown as { handleKey(evt: KeyboardEvent, ctx: unknown): unknown }).handleKey(evt, ctx);
				}),
			);
			this.completionKeys.set(scope, handlers);
		}
		// Forget views that were closed.
		for (const scope of this.completionKeys.keys()) if (!open.has(scope)) this.completionKeys.delete(scope);
	}

	private removeCompletionKeys(): void {
		for (const [scope, handlers] of this.completionKeys) for (const h of handlers) scope.unregister(h);
		this.completionKeys.clear();
	}

	// ---- Modified dates -------------------------------------------------

	private async rememberBody(file: TFile): Promise<void> {
		if (!this.notes.isNote(file) || this.openedBodies.has(file.path)) return;
		this.openedBodies.set(file.path, this.body(await this.app.vault.read(file)));
	}

	/**
	 * Sets `modified` to now if the body changed since the note was opened, and
	 * fills in a missing `created` (e.g. a note made with Obsidian's own button).
	 */
	private async stampModified(file: TFile): Promise<void> {
		const opened = this.openedBodies.get(file.path);
		this.openedBodies.delete(file.path);
		if (opened === undefined || !this.notes.isNote(file)) return;
		const body = this.body(await this.app.vault.read(file));
		if (body === opened) return;

		const now = formatDateTime(new Date());
		const created = formatDateTime(new Date(file.stat.ctime));
		await this.app.fileManager.processFrontMatter(file, (fm) => {
			if (!fm[CREATED]) fm[CREATED] = created < now ? created : now;
			fm[MODIFIED] = now;
		});
	}

	private onFileOpen(file: TFile | null): void {
		const previous = this.currentPath;
		this.currentPath = file?.path ?? null;
		if (file) void this.rememberBody(file);
		if (!previous || previous === this.currentPath) return;
		window.setTimeout(() => {
			if (this.currentPath === previous) return; // came back to it
			const left = this.app.vault.getAbstractFileByPath(previous);
			if (left instanceof TFile) this.run(this.stampModified(left).then(() => this.firstWords(left)));
		}, LEAVE_DELAY_MS);
	}

	/** A note left with only its date as the name gets its first words. */
	private async firstWords(file: TFile): Promise<void> {
		if (!this.settings.firstWordsTitle || !this.notes.isNote(file)) return;
		const name = firstWordsName(file.basename, this.body(await this.app.vault.cachedRead(file)));
		if (!name) return;
		const free = this.notes.freeName(name);
		await this.app.fileManager.renameFile(file, file.parent && file.parent.path !== "/" ? `${file.parent.path}/${free}.md` : `${free}.md`);
	}

	private body(content: string): string {
		return content.slice(getFrontMatterInfo(content).contentStart).trim();
	}
}
