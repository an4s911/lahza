// Links to decisions marked "no longer needed" are crossed out, in the editor and in reading view.

import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { editorInfoField, type Plugin, type TFile } from "obsidian";

export const DROPPED = "no longer needed";
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const mark = Decoration.mark({ class: "lahza-dropped" });
const refresh = StateEffect.define<null>();

export function decisionLinks(plugin: Plugin): void {
	const { metadataCache } = plugin.app;
	const dropped = (link: string, from: string): boolean => {
		const file: TFile | null = metadataCache.getFirstLinkpathDest(link, from);
		const status = file && metadataCache.getFileCache(file)?.frontmatter?.status;
		return typeof status === "string" && status.trim().toLowerCase() === DROPPED;
	};

	const build = (view: EditorView): DecorationSet => {
		const builder = new RangeSetBuilder<Decoration>();
		const from = view.state.field(editorInfoField, false)?.file?.path ?? "";
		for (const range of view.visibleRanges) {
			const text = view.state.sliceDoc(range.from, range.to);
			for (const m of text.matchAll(LINK)) {
				if (dropped(m[1].trim(), from)) builder.add(range.from + (m.index ?? 0), range.from + (m.index ?? 0) + m[0].length, mark);
			}
		}
		return builder.finish();
	};

	const extension = ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(u: ViewUpdate) {
				if (u.docChanged || u.viewportChanged || u.transactions.some((t) => t.reconfigured || t.effects.some((e) => e.is(refresh)))) this.decorations = build(u.view);
			}
		},
		{ decorations: (v) => v.decorations },
	);
	plugin.registerEditorExtension(extension);

	// A decision's status changes in its own note: redraw the open editors.
	plugin.registerEvent(
		metadataCache.on("changed", (file) => {
			if (metadataCache.getFileCache(file)?.frontmatter?.status === undefined) return;
			plugin.app.workspace.iterateAllLeaves((leaf) => {
				const cm = (leaf.view as any)?.editor?.cm as EditorView | undefined;
				cm?.dispatch({ effects: refresh.of(null) });
			});
		}),
	);

	plugin.registerMarkdownPostProcessor((el, ctx) => {
		for (const a of Array.from(el.querySelectorAll<HTMLAnchorElement>("a.internal-link"))) {
			const target = a.getAttribute("data-href") ?? a.getAttribute("href") ?? "";
			if (dropped(target.split("#")[0], ctx.sourcePath)) a.addClass("lahza-dropped");
		}
	});
}
