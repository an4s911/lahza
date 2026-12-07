// Reads a date typed in the note search: "7th sep", "today", "last tuesday". Pure.

import { formatDate } from "./naming.ts";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** The first day of the week `d` is in. `weekStart`: 0 is Sunday. */
export function startOfWeek(d: Date, weekStart: number): Date {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - weekStart + 7) % 7));
}

/** Three letters are enough: "tue" and "tues" are Tuesday. */
const find = (names: string[], short: string) => (short.length < 3 ? -1 : names.findIndex((n) => n.startsWith(short === "sept" ? "sep" : short)));

/**
 * A test for stored dates ("2026-09-07…"), or null if the text isn't a date.
 * Without a year, every year counts.
 */
export function dateQuery(text: string, now: Date, weekStart: number): ((stored: string) => boolean) | null {
	const q = text.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
	const day = (d: Date) => {
		const wanted = formatDate(d);
		return (stored: string) => stored.startsWith(wanted);
	};
	const one = relativeDay(q, now, weekStart);
	if (one) return day(one);

	const range = /^(last|this|next) (week|month|year)$/.exec(q);
	if (range) {
		const step = { last: -1, this: 0, next: 1 }[range[1] as "last" | "this" | "next"];
		let from: Date, to: Date;
		if (range[2] === "week") {
			from = startOfWeek(now, weekStart);
			from.setDate(from.getDate() + 7 * step);
			to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
		} else if (range[2] === "month") {
			from = new Date(now.getFullYear(), now.getMonth() + step, 1);
			to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
		} else {
			from = new Date(now.getFullYear() + step, 0, 1);
			to = new Date(from.getFullYear() + 1, 0, 1);
		}
		const [a, b] = [formatDate(from), formatDate(to)];
		return (stored) => stored.slice(0, 10) >= a && stored.slice(0, 10) < b;
	}

	if (/^\d{4}-\d{2}-\d{2}$/.test(q)) return (stored) => stored.startsWith(q);
	const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (\d{4}))?$/.exec(q);
	const monthFirst = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(q);
	const match = dayFirst ?? monthFirst;
	if (!match) return null;
	const [d, name] = dayFirst ? [match[1], match[2]] : [match[2], match[1]];
	const month = find(MONTHS, name) + 1;
	if (!month || Number(d) < 1 || Number(d) > 31) return null;
	const rest = `-${String(month).padStart(2, "0")}-${d.padStart(2, "0")}`;
	return (stored) => (match[3] ? stored.startsWith(match[3] + rest) : stored.slice(4, 10) === rest);
}

/** "today", "yest", "tomo", "next fri", "monday": one day, or null. */
function relativeDay(q: string, now: Date, weekStart: number, bare = false): Date | null {
	// The start of the word is enough: "yest", "tod", "tomo". ("tom" could be a name.)
	const words: [string, number, number][] = [["yesterday", -1, 4], ["today", 0, 3], ["tomorrow", 1, 4]];
	const shift = words.find(([word, , least]) => q.length >= least && word.startsWith(q))?.[1];
	if (shift !== undefined) return new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
	const relative = /^(?:(last|this|next) )?([a-z]+)$/.exec(q);
	if (!relative) return null;
	const wanted = find(DAYS, relative[2]);
	// A bare day name ("tuesday") is only a date when inserting one; in search it is a word.
	if (wanted < 0 || (!relative[1] && !bare)) return null;
	// A bare day name is the next one from today, or today.
	if (!relative[1]) return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((wanted - now.getDay() + 7) % 7));
	const d = startOfWeek(now, weekStart);
	const week = { last: -7, this: 0, next: 7 }[relative[1] as "last" | "this" | "next"];
	d.setDate(d.getDate() + week + ((wanted - weekStart + 7) % 7));
	return d;
}

/**
 * The one day a typed text means, as "YYYY-MM-DD", or null. Takes the same words as
 * the note search; a date without a year is this year.
 */
export function dayFrom(text: string, now: Date, weekStart: number): string | null {
	const q = text.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
	const one = relativeDay(q, now, weekStart, true);
	if (one) return formatDate(one);
	if (/^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
	const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (\d{4}))?$/.exec(q);
	const monthFirst = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(q);
	const match = dayFirst ?? monthFirst;
	if (!match) return null;
	const [d, name] = dayFirst ? [match[1], match[2]] : [match[2], match[1]];
	const month = find(MONTHS, name) + 1;
	if (!month || Number(d) < 1 || Number(d) > 31) return null;
	return `${match[3] ?? now.getFullYear()}-${String(month).padStart(2, "0")}-${d.padStart(2, "0")}`;
}
