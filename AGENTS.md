# Lahza — notes for agents

## What it is

Lahza is an Obsidian plugin for a simple notes workflow, on desktop and mobile:

- **New notes from templates**, by kind (meeting, person, project, study note…), with created and modified dates kept as properties.
- **"New note for…"**: a note for a book, course or project, linked to it and its people.
- **Selected text becomes** a decision, a to-do or a link, with one key.
- **A weekly to-do list**, where ticked to-dos move below the open ones.
- **Open to-dos on project pages**, from the `## To-dos` section of each note about the project.
- **In-note math** that works itself out as you type.
- **Related notes** in the sidebar, in sections that say why each one is related.
- **Vim extras**, for lists, the note title, properties and tables.
- **Optional AI** (OpenRouter) for titles, descriptions and sorting. Everything else works without it.

## Architecture

- `src/main.ts` is the plugin: it loads the settings, registers the commands, ribbon icons, header buttons and events, and wires the modules together. Keep logic out of it.
- **Pure modules** hold the rules and have no Obsidian imports, so `node --test` can test them directly. They're marked `Pure.` in their header comment.
- **Vault modules** apply those rules to the vault through Obsidian's API (`metadataCache`, `fileManager.processFrontMatter`, `vault`).
- **Notes link to pages through properties**, such as `categories`, `topics`, `people`, `teacher` and `book`. Lists in the vault are Obsidian Bases that filter on those properties. The plugin writes properties; the bases show them.
- **Settings are split in two:**
  - `settings.json`, next to the plugin, syncs with the vault.
  - `data.json` holds only the API key and must never sync.

## Files

```
src/
  main.ts          the plugin: commands, events, wiring (no logic)
  settings.ts      settings, note kinds, the settings tab
  notes.ts         making notes from templates; the pages a note links to
  contextMenu.ts   "New note for…" (what it offers is in contexts.ts)
  calc*.ts         in-note math
  vimExtras.ts, navKeys.ts, titleVim.ts   vim keys
  …                one module per feature; each file's header comment says what it does,
                   and "Pure." marks the ones with no Obsidian imports
test/              node --test tests for the pure modules
starter-vault/     templates, bases and category pages the plugin expects; a vault to start from
docs/              setup guides
scripts/deploy.mjs copies the built plugin into a vault (OBSIDIAN_VAULT=… npm run deploy)
styles.css         the plugin's styles
esbuild.config.mjs bundles src/ into main.js
```

## Rules

- **Build and test before saying anything works:** `npm run build` (type-checks, then bundles) and `npm test`. Add tests for new rules in pure modules.
- **Check behaviour in a real Obsidian**, not only in tests, for anything that touches the editor, menus or the vault.
- **It must work on mobile:** no Node or Electron APIs, and nothing that depends on a physical keyboard alone.
- **No personal data in this repository:** no names, emails, usernames, local paths, vault contents or API keys. Examples use made-up names.
- **Don't make plugin behaviour from what notes say.** A rule that reads note text to decide what the plugin does needs the owner's OK first.
- **Writing in the UI is short and plain.** Name things by what they do.
