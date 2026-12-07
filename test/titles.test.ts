import { test } from "node:test";
import assert from "node:assert/strict";
import { firstWordsName } from "../src/titles.ts";

test("a date-only name takes the first words", () => {
	assert.equal(firstWordsName("6th Dec 2026 0930", "meeting notes\n- menu for the winter"), "6th Dec 2026 Meeting notes");
	assert.equal(firstWordsName("6th Dec 2026", "## call with [[Sami]] about the bakery order and pricing today"), "6th Dec 2026 Call with Sami about the bakery");
	assert.equal(firstWordsName("6th Dec 2026 1621", "\n\n- ![[x.png]]\n- the real start"), "6th Dec 2026 The real start");
});

test("a name you typed, or an empty note, stays", () => {
	assert.equal(firstWordsName("6th Dec 2026 Meeting", "text"), null);
	assert.equal(firstWordsName("Shop plan", "text"), null);
	assert.equal(firstWordsName("6th Dec 2026 1621", "  \n"), null);
});
