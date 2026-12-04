# AGENTS.md

Orientierung für KI-Agenten (Claude Code, Codex, …) und Mitwirkende an diesem Repository. Workspace-weite Standards (comply-or-explain): siehe [`../../workspace/_docs/CONVENTIONS.md`](../../workspace/_docs/CONVENTIONS.md) (maintainer-lokal, nicht Teil dieses Repos — ignorieren, falls im Klon nicht vorhanden).

**Profil:** `ts-node` · `obsidian-plugin`.

Stand und Verlauf: `CHANGELOG.md`. Befehle am Obsidian-CLI gebaut und bewiesen (55/55), ungetaggt; Release liegt beim Dach. Für neue Vorhaben gilt: erst Kit-first-Sondierung (`../AGENTS.md` + `../REGISTRY.md`), dann `superpowers:brainstorming` → Spec → Plan → TDD.

## Project character

**Projekt:** `llm-endpoint-manager` — Obsidian-Plugin, das LLM-Endpunkte (URL, Wire-Format, Fähigkeiten, Default-Modell) zentral verwaltet, API-Tokens ausschließlich im Obsidian-Schlüsselbund hält und beides über `app.plugins.plugins["llm-endpoint-manager"].api` an Nachbar-Plugins gibt. Besitzt: Endpunkte, Tokens, Modell-Listen, Erreichbarkeit. Kennt nicht: Prompts, Rollen, Anfragen (Dach-AGENTS.md § Zuständigkeits-Zuschnitt). Spec: `../docs/superpowers/specs/2026-09-12-llm-endpoint-manager-design.md`. Floor: Obsidian 1.15.1. Autor: Johannes Kaindl.

**Nie Klartext:** `data.json` trägt nie ein Token. `ManagedEndpoint.apiKey` ist im gespeicherten Zustand immer leer; der Sanitizer entfernt es. Ohne Schlüsselbund ist das Token-Feld gesperrt.

## Architecture principles

**Alles Fachliche liegt im Kit (Welle 41).** Der ganze Manager ist die App `src/apps/llm-endpoint-manager/` in `obsidian-kit` (dort Kern, Controller, HTTP-Adapter, Settings-Tab, Texte, CSS und die Fachtests); dieses Repo vendort sie unter `src/vendor/kit-app/llm-endpoint-manager/` und trägt nur `src/main.ts` (ruft `mountLlmEndpointManager`), Manifest, `styles.css`, Doku, Build, Release und GUI-Smoke. Eine Fachänderung passiert im Kit (Kit-Branch, Gate, Tag), dann hier Pin heben, `sh tools/sync-kit.sh`, `styles.css` neu zusammensetzen, Gate, GUI-Smoke.

**PROF-OBS-03/04 — reiner Kern ohne `obsidian`-Import.** `src/vendor/kit-app/llm-endpoint-manager/core/` ist obsidian-frei; `npm run check:pure` nagelt das fest (`scripts/check-pure.mjs`).

**Vendoring statt Dependency.** Geteilte Bausteine aus `obsidian-kit` und `code-kit` liegen als verbatim-Snapshot unter `src/vendor/` (`kit`, `kit-obsidian`, `kit-app`), je mit Herkunfts-Header in Zeile 1 und `VENDOR.json`. Nie von Hand editieren — Re-Vendor über `tools/sync-kit.sh`.

```
src/main.ts               Plugin-Einstieg (Klasse extends Plugin, ruft mountLlmEndpointManager; `api` und `controller` am Objekt)
styles.css                ENDPOINT_LIST_CSS + LLM_ENDPOINT_MANAGER_CSS (Store-Artefakt, Deckung prüft tests/main.test.ts; SETTING_BODY_HOST_CSS fehlt mit Grund, dort benannt)
src/vendor/kit-app/llm-endpoint-manager/  die App (core/, obsidian/, strings.ts, css.ts, index.ts)
src/vendor/kit/           vendorte pure Kit-Module (verbatim, Header via sync-kit.sh)
src/vendor/kit-obsidian/  vendorte obsidian-gekoppelte Kit-Module (verbatim)
tests/main.test.ts        Verdrahtungstest (API v1, Tab, kein Token in data.json, CSS-Deckung)
tests/vendor/kit/         vendorter Obsidian-Mock und kit-css (verbatim)
```

## Commands

- `npm run gate` — lint + typecheck + typecheck:test + typecheck:scripts + test + check:pure + build; Pflicht vor jedem Commit.
- `npm run deploy` — Build + Kopie nach `$OBSIDIAN_PLUGIN_DIR` (Staging-Vault-Plugin-Ordner).
- `sh tools/sync-kit.sh` — Re-Vendoring aus `obsidian-kit` und `code-kit`; Pins und Modullisten stehen in `tools/kit-sync.json` (Werkzeug `../tools/kit-sync/`), Kontrolle mit `--check`.

## Conventions

