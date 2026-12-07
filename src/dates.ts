// Created and modified dates, kept as note properties because file times
// don't survive git (a clone or pull sets them to "now").

import { datePrefix, formatDateTime } from "./naming.ts";

export const CREATED = "created";
export const MODIFIED = "modified";

const DATE_VALUE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/;

/** Reads a date property as "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm"; null if it isn't one. */
export function parseDateValue(value: unknown): string | null {
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : formatDateTime(value);
	if (typeof value !== "string") return null;
	const match = DATE_VALUE.exec(value.trim());
	if (!match) return null;
	return match[2] ? `${match[1]}T${match[2]}` : match[1];
}

export interface DateSource {
	created: unknown;
	modified: unknown;
	basename: string;
	/** File modification time in ms. */
	mtime: number;
}

/**
 * Sortable created/modified values for a note. Falls back to a date in the
 * file name, then to the file's modification time.
 */
export function noteDates(source: DateSource): { created: string; modified: string } {
	const fileTime = formatDateTime(new Date(source.mtime));
	const created = parseDateValue(source.created) ?? datePrefix(source.basename) ?? fileTime;
	const modified = parseDateValue(source.modified) ?? (created > fileTime ? created : fileTime);
	return { created, modified };
}

/** Properties for a note created at the given time. */
export function newNoteContent(now: Date): string {
	const stamp = formatDateTime(now);
	return `---\n${CREATED}: ${stamp}\n${MODIFIED}: ${stamp}\n---\n`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "5th Dec 2026 00:13 Sat" for a stored date (without the time if it has none); anything else stays as it is. Names leave the weekday out. */
export function displayDate(value: string, weekday = true): string {
	const stored = parseDateValue(value);
	if (!stored) return value;
	const [date, time] = stored.split("T");
	const [year, month, day] = date.split("-").map(Number);
	if (!MONTHS[month - 1]) return value;
	const suffix = day >= 11 && day <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
	const wd = weekday ? ` ${WEEKDAYS[new Date(year, month - 1, day).getDay()]}` : "";
	return `${day}${suffix} ${MONTHS[month - 1]} ${year}${time ? ` ${time}` : ""}${wd}`;
}
