# Lahza

An Obsidian plugin for notes that are sorted by what they are, not by folder. Each note has a kind (meeting, person, project, book, study note…), made from a template, and links to the pages it belongs to through properties. Obsidian Bases turn those properties into lists, so a person's page shows their meetings and decisions, and a project's page shows its notes.

It works on desktop and mobile. A few commands use AI through [OpenRouter](https://openrouter.ai) and only run when you ask; everything else works without a key.

## What it does

- **New note.** Pick a kind with one key, or Enter for a plain note. The note is made from that kind's template, with `created` and `modified` properties. Notes with a date in their kind are named after the day (`6th Dec 2026` or `6th Dec 2026 1621`).
- **New note for…** Pick a book, course or project (or one of its people), and the new note links to it and to its people. You can also make a new page from the same menu, or type a category, such as "Study Note", for a note that isn't for anything.
- **Set what kind of note this is.** Turns the open note into a kind: adds its category and the template's properties. Also a button at the top of each note.
- **Set the person.** Adds a person to the open note's `people`, without typing anything in the note. Also a button at the top of each note.
- **Selected text becomes** a decision, a to-do, or a link to a person, project or note. Use the commands, the right-click menu, or, in vim mode, Space then `d`, `t`, `n`, `j` or `l`.
- **This week's to-dos.** One note per week, from a template. Ticked to-dos move below the open ones.
- **Decisions.** Links to a decision marked `no longer needed` are crossed out.
- **Open to-dos on a project page.** To-dos under a note's `## To-dos` heading show on the page of the project it's about (through `topics` or `people`), newest note first. Tick one there and it's ticked in its note; click it to open the note at that line. Other checkboxes, like a shopping list, aren't listed. Any page can list them with an empty `lahza-todos` code block.
- **Related notes** in the right sidebar, grouped by what the notes share.
- **Dates.** Insert today, tomorrow, yesterday, a picked day or the time. Dates show as `5th Dec 2026 00:13` in properties and tables. Typing a date in the quick switcher (`7th sep`, `today`, `last tuesday`) puts that day's notes first; add `edited` to find notes edited that day.
- **First words as the title.** A note still named only with its date gets its first words as its name when you leave it. A name you typed is never changed.
- **New tab page** with buttons for "New note for…", today's daily note, this week's to-dos and the Categories page.
- **Math in notes.** Variables, live results and answers after `=`. See [Math](#math).
- **Vim extras.** `jk` / `kj` to leave insert mode (configurable), `o`/`O` continue lists, fold keys (`za`, `zc`, `zo`, `zM`, `zR`), Space `y`/`p` for the system clipboard, vim keys in the note title, `k` from the first line into the properties and title, and `j`/`k` through properties, table rows and board cards (`h`/`l` between columns, Enter opens a card).
- **AI, only when you ask:** a title and a one-line description for a note, together or one at a time, a suggested project, the decisions and to-dos in a note, and a kind for each note that has none. Each can use its own model. When you find decisions or to-dos, you pick which to keep; running it again on the same note leaves out the ones you already have.

## Starter vault

The plugin expects templates, bases and category pages. [`starter-vault/`](starter-vault) has a set to start from:

- `templates/`: one template per kind, the daily page, the weekly to-do list and monthly and yearly reviews.
- `templates/bases/`: the bases the templates and category pages embed. They're based on [kepano's vault](https://github.com/kepano/kepano-obsidian) (MIT).
- A page per category (`Meeting`, `Person`, `Project`, `Book`, `Course`…) and `Categories`, which lists them all.
- `.obsidian/`: the daily note and template folders, property types, and the plugin's `settings.json` with the note kinds.

Open the folder as a vault to try it, or copy what you want into your own vault. The kinds live in `.obsidian/plugins/lahza/settings.json`: each has a key, a name, a template, a folder, whether its name starts with the date, and its category.

## Install

Lahza isn't in Obsidian's community plugin list yet, so install it by hand:

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/an4s911/lahza/releases/latest), or build them yourself (see [Development](#development)).
2. Copy them into `<your vault>/.obsidian/plugins/lahza/`.
3. Restart Obsidian, then enable **Lahza** under **Settings → Community plugins**.
4. For the AI commands, paste an OpenRouter API key in the plugin's settings.

## Commands

| Command | What it does |
| --- | --- |
| New note | Pick a kind with one key; Enter gives a plain note. |
| New note for… | A note for a book, course or project, linked to it and its people; or a note of a category you type. |
| Set what kind of note this is | Give the open note a kind. |
| New book / New course / New project | A new page of that kind. |
| Decision / Todo / Link… from the selected text | Turn the selection into a decision, a to-do or a link. |
| Open this week's to-dos | The week's to-do note, made from its template if needed. |
| Show related notes | The related notes list in the right sidebar. |
| Person / Project: link one here | Put a link to a person or project at the cursor. |
| Person: set for this note | Add a person to the note's `people`, without typing anything in the note. |
| Date: today / tomorrow / yesterday / pick a day… | Put a date at the cursor. |
| Now: date and time | Put the date and time at the cursor. |
| Related: link a related note here | Pick from the related notes and link it. |
| AI: title and description for this note | Name the note and fill its `description`. |
| AI: title for this note | Only name the note. |
| AI: description for this note | Only fill its `description`. |
| AI: suggest a project for this note | Suggests projects; the one you pick goes in `topics`. |
| Find decisions in this note | Suggests decisions, in short sentences. Each one you keep becomes a decision note that links back. |
| Find to-dos in this note | Suggests to-dos. The ones you keep go under `## To-dos` at the end of the note. |
| Sort notes without a category | Goes through notes with no category, tag or topic, with a suggested kind for each. |

The plugin doesn't set any hotkeys. Bind the ones you use under **Settings → Hotkeys**, for example "New note for…" to Ctrl/Cmd+N, "Set what kind of note this is" to Alt+T and "Person: set for this note" to Alt+P.

## Settings

| Setting | Default | |
| --- | --- | --- |
| First words as the title | on | Name date-only notes after their first words. |
| First day of the week | Sunday | For the weekly to-do list and searches like "last tuesday". |
| Vim escape sequences | `jk, kj` | Empty to turn off. |
| Math results | Suggest | Suggest, Insert (add answers right away) or Off. |
| OpenRouter API key | empty | Only for the AI commands. |
| Confirm AI titles and descriptions | off | Show the AI title or description, which you can change, before it is saved. |
| AI model | `mistralai/mistral-small-3.2-24b-instruct` | Pick from the list, or Other for any OpenRouter model ID. |
| Model for each task | Same as AI model | Titles and descriptions, projects, note kinds, decisions and to-dos can each use a different model. |

Settings are kept in two files next to the plugin. `settings.json` holds the note kinds and everything else, and syncs with the vault. `data.json` holds only the API key, so keep it out of sync.

## Math

Lines that are just math are worked out as you type. Everything else is left alone.

```
rent = 1200
food = 450
monthly = rent + food = 1,650
monthly * 12 = 19,800
monthly =  1,650
```

- **Variables.** `name = value` or `name = expression` sets a variable for the rest of the note, read top to bottom. Names are one word of Latin letters, digits and `_`, and are case-sensitive (`phoneRecharge` and `phonerecharge` are different). List markers and indentation in front are fine.
- **Answers.** End a line with `=` and the answer appears in grey; Enter or Tab inserts it. That works after an expression (`rent * 12 =`), after a variable (`monthly =`) and after a declaration (`monthly = rent + food =`). The **Math results** setting can switch to inserting answers right away, or turn math off.
- **Live results.** Change a variable and every result that uses it is rewritten, in the same undo step. Results are plain text in the note, so they show in reading view, search and git. Text after a result, like `= 452.14 USD`, is kept.
- **Shown values.** Once a variable is set, `name = 1,300` on a later line shows its current value rather than setting it again. To change a variable further down, use an expression such as `saving = saving + 100`.
- **Operators.** `+ - * /` (also `× ÷` and `x` between values, as in `230 x 26`), `^`, parentheses, `1,200` grouping, `sqrt abs round min max` (`round(x, 2)`; put a space after commas in functions) and `pi`.
- **Percent is strict.** `15%` is `0.15`: `15% of 200` is `30`, `200 + 15% of 200` is `230`, and `200 + 15%` is `200.15`.
- **Completing names.** Press Ctrl+Space to pick from the variables set on lines above, with their values; the most recently set comes first. In vim's insert mode, Ctrl+N and Ctrl+P open the list too and move through it, and a single match goes in right away. Enter, Tab or Ctrl+Y puts in the highlighted name; Esc closes the list (and leaves vim's insert mode); Ctrl+E closes it and keeps you typing. Ctrl+E is only taken while the list is open, so Obsidian's Ctrl+E (reading view) works as usual otherwise, and in vim's normal mode Ctrl+N and Ctrl+P still go to whatever hotkeys you've given them.
- **Colors and tooltips.** Variables and results are colored; errors get a red wavy underline. Hover (or put the cursor on it, on mobile) to see a variable's value or what's wrong.
- **Rounding.** Answers show up to 2 decimals.
- **Not math.** Properties, code blocks, comparisons like `==` and sentences that happen to contain numbers are skipped.

## Privacy and cost

Only the AI commands send anything, and only when you run one, to [OpenRouter](https://openrouter.ai). Requests set `provider.data_collection = "deny"` and `provider.zdr = true`, so they're only routed to providers that don't train on or retain prompts. Notes are cut at 6,000 characters before sending. With the default model, a call costs a small fraction of a cent.

The API key lives in the plugin's `data.json` on each device. Don't commit it: keep `.obsidian/plugins/*/data.json` out of git (see below), and enter the key on each device.

## Syncing with git

Lahza works well with a vault kept in a git repo and synced with the community **Git** plugin (Obsidian Git). A suggested vault `.gitignore`:

```gitignore
.obsidian/workspace.json
.obsidian/workspace-mobile.json
.obsidian/plugins/*/data.json
.obsidian/app.json
.trash/
```

- **`workspace*.json`**: open tabs and panes, different on each device.
- **`plugins/*/data.json`**: plugin secrets, such as the API key.
- **`app.json`**: editor settings stay per device, e.g. vim mode on desktop but not on a phone.

Created and modified dates are properties rather than file times because git resets file times on every clone and pull.

To set up sync on an iPhone, see [docs/iphone-setup.md](docs/iphone-setup.md).

## Development

```sh
npm install
npm test          # unit tests (Node's built-in runner)
npm run build     # type-check and bundle main.js
npm run dev       # rebuild on change
OBSIDIAN_VAULT=/path/to/vault npm run deploy   # copy the build into a vault
```

After deploying, reload the plugin (turn it off and on under Community plugins) to pick up the new build.

The code lives in `src/`. Modules marked `Pure.` in their header comment don't import `obsidian` and have tests in `test/`. See [AGENTS.md](AGENTS.md) for the architecture.

## License

[MIT](LICENSE)

## Disclaimer

This plugin is vibe coded: it was written mostly by an AI coding assistant, with a human deciding what to build and testing it in daily use. It works, and it has tests, but read the code before you rely on it, and keep backups of your notes.
