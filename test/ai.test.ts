import { test } from "node:test";
import assert from "node:assert/strict";
import { readDecisions, readKinds, readProjects, readTitle } from "../src/aiPrompts.ts";

test("replies are checked against the note and the lists", () => {
	assert.deepEqual(readTitle('{"title":"Bakery test week","description":"x"}'), { title: "Bakery test week", description: "x" });
	assert.equal(readTitle("nonsense"), null);
	assert.deepEqual(readDecisions('{"decisions":["we go with web","made up"]}', "- we go with web\n- other"), ["we go with web"]);
	assert.deepEqual(readProjects('{"projects":["Bakery","Nope"]}', ["Bakery", "Bike tours"]), ["Bakery"]);
	assert.deepEqual([...readKinds('{"kinds":{"0":"Meeting","1":"Bogus","2":null}}', ["Meeting"])], [[0, "Meeting"]]);
});
