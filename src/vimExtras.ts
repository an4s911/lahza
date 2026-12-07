import { foldedRanges } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { type App, type Editor, getFrontMatterInfo, MarkdownView, Platform, type Plugin } from "obsidian";
import { inCodeOrProperties, itemPrefix } from "./lists.ts";
import { type TitleState, titleKey, titlePaste } from "./titleVim.ts";

// Obsidian's vim (an adapted CodeMirror vim) has no public types.
type Vim = any;
type VimCm = any;

const getAdapter = () => (window as any).CodeMirrorAdapter;
const SPACE_WAIT_MS = 1000;
const ESCAPE_WAIT_MS = 1000;
const QUICK_MS = 700;
const TITLE = ".inline-title, .view-header-title";
const TITLE_NORMAL = "lahza-title-normal";

function vimOn(app: App): boolean {
	return Boolean((app as any).isVimEnabled?.() ?? (!Platform.isMobile && (app.vault as any).getConfig("vimMode")));
}

/** Runs a key listener before Obsidian's own, in every window. */
function listen(plugin: Plugin, type: "keydown" | "focusin" | "focusout" | "pointerdown" | "click", run: (evt: any) => void): void {
	const add = (doc: Document) => plugin.registerDomEvent(doc, type as "keydown", run, { capture: true });
	add(document);
	plugin.registerEvent(plugin.app.workspace.on("window-open", (_win, win) => add(win.document)));
}

/** `o` and `O` continue a list, the way Enter does. Elsewhere they work as always. */
export function listOpenLine(plugin: Plugin): void {
	const vim: Vim = getAdapter()?.Vim;
	if (!vim) return;
	vim.defineAction("lahzaOpenLine", function (this: any, cm: VimCm, args: any, state: any) {
		const editor = plugin.app.workspace.activeEditor?.editor as (Editor & { cm?: EditorView }) | undefined;
		const line = cm.getCursor().line;
		const text: string = cm.getLine(line);
		const prefix = editor?.cm === cm.cm6 ? itemPrefix(text) : null;
		const inList = prefix !== null && !inCodeOrProperties(cm.getValue().split("\n"), line);
		const commands = getAdapter().commands;
		state.insertMode = true;
		if (args.after) {
			cm.setCursor({ line, ch: text.length });
			if (inList) (editor as any).newlineAndIndentContinueMarkdownList();
			else (commands.newlineAndIndentContinueComment ?? commands.newlineAndIndent)(cm);
		} else if (inList) {
			editor?.transaction({
				changes: [{ from: { line, ch: 0 }, text: `${prefix}\n` }],
				selection: { from: { line, ch: prefix.length } },
			});
		} else commands.newlineAndIndentBefore(cm);
		this.enterInsertMode(cm, { repeat: args.repeat }, state);
	});
	const extra = { context: "normal", isEdit: true, interlaceInsertRepeat: true };
	vim.mapCommand("o", "action", "lahzaOpenLine", { after: true }, extra);
	vim.mapCommand("O", "action", "lahzaOpenLine", { after: false }, extra);
	plugin.register(() => {
		for (const key of ["o", "O"]) vim.unmap(key, "normal");
	});
}

/**
 * Vim's fold keys, which Obsidian's vim leaves out: za toggles the fold at the cursor,
 * zc and zo close and open it, zM folds everything and zR unfolds everything.
 * They use Obsidian's own fold commands, so folds are remembered as usual.
 */
