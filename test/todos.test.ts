import assert from "node:assert/strict";
import { test } from "node:test";
import { dateQuery } from "../src/dateQuery.ts";
import { linkFor, matchNames, pieces, plain } from "../src/selection.ts";
import { addTodo, type Move, removeTodo, settle, settleChange, weekName } from "../src/todos.ts";

const now = new Date(2026, 11, 5, 4, 0); // a Saturday
const hit = (q: string, stored: string, start = 0, at = now) => dateQuery(q, at, start)?.(stored) ?? null;

test("dates in the search", () => {
	assert.equal(hit("7th sep", "2026-09-07T10:10"), true);
	assert.equal(hit("7 sept", "2026-09-07"), true);
	assert.equal(hit("September 7", "2025-09-07"), true);
	assert.equal(hit("7th sep 2026", "2025-09-07"), false);
	assert.equal(hit("7th sep", "2026-09-17"), false);
	assert.equal(hit("today", "2026-12-05T01:00"), true);
	assert.equal(hit("yesterday", "2026-12-04"), true);
	assert.equal(dateQuery("tuesday", now, 0), null);
	assert.equal(dateQuery("monday planning", now, 0), null);
	assert.equal(dateQuery("40 cakes", now, 0), null);
	assert.equal(dateQuery("last call", now, 0), null);
});

test("last, this and next count whole weeks", () => {
	// The week is Sunday 29 Nov to Saturday 5 Dec.
	assert.equal(hit("this tuesday", "2026-12-01"), true);
	assert.equal(hit("last tuesday", "2026-11-24"), true);
	assert.equal(hit("next tue", "2026-12-08"), true);
	assert.equal(hit("this sunday", "2026-11-29"), true);
	assert.equal(hit("this sunday", "2026-12-06", 1), true);
	assert.equal(hit("last tuesday", "2026-12-01", 0, new Date(2026, 11, 6)), true);
});

test("week names", () => {
	assert.equal(weekName(now, 0), "2026-W49");
	assert.equal(weekName(new Date(2026, 11, 6), 0), "2026-W50");
	assert.equal(weekName(new Date(2026, 11, 6), 1), "2026-W49");
	assert.equal(weekName(new Date(2027, 0, 2), 0), "2026-W53");
	assert.equal(weekName(new Date(2027, 0, 3), 0), "2027-W01");
	assert.equal(weekName(new Date(2026, 11, 5), 6), "2026-W50");
});

const move = (text: string, at: number) => {
	const lines = text.split("\n");
	const m: Move | null = settle(lines, at);
	if (!m) return text;
	const part = lines.slice(m.from, m.to + 1);
	const rest = [...lines.slice(0, m.before), ...part, ...lines.slice(m.before)];
	rest.splice(m.before <= m.from ? m.from + part.length : m.from, part.length);
	return rest.join("\n");
};

test("ticked to-dos go below the open ones", () => {
	assert.equal(move("- [x] a\n- [ ] b\n- [ ] c\n- [x] d", 0), "- [ ] b\n- [ ] c\n- [x] a\n- [x] d");
	assert.equal(move("- [ ] a\n- [x] b\n- [x] c", 1), "- [ ] a\n- [x] b\n- [x] c");
	assert.equal(move("- [x] a", 0), "- [x] a");
	assert.equal(move("- [x] a\n\t- [ ] sub\n- [ ] b\n\ntext", 0), "- [ ] b\n- [x] a\n\t- [ ] sub\n\ntext");
});

test("an unticked to-do goes to the end of the open ones", () => {
	assert.equal(move("- [ ] a\n- [x] b\n- [ ] c", 2), "- [ ] a\n- [ ] c\n- [x] b");
	assert.equal(move("- [x] a\n- [ ] b", 1), "- [ ] b\n- [x] a");
	assert.equal(move("- [x] a\n- [ ] b\n\n- [ ] other list", 1), "- [ ] b\n- [x] a\n\n- [ ] other list");
});

test("adding and removing a to-do", () => {
	assert.equal(addTodo("---\ntags:\n  - weekly\n---\n- [ ] \n", "x"), "---\ntags:\n  - weekly\n---\n- [ ] x\n");
	assert.equal(addTodo("- [ ] a\n- [x] b\n", "x"), "- [ ] a\n- [ ] x\n- [x] b\n");
	assert.equal(addTodo("- [x] b\n", "x"), "- [ ] x\n- [x] b\n");
	assert.equal(addTodo("hello\n", "x"), "hello\n- [ ] x\n");
	assert.equal(removeTodo("- [ ] a\n- [ ] x\n- [x] b\n", "x"), "- [ ] a\n- [x] b\n");
	assert.equal(removeTodo("- [x] x\n", "x"), "- [x] x\n");
});

test("selected text", () => {
	const text = "- new printer in january\n\t- [ ] ask sami \n\n";
	assert.deepEqual(pieces(text).map((p) => [p.text, text.slice(p.from, p.to)]), [
		["new printer in january", "new printer in january"],
		["ask sami", "ask sami"],
	]);
	assert.equal(plain("[[Noor Khalil|noor]] gets **a** printer"), "noor gets a printer");
	assert.equal(linkFor("New printer", "new printer"), "[[new printer]]");
	assert.equal(linkFor("Noor Khalil", "noor"), "[[Noor Khalil|noor]]");
});

test("finding the page a name means", () => {
	const pages = [{ names: ["Noor Khalil", "نور"] }, { names: ["Sami Haddad"] }, { names: ["Noor"] }];
	assert.deepEqual(matchNames("sami", pages), [pages[1]]);
	assert.deepEqual(matchNames("Sami's", pages), [pages[1]]);
	assert.deepEqual(matchNames("noor", pages), [pages[2]]);
	assert.deepEqual(matchNames("noor", pages.slice(0, 2)), [pages[0]]);
	assert.deepEqual(matchNames("نُور", pages), [pages[0]]);
	assert.deepEqual(matchNames("sam", pages), []);
});

test("a tick made outside the editor", () => {
	assert.equal(settleChange("- [ ] a\n- [ ] b\n", "- [x] a\n- [ ] b\n"), "- [ ] b\n- [x] a\n");
	assert.equal(settleChange("- [ ] a\n- [x] b\n- [x] c", "- [ ] a\n- [x] b\n- [ ] c"), "- [ ] a\n- [ ] c\n- [x] b");
	assert.equal(settleChange("- [ ] a\n- [ ] b", "- [x] a\n- [ ] c"), "- [x] a\n- [ ] c");
});
