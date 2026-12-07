import type { Plugin } from "obsidian";
import { displayDate } from "./dates.ts";

/**
 * Shows dates as "5th Dec 2026 00:13" in properties and tables. The stored
 * value doesn't change, and clicking one still opens the normal date field.
 */
export function prettyDates(plugin: Plugin): void {
	// Not part of Obsidian's public plugin API; without it, dates just look as usual.
	const widgets = (plugin.app as any).metadataTypeManager?.registeredTypeWidgets ?? {};
	for (const widget of [widgets.date, widgets.datetime]) {
		if (!widget?.render) continue;
		const original = widget.render;
		widget.render = function (this: unknown, el: HTMLElement, value: unknown, ctx: unknown) {
			const field = original.call(this, el, value, ctx);
			const input: HTMLInputElement | undefined = field?.inputEl;
			if (input) {
				const label = createSpan("lahza-date");
				input.addClass("lahza-date-input");
				input.after(label);
				const update = (raw: string) => label.setText(displayDate(raw));
				update(typeof value === "string" ? value : "");
				input.addEventListener("input", () => update(input.value));
				const setValue = field.setValue;
				field.setValue = function (next: unknown) {
					setValue.call(this, next);
					update(typeof next === "string" ? next : "");
				};
			}
			return field;
		};
		plugin.register(() => (widget.render = original));
	}
}