export function foldKeys(plugin: Plugin): void {
	const vim: Vim = getAdapter()?.Vim;
	if (!vim) return;
	const run = (id: string) => (plugin.app as any).commands.executeCommandById(id);
	/** Whether the cursor's line starts a fold that is closed. */
	const folded = (cm: VimCm): boolean => {
		const view: EditorView | undefined = cm.cm6;
		if (!view) return false;
		const line = view.state.doc.lineAt(view.state.selection.main.head);
		let closed = false;
		foldedRanges(view.state).between(line.from, line.to + 1, (from) => {
			if (from >= line.from && from <= line.to) closed = true;
		});
		return closed;
	};
	vim.defineAction("lahzaFold", (cm: VimCm, args: { how: "toggle" | "close" | "open" | "all" | "none" }) => {
		if (args.how === "all") run("editor:fold-all");
		else if (args.how === "none") {
			run("editor:unfold-all");
			// Obsidian's "unfold all" leaves the properties folded; zR opens everything.
			const view = plugin.app.workspace.getActiveViewOfType(MarkdownView) as any;
			if (view?.currentMode?.getFoldInfo?.()?.folds?.some((f: { from: number }) => f.from === 0)) run("editor:toggle-fold-properties");
		}
		else if (args.how === "toggle" || (args.how === "close") !== folded(cm)) run("editor:toggle-fold");
	});
	const keys: [string, string][] = [["za", "toggle"], ["zc", "close"], ["zo", "open"], ["zM", "all"], ["zR", "none"]];
	for (const [key, how] of keys) vim.mapCommand(key, "action", "lahzaFold", { how }, { context: "normal" });
	plugin.register(() => {
		for (const [key] of keys) vim.unmap(key, "normal");
	});
}

export interface SpaceKey {
	key: string;
	label: string;
	run: () => void;
}

/**
 * Space then y or p uses the system clipboard. With text selected, Space also
 * waits for the keys in `extra` and shows them. Otherwise Space alone still
 * moves right: it only waits for the next key.
 */
export function spaceKeys(plugin: Plugin, extra: SpaceKey[]): void {
	let waiting: { cm: VimCm; timer: number; hint: HTMLElement | null } | null = null;
	const vim = (): Vim => getAdapter()?.Vim;
	const send = (cm: VimCm, keys: string[]) => {
		for (const key of keys) vim().handleKey(cm, key, "user");
	};
	const stop = () => {
		if (!waiting) return;
		window.clearTimeout(waiting.timer);
		waiting.hint?.remove();
		waiting = null;
	};
	const flush = () => {
		if (!waiting) return;
		const { cm, hint } = waiting;
		stop();
		if (!hint) send(cm, ["<Space>"]);
	};
	const paste = async (cm: VimCm, key: string) => {
		// Whole lines go on their own line; anything else goes at the cursor.
		const text = await navigator.clipboard.readText();
		vim().getRegisterController().getRegister("+").setText(text, text.endsWith("\n"));
		send(cm, ['"', "+", key]);
	};
	const showHint = (view: EditorView): HTMLElement => {
		const hint = view.dom.createDiv("lahza-hint");
		for (const { key, label } of [...extra, { key: "y", label: "copy" }, { key: "p", label: "paste" }]) {
			const item = hint.createSpan();
			item.createEl("kbd", { text: key });
			item.appendText(label);
		}
		return hint;
	};
	listen(plugin, "pointerdown", flush);
	listen(plugin, "keydown", (evt: KeyboardEvent) => {
		if (!evt.isTrusted || ["Shift", "Control", "Alt", "Meta"].includes(evt.key)) return;
		const target = evt.target as HTMLElement;
		const view = target.closest?.(".cm-content") ? EditorView.findFromDOM(target) : null;
		const cm: VimCm = (view as any)?.cm;
		const state = cm?.state?.vim;
		const bare = !evt.ctrlKey && !evt.altKey && !evt.metaKey && !evt.isComposing;
		const take = () => {
			evt.preventDefault();
			evt.stopImmediatePropagation();
		};

		if (waiting) {
			const { hint } = waiting;
			const action = hint && bare && extra.find((e) => e.key === evt.key);
			if (cm === waiting.cm && (action || (bare && /^[yYpP]$/.test(evt.key)))) {
				stop();
				take();
				if (action) action.run();
				else if (/y/i.test(evt.key)) send(cm, ['"', "+", evt.key]);
				else void paste(cm, evt.key);
				return;
			}
			flush();
			// With the hint open, any other key only closes it, so a slip never deletes the selection.
			if (hint) {
				take();
				return;
			}
		}
		if (evt.key !== " " || evt.shiftKey || !bare || !view || !state || state.insertMode) return;
		const input = state.inputState;
		if (input.keyBuffer.length || input.operator || input.registerName || input.prefixRepeat.length || state.expectLiteralNext) return;
		take();
		waiting = state.visualMode
			? { cm, timer: 0, hint: showHint(view) }
			: { cm, timer: window.setTimeout(flush, SPACE_WAIT_MS), hint: null };
	});
	plugin.register(stop);
}

