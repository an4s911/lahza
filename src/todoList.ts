// The "lahza-todos" block: open to-dos from the notes about this page, such as a project's meetings.
// Each comes from the "To-dos" section of its note. Ticking one here ticks it in its note.

import { MarkdownRenderChild, MarkdownRenderer, type MarkdownPostProcessorContext, TFile } from "obsidian";
import type LahzaPlugin from "./main.ts";
import { type NoteTodo, noteTodos, tickNoteTodo } from "./noteTodos.ts";

export const TODO_BLOCK = "lahza-todos";

/** Notes link to the page through these properties. */
const LINKS = ["topics", "people"];

export function registerTodoList(plugin: LahzaPlugin): void {
	plugin.registerMarkdownCodeBlockProcessor(TODO_BLOCK, (_source, el, ctx) => {
		ctx.addChild(new TodoList(plugin, el, ctx));
	});
}

class TodoList extends MarkdownRenderChild {
	private timer = 0;
	/** Only the latest drawing is shown, when two overlap. */
	private drawing = 0;
	private plugin: LahzaPlugin;
	private ctx: MarkdownPostProcessorContext;

	constructor(plugin: LahzaPlugin, el: HTMLElement, ctx: MarkdownPostProcessorContext) {
		super(el);
		this.plugin = plugin;
		this.ctx = ctx;
	}

	onload(): void {
		void this.draw();
		// Redrawn when a note changes, a moment after the last change.
		this.registerEvent(this.plugin.app.metadataCache.on("changed", () => this.later()));
		this.registerEvent(this.plugin.app.vault.on("delete", () => this.later()));
		this.registerEvent(this.plugin.app.vault.on("rename", () => this.later()));
		this.register(() => window.clearTimeout(this.timer));
	}

	private later(): void {
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => void this.draw(), 400);
	}

	private async open(): Promise<[TFile, NoteTodo[]][]> {
		const { app, notes } = this.plugin;
		const page = app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(page instanceof TFile)) return [];
		const about = notes.all().filter((f) => f !== page && LINKS.some((p) => notes.linked(f, p).includes(page)));
		about.sort((a, b) => notes.date(b).localeCompare(notes.date(a)));
		const out: [TFile, NoteTodo[]][] = [];
		for (const file of about) {
			const todos = noteTodos(await app.vault.cachedRead(file)).filter((t) => !t.done);
			if (todos.length) out.push([file, todos]);
		}
		return out;
	}

	private async draw(): Promise<void> {
		const drawing = ++this.drawing;
		const groups = await this.open();
		// Drawn aside, then swapped in, so the page doesn't flicker.
		const el = createDiv();
		if (!groups.length) el.createDiv({ cls: "lahza-todos-empty", text: "No open to-dos." });
		const { app } = this.plugin;
		for (const [file, todos] of groups) {
			const head = el.createDiv({ cls: "lahza-todos-note" });
			const link = head.createEl("a", { cls: "internal-link", text: file.basename, href: file.path });
			link.addEventListener("click", (e) => {
				e.preventDefault();
				void app.workspace.getLeaf(e.ctrlKey || e.metaKey).openFile(file);
			});
			const list = el.createEl("ul", { cls: "contains-task-list" });
			for (const todo of todos) {
				const item = list.createEl("li", { cls: "task-list-item" });
				const box = item.createEl("input", { cls: "task-list-item-checkbox", type: "checkbox" });
				box.addEventListener("click", (e) => {
					e.stopPropagation();
					item.addClass("is-ticked");
					void app.vault.process(file, (content) => tickNoteTodo(content, todo, true) ?? content);
				});
				const text = item.createSpan({ cls: "lahza-todos-text" });
				await MarkdownRenderer.render(app, todo.text, text, file.path, this);
				// Opens the note at the to-do. Links inside it open as usual.
				text.addEventListener("click", (e) => {
					if ((e.target as HTMLElement).closest("a")) return;
					void app.workspace.getLeaf(e.ctrlKey || e.metaKey).openFile(file, { eState: { line: todo.line } });
				});
				const p = text.querySelector("p");
				if (p) p.replaceWith(...Array.from(p.childNodes));
			}
		}
		if (drawing !== this.drawing) return;
		this.containerEl.addClass("lahza-todos");
		this.containerEl.replaceChildren(...Array.from(el.childNodes));
	}
}
