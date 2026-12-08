// Select text and press a key: it becomes a decision, a to-do or a link.

import { invertedEffects, isolateHistory } from "@codemirror/commands";
import { type ChangeSpec, type Extension, StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { MarkdownView, Notice, TFile } from "obsidian";
import { formatDate } from "./naming.ts";
import type LahzaPlugin from "./main.ts";
import { PageMenu } from "./menus.ts";
import { cleanTitle } from "./naming.ts";
import { capital, capitals, linkFor, matchNames, type Piece, pieces, plain } from "./selection.ts";
import type { NoteKind } from "./settings.ts";
import { addTodo, removeTodo, weekName } from "./todos.ts";

/** Something that happens outside the open note, and is undone together with its text. */
type Outside =
	| { what: "page"; path: string; content: string }
	| { what: "todo"; path: string; text: string };

const doIt = StateEffect.define<Outside>();
const undoIt = StateEffect.define<Outside>();

interface Target {
	cm: EditorView;
	file: TFile;
	/** Selected lines; offsets are in the document. */
	pieces: Piece[];
}

export class SelectionActions {
	readonly extension: Extension;
	private plugin: LahzaPlugin;
	private queue: Promise<void> = Promise.resolve();

	constructor(plugin: LahzaPlugin) {
		this.plugin = plugin;
		this.extension = [
			invertedEffects.of((tr) =>
				tr.effects.flatMap((e) => (e.is(doIt) ? [undoIt.of(e.value)] : e.is(undoIt) ? [doIt.of(e.value)] : [])),
			),
			EditorView.updateListener.of((update) => {
				for (const tr of update.transactions) {
					for (const e of tr.effects) {
						if (e.is(doIt)) this.later(() => this.perform(e.value));
						if (e.is(undoIt)) this.later(() => this.revert(e.value));
					}
				}
			}),
		];
	}

	private later(run: () => Promise<void>): void {
		this.queue = this.queue.then(run).catch((e) => this.plugin.notes.report(e));
	}

	// ---- The four keys ---------------------------------------------------

	async decision(target = this.target(true)): Promise<void> {
		const { notes, app } = this.plugin;
		const kind = this.kind("Decision");
		if (!target || !kind) return;
		const { file } = target;
		const about = await this.about(target);
		const changes: ChangeSpec[] = [];
		const outside: Outside[] = [];
		const taken = new Set<string>();
		for (const piece of target.pieces) {
			const wanted = cleanTitle(capital(plain(piece.text)), 120);
			if (!wanted) continue;
			const same = notes.pages("Decision").find((p) => p.file.basename.toLowerCase() === wanted.toLowerCase());
			let name = same?.file.basename ?? notes.freeName(wanted);
			if (taken.has(name)) name = `${name} 2`;
			taken.add(name);
			if (!same) {
				const content = await notes.content(kind.template, name, about(piece));
				const source = app.metadataCache.fileToLinktext(file, "");
				outside.push({
					what: "page",
					path: notes.path(kind.folder, name),
					content: content.replace(/^Decided in[ \t]*$/m, () => `Decided in [[${source}]]`),
				});
			}
			changes.push({ from: piece.from, to: piece.to, insert: linkFor(name, piece.text) });
		}
		this.apply(target, changes, outside);
		if (outside.length) new Notice(outside.length === 1 ? "Decision note made." : `${outside.length} decision notes made.`);
	}

	async todo(target = this.target(true)): Promise<void> {
		const { notes, app, settings } = this.plugin;
		if (!target) return;
		const name = weekName(new Date(), settings.weekStart);
		const path = notes.path("", name);
		if (target.file.path === path) {
			new Notice("This is already this week's list.");
			return;
		}
		const source = app.metadataCache.fileToLinktext(target.file, "");
		this.apply(target, [], target.pieces.map((p) => ({ what: "todo", path, text: `${p.text} ([[${source}]])` })));
		new Notice(target.pieces.length === 1 ? "Added to this week's to-dos." : `${target.pieces.length} to-dos added to this week's list.`);
	}

	/** Links the text to the person or project it names, or makes the page. */
	async page(category: string): Promise<void> {
		const target = this.target();
		const kind = this.kind(category);
		if (!target || !kind) return;
		const { notes, app } = this.plugin;
		for (const piece of target.pieces.slice(0, 1)) {
			const found = matchNames(piece.text, notes.pages(category)).map((p) => p.file);
			const title = cleanTitle(capitals(plain(piece.text)));
			if (!title) return;
			const link = async (page: TFile | string) => {
				if (page instanceof TFile) return this.link(target, piece, page.basename);
				const name = notes.freeName(page);
				const content = await notes.content(kind.template, name);
				this.link(target, piece, name, [{ what: "page", path: notes.path(kind.folder, name), content }]);
				new Notice(`New page: ${name}`);
			};
			if (found.length === 1) void link(found[0]);
			else if (!found.length) void link(title).catch((e) => notes.report(e));
			else new PageMenu(app, found, title, "New page", (page) => void link(page).catch((e) => notes.report(e))).open();
		}
	}

	/** Links the text to any note. */
	async anyLink(): Promise<void> {
		const target = this.target();
		if (!target) return;
		const { notes, app } = this.plugin;
		const piece = target.pieces[0];
		const all = notes.all().filter((f) => f !== target.file).map((file) => ({ file, names: notes.names(file) }));
		const found = matchNames(piece.text, all).map((p) => p.file);
		const exact = found.filter((f) => notes.names(f).some((n) => n.toLowerCase() === plain(piece.text).toLowerCase()));
		if (exact.length === 1) {
			this.link(target, piece, exact[0].basename);
			return;
		}
		const newest = found.sort((a, b) => notes.date(b).localeCompare(notes.date(a)));
		new PageMenu(app, newest, capital(plain(piece.text)), "Link to a page that doesn't exist yet", (page) =>
			this.link(target, piece, typeof page === "string" ? page : page.basename),
		).open();
	}

	/** Makes decision notes from whole lines of the open note. */
	/** Decision notes for what the AI found. The note itself isn't changed; each decision links back to it. */
	async decisionNotes(file: TFile, decisions: string[]): Promise<void> {
		const { notes, app } = this.plugin;
		const kind = this.kind("Decision");
		if (!kind) return void new Notice("No note kind has the Decision category.");
		const about = await this.about({ file });
		const source = app.metadataCache.fileToLinktext(file, "");
		let made = 0;
		for (const text of decisions) {
			const wanted = cleanTitle(capital(plain(text)), 120);
			if (!wanted || notes.pages("Decision").some((p) => p.file.basename.toLowerCase() === wanted.toLowerCase())) continue;
			const name = notes.freeName(wanted);
			const content = await notes.content(kind.template, name, about({ text, from: 0, to: 0 } as Piece));
			await notes.create(notes.path(kind.folder, name), content.replace(/^Decided in[ 	]*$/m, () => `Decided in [[${source}]]`));
			made++;
		}
		new Notice(made === 1 ? "Decision note made." : `${made} decision notes made.`);
	}

	// ---- Helpers ---------------------------------------------------------

	private cm(view: MarkdownView | null): EditorView | null {
		return (view?.editor as unknown as { cm?: EditorView } | undefined)?.cm ?? null;
	}

	private kind(category: string): NoteKind | undefined {
		return this.plugin.settings.kinds.find((k) => k.category === category);
	}

	/** The selected lines; with `line`, the line the cursor is on when nothing is selected. */
	private target(line = false): Target | null {
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		const cm = this.cm(view);
		if (!view?.file || !cm) return null;
		let { from, to } = cm.state.selection.main;
		if (from === to && line) ({ from, to } = cm.state.doc.lineAt(from));
		const found = pieces(cm.state.sliceDoc(from, to)).map((p) => ({ ...p, from: p.from + from, to: p.to + from }));
		if (found.length) return { cm, file: view.file, pieces: found };
		new Notice(line ? "This line is empty." : "Select some text first.");
		return null;
	}

	/** Properties for a decision: the note's people and projects, and those linked in the line itself. */
	private async about({ file }: { file: TFile }): Promise<(piece: Piece) => Record<string, unknown>> {
		const { notes, app } = this.plugin;
		const day = notes.date(file).slice(0, 10) || formatDate(new Date());
		const isPerson = (f: TFile) => notes.inCategory(f, "Person");
		const isProject = (f: TFile) => notes.inCategory(f, "Project");
		return (piece) => {
			const inLine = [...piece.text.matchAll(/\[\[([^\]|#]+)/g)]
				.map((m) => app.metadataCache.getFirstLinkpathDest(m[1], file.path))
				.filter((f): f is TFile => f !== null);
			const links = (files: TFile[]) => [...new Set(files.map((f) => `[[${f.basename}]]`))];
			return {
				date: day,
				people: links([...notes.linked(file, "people"), ...[file, ...inLine].filter(isPerson)]),
				topics: links([...notes.linked(file, "topics"), ...[file, ...inLine].filter(isProject)]),
			};
		};
	}

	private link(target: Target, piece: Piece, name: string, outside: Outside[] = []): void {
		this.apply({ ...target, pieces: [piece] }, [{ from: piece.from, to: piece.to, insert: linkFor(name, piece.text) }], outside);
	}

	/** One step in the editor's history, with everything that happens outside this note. */
	private apply({ cm, file, pieces: [{ from: first }] }: Target, changes: ChangeSpec[], outside: Outside[]): void {
		const vim = (window as any).CodeMirrorAdapter?.Vim;
		const adapter = (cm as any).cm;
		if (adapter?.state?.vim?.visualMode) vim?.exitVisualMode?.(adapter);
		if (this.plugin.app.workspace.getActiveFile() !== file) return;
		const set = cm.state.changes(changes);
		// On the new link, so Alt+Enter opens it.
		const cursor = changes.length ? set.mapPos(first, -1) + 2 : first;
		cm.dispatch({
			changes: set,
			selection: { anchor: cursor },
			effects: outside.map((o) => doIt.of(o)),
			annotations: isolateHistory.of("full"),
		});
		cm.focus();
	}

	private async perform(action: Outside): Promise<void> {
		const { notes, app, settings } = this.plugin;
		const file = app.vault.getAbstractFileByPath(action.path);
		if (action.what === "page") {
			if (!file) await notes.create(action.path, action.content);
			return;
		}
		const list = file instanceof TFile ? file : await this.plugin.makeWeek(settings.weeklyTemplate, action.path);
		await app.vault.process(list, (content) => addTodo(content, action.text));
	}

	private async revert(action: Outside): Promise<void> {
		const { app } = this.plugin;
		const file = app.vault.getAbstractFileByPath(action.path);
		if (!(file instanceof TFile)) return;
		if (action.what === "todo") await app.vault.process(file, (content) => removeTodo(content, action.text));
		// A page you already wrote in stays.
		else if ((await app.vault.read(file)) === action.content) await app.vault.delete(file);
		else new Notice(`"${file.basename}" was changed since, so it stays.`);
	}
}