/**
 * Vim keys in the note title. `escapes` gives the insert-mode escapes, such as
 * "jk". Returns a function that puts the cursor in a title, in normal mode.
 */
export function titleVim(plugin: Plugin, escapes: () => string[]): (el: HTMLElement) => void {
	const states = new WeakMap<HTMLElement, TitleState>();
	let clicked = false;
	let typed = { key: "", at: 0 };
	const titleOf = (evt: Event) => (evt.target as HTMLElement).closest?.<HTMLElement>(TITLE) ?? null;

	const read = (el: HTMLElement): { text: string; from: number; to: number } => {
		const text = el.textContent ?? "";
		const selection = el.win.getSelection();
		if (!selection?.rangeCount) return { text, from: 0, to: 0 };
		const range = selection.getRangeAt(0);
		const before = range.cloneRange();
		before.selectNodeContents(el);
		before.setEnd(range.startContainer, range.startOffset);
		const from = Array.from(before.toString()).length;
		return { text, from, to: from + Array.from(range.toString()).length };
	};
	const show = (el: HTMLElement, state: TitleState) => {
		states.set(el, state);
		if (el.textContent !== state.text) {
			el.textContent = state.text;
			el.dispatchEvent(new InputEvent("input", { bubbles: true })); // Obsidian checks the new name
		}
		el.toggleClass(TITLE_NORMAL, state.mode === "normal");
		const chars = Array.from(state.text);
		const offset = (n: number) => chars.slice(0, n).join("").length;
		const node = el.firstChild ?? el;
		const selection = el.win.getSelection();
		selection?.setBaseAndExtent(node, el.firstChild ? offset(state.from) : 0, node, el.firstChild ? offset(state.to) : 0);
	};
	const normal = (el: HTMLElement, back: number, drop = 0) => {
		const now = read(el);
		const chars = Array.from(now.text);
		chars.splice(now.from - drop, drop);
		const from = Math.max(0, Math.min(now.from - drop - back, chars.length - 1));
		const undo = states.get(el)?.undo ?? [];
		show(el, { text: chars.join(""), from, to: Math.min(from + 1, chars.length), mode: "normal", pending: "", undo });
	};

	listen(plugin, "pointerdown", (evt) => (clicked = titleOf(evt) !== null));
	listen(plugin, "focusin", (evt) => {
		const el = titleOf(evt);
		// A rename command or a new note starts typing at once; a click starts in normal mode.
		if (el && !clicked) states.set(el, { ...read(el), mode: "insert", pending: "", undo: [el.textContent ?? ""] });
	});
	listen(plugin, "click", (evt) => {
		const el = titleOf(evt);
		if (!el || !clicked || !vimOn(plugin.app) || el.doc.activeElement !== el) return;
		clicked = false;
		const state = states.get(el);
		if (state?.mode === "insert") return;
		const now = read(el);
		if (now.to - now.from > 1) show(el, { ...now, mode: "normal", pending: "", undo: state?.undo ?? [] });
		else normal(el, 0);
	});
	listen(plugin, "focusout", (evt) => {
		const el = titleOf(evt);
		if (!el) return;
		states.delete(el);
		el.removeClass(TITLE_NORMAL);
	});
	listen(plugin, "keydown", (evt: KeyboardEvent) => {
		const el = titleOf(evt);
		if (!el || !evt.isTrusted || evt.isComposing || evt.ctrlKey || evt.altKey || evt.metaKey || !vimOn(plugin.app)) return;
		const take = () => {
			evt.preventDefault();
			evt.stopImmediatePropagation();
		};
		const state = states.get(el);
		if (state?.mode !== "normal") {
			const last = typed;
			typed = { key: evt.key, at: evt.timeStamp };
			const combo = evt.timeStamp - last.at < ESCAPE_WAIT_MS && escapes().includes(last.key + evt.key);
			if (evt.key !== "Escape" && !combo) return;
			take();
			typed = { key: "", at: 0 };
			normal(el, 1, combo ? 1 : 0);
			return;
		}
		if (["Shift", "Tab"].includes(evt.key)) return;
		take();
		const { leave, down, copy, paste, ...next } = titleKey({ ...state, ...read(el) }, evt.key);
		// `j` goes to the properties, where `k` came up from; the same spot both ways.
		const heading = down ? el.closest(".workspace-leaf-content")?.querySelector<HTMLElement>(".metadata-properties-heading") : null;
		if (heading && heading.offsetParent !== null) {
			heading.focus();
			return;
		}
		// Enter saves the name and goes to the text; Obsidian does that part.
		if (leave || down) {
			el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
			return;
		}
		show(el, next);
		if (copy !== undefined) void navigator.clipboard.writeText(copy);
		if (paste) void navigator.clipboard.readText().then((text) => show(el, titlePaste(next, text, paste)));
	});
	return (el) => {
		clicked = false;
		el.focus();
		normal(el, 0);
	};
}

