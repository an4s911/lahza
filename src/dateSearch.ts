import type { TFile } from "obsidian";
import { dateQuery } from "./dateQuery.ts";
import { displayDate } from "./dates.ts";
import type LahzaPlugin from "./main.ts";

/**
 * Obsidian's search by name, plus dates: if what you type is a date, the notes
 * from that day come first. Anything else works as always.
 */
export function dateSearch(plugin: LahzaPlugin): void {
	// Not part of Obsidian's public plugin API; without it, dates just aren't understood.
	const proto = (plugin.app as any).internalPlugins?.getPluginById?.("switcher")?.instance?.QuickSwitcherModal?.prototype;
	if (!proto?.getSuggestions || !proto.renderSuggestion) return;
	const { getSuggestions, renderSuggestion } = proto;
	const { notes } = plugin;
	proto.getSuggestions = function (this: unknown, query: string) {
		const usual = getSuggestions.call(this, query);
		// "edited" anywhere looks at when a note was last edited instead of made.
		const edited = /(^|\s)edited(\s|$)/i.test(query);
		const onDay = dateQuery(edited ? query.replace(/(^|\s)edited(\s|$)/i, " ") : query, new Date(), plugin.settings.weekStart);
		if (!onDay || !Array.isArray(usual)) return usual;
		const fm = (file: TFile) => plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		const dates = (file: TFile) => (edited ? [String(fm(file)?.modified ?? ""), String(fm(file)?.modified ?? "")] : [notes.date(file), String(fm(file)?.created ?? "")]);
		const found = notes.all().filter((f) => dates(f).some(onDay));
		found.sort((a, b) => dates(b)[1].localeCompare(dates(a)[1]));
		const files = new Set(found);
		return [...found.map((file) => ({ type: "file", file, match: null, lahzaDate: true })), ...usual.filter((s) => !files.has(s.file))];
	};
	proto.renderSuggestion = function (this: unknown, item: any, el: HTMLElement) {
		renderSuggestion.call(this, item, el);
		if (item?.lahzaDate) el.querySelector(".suggestion-content")?.createDiv({ cls: "suggestion-note", text: displayDate(notes.date(item.file)) });
	};
	plugin.register(() => {
		proto.getSuggestions = getSuggestions;
		proto.renderSuggestion = renderSuggestion;
	});
}
