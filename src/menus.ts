import { type App, Modal, Setting, SuggestModal, type TFile, type ToggleComponent } from "obsidian";
import type { NoteKind } from "./settings.ts";

/** One key picks the kind of note; Enter gives a plain one. */
export class KindMenu extends Modal {
	private kinds: NoteKind[];
	private plain: NoteKind | null;
	private choose: (kind: NoteKind) => void;
	private title: string;

	constructor(app: App, kinds: NoteKind[], plain: NoteKind | null, choose: (kind: NoteKind) => void, title = "New note") {
		super(app);
		this.title = title;
		this.kinds = kinds;
		this.plain = plain;
		this.choose = choose;
	}

	onOpen(): void {
		this.modalEl.addClass("lahza-kinds");
		this.setTitle(this.title);
		const add = (kind: NoteKind, key: string) => {
			const pick = () => {
				this.close();
				this.choose(kind);
				return false;
			};
			const row = this.contentEl.createEl("button", { cls: "lahza-kind" });
			row.createEl("kbd", { text: key });
			row.createSpan({ text: kind.name });
			row.addEventListener("click", pick);
			this.scope.register([], key, pick);
			return row;
		};
		const first = this.plain && add(this.plain, "Enter");
		for (const kind of this.kinds) add(kind, kind.key);
		window.setTimeout(() => first?.focus(), 0);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Several pages fit the selected name, or none does. */
export class PageMenu extends SuggestModal<TFile | string> {
	private files: TFile[];
	private create: string;
	private label: string;
	private choose: (page: TFile | string) => void;

	constructor(app: App, files: TFile[], create: string, label: string, choose: (page: TFile | string) => void) {
		super(app);
		this.files = files;
		this.create = create;
		this.label = label;
		this.choose = choose;
		this.setPlaceholder("Link to…");
	}

	getSuggestions(query: string): (TFile | string)[] {
		const q = query.toLowerCase();
		const found = this.files.filter((f) => f.basename.toLowerCase().includes(q));
		// With no name given, the new page is what you type.
		const create = this.create || query.trim();
		const exact = found.some((f) => f.basename.toLowerCase() === create.toLowerCase());
		return create && !exact ? [...found, create] : found;
	}

	renderSuggestion(page: TFile | string, el: HTMLElement): void {
		el.setText(typeof page === "string" ? `${this.label}: ${page}` : page.basename);
	}

	onChooseSuggestion(page: TFile | string): void {
		this.choose(page);
	}
}

/** Lines to turn into decisions, each with a switch. */
/** AI suggestions to pick from, all on to start with. */
export class PickMenu extends Modal {
	private title: string;
	private items: string[];
	private action: string;
	private run: (items: string[]) => void;

	constructor(app: App, title: string, items: string[], action: string, run: (items: string[]) => void) {
		super(app);
		this.title = title;
		this.items = items;
		this.action = action;
		this.run = run;
	}

	onOpen(): void {
		const chosen = new Set(this.items);
		const toggles: ToggleComponent[] = [];
		this.setTitle(this.title);
		const all = (on: boolean) => toggles.forEach((t) => t.setValue(on));
		new Setting(this.contentEl)
			.setDesc("Found by the AI. Turn off the ones you don't want.")
			.addButton((b) => b.setButtonText("Select all").onClick(() => all(true)))
			.addButton((b) => b.setButtonText("Unselect all").onClick(() => all(false)));
		for (const item of this.items) {
			new Setting(this.contentEl).setName(item).addToggle((t) => {
				toggles.push(t);
				t.setValue(true).onChange((on) => (on ? chosen.add(item) : chosen.delete(item)));
			});
		}
		new Setting(this.contentEl).addButton((b) => {
			b.setButtonText(this.action).setCta().onClick(() => {
				this.close();
				this.run(this.items.filter((i) => chosen.has(i)));
			});
			window.setTimeout(() => b.buttonEl.focus(), 0);
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Text the AI suggests, shown before it's saved. Each field can be changed. */
export class ConfirmMenu extends Modal {
	private fields: { name: string; value: string }[];
	private save: (values: string[]) => void;

	constructor(app: App, fields: { name: string; value: string }[], save: (values: string[]) => void) {
		super(app);
		this.fields = fields;
		this.save = save;
	}

	onOpen(): void {
		this.setTitle("Save this?");
		const values = this.fields.map((f) => f.value);
		const inputs: HTMLElement[] = [];
		this.fields.forEach((field, i) => {
			new Setting(this.contentEl).setName(field.name).addTextArea((t) => {
				t.setValue(field.value).onChange((v) => (values[i] = v));
				t.inputEl.rows = 2;
				t.inputEl.addClass("lahza-confirm-input");
				inputs.push(t.inputEl);
			});
		});
		const done = () => {
			this.close();
			this.save(values.map((v) => v.replace(/\s+/g, " ").trim()));
		};
		// Enter saves; Shift+Enter is a new line.
		for (const input of inputs) input.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
				e.preventDefault();
				done();
			}
		});
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText("Save").setCta().onClick(done));
		window.setTimeout(() => inputs[0]?.focus(), 0);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export interface Sorting {
	note: TFile;
	/** First words, to recognise the note by. */
	text: string;
	/** The suggested kind, or null to leave the note as it is. */
	kind: NoteKind | null;
}

/** All loose notes on one screen, each with a suggested kind. */
export class SortMenu extends Modal {
	private sortings: Sorting[];
	private kinds: NoteKind[];
	private run: (sortings: Sorting[]) => Promise<void>;

	constructor(app: App, sortings: Sorting[], kinds: NoteKind[], run: (sortings: Sorting[]) => Promise<void>) {
		super(app);
		this.sortings = sortings;
		this.kinds = kinds;
		this.run = run;
	}

	onOpen(): void {
		this.modalEl.addClass("lahza-sort");
		this.setTitle("Notes without a category");
		const top = new Setting(this.contentEl).setDesc("Change what you like (j/k to move, h/l to change), then press the button. Suggestions come from the AI.");
		let count = () => {};
		top.addButton((b) => {
			count = () => {
				const n = this.sortings.filter((s) => s.kind).length;
				b.setButtonText(`Sort ${n} ${n === 1 ? "note" : "notes"}`);
			};
			count();
			b.setCta().onClick(async () => {
				this.close();
				await this.run(this.sortings.filter((s) => s.kind));
			});
			window.setTimeout(() => b.buttonEl.focus(), 0);
		});
		this.vimKeys();
		for (const sorting of this.sortings) {
			new Setting(this.contentEl)
				.setName(sorting.note.basename)
				.setDesc(sorting.text)
				.addDropdown((d) => {
					d.addOption("", "Leave as it is");
					for (const kind of this.kinds) d.addOption(kind.name, kind.name);
					d.setValue(sorting.kind?.name ?? "").onChange((name) => {
						sorting.kind = this.kinds.find((k) => k.name === name) ?? null;
						count();
					});
				});
		}
	}

	/** j/k move between the notes and the button, h/l change a note's kind. Arrow keys still work. */
	private vimKeys(): void {
		const stops = () => Array.from(this.contentEl.querySelectorAll<HTMLElement>("select:not(.is-measuring), button.mod-cta"));
		const move = (step: number) => {
			const all = stops();
			const at = all.indexOf(this.contentEl.ownerDocument.activeElement as HTMLElement);
			all[Math.max(0, Math.min(all.length - 1, at + step))]?.focus();
			return false;
		};
		const change = (step: number) => {
			const el = this.contentEl.ownerDocument.activeElement;
			if (!(el instanceof HTMLSelectElement)) return true;
			el.selectedIndex = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + step));
			el.dispatchEvent(new Event("change"));
			return false;
		};
		// On the modal itself: the app's keys skip keys typed while a dropdown has focus.
		const keys: Record<string, () => unknown> = { j: () => move(1), k: () => move(-1), h: () => change(-1), l: () => change(1) };
		this.modalEl.addEventListener(
			"keydown",
			(evt) => {
				const act = keys[evt.key];
				if (!act || evt.ctrlKey || evt.altKey || evt.metaKey) return;
				evt.preventDefault();
				evt.stopPropagation();
				act();
			},
			{ capture: true },
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
