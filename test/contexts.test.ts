import { test } from "node:test";
import assert from "node:assert/strict";
import { asLinks, type ContextPage, contextEntries, courseName, narrowTo, pairRename } from "../src/contexts.ts";

const pages: ContextPage[] = [
	{ path: "Waraqat.md", name: "Waraqat", aliases: ["waraqat"], category: "Book" },
	{ path: "Novel.md", name: "Novel", aliases: [], category: "Book" },
	{ path: "Teacher.md", name: "Teacher", aliases: ["mentor"], category: "Person" },
	{ path: "Waraqat · Teacher.md", name: "Waraqat · Teacher", aliases: [], category: "Course", book: "Waraqat", teacher: "Teacher" },
	{ path: "CS50.md", name: "CS50", aliases: [], category: "Course" },
	{ path: "Client.md", name: "Client", aliases: [], category: "Person" },
	{ path: "Agency.md", name: "Agency", aliases: [], category: "Company" },
	{ path: "Shop.md", name: "Shop", aliases: [], category: "Project", owner: "Client", team: "Agency" },
	{ path: "Tool.md", name: "Tool", aliases: [], category: "Project", owner: "Agency", team: "Agency" },
	{ path: "Mine.md", name: "Mine", aliases: [], category: "Project", owner: "Me" },
	{ path: "Me.md", name: "Me", aliases: [], category: "Person" },
];
const entries = contextEntries(pages, () => 0);
const get = (name: string) => entries.find((e) => e.name === name && e.type === "page")!;

test("a pair course links the book and the teacher, not itself", () => {
	assert.deepEqual(get("Waraqat · Teacher").properties, { topics: ["Waraqat"], people: ["Teacher"] });
	assert.deepEqual(get("Waraqat · Teacher").targets, ["Waraqat.md", "Teacher.md"]);
	assert.match(get("Waraqat · Teacher").search, /mentor/);
});

test("a normal course and a book link themselves", () => {
	assert.deepEqual(get("CS50").properties, { topics: ["CS50"], people: [] });
	assert.deepEqual(get("Novel").properties, { topics: ["Novel"], people: [] });
});

test("a project brings its owner and team: a person to people, a company to topics", () => {
	assert.deepEqual(get("Shop").properties, { topics: ["Shop", "Agency"], people: ["Client"] });
	assert.deepEqual(get("Tool").properties, { topics: ["Tool", "Agency"], people: [] });
});

test("nothing comes along when the owner is Me", () => {
	assert.deepEqual(get("Mine").properties, { topics: ["Mine"], people: [] });
});

test("teachers, owners and teams narrow the list", () => {
	assert.deepEqual(narrowTo(entries, "Teacher").map((e) => e.name), ["Waraqat · Teacher"]);
	assert.deepEqual(narrowTo(entries, "Agency").map((e) => e.name).sort(), ["Shop", "Tool"]);
	assert.ok(entries.some((e) => e.type === "narrow" && e.name === "Client"));
	assert.ok(!entries.some((e) => e.type === "narrow" && e.name === "Me"));
});

test("recently used come first", () => {
	const recent = contextEntries(pages, (t) => (t.includes("Shop.md") ? 5 : 0));
	assert.equal(recent[0].name, "Shop");
});

test("names and links", () => {
	assert.equal(courseName("Waraqat", "Teacher"), "Waraqat · Teacher");
	assert.deepEqual(asLinks({ topics: ["A"], people: [] }), { topics: ["[[A]]"] });
});

test("a pair named after its book and teacher follows them; one renamed by hand keeps its name", () => {
	assert.equal(pairRename("Waraqat · Teacher", "Waraqat · Teacher", "Sharh al-Waraqat · Teacher"), "Sharh al-Waraqat · Teacher");
	assert.equal(pairRename("Usool", "Waraqat · Teacher", "Sharh al-Waraqat · Teacher"), null);
	assert.equal(pairRename("Waraqat · Teacher", "Waraqat · Teacher", "Waraqat · Teacher"), null);
	assert.equal(pairRename("Waraqat · Teacher", undefined, "Sharh al-Waraqat · Teacher"), null);
	assert.equal(pairRename("Waraqat · Teacher", "Waraqat · Teacher", null), null);
});
