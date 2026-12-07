import assert from "node:assert/strict";
import { test } from "node:test";
import { displayDate } from "../src/dates.ts";
import { inCodeOrProperties, itemPrefix } from "../src/lists.ts";
import { titleKey, titlePaste, type TitleResult } from "../src/titleVim.ts";

test("a new list item copies indent and marker, and starts unticked", () => {
	assert.equal(itemPrefix("- one"), "- ");
	assert.equal(itemPrefix("\t* two"), "\t* ");
	assert.equal(itemPrefix("- [x] done"), "- [ ] ");
	assert.equal(itemPrefix("- [ ]"), "- [ ] ");
	assert.equal(itemPrefix("  3. three"), "  3. ");
	assert.equal(itemPrefix("> - quoted"), "> - ");
	assert.equal(itemPrefix("- "), "- ");
	for (const line of ["text", "", "-5 degrees", "**bold**", "---", "> quote"]) assert.equal(itemPrefix(line), null, line);
});

test("lists in properties and code blocks are left alone", () => {
	const lines = ["---", "tags:", "  - a", "---", "- list", "```", "- code", "```", "- list"];
	assert.deepEqual(lines.map((_, i) => inCodeOrProperties(lines, i)), [false, true, true, true, false, false, true, true, false]);
	assert.equal(inCodeOrProperties(["text", "---", "- list"], 2), false);
});

/** Types keys in normal mode with the cursor on character `at`. */
function type(text: string, at: number, keys: string[]): TitleResult {
	let state: TitleResult = { text, from: at, to: at + 1, mode: "normal", pending: "", undo: [] };
	for (const key of keys) state = titleKey(state, key);
	return state;
}
const result = (text: string, at: number, keys: string) => {
	const s = type(text, at, [...keys]);
	return [s.text, s.from, s.mode];
};

test("title: moving around", () => {
	assert.deepEqual(result("call with noor", 0, "w"), ["call with noor", 5, "normal"]);
	assert.deepEqual(result("call with noor", 5, "e"), ["call with noor", 8, "normal"]);
	assert.deepEqual(result("call with noor", 10, "b"), ["call with noor", 5, "normal"]);
	assert.deepEqual(result("call with noor", 0, "$"), ["call with noor", 13, "normal"]);
	assert.deepEqual(result("call with noor", 13, "l"), ["call with noor", 13, "normal"]);
	assert.deepEqual(result("call with noor", 0, "h"), ["call with noor", 0, "normal"]);
});

test("title: editing", () => {
	assert.deepEqual(result("call with noor", 5, "dw"), ["call noor", 5, "normal"]);
	assert.deepEqual(result("call with noor", 5, "cw"), ["call  noor", 5, "insert"]);
	assert.deepEqual(result("call with noor", 7, "ciw"), ["call  noor", 5, "insert"]);
	assert.deepEqual(result("call with noor", 10, "D"), ["call with ", 9, "normal"]);
	assert.deepEqual(result("call", 0, "dd"), ["", 0, "normal"]);
	assert.deepEqual(result("call", 1, "cc"), ["", 0, "insert"]);
	assert.deepEqual(result("call", 3, "x"), ["cal", 2, "normal"]);
	assert.deepEqual(result("call", 3, "a"), ["call", 4, "insert"]);
	assert.deepEqual(result("", 0, "x$wbe"), ["", 0, "normal"]);
	assert.deepEqual(result("🌲 tree", 0, "x"), [" tree", 0, "normal"]);
	assert.deepEqual(result("call", 1, "dq"), ["call", 1, "normal"]);
	assert.deepEqual(result("call with noor", 5, "dwxu"), ["call noor", 0, "normal"]);
	assert.deepEqual(result("call with noor", 5, "dwxuu"), ["call with noor", 0, "normal"]);
});

test("title: j and Enter go to the text", () => {
	assert.equal(type("a", 0, ["j"]).down, true);
	assert.equal(type("a", 0, ["j"]).leave, undefined);
	assert.equal(type("a", 0, ["Enter"]).leave, true);
	assert.equal(type("a", 0, ["d", "j"]).leave, undefined);
	assert.equal(type("a", 0, ["d", "j"]).down, undefined);
});

test("dates are shown with the day first and the time if there is one", () => {
	assert.equal(displayDate("2026-12-05T00:13"), "5th Dec 2026 00:13 Sat");
	assert.equal(displayDate("2026-12-05T00:13", false), "5th Dec 2026 00:13");
	assert.equal(displayDate("2026-12-05T00:13:20"), "5th Dec 2026 00:13 Sat");
	assert.equal(displayDate("2026-12-01"), "1st Dec 2026 Tue");
	assert.equal(displayDate("2026-11-22"), "22nd Nov 2026 Sun");
	assert.equal(displayDate("2026-11-13"), "13th Nov 2026 Fri");
	assert.equal(displayDate("{{date}}"), "{{date}}");
	assert.equal(displayDate(""), "");
});

test("title: Space then y or p uses the clipboard", () => {
	assert.equal(type("call with noor", 5, [" ", "y", "y"]).copy, "call with noor");
	assert.equal(type("call with noor", 5, [" ", "y", "i", "w"]).copy, "with");
	assert.equal(type("call with noor", 5, [" ", "p"]).paste, "after");
	assert.deepEqual([type("call", 0, [" ", "x"]).text, type("call", 0, [" ", " "]).from], ["cll", 1]);
	const s = titlePaste(type("call", 3, []), " noor\n", "after");
	assert.deepEqual([s.text, s.from, titlePaste(type("", 0, []), "a", "after").text], ["callnoor", 7, "a"]);
});