- Der Kern der App ist obsidian-frei (PROF-OBS-03/04, `npm run check:pure` erzwingt es).
- Texte ausschließlich in `strings.ts` der App (Kit), kein Fachbegriff ohne Auflösung (Dach-AGENTS.md §10).
- CSS-Präfix `lem-`, nur Theme-CSS-Variablen, kein `!important` (UI-STANDARD).
- Vendorte Dateien unter `src/vendor/` und `tests/vendor/` nie von Hand editieren — sie sind vom Lint-Kern per `eslint.overrides.mjs` (`ignores: ["src/vendor/**"]`) ausgenommen, weil sie verbatim-Snapshots sind, nicht Verantwortung dieses Repos.

## Gotchas

- **`anthropic` ist hinter dem Transport-Opt-in versteckt** (`transport: "anthropic"`; `list()`, `resolve()` und `materialize(id)` ohne `transports` liefern ihn nie). Das schützt ältere Plugins; ein weiterer Anbieter mit eigener Wire-Form nimmt denselben Weg (eigener Transport-Wert).
- **`embedding` gehört an eine Zeile mit Embedding-Modell, den Modelltyp sagt der Server, nie der Name.**
- **Der Settings-Tab zeichnet aus `getSettingDefinitions()`, Neuzeichnen ist `this.update()`; ein `api.on("changed")`-Listener abonniert einmal je Sichtbarkeit** (sonst Endlosschleife).
- Secret-IDs dürfen nur `[a-z0-9-]` enthalten (Obsidian-Schlüsselbund-Konvention aus `obsidian-kit`/`secrets.ts`).
- `eslint.config.mjs` selbst klammert `src/vendor/**` NICHT aus (Kern ist template-verwaltet, byte-gleich mit `tools/release-template/`) — die Ausnahme lebt in `eslint.overrides.mjs`.
- **Secret-ID ist nicht die rohe Endpunkt-ID.** `secretIdOf(id)` (`src/vendor/kit-app/llm-endpoint-manager/core/model.ts`) geht über `secretIdFor(SECRET_PREFIX, id)` (`src/vendor/kit/secrets.ts`): lowercased, `[^a-z0-9-]` wird zu `-` normalisiert, doppelte/führende/trailing `-` entfernt. Ein Vergleich gegen die rohe Endpunkt-`id` (z. B. eine UUID mit Großbuchstaben — `crypto.randomUUID()` liefert nur Kleinbuchstaben, ein importierter Alt-Wert aber womöglich nicht) findet den Schlüsselbund-Eintrag sonst nicht.
- **`apiKey` darf nie in `data.json` landen — der einzige Weg dorthin ist `toPersisted`.** Es entfernt `apiKey` aus jedem Eintrag, bevor `ManagerSettings` gespeichert wird. Wer Settings über einen anderen Pfad schreibt (z. B. testweise `plugin.saveData(rawSettings)` statt `toPersisted(rawSettings)`), schreibt das Token im Klartext.
- **`hide()` im Settings-Tab muss den Modell-Cache räumen**, sonst bleibt ein Endpunkt, der einmal als „nicht erreichbar" gemessen wurde, für den Rest der Sitzung so stehen — auch nachdem die URL korrigiert wurde. Umgesetzt in `src/vendor/kit-app/llm-endpoint-manager/obsidian/settings-tab.ts` `hide()` (`this.modelLists.clear()`), Kit-Vertrag aus `obsidian/endpoint-list`.

## Context index

- Bevor du `provider`, `transport`, `list()`/`resolve()`/`materialize()` oder die Probe anfasst: `docs/internal/anthropic.md`.
- Bevor du Presets, die Fähigkeit `embedding` oder die Migration dazu anfasst: `docs/internal/embedding.md`.
- Bevor du den Einstellungs-Tab anfasst (Neuzeichnen, Fokus, Abos, Knopfreihe): `docs/internal/settings-tab.md`.
- Bevor du am laufenden Obsidian misst: `docs/SMOKE.md`.

## Memory

Projekt-Memory unter `~/.claude/projects/<slug>/memory/`; Verlauf steht in `CHANGELOG.md` und `git log`.

## Abweichungen von der Leitkonvention

Keine bekannt (Stand 2026-09-15, Release 0.1.0/0.1.1).

## UI-Abweichungen

- **model-bar** — Grund: Das Modell-Dropdown liegt im Einstellungs-Tab des Managers (Modell-Zeilen je Endpunkt, `src/vendor/kit-app/llm-endpoint-manager/obsidian/settings-tab.ts`), nicht in einer Chat- oder LLM-Ansicht; die Kit-Modellzeile (`buildModelBar`) ist der Baustein für Ansichten, die Anfragen an ein Modell schicken, und der Manager besitzt keine (Zuständigkeit: nur Endpunkte, Modell-Listen und Beschreibung, keine Anfragen). Gemessen 2026-10-23 als Fehlalarm von `tools/ui_adoption_check.py`, deklariert 2026-10-25 (Welle 27) — gilt-solange: `src/vendor/kit-app/llm-endpoint-manager/obsidian/settings-tab.ts` enthaelt-nicht `buildModelBar`
