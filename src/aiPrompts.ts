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

export function decisionMessages(body: string): ChatMessage[] {
	return [
		system([
			"You find decisions in a personal note: lines saying something was agreed, chosen or settled.",
			'Reply with JSON only: {"decisions": string[]}.',
			"Each item is one line of the note, copied exactly as written, without the list marker. Questions, ideas and open points are not decisions. No decisions: an empty list.",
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

/** Only lines that really are in the note. */
export function readDecisions(reply: string, body: string): string[] {
	const lines = body.split("\n").map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, "").trim());
	return [...new Set(strings(json(reply).decisions).filter((d) => lines.includes(d)))];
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
