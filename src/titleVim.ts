/** A small vim for the one-line note title. Positions count characters, not bytes, so emoji stay whole. */

export interface TitleState {
	text: string;
	/** Selected characters; in normal mode the one under the cursor. */
	from: number;
	to: number;
	mode: "normal" | "insert";
	/** Keys typed so far of a command such as `dw` or `ciw`. */
	pending: string;
	undo: string[];
}

/** What a key asks for besides a new state. */
export interface TitleResult extends TitleState {
	/** Save the title and go to the text. */
	leave?: boolean;
	/** Save the title and go down: to the properties if there are any, otherwise the text. */
	down?: boolean;
	/** Text to put on the clipboard. */
	copy?: string;
	/** Paste the clipboard after or before the cursor. */
	paste?: "after" | "before";
}

/** Puts text in the title, next to the cursor. */
export function titlePaste(state: TitleState, text: string, where: "after" | "before"): TitleState {
	const chars = Array.from(state.text);
	const added = Array.from(text.replace(/\s+/g, " ").trim());
	const at = Math.min(state.from + (where === "after" && chars.length ? 1 : 0), chars.length);
	const end = Math.max(0, at + added.length - 1);
	chars.splice(at, 0, ...added);
	return { ...state, text: chars.join(""), from: end, to: end + 1, undo: [...state.undo, state.text] };
}

const kind = (c: string) => (/\s/.test(c) ? 0 : /[\p{L}\p{N}_]/u.test(c) ? 1 : 2);

function nextWord(chars: string[], at: number): number {
	let i = at;
	const k = chars[i] === undefined ? 0 : kind(chars[i]);
	while (i < chars.length && k && kind(chars[i]) === k) i++;
	while (i < chars.length && !kind(chars[i])) i++;
	return i;
}

function wordEnd(chars: string[], at: number): number {
	let i = at + 1;
	while (i < chars.length && !kind(chars[i])) i++;
	while (i + 1 < chars.length && kind(chars[i + 1]) === kind(chars[i])) i++;
	return Math.max(0, Math.min(i, chars.length - 1));
}

function wordStart(chars: string[], at: number): number {
	let i = at - 1;
	while (i > 0 && !kind(chars[i])) i--;
	while (i > 0 && kind(chars[i - 1]) === kind(chars[i])) i--;
	return Math.max(0, i);
}

function innerWord(chars: string[], at: number): [number, number] {
	if (!chars.length) return [0, 0];
	const k = kind(chars[at]);
	let from = at;
	let to = at + 1;
	while (from > 0 && kind(chars[from - 1]) === k) from--;
	while (to < chars.length && kind(chars[to]) === k) to++;
	return [from, to];
}

/** The range an operator such as `d` covers for a motion, or null if the motion isn't known. */
function motionRange(chars: string[], at: number, motion: string): [number, number] | null {
	const end = chars.length;
	switch (motion) {
		case "w": return [at, nextWord(chars, at)];
		case "e": return [at, wordEnd(chars, at) + 1];
		case "b": return [wordStart(chars, at), at];
		case "h": return [Math.max(0, at - 1), at];
		case "l": return [at, at + 1];
		case "$": return [at, end];
		case "0": case "^": return [0, at];
		case "iw": return innerWord(chars, at);
		default: return null;
	}
}

/** The state after a normal-mode key. Space then y or p uses the clipboard. */
export function titleKey(state: TitleState, key: string): TitleResult {
	const chars = Array.from(state.text);
	const last = Math.max(0, chars.length - 1);
	const at = Math.min(state.from, last);
	const rest: TitleState = { ...state, pending: "" };
	const move = (to: number): TitleState => {
		const pos = Math.max(0, Math.min(to, last));
		return { ...rest, from: pos, to: Math.min(pos + 1, chars.length) };
	};
	const insert = (pos: number): TitleState => ({ ...rest, mode: "insert", from: pos, to: pos, undo: [...state.undo, state.text] });
	const cut = (from: number, to: number, change: boolean): TitleState => {
		const left = [...chars.slice(0, from), ...chars.slice(to)];
		const pos = change ? from : Math.max(0, Math.min(from, left.length - 1));
		return {
			...rest,
			text: left.join(""),
			mode: change ? "insert" : "normal",
			from: pos,
			to: change ? pos : Math.min(pos + 1, left.length),
			undo: [...state.undo, state.text],
		};
	};

	if (state.pending === " ") {
		if (key === "p" || key === "P") return { ...rest, paste: key === "p" ? "after" : "before" };
		if (key !== "y") return titleKey(move(at + 1), key);
		if (state.to - state.from > 1) return { ...move(state.from), copy: chars.slice(state.from, state.to).join("") };
		return { ...state, pending: " y" };
	}
	if (state.pending.startsWith(" y")) {
		const motion = state.pending.slice(2) + key;
		if (motion === "i") return { ...state, pending: " yi" };
		const range = motion === "y" ? [0, chars.length] : motionRange(chars, at, motion);
		return range ? { ...rest, copy: chars.slice(range[0], range[1]).join("") } : rest;
	}
	if (state.pending) {
		const op = state.pending[0];
		const motion = state.pending.slice(1) + key;
		if (motion === "i") return { ...state, pending: op + motion };
		if (motion === op) return cut(0, chars.length, op === "c");
		// As in vim, `cw` keeps the space after the word.
		const range = op === "c" && motion === "w" && chars.length ? [at, innerWord(chars, at)[1]] : motionRange(chars, at, motion);
		return range ? cut(range[0], range[1], op === "c") : rest;
	}
	// Text selected with the mouse.
	if (state.to - state.from > 1 && "xdcs".includes(key)) return cut(state.from, state.to, key === "c" || key === "s");

	switch (key) {
		case "h": case "ArrowLeft": case "Backspace": return move(at - 1);
		case "l": case "ArrowRight": return move(at + 1);
		case " ": return { ...state, pending: " " };
		case "w": return move(nextWord(chars, at));
		case "b": return move(wordStart(chars, at));
		case "e": return move(wordEnd(chars, at));
		case "0": case "^": case "Home": return move(0);
		case "$": case "End": return move(last);
		case "i": return insert(at);
		case "a": return insert(Math.min(at + 1, chars.length));
		case "I": return insert(0);
		case "A": return insert(chars.length);
		case "x": case "Delete": return chars.length ? cut(at, at + 1, false) : rest;
		case "s": return cut(at, at + 1, true);
		case "D": return cut(at, chars.length, false);
		case "C": return cut(at, chars.length, true);
		case "S": return cut(0, chars.length, true);
		case "d": case "c": return { ...state, pending: key };
		case "u": {
			const undo = [...state.undo];
			let text = undo.pop();
			while (text === state.text) text = undo.pop();
			return text === undefined ? { ...rest, undo } : { ...rest, text, undo, from: 0, to: Math.min(1, text.length) };
		}
		case "j": case "ArrowDown": return { ...rest, down: true };
		case "Enter": return { ...rest, leave: true };
		default: return rest;
	}
}