/**
 * `k` on the first line goes to the title, through the properties if there are
 * any. A quick `ko` there adds a line above the first one instead. `dd` in the
 * properties removes the selected one, like Delete.
 */
export function topKeys(plugin: Plugin, enterTitle: (el: HTMLElement) => void): void {
	let up: { view: MarkdownView; at: number } | null = null;
	let lastD = 0;
	listen(plugin, "keydown", (evt: KeyboardEvent) => {
		if (!evt.isTrusted || evt.ctrlKey || evt.altKey || evt.metaKey || evt.isComposing || !vimOn(plugin.app)) return;
		const view = plugin.app.workspace.getActiveViewOfType(MarkdownView);
		const target = evt.target as HTMLElement;
		if (!view?.contentEl.contains(target)) return;
		const take = () => {
			evt.preventDefault();
			evt.stopImmediatePropagation();
		};
		const title = view.contentEl.querySelector<HTMLElement>(".inline-title");
		const cm: VimCm = (view.editor as any).cm?.cm;

		if (evt.key === "o" && up?.view === view && evt.timeStamp - up.at < QUICK_MS && !target.closest(".cm-content")) {
			take();
			up = null;
			view.editor.focus();
			view.editor.setCursor({ line: firstLine(view), ch: 0 });
			getAdapter()?.Vim.handleKey(cm, "O", "user");
			return;
		}

		const property = target.matches(".metadata-property") ? target : null;
		if (property && evt.key === "d") {
			take();
			const double = evt.timeStamp - lastD < ESCAPE_WAIT_MS;
			lastD = double ? 0 : evt.timeStamp;
			if (double) property.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", code: "Delete", keyCode: 46, bubbles: true, cancelable: true } as KeyboardEventInit));
			return;
		}
		lastD = 0;

		if (evt.key !== "k" || !title) return;
		if (target.matches(".metadata-properties-heading")) {
			take();
			enterTitle(title);
			return;
		}
		const state = cm?.state?.vim;
		if (!target.closest(".cm-content") || !state || state.insertMode || state.visualMode || state.inputState.operator || state.inputState.keyBuffer.length) return;
		if (view.editor.getCursor().line !== firstLine(view)) return;
		up = { view, at: evt.timeStamp };
		// Obsidian goes to the properties by itself. Without any, the title is next.
		if (firstLine(view) === 0) {
			take();
			enterTitle(title);
		}
	});
}

/** The first line of text, below the properties. */
function firstLine(view: MarkdownView): number {
	const text = view.editor.getValue();
	return text.slice(0, getFrontMatterInfo(text).contentStart).split("\n").length - 1;
}
