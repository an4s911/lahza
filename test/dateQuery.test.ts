import { test } from "node:test";
import assert from "node:assert/strict";
import { dateQuery } from "../src/dateQuery.ts";

const now = new Date(2026, 11, 6, 12, 0); // Sunday 6 Dec 2026
test("last, this and next week, month and year", () => {
	const lastWeek = dateQuery("last week", now, 0)!;
	assert.ok(lastWeek("2026-11-29T10:00") && lastWeek("2026-12-05") && !lastWeek("2026-12-06") && !lastWeek("2026-11-28"));
	const thisMonth = dateQuery("this month", now, 0)!;
	assert.ok(thisMonth("2026-12-01") && !thisMonth("2026-11-30"));
	const lastYear = dateQuery("last year", now, 0)!;
	assert.ok(lastYear("2025-06-01") && !lastYear("2026-01-01"));
	assert.equal(dateQuery("last weekend", now, 0), null);
});

test("yesterday, today and tomorrow from their first letters", () => {
	const now = new Date(2026, 11, 6);
	const on = (q: string, stored: string) => dateQuery(q, now, 1)?.(stored) ?? null;
	assert.equal(on("yest", "2026-12-05T10:00"), true);
	assert.equal(on("yesterd", "2026-12-05"), true);
	assert.equal(on("tod", "2026-12-06"), true);
	assert.equal(on("tomo", "2026-12-07"), true);
	assert.equal(on("tom", "2026-12-07"), null);
	assert.equal(on("ye", "2026-12-05"), null);
});

test("the one day a typed text means", async () => {
	const { dayFrom } = await import("../src/dateQuery.ts");
	const now = new Date(2026, 11, 7); // Monday
	assert.equal(dayFrom("today", now, 0), "2026-12-07");
	assert.equal(dayFrom("tomo", now, 0), "2026-12-08");
	assert.equal(dayFrom("yest", now, 0), "2026-12-06");
	assert.equal(dayFrom("friday", now, 0), "2026-12-11");
	assert.equal(dayFrom("monday", now, 0), "2026-12-07");
	assert.equal(dayFrom("next fri", now, 0), "2026-12-18");
	assert.equal(dayFrom("7th sep", now, 0), "2026-09-07");
	assert.equal(dayFrom("jan 3 2027", now, 0), "2027-01-03");
	assert.equal(dayFrom("meeting", now, 0), null);
});
