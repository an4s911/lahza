// Things to put in a note while typing, made for "/" (Slash commands) and the
// command palette: a person, a project, a day, the time, a related note.

import { type App, type Editor, MarkdownView, Notice, SuggestModal, TFile } from "obsidian";
import { dayFrom } from "./dateQuery.ts";
import { displayDate } from "./dates.ts";
import type LahzaPlugin from "./main.ts";
import { PageMenu } from "./menus.ts";
import { cleanTitle, formatDate } from "./naming.ts";
import { relatedSections } from "./related.ts";
import { capitals } from "./selection.ts";

function editorOf(app: App): { editor: Editor; file: TFile } | null {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	return view?.file ? { editor: view.editor, file: view.file } : null;
}

/** Puts a link to a person or project at the cursor and adds it to the note's property. */
export function insertPage(plugin: LahzaPlugin, category: string, property: string): void {
	const here = editorOf(plugin.app);
	if (!here) return;
	pickPage(plugin, category, property, here.file, (link) => {
		here.editor.replaceSelection(link);
		here.editor.focus();
	});
}

/** Adds a person or project to the open note's property, and types nothing. */
export function setPage(plugin: LahzaPlugin, category: string, property: string): void {
	const file = plugin.app.workspace.getActiveFile();
	if (!file || file.extension !== "md") return void new Notice("Open a note first.");
	pickPage(plugin, category, property, file, (_link, name) => {
		new Notice(`${name} added to ${property}.`);
		editorOf(plugin.app)?.editor.focus();
	});
}

/** Picks a page of this category, or makes a new one, and adds its link to the note's property. */
function pickPage(plugin: LahzaPlugin, category: string, property: string, file: TFile, then: (link: string, name: string) => void): void {
	const { app, notes, settings } = plugin;
	const kind = settings.kinds.find((k) => k.category === category);
	const pages = notes.pages(category).map((p) => p.file).sort((a, b) => a.basename.localeCompare(b.basename));
	const menu = new PageMenu(app, pages, "", `New ${category.toLowerCase()}`, (page) => {
		void (async () => {
			let name: string;
			if (page instanceof TFile) name = page.basename;
			else {
				if (!kind) return;
				name = notes.freeName(cleanTitle(capitals(page)));
				await notes.create(notes.path(kind.folder, name), await notes.content(kind.template, name));
				new Notice(`New ${category.toLowerCase()}: ${name}`);
			}
			const link = `[[${name}]]`;
			await app.fileManager.processFrontMatter(file, (fm) => {
				const list: unknown[] = Array.isArray(fm[property]) ? fm[property] : fm[property] ? [fm[property]] : [];
				if (!list.some((v) => String(v).toLowerCase() === link.toLowerCase())) list.push(link);
				fm[property] = list;
			});
			then(link, name);
		})().catch((e) => notes.report(e));
	});
	menu.setPlaceholder(`${category}…`);
	menu.open();
}

/** A link to a day's daily page that reads like "8th Dec 2026 Tue". */
export function dayLink(app: App, day: string, from: TFile): string {
	const existing = app.metadataCache.getFirstLinkpathDest(day, from.path);
	const folder: string = (app as any).internalPlugins?.getPluginById?.("daily-notes")?.instance?.options?.folder ?? "";
	const target = existing ? app.metadataCache.fileToLinktext(existing, from.path) : folder ? `${folder.replace(/\/$/, "")}/${day}` : day;
	return `[[${target}|${displayDate(day)}]]`;
}

export function insertDay(plugin: LahzaPlugin, day: string): void {
	const here = editorOf(plugin.app);
	if (here) here.editor.replaceSelection(dayLink(plugin.app, day, here.file));
}

/** Type a day ("tomo", "next fri", "7th sep") and pick it. */
export class DayMenu extends SuggestModal<string> {
	private plugin: LahzaPlugin;
	constructor(plugin: LahzaPlugin) {
		super(plugin.app);
		this.plugin = plugin;
		this.setPlaceholder("A day: today, tomo, friday, next tue, 7th sep…");
	}
	getSuggestions(query: string): string[] {
		const now = new Date();
		if (!query.trim()) return ["today", "tomorrow", "yesterday"].map((w) => dayFrom(w, now, this.plugin.settings.weekStart)!);
		const day = dayFrom(query, now, this.plugin.settings.weekStart);
		return day ? [day] : [];
	}
	renderSuggestion(day: string, el: HTMLElement): void {
		el.setText(displayDate(day));
	}
	onChooseSuggestion(day: string): void {
		insertDay(this.plugin, day);
	}
}

export function insertTime(plugin: LahzaPlugin): void {
	const here = editorOf(plugin.app);
	if (!here) return;
	// Plain text, no link: "8th Dec 2026, Tue 14:05".
	const now = new Date();
	const [date, weekday] = [displayDate(formatDate(now), false), displayDate(formatDate(now)).split(" ").pop()];
	here.editor.replaceSelection(`${date}, ${weekday} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
}

/** Pick a related note (same people, same project, links here) and link it at the cursor. */
export class RelatedMenu extends SuggestModal<{ file: TFile; why: string }> {
	private plugin: LahzaPlugin;
	private rows: { file: TFile; why: string }[];
	constructor(plugin: LahzaPlugin, file: TFile) {
		super(plugin.app);
		this.plugin = plugin;
		// Notes this one already links to are left out.
		this.rows = relatedSections(plugin, file)
			.filter(([title]) => title !== "Outlinks")
			.flatMap(([title, rows]) => rows.map((r) => ({ file: r.file, why: r.why ? `${title}: ${r.why}` : title })));
		this.setPlaceholder("Link a related note…");
	}
	getSuggestions(query: string): { file: TFile; why: string }[] {
		const q = query.toLowerCase();
		return this.rows.filter((r) => r.file.basename.toLowerCase().includes(q));
	}
	renderSuggestion(row: { file: TFile; why: string }, el: HTMLElement): void {
		el.createDiv({ text: row.file.basename });
		el.createEl("small", { text: row.why, cls: "lahza-related-why" });
	}
	onChooseSuggestion(row: { file: TFile; why: string }): void {
		const here = editorOf(this.plugin.app);
		if (here) here.editor.replaceSelection(`[[${this.plugin.app.metadataCache.fileToLinktext(row.file, here.file.path)}]]`);
	}
}

