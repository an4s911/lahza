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
	/** AI titles and descriptions are shown, and can be changed, before they're saved. */
	confirmAi: boolean;
	/** The model a task uses when it has none of its own. */
	model: string;
	/** A model for each AI task. Empty: the model above. */
	models: Record<AiTask, string>;
}

export type AiTask = "titles" | "projects" | "kinds" | "decisions" | "todos";

export const AI_TASKS: [AiTask, string, string][] = [
	["titles", "Titles and descriptions", "The title and description commands."],
	["projects", "Projects", "AI: suggest a project for this note."],
	["kinds", "Note kinds", "Suggestions in Sort notes without a category."],
	["decisions", "Decisions", "Find decisions in this note."],
	["todos", "To-dos", "Find to-dos in this note."],
];

/** Models offered in the lists. Any other OpenRouter model ID works too. */
export const MODELS: Record<string, string> = {
	"mistralai/mistral-small-3.2-24b-instruct": "Mistral Small 3.2",
	"deepseek/deepseek-v4.1-flash-1017": "DeepSeek V4.1 Flash",
	"qwen/qwen4-35b-a3b": "Qwen4 35B",
	"openai/gpt-6-luna": "GPT-6 Luna",
	"thinkingmachines/inkling-2-mini": "Inkling 2 Mini",
	"anthropic/claude-haiku-5.5": "Claude Haiku 5.5",
};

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
	confirmAi: false,
	model: "mistralai/mistral-small-3.2-24b-instruct",
	models: { titles: "", projects: "", kinds: "", decisions: "", todos: "" },
};

export class LahzaSettingTab extends PluginSettingTab {
	plugin: LahzaPlugin;

	constructor(app: App, plugin: LahzaPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** A list of models, with "Other" for any OpenRouter model ID. */
	private modelSetting(el: HTMLElement, name: string, desc: string, value: string, optional: boolean, set: (id: string) => void): void {
		const setting = new Setting(el).setName(name).setDesc(desc);
		const known = value === "" ? optional : value in MODELS;
		let other: HTMLInputElement | null = null;
		const save = async (id: string) => {
			set(id.trim());
			await this.plugin.saveSettings();
		};
		setting.addDropdown((d) => {
			if (optional) d.addOption("", "Same as AI model");
			d.addOptions(MODELS).addOption("other", "Other…");
			d.setValue(known ? value : "other").onChange(async (choice) => {
				if (other) other.toggle(choice === "other");
				if (choice === "other") return other?.focus();
				if (other) other.value = "";
				await save(choice);
			});
		});
		setting.addText((t) => {
			other = t.inputEl;
			t.setPlaceholder("OpenRouter model ID").setValue(known ? "" : value).onChange(save);
			other.toggle(!known);
		});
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

		new Setting(containerEl).setName("AI").setDesc("AI runs only when you press its key. Requests only use providers that don't train on or keep prompts.").setHeading();

		new Setting(containerEl)
			.setName("OpenRouter API key")
			.setDesc("For the AI commands.")
			.addText((text) => {
				text.inputEl.type = "password";
				text.setValue(settings.apiKey).onChange(async (value) => {
					settings.apiKey = value.trim();
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName("Confirm AI titles and descriptions")
			.setDesc("Show what the AI suggests before it's saved. You can change it first.")
			.addToggle((t) =>
				t.setValue(settings.confirmAi).onChange(async (on) => {
					settings.confirmAi = on;
					await this.plugin.saveSettings();
				}),
			);

		this.modelSetting(containerEl, "AI model", "Used by every AI task below that has no model of its own.", settings.model, false, (id) => (settings.model = id || DEFAULT_SETTINGS.model));

		new Setting(containerEl).setName("Model for each task").setDesc("Pick a model per task, or leave it on the AI model.").setHeading();
		for (const [task, name, desc] of AI_TASKS) {
			this.modelSetting(containerEl, name, desc, settings.models[task], true, (id) => (settings.models[task] = id));
		}
	}
}
