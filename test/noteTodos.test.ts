import { test } from "node:test";
import assert from "node:assert/strict";
import { addNoteTodos, noteTodos, tickNoteTodo } from "../src/noteTodos.ts";
import { readItems } from "../src/aiPrompts.ts";

const note = ["Meeting with the baker", "- [ ] milk", "- talked about prices", "", "## To-dos", "- [ ] send the menu", "- [x] call Omar", "", "## Later", "- [ ] not this one"].join("\n");

test("only checkboxes under the To-dos heading count", () => {
	assert.deepEqual(noteTodos(note), [
		{ line: 5, text: "send the menu", done: false },
		{ line: 6, text: "call Omar", done: true },
	]);
	assert.deepEqual(noteTodos("- [ ] milk\n- [ ] eggs"), []);
	assert.deepEqual(noteTodos("```\n## To-dos\n- [ ] in code\n```"), []);
	assert.deepEqual(noteTodos("### to-dos\n- [ ] a\n#### Sub\n- [ ] b\n### Next\n- [ ] c").map((t) => t.text), ["a", "b"]);
});

test("to-dos are added to the section, which is made when missing", () => {
	assert.equal(addNoteTodos("Some notes\n", ["ask Sara", "book the van"]), "Some notes\n\n## To-dos\n- [ ] ask Sara\n- [ ] book the van\n");
	const added = addNoteTodos(note, ["check the oven"]);
	assert.deepEqual(noteTodos(added).map((t) => t.text), ["send the menu", "call Omar", "check the oven"]);
	assert.ok(added.includes("- [x] call Omar\n- [ ] check the oven\n\n## Later"));
	assert.equal(addNoteTodos(note, []), note);
});

test("ticking finds the to-do by its text", () => {
	const ticked = tickNoteTodo(note, { line: 5, text: "send the menu" }, true)!;
	assert.ok(ticked.includes("- [x] send the menu"));
	const moved = tickNoteTodo("new line\n" + note, { line: 5, text: "send the menu" }, true)!;
	assert.ok(moved.includes("- [x] send the menu"));
	assert.ok(tickNoteTodo(note, { line: 6, text: "call Omar" }, false)!.includes("- [ ] call Omar"));
	assert.equal(tickNoteTodo(note, { line: 5, text: "gone" }, true), null);
});

test("AI items come once each, without the taken ones", () => {
	const reply = '{"todos":["- [ ] Ask Sara for prices","ask sara for prices.","Book the van",""," Send   the menu "]}';
	assert.deepEqual(readItems(reply, "todos", ["send the menu"]), ["Ask Sara for prices", "Book the van"]);
	assert.equal(readItems("nonsense", "decisions"), null);
	assert.equal(readItems('{"todos":["cut off', "todos"), null);
	assert.deepEqual(readItems('{"decisions":[]}', "decisions"), []);
});
