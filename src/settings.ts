import { type App, PluginSettingTab, Setting } from "obsidian";
import type LahzaPlugin from "./main.ts";

/** A kind of note in the new note menu. */
export interface NoteKind {
	/** The letter to press in the menu. */
	key: string;
	name: string;
	/** Note in the templates folder, without ".md". */
	template: string;
	folder: string;
	/** What the note's name starts with: the day, the day and time, or nothing. */
	date: "" | "day" | "time";
	/** The category its notes have, such as "Person". */
	category?: string;
}

export type MathResults = "suggest" | "insert" | "off";

export interface LahzaSettings {
	vimEscape: string;
	mathResults: MathResults;
	/** 0 is Sunday. */
	weekStart: number;
	templatesFolder: string;
	/** The note `Enter` gives in the new note menu. */
	plain: NoteKind | null;
	kinds: NoteKind[];
	weeklyTemplate: string;
	/** Ticked to-dos move down only in notes with this tag. */
	weeklyTag: string;
	/** Notes with one of these tags stay out of the related list. */
	hiddenTags: string[];
	/** A note still named only with its date gets its first words when you leave it. */
	firstWordsTitle: boolean;
	/** OpenRouter. AI runs only when you press its key. */
	apiKey: string;
	model: string;
}

export const DEFAULT_SETTINGS: LahzaSettings = {
	vimEscape: "jk, kj",
	mathResults: "suggest",
	weekStart: 0,
	templatesFolder: "templates",
	plain: null,
	kinds: [],
	weeklyTemplate: "Weekly to-dos",
	weeklyTag: "weekly",
	hiddenTags: ["categories", "daily", "guide"],
	firstWordsTitle: true,
	apiKey: "",
	model: "mistralai/mistral-small-3.2-24b-instruct",
};

export class LahzaSettingTab extends PluginSettingTab {
	plugin: LahzaPlugin;

	constructor(app: App, plugin: LahzaPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		const settings = this.plugin.settings;
		containerEl.empty();

		new Setting(containerEl)
			.setName("First words as the title")
			.setDesc("A note still named only with its date gets its first words when you leave it. A name you typed is never changed.")
			.addToggle((t) =>
				t.setValue(settings.firstWordsTitle).onChange(async (on) => {
					settings.firstWordsTitle = on;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("OpenRouter API key")
			.setDesc("For the AI commands. AI runs only when you press its key.")
			.addText((text) => {
				text.inputEl.type = "password";
				text.setValue(settings.apiKey).onChange(async (value) => {
					settings.apiKey = value.trim();
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("AI model")
			.setDesc("OpenRouter model ID. Requests only use providers that don't train on or keep prompts.")
			.addText((text) =>
				text.setPlaceholder(DEFAULT_SETTINGS.model).setValue(settings.model).onChange(async (value) => {
					settings.model = value.trim() || DEFAULT_SETTINGS.model;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName("First day of the week")
			.setDesc("Used for the weekly to-do list and for searches like \"last tuesday\".")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({ 0: "Sunday", 1: "Monday", 6: "Saturday" })
					.setValue(String(settings.weekStart))
					.onChange(async (value) => {
						settings.weekStart = Number(value);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Vim escape sequences")
			.setDesc("Comma-separated keys that leave insert mode in vim mode, e.g. \"jk, kj\". Empty to disable.")
			.addText((text) =>
				text.setValue(settings.vimEscape).onChange(async (value) => {
					settings.vimEscape = value;
					await this.plugin.saveSettings();
					this.plugin.applyVimEscape();
				}),
			);

		new Setting(containerEl)
			.setName("Math results")
			.setDesc(
				"Lines like \"rent = 1200\" set variables; ending a line with \"=\" gives the answer. Suggest shows it in grey (Enter or Tab inserts it); Insert adds it right away. Results update when variables change.",
			)
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({ suggest: "Suggest", insert: "Insert", off: "Off" })
					.setValue(settings.mathResults)
					.onChange(async (value) => {
						settings.mathResults = value as MathResults;
						await this.plugin.saveSettings();
						this.plugin.applyMathResults();
					}),
			);
	}
}
