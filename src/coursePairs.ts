// Course pairs ("book · teacher") follow their book and teacher: when either is renamed,
// or the pair's book or teacher changes, the pair is renamed too. A pair renamed by hand keeps
// its name until "Course: name it after its book and teacher".

import { type App, Notice, TFile } from "obsidian";
import { CATEGORY, courseName, pairRename } from "./contexts.ts";
import type { Notes } from "./notes.ts";

export class CoursePairs {
	private app: App;
	private notes: Notes;
	/** Each pair's name from its book and teacher, as last seen, by path. */
	private last = new Map<string, string>();

	constructor(app: App, notes: Notes) {
		this.app = app;
		this.notes = notes;
	}

	/** The name a course gets from its book and teacher, or null when it isn't a pair. */
	autoName(file: TFile): string | null {
		if (!this.notes.inCategory(file, CATEGORY.course)) return null;
		const book = this.notes.linked(file, "book")[0];
		const teacher = this.notes.linked(file, "teacher")[0];
		return book && teacher ? courseName(book.basename, teacher.basename) : null;
	}

	start(): void {
		for (const file of this.notes.all()) {
			const name = this.autoName(file);
			if (name) this.last.set(file.path, name);
		}
	}

	async changed(file: TFile): Promise<void> {
		const after = this.autoName(file);
		if (!after) return; // a link that doesn't resolve yet, such as mid-rename: wait for the next change
		const before = this.last.get(file.path);
		this.last.set(file.path, after);
		const name = pairRename(file.basename, before, after);
		if (name) await this.rename(file, name);
	}

	renamed(file: TFile, oldPath: string): void {
		const name = this.last.get(oldPath);
		if (name === undefined) return;
		this.last.delete(oldPath);
		this.last.set(file.path, name);
	}

	/** Gives the open course the name from its book and teacher again. */
	async restore(file: TFile | null): Promise<void> {
		const name = file && this.autoName(file);
		if (!file || !name) return void new Notice("Open a course that has a book and a teacher.");
		this.last.set(file.path, name);
		if (file.basename !== name) await this.rename(file, name);
	}

	private async rename(file: TFile, name: string): Promise<void> {
		const path = file.parent && !file.parent.isRoot() ? `${file.parent.path}/${name}.md` : `${name}.md`;
		if (this.app.vault.getAbstractFileByPath(path)) return void new Notice(`There's already a note named "${name}".`);
		await this.app.fileManager.renameFile(file, path);
	}
}
