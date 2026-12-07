// Making notes from templates, and finding the pages notes link to.

import { type App, getFrontMatterInfo, MarkdownView, moment, Notice, parseYaml, stringifyYaml, TFile, TFolder } from "obsidian";
import { displayDate, parseDateValue } from "./dates.ts";
import { formatDate, formatDateTime, nameTaken, UNTITLED_NAME, uniqueBasename } from "./naming.ts";
import type { Named } from "./selection.ts";
import type { LahzaSettings, NoteKind } from "./settings.ts";

export interface Page extends Named {
	file: TFile;
}

export class Notes {
	private app: App;
	private settings: () => LahzaSettings;

	constructor(app: App, settings: () => LahzaSettings) {
		this.app = app;
		this.settings = settings;
	}

	isNote(file: unknown): file is TFile {
		return file instanceof TFile && file.extension === "md" && !file.path.startsWith(`${this.settings().templatesFolder}/`);
	}

	all(): TFile[] {
		return this.app.vault.getMarkdownFiles().filter((f) => this.isNote(f));
	}

	tags(file: TFile): string[] {
		const tags = this.app.metadataCache.getFileCache(file)?.frontmatter?.tags;
		return (Array.isArray(tags) ? tags : tags ? [tags] : []).map(String);
	}

	/** The notes a property links to. */
	linked(file: TFile, property: string): TFile[] {
		return (this.app.metadataCache.getFileCache(file)?.frontmatterLinks ?? [])
			.filter((l) => l.key === property || l.key.startsWith(`${property}.`))
			.map((l) => this.app.metadataCache.getFirstLinkpathDest(l.link, file.path))
			.filter((f): f is TFile => f !== null);
	}

	inCategory(file: TFile, category: string | undefined): boolean {
		return Boolean(category) && this.linked(file, "categories").some((f) => f.basename === category);
	}

	pages(category: string | undefined): Page[] {
		return this.all()
			.filter((f) => this.inCategory(f, category))
			.map((file) => ({ file, names: this.names(file) }));
	}

	names(file: TFile): string[] {
		const aliases = this.app.metadataCache.getFileCache(file)?.frontmatter?.aliases;
		return [file.basename, ...(Array.isArray(aliases) ? aliases : aliases ? [aliases] : []).map(String)];
	}

	/** When the note is from: its date property, otherwise when it was made. */
	date(file: TFile): string {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		return parseDateValue(fm?.date) ?? parseDateValue(fm?.created) ?? "";
	}

	freeName(base: string): string {
		return uniqueBasename(base, nameTaken(this.app.vault.getMarkdownFiles().map((f) => f.name)));
	}

	path(folder: string, name: string): string {
		return folder ? `${folder}/${name}.md` : `${name}.md`;
	}

	/** A template's text with its dates and the given properties filled in. */
	async content(template: string, title: string, properties: Record<string, unknown> = {}): Promise<string> {
		const file = this.app.vault.getAbstractFileByPath(`${this.settings().templatesFolder}/${template}.md`);
		const raw = file instanceof TFile ? await this.app.vault.read(file) : "";
		const now = (moment as any)();
		const text = raw.replace(/\{\{(date|time|title)(?::([^}]*))?\}\}/g, (_all, what: string, format?: string) =>
			what === "title" ? title : now.format(format ?? (what === "date" ? "YYYY-MM-DD" : "HH:mm")),
		);
		const info = getFrontMatterInfo(text);
		if (!info.exists) return text;
		const own = parseYaml(info.frontmatter);
		return `---\n${stringifyYaml({ ...own, ...properties })}---\n${text.slice(info.contentStart)}`;
	}

	async create(path: string, content: string): Promise<TFile> {
		const folder = path.split("/").slice(0, -1).join("/");
		if (folder && !(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) await this.app.vault.createFolder(folder);
		return this.app.vault.create(path, content);
	}

	/** Makes a note of this kind and puts the cursor in its title. */
	async start(kind: NoteKind, properties: Record<string, unknown> = {}): Promise<void> {
		const now = new Date();
		const stamp = kind.date === "day" ? formatDate(now) : formatDateTime(now);
		const name = this.freeName(kind.date ? displayDate(stamp, false).replace(":", "") : UNTITLED_NAME);
		const file = await this.create(this.path(kind.folder, name), await this.content(kind.template, name, properties));
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file, { active: true, state: { mode: "source" }, eState: { rename: kind.date ? "end" : "all" } });
		// A space after the date, so you can go on typing. Obsidian drops it if nothing follows.
		if (kind.date && leaf.view instanceof MarkdownView && document.activeElement?.hasClass("inline-title")) {
			document.execCommand("insertText", false, " ");
		}
	}

	/** Adds a kind's properties to a note that has none. Its text and own properties stay. */
	async addKind(file: TFile, kind: NoteKind): Promise<void> {
		const info = getFrontMatterInfo(await this.content(kind.template, file.basename));
		const added: Record<string, unknown> = info.exists ? parseYaml(info.frontmatter) : {};
		const day = this.date(file).slice(0, 10);
		await this.app.fileManager.processFrontMatter(file, (fm) => {
			for (const [key, value] of Object.entries(added)) fm[key] ??= key === "date" && day ? day : value;
		});
	}

	/** Alt+T: makes the note this kind. Its category is replaced; other properties are only added. Its text stays. */
	async setKind(file: TFile, kind: NoteKind): Promise<void> {
		const info = getFrontMatterInfo(await this.content(kind.template, file.basename));
		const added: Record<string, unknown> = info.exists ? parseYaml(info.frontmatter) : {};
		const day = this.date(file).slice(0, 10);
		await this.app.fileManager.processFrontMatter(file, (fm) => {
			for (const [key, value] of Object.entries(added)) {
				if (key === "categories") fm.categories = value;
				else if (key !== "created" && key !== "modified") fm[key] ??= key === "date" && day ? day : value;
			}
		});
	}

	/** A property's link targets as page names, for one-value properties like "owner". */
	linkName(file: TFile, property: string): string | undefined {
		const raw = this.app.metadataCache.getFileCache(file)?.frontmatter?.[property];
		const value = Array.isArray(raw) ? raw[0] : raw;
		if (typeof value !== "string" || !value.trim()) return undefined;
		const m = value.match(/^\[\[([^\]|#]+)/);
		return (m ? m[1] : value).trim();
	}

	report(error: unknown): void {
		console.error("Lahza:", error);
		new Notice(`Lahza: ${error instanceof Error ? error.message : String(error)}`);
	}
}
