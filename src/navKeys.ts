// Vim keys outside the text.
// Properties: j/k through the rows, Space or Enter on the heading folds them,
// and jk or kj in a field leaves it like Esc does. Enter or Alt+Enter on a row
// opens its link; with several links it picks the first, then h/l choose.
// Tables: a cell cursor. h/j/k/l move it, Enter or Alt+Enter opens the row's
// note (Ctrl+Enter in a new tab), i edits the cell, Esc goes back to the text.
// j/k on the line next to a table moves into it, and out again at its edges.
// Boards work the same way: j/k move through a column's cards, h/l between
// columns, and Enter or Alt+Enter opens the card's note.

import { type App, getFrontMatterInfo, MarkdownView, Platform, type Plugin, Scope } from "obsidian";

const EMBEDDED_BASE = /^\s*!\[\[[^\]]+\.base(#[^\]]*)?\]\]\s*$/;
/** How long after j a k still counts as jk. */
const PAIR_MS = 300;

function vimOn(app: App): boolean {
	return Boolean((app as any).isVimEnabled?.() ?? (!Platform.isMobile && (app.vault as any).getConfig("vimMode")));
}

/** Typing in a field: keys are text there. */
function typing(el: HTMLElement): boolean {
	if (el.matches("input, textarea, select")) return true;
	// The nearest contenteditable decides: a table inside the note's text is not text.
	const editable = el.closest("[contenteditable]");
	return editable !== null && editable.getAttribute("contenteditable") !== "false";
}

/** Puts the cursor on a line of the note's text, in normal mode. */
function toLine(view: MarkdownView, line: number): void {
	const editor = view.editor;
	editor.focus();
	editor.setCursor({ line: Math.max(0, Math.min(line, editor.lineCount() - 1)), ch: 0 });
}

function firstLine(view: MarkdownView): number {
	const text = view.editor.getValue();
	return text.slice(0, getFrontMatterInfo(text).contentStart).split("\n").length - 1;
}

// ---- Table cells ----

function rowsOf(table: HTMLElement): HTMLElement[] {
	return Array.from(table.querySelectorAll<HTMLElement>(".bases-tbody .bases-tr"));
}

function cellsOf(row: HTMLElement): HTMLElement[] {
	return Array.from(row.querySelectorAll<HTMLElement>(":scope > .bases-td"));
}

/** Puts the cell cursor on a cell. Cells can't take focus on their own, so they get a tabindex. */
export function focusCell(cell: HTMLElement): void {
	if (!cell.hasAttribute("tabindex")) cell.setAttribute("tabindex", "-1");
	cell.addClass("lahza-cell");
	cell.addEventListener("blur", () => cell.removeClass("lahza-cell"), { once: true });
	cell.focus({ preventScroll: true });
	cell.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// ---- Board cards ----

/** A board's columns. */
function columnsOf(board: HTMLElement): HTMLElement[] {
	return Array.from(board.querySelectorAll<HTMLElement>(":scope > .bases-kanban-column"));
}

/** The cards drawn in a column, top to bottom. Cards far out of view aren't drawn,
 * and the board keeps one hidden card for measuring, which has no tabindex. */
function cardsOf(column: HTMLElement): HTMLElement[] {
	const top = (c: HTMLElement) => Number.parseFloat(c.style.top) || 0;
	return Array.from(column.querySelectorAll<HTMLElement>(".bases-kanban-card[tabindex]")).sort((a, b) => top(a) - top(b));
}

function focusCard(card: HTMLElement): void {
	const board = card.closest<HTMLElement>(".bases-kanban-container");
	const column = card.closest<HTMLElement>(".bases-kanban-column");
	const at = board && column ? columnsOf(board).indexOf(column) : -1;
	const top = card.style.top;
	// The board draws its cards again as it scrolls, which drops the focus.
	// The new copy of this card sits at the same place in the same column.
	card.addEventListener(
		"focusout",
		() => {
			let tries = 10;
			const refocus = () => {
				if (card.isConnected || !board?.isConnected) return;
				const doc = card.ownerDocument;
				if (doc.activeElement && doc.activeElement !== doc.body) return;
				const again = at >= 0 ? cardsOf(columnsOf(board)[at]).find((c) => c.style.top === top) : undefined;
				if (again) focusCard(again);
				else if (--tries > 0) window.setTimeout(refocus, 30);
			};
			window.setTimeout(refocus, 0);
		},
		{ once: true },
	);
	card.focus({ preventScroll: true });
	card.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** The first card of the first column that has one. A board out of view has no
 * cards drawn, so it's scrolled into view first and the card found once drawn. */
function enterBoard(root: ParentNode): boolean {
	const board = root.querySelector<HTMLElement>(".bases-kanban-container");
	if (!board || !board.querySelector(".bases-kanban-column")) return false;
	const first = () => columnsOf(board).map((column) => cardsOf(column)[0]).find(Boolean);
	const card = first();
	if (card) {
		focusCard(card);
		return true;
	}
	board.scrollIntoView({ block: "nearest" });
	let tries = 40;
	const look = () => {
		const drawn = first();
		if (drawn) focusCard(drawn);
		else if (--tries > 0) window.setTimeout(look, 25);
	};
	window.setTimeout(look, 25);
	return true;
}

/** First cell of the first row, or of the last row. A board instead: its first card. */
function enterTable(root: ParentNode, fromTop: boolean): boolean {
	const table = root.querySelector<HTMLElement>(".bases-table-container");
	if (!table) return enterBoard(root);
	const rows = table ? rowsOf(table) : [];
	const row = fromTop ? rows[0] : rows[rows.length - 1];
	const cell = row ? cellsOf(row)[0] : undefined;
	if (!cell) return false;
	focusCell(cell);
	return true;
}

/** The note a table row stands for. */
function rowLink(row: HTMLElement): string | null {
	const link = row.querySelector<HTMLElement>('[data-property="file.name"] .internal-link, .internal-link');
	return link?.getAttribute("data-href") ?? link?.getAttribute("href") ?? link?.textContent ?? null;
}

export function navKeys(plugin: Plugin): void {
	const app = plugin.app;

	// Enter on a table cell or a property opens its link. This goes through Obsidian's
	// own key layers, because its Alt+Enter (follow link) runs before any plugin listener.
	const LINKABLE = ".bases-td, .bases-kanban-card, .metadata-property, .multi-select-pill";
	const open = (link: string | null, evt: KeyboardEvent) => {
		const source = app.workspace.getActiveFile()?.path ?? "";
		if (link) void app.workspace.openLinkText(link, source, evt.ctrlKey ? "tab" : false);
	};
	const linkOf = (el: Element) => el.getAttribute("data-href") ?? el.textContent;
	const linkScope = new Scope(app.scope);
	linkScope.register(null, "Enter", (evt) => {
		const el = activeWindow.document.activeElement as HTMLElement | null;
		if (!el || evt.metaKey) return true;
		if (el.matches(".bases-td")) {
			const row = el.closest<HTMLElement>(".bases-tr");
			if (!row) return true;
			open(rowLink(row), evt);
			return false;
		}
		if (el.matches(".bases-kanban-card")) {
			// The card's title, when it's a link; otherwise the board's own Enter opens it.
			const link = el.querySelector(".mod-title .internal-link");
			if (!link) return true;
			open(linkOf(link), evt);
			return false;
		}
		if (el.matches(".multi-select-pill")) {
			const link = el.querySelector(".internal-link");
			if (!link) return true;
			open(linkOf(link), evt);
			return false;
		}
		if (el.matches(".metadata-property")) {
			const links = el.querySelectorAll<HTMLElement>(".metadata-property-value .internal-link");
			if (!links.length) return true;
			const pill = links.length > 1 ? links[0].closest<HTMLElement>(".multi-select-pill") : null;
			if (pill) pill.focus();
			else open(linkOf(links[0]), evt);
			return false;
		}
		return true;
	});
	let pushed = false;
	const sync = () => {
		const on = Boolean(activeWindow.document.activeElement?.matches(LINKABLE));
		if (on && !pushed) app.keymap.pushScope(linkScope);
		else if (!on && pushed) app.keymap.popScope(linkScope);
		pushed = on;
	};
	plugin.registerDomEvent(document, "focusin", sync);
	plugin.registerDomEvent(document, "focusout", () => window.setTimeout(sync, 0));
	plugin.register(() => {
		if (pushed) app.keymap.popScope(linkScope);
	});
	let pending: { key: string; target: HTMLElement; timer: number } | null = null;

	/** Types the held j or k after all. */
	const flush = () => {
		if (!pending) return;
		const { key, target, timer } = pending;
		pending = null;
		window.clearTimeout(timer);
		if (target.ownerDocument.activeElement === target) target.ownerDocument.execCommand("insertText", false, key);
	};

	/** Out of a field, back to its row or cell. */
	const leave = (field: HTMLElement): boolean => {
		const cell = field.closest<HTMLElement>(".bases-td");
		if (cell) {
			focusCell(cell);
			return true;
		}
		const row = field.closest<HTMLElement>(".metadata-property");
		if (row) {
			field.blur();
			row.focus();
			return true;
		}
		return false;
	};

	const handle = (evt: KeyboardEvent) => {
		if (!evt.isTrusted || evt.isComposing || !vimOn(app)) return;
		const target = evt.target as HTMLElement;
		const view = app.workspace.getActiveViewOfType(MarkdownView);
		const take = () => {
			evt.preventDefault();
			evt.stopImmediatePropagation();
		};
		const plain = !evt.ctrlKey && !evt.altKey && !evt.metaKey;

		// ---- jk / kj / Esc in a property or table field ----
		if (typing(target) && target.closest(".metadata-container, .bases-td")) {
			const pair = evt.key === "j" || evt.key === "k";
			if (pending && pending.target === target && plain && pair && evt.key !== pending.key) {
				window.clearTimeout(pending.timer);
				pending = null;
				take();
				leave(target);
				return;
			}
			flush();
			if (plain && pair) {
				take();
				pending = { key: evt.key, target, timer: window.setTimeout(flush, PAIR_MS) };
				return;
			}
			// Esc already works in properties; tables need it.
			if (evt.key === "Escape" && target.closest(".bases-td")) {
				take();
				leave(target);
			}
			return;
		}

		/** From a table or board back to the line above or below it. */
		const backToText = (from: HTMLElement, below: boolean) => {
			if (!view) return;
			const line = embedLine(view, from);
			if (line === null) return;
			// A table on the note's first line: up goes to the properties.
			if (!below && line - 1 < firstLine(view) && toProperties(view)) return;
			toLine(view, below ? line + 1 : line - 1);
		};

		// ---- The board card cursor ----
		if (target.matches(".bases-kanban-card")) {
			const column = target.closest<HTMLElement>(".bases-kanban-column");
			const board = target.closest<HTMLElement>(".bases-kanban-container");
			if (!column || !board || !plain) return;
			switch (evt.key) {
				case "j":
				case "k": {
					take();
					const down = evt.key === "j";
					const step = () => cardsOf(column)[cardsOf(column).indexOf(target) + (down ? 1 : -1)];
					const next = step();
					if (next) return focusCard(next);
					// The next card may not be drawn yet: scroll the column, then look again.
					const content = column.querySelector<HTMLElement>(".bases-kanban-column-content");
					const more = content && (down ? content.scrollTop + content.clientHeight < content.scrollHeight - 1 : content.scrollTop > 0);
					if (!content || !more) return backToText(board, down);
					content.scrollBy({ top: (down ? 1 : -1) * target.offsetHeight });
					window.setTimeout(() => {
						const later = step();
						if (later) focusCard(later);
					}, 50);
					return;
				}
				case "h":
				case "l": {
					take();
					const columns = columnsOf(board);
					const y = target.getBoundingClientRect().top;
					// The nearest column that has cards, and its card nearest in height.
					for (let i = columns.indexOf(column) + (evt.key === "l" ? 1 : -1); i >= 0 && i < columns.length; i += evt.key === "l" ? 1 : -1) {
						const cards = cardsOf(columns[i]);
						if (!cards.length) continue;
						const near = (c: HTMLElement) => Math.abs(c.getBoundingClientRect().top - y);
						focusCard(cards.reduce((a, b) => (near(b) < near(a) ? b : a)));
						return;
					}
					return;
				}
				case "Escape":
					take();
					backToText(board, false);
					return;
			}
			return;
		}

		// ---- The table cell cursor ----
		if (target.matches(".bases-td")) {
			const row = target.closest<HTMLElement>(".bases-tr");
			const table = target.closest<HTMLElement>(".bases-table-container");
			if (!row || !table) return;
			if (!plain) return;
			const rows = rowsOf(table);
			const r = rows.indexOf(row);
			const c = cellsOf(row).indexOf(target);
			switch (evt.key) {
				case "h":
				case "l": {
					take();
					const cells = cellsOf(row);
					const next = cells[c + (evt.key === "l" ? 1 : -1)];
					if (next) focusCell(next);
					return;
				}
				case "j":
				case "k": {
					take();
					const next = rows[r + (evt.key === "j" ? 1 : -1)];
					if (!next) return backToText(table, evt.key === "j");
					const cells = cellsOf(next);
					const cell = cells[Math.min(c, cells.length - 1)];
					if (cell) focusCell(cell);
					return;
				}
				case "i":
				case "a": {
					const field = target.querySelector<HTMLElement>("input, textarea, [contenteditable=true]");
					take();
					field?.focus();
					return;
				}
				case "Escape":
					take();
					backToText(table, false);
					return;
			}
			return;
		}

		if (!plain) return;

		// ---- A link in a list property: h/l choose, Esc goes back to the row ----
		if (target.matches(".multi-select-pill")) {
			const pills = Array.from(target.parentElement?.querySelectorAll<HTMLElement>(":scope > .multi-select-pill") ?? []);
			const at = pills.indexOf(target);
			if (evt.key === "h" || evt.key === "l") {
				take();
				pills[at + (evt.key === "l" ? 1 : -1)]?.focus();
				return;
			}
			if (evt.key === "Escape") {
				take();
				target.closest<HTMLElement>(".metadata-property")?.focus();
				return;
			}
		}

		// ---- Properties ----
		const container = target.closest<HTMLElement>(".metadata-container");
		if (container && view && !typing(target)) {
			const heading = container.querySelector<HTMLElement>(".metadata-properties-heading");
			const rows = Array.from(container.querySelectorAll<HTMLElement>(".metadata-property")).filter((r) => r.offsetParent !== null);
			if (target === heading && (evt.key === " " || evt.key === "Enter")) {
				take();
				heading.click();
				return;
			}
			if (evt.key !== "j" && evt.key !== "k") return;
			const at = rows.indexOf(target.closest<HTMLElement>(".metadata-property") ?? (null as unknown as HTMLElement));
			if (target === heading) {
				if (evt.key === "k") return; // the title: handled with the other top keys
				take();
				if (rows.length) rows[0].focus();
				else toLine(view, firstLine(view));
				return;
			}
			if (at < 0) return;
			take();
			if (evt.key === "k") (at === 0 ? heading : rows[at - 1])?.focus();
			else if (at === rows.length - 1) {
				const first = firstLine(view);
				const embed = EMBEDDED_BASE.test(view.editor.getLine(first)) ? embedAt(view, first) : null;
				if (!embed || !enterTable(embed, true)) toLine(view, first);
			}
			else rows[at + 1].focus();
			return;
		}

		// ---- Into a table from the text ----
		if ((evt.key === "j" || evt.key === "k") && view && target.closest(".cm-content")) {
			const cm: any = (view.editor as any).cm?.cm;
			const vim = cm?.state?.vim;
			if (!vim || vim.insertMode || vim.visualMode || vim.inputState?.operator || vim.inputState?.keyBuffer?.length) return;
			const here = view.editor.getCursor().line;
			// On the table's own line (a page that starts with one), j goes into it.
			const next = evt.key === "j" && EMBEDDED_BASE.test(view.editor.getLine(here)) ? here : here + (evt.key === "j" ? 1 : -1);
			if (next < 0 || next >= view.editor.lineCount() || !EMBEDDED_BASE.test(view.editor.getLine(next))) return;
			const embed = embedAt(view, next);
			if (embed && enterTable(embed, evt.key === "j")) take();
			return;
		}

		// ---- Into the table of an open .base file ----
		if ((evt.key === "j" || evt.key === "k") && !typing(target)) {
			const leaf = target.closest<HTMLElement>('.workspace-leaf-content[data-type="bases"]') ?? (app.workspace as any).activeLeaf?.view?.containerEl;
			if (leaf?.matches?.('.workspace-leaf-content[data-type="bases"]') && enterTable(leaf, evt.key === "j")) take();
		}
	};
	// On the window, so Obsidian's own keys (Alt+Enter follows a link) don't go first.
	const add = (win: Window) => plugin.registerDomEvent(win, "keydown", handle, { capture: true });
	add(window);
	plugin.registerEvent(app.workspace.on("window-open", (_win, win) => add(win)));
}

/** Focuses the last property, or the heading when they're folded. */
function toProperties(view: MarkdownView): boolean {
	const container = view.containerEl.querySelector<HTMLElement>(".metadata-container");
	if (!container || container.offsetParent === null) return false;
	const rows = Array.from(container.querySelectorAll<HTMLElement>(".metadata-property")).filter((r) => r.offsetParent !== null);
	const target = rows[rows.length - 1] ?? container.querySelector<HTMLElement>(".metadata-properties-heading");
	target?.focus();
	return Boolean(target);
}

/** The embedded table shown for a line of the note. */
function embedAt(view: MarkdownView, line: number): HTMLElement | null {
	const cmView: any = (view.editor as any).cm;
	try {
		const pos = cmView.state.doc.line(line + 1).from;
		const { node } = cmView.domAtPos(pos);
		const el = (node instanceof HTMLElement ? node : node.parentElement) as HTMLElement | null;
		const found = el?.closest<HTMLElement>(".internal-embed, .cm-embed-block");
		if (found) return found;
		// Block widgets sit next to the line, not in it: find the embed by its link,
		// counting earlier embeds of the same link.
		const link = view.editor.getLine(line).trim().slice(3, -2);
		let same = 0;
		for (let i = 0; i < line; i++) if (view.editor.getLine(i).trim() === `![[${link}]]`) same++;
		const embeds = Array.from(view.containerEl.querySelectorAll<HTMLElement>(".cm-content .internal-embed")).filter((e) => e.getAttribute("src") === link);
		return embeds[same] ?? null;
	} catch {
		return null;
	}
}

/** The line of the note a table or board is embedded on. */
function embedLine(view: MarkdownView, el: HTMLElement): number | null {
	const cmView: any = (view.editor as any).cm;
	try {
		const pos = cmView.posAtDOM(el);
		return cmView.state.doc.lineAt(pos).number - 1;
	} catch {
		return null;
	}
}
