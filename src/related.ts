import { ItemView, type TFile, type WorkspaceLeaf } from "obsidian";
import type LahzaPlugin from "./main.ts";

export const RELATED = "lahza-related";
const SHOWN = 6;

export interface Row {
	file: TFile;
	/** What the two notes share. */
	why: string;
}

/** Notes related to the open one, in sections that say why. */
export class RelatedView extends ItemView {
	private plugin: LahzaPlugin;
	private timer: number | undefined;
	private opened = new Set<string>();
	private current: TFile | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: LahzaPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.icon = "waypoints";
	}

	getViewType(): string {
		return RELATED;
	}

	getDisplayText(): string {
		return "Related notes";
	}

	async onOpen(): Promise<void> {
		const later = () => {
			window.clearTimeout(this.timer);
			this.timer = window.setTimeout(() => this.render(), 150);
		};
		this.registerEvent(this.app.workspace.on("file-open", later));
		this.registerEvent(this.app.metadataCache.on("resolved", later));
		this.registerEvent(this.app.vault.on("rename", later));
		this.app.workspace.onLayoutReady(later);
	}

	async onClose(): Promise<void> {
		window.clearTimeout(this.timer);
	}

	private sections(file: TFile): [string, Row[]][] {
		return relatedSections(this.plugin, file);
	}

	private render(): void {
		const file = this.app.workspace.getActiveFile();
		if (file !== this.current) this.opened.clear();
		this.current = file;
		const el = this.contentEl;
		el.empty();
		el.addClass("lahza-related");
		const sections = file ? this.sections(file).filter(([, rows]) => rows.length) : [];
		if (!sections.length) el.createDiv({ cls: "lahza-related-empty", text: "No related notes yet." });
		for (const [title, rows] of sections) {
			const head = el.createDiv({ cls: "lahza-related-title", text: title });
			head.createSpan({ text: String(rows.length) });
			const all = this.opened.has(title);
			for (const row of all ? rows : rows.slice(0, SHOWN)) this.row(el, row);
			if (rows.length > SHOWN && !all) {
				el.createEl("button", { text: `Show all ${rows.length}` }).addEventListener("click", () => {
					this.opened.add(title);
					this.render();
				});
			}
		}
	}

	private row(el: HTMLElement, { file, why }: Row): void {
		const row = el.createEl("a", { cls: "lahza-related-row" });
		row.createDiv({ text: file.basename, attr: { dir: "auto" } });
		if (why) row.createDiv({ cls: "lahza-related-why", text: why });
		row.addEventListener("click", (e) => void this.app.workspace.getLeaf(e.ctrlKey || e.metaKey).openFile(file));
		row.addEventListener("mouseover", (event) =>
			this.app.workspace.trigger("hover-link", { event, source: RELATED, hoverParent: this, targetEl: row, linktext: file.path }),
		);
	}
}

/** Notes related to a note, in sections that say why. */
export function relatedSections(plugin: LahzaPlugin, file: TFile): [string, Row[]][] {
	const { notes, settings } = plugin;
	const { resolvedLinks } = plugin.app.metadataCache;
	const used = new Set([file.path]);
	const others = notes.all().filter((f) => !notes.tags(f).some((t) => settings.hiddenTags.includes(t)));
	const section = (why: (other: TFile) => string | null): Row[] => {
		const rows = others
			.filter((f) => !used.has(f.path))
			.map((f) => ({ file: f, why: why(f) }))
			.filter((r): r is Row => r.why !== null);
		for (const row of rows) used.add(row.file.path);
		return rows.sort((a, b) => notes.date(b.file).localeCompare(notes.date(a.file)) || a.file.basename.localeCompare(b.file.basename));
	};
	const shared = (property: string, only: (f: TFile) => boolean) => {
		const own = notes.linked(file, property).filter(only);
		return (other: TFile) => {
			const same = notes.linked(other, property).filter((f) => own.includes(f));
			return same.length ? same.map((f) => f.basename).join(", ") : null;
		};
	};
	return [
		["Backlinks", section((f) => (resolvedLinks[f.path]?.[file.path] ? "" : null))],
		["Outlinks", section((f) => (resolvedLinks[file.path]?.[f.path] ? "" : null))],
		["People", section(shared("people", () => true))],
		["Project", section(shared("topics", (f) => notes.inCategory(f, "Project")))],
	];
}
