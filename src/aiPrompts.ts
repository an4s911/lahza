// What is sent to the AI, and reading its JSON replies. Pure.

export interface ChatMessage {
	role: "system" | "user";
	content: string;
}

const MAX_CHARS = 6000;
const cut = (text: string) => (text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n[…cut]` : text);

const system = (lines: string[]): ChatMessage => ({ role: "system", content: lines.join("\n") });

export function titleMessages(body: string): ChatMessage[] {
	return [
		system([
			"You name and summarize short personal notes (meeting notes, ideas, study notes, lists).",
			'Reply with JSON only: {"title": string, "description": string}.',
			"title: 2-6 words, specific (people, projects or topics in the note), no date, no quotes, no trailing punctuation. Only the first letter capital, except names.",
			"description: one plain sentence, at most 20 words, saying what the note is about.",
			"Write in the note's main language. Keep non-English terms (e.g. Arabic words) as they appear.",
			"Do not invent facts that are not in the note.",
		]),
		{ role: "user", content: cut(body) },
	];
}

const PIECES = "It can come from anywhere in the note: part of a line, or pieced together from several places.";

/** `taken`: decisions already made from this note, so they aren't suggested again. */
export function decisionMessages(body: string, taken: string[] = []): ChatMessage[] {
	return [
		system([
			"You find decisions in a personal note, often rough meeting notes. A decision is something settled: a choice that was made and stays true until it changes, such as which tool, supplier, date, price or rule to use.",
			"",
			"Examples of decisions:",
			"- We go with Stripe for payments.",
			"- The launch moves to March.",
			"- Orders close at 8 pm the day before.",
			"- Drop the map page from the first version.",
			"- Refunds go back to the original card.",
			"",
			"Not decisions: things still to do (look into, ask, check, set up), questions, ideas, options still being weighed, and things someone said or mentioned.",
			"A line can hold both a decision and a to-do. Write only the decision part: how things will be.",
			...(taken.length ? ["Decisions already taken from this note are listed after it. Don't suggest those again, even in other words."] : []),
			"",
			`Write each decision as one short, plain sentence that is easy to read at a glance, in the note's words: about 12 words at most. ${PIECES}`,
			"",
			'Reply with JSON only: {"decisions": string[]}. No decisions: an empty list.',
		]),
		{ role: "user", content: cut(body) + (taken.length ? `\n\n---\nDecisions already taken:\n${taken.map((d) => `- ${d}`).join("\n")}` : "") },
	];
}

/** The note is sent with its "To-dos" section, which holds the ones already taken. */
export function todoMessages(body: string, hasTaken: boolean): ChatMessage[] {
	return [
		system([
			"You find to-dos in a personal note, often long meeting notes. A to-do is something the writer has to do or come back to: look into, research, ask someone, check, set up, change or send something, or an open question they need to find the answer to.",
			"",
			"Examples of to-dos:",
			"- look into whether the app store needs to review this first",
			"- ask Sara for the supplier's price list",
			"- does the courier deliver on Fridays?",
			"- send the contract to Omar by Thursday",
			"- set up the staging server",
			"",
			"A change or feature that someone asked for is a to-do, even if it is also a decision.",
			"Not to-dos: decisions already made, things already done, notes about what someone said, and ideas, what-ifs and someday-maybes.",
			...(hasTaken ? ['To-dos already under the "To-dos" heading are taken. Don\'t suggest those again, even in other words.'] : []),
			"",
			`Write each to-do as one short line, in the note's words, with enough context to make sense on its own. ${PIECES}`,
			"",
			'Reply with JSON only: {"todos": string[]}. No to-dos: an empty list.',
		]),
		{ role: "user", content: cut(body) },
	];
}

export function projectMessages(body: string, projects: string[]): ChatMessage[] {
	return [
		system([
			"You pick which of the user's projects a note is about.",
			'Reply with JSON only: {"projects": string[]}.',
			"Up to 3 names, best first, copied exactly from the list. None fits: an empty list.",
		]),
		{ role: "user", content: `Projects:\n${projects.map((p) => `- ${p}`).join("\n")}\n\nNote:\n${cut(body)}` },
	];
}

export function kindMessages(notes: { id: number; text: string }[], kinds: string[]): ChatMessage[] {
	return [
		system([
			"You suggest what kind each personal note is.",
			'Reply with JSON only: {"kinds": {"<id>": string | null}}.',
			`Use only these kinds, copied exactly: ${kinds.join(", ")}. Unsure: null.`,
		]),
		{ role: "user", content: notes.map((n) => `#${n.id}\n${cut(n.text).slice(0, 800)}`).join("\n\n") },
	];
}

function json(reply: string): any {
	const start = reply.indexOf("{");
	const end = reply.lastIndexOf("}");
	try {
		return JSON.parse(reply.slice(start, end + 1));
	} catch {
		return {};
	}
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : []);

export function readTitle(reply: string): { title: string; description: string } | null {
	const r = json(reply);
	return typeof r.title === "string" && r.title.trim() ? { title: r.title.trim(), description: typeof r.description === "string" ? r.description.trim() : "" } : null;
}

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Decisions or to-dos, once each, without the ones already taken. Null when the reply has no list, as when it was cut off. */
export function readItems(reply: string, field: "decisions" | "todos", taken: string[] = []): string[] | null {
	const list = json(reply)[field];
	if (!Array.isArray(list)) return null;
	const seen = new Set(taken.map(key));
	const out: string[] = [];
	for (const item of strings(list)) {
		const text = item.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, "").replace(/\s+/g, " ").trim();
		if (!text || seen.has(key(text))) continue;
		seen.add(key(text));
		out.push(text);
	}
	return out;
}

export function readProjects(reply: string, projects: string[]): string[] {
	return strings(json(reply).projects).filter((p) => projects.includes(p)).slice(0, 3);
}

export function readKinds(reply: string, kinds: string[]): Map<number, string> {
	const out = new Map<number, string>();
	const r = json(reply).kinds ?? {};
	for (const [id, kind] of Object.entries(r)) if (typeof kind === "string" && kinds.includes(kind)) out.set(Number(id.replace("#", "")), kind);
	return out;
}
