# Recording contract — README images

This folder holds the images that `README.md` and `README.de.md` embed. This file is the **contract**: which images exist, what each must show, which class it belongs to, and how to record them again reproducibly. `readme_lint.py` (workspace tool, run as `npm run shots:check`) compares contract ↔ files ↔ README embeds.

The plugin has no view of its own, so every image shows its settings tab; the clip at the top also shows a note. Since Obsidian 1.13 the settings tab is a window of its own; the recipe drives it through the workspace window (state) and captures the settings window.

## Status

**2026-09-26: all four images recorded** in a second Obsidian instance (own profile, own debug port, Obsidian 1.14.2, English interface, light theme) against the fixture vault in `fixture/`. Every image was looked at after recording.

**2026-11-12: `hero.png` and `endpoints.png` recorded again** (Obsidian 1.15.1, same setup) because the extra rows of an endpoint look different since 0.9.4. `endpoints.png` is taken in a window 940 px high instead of 900: with the taller rows the range down to **Check connections** no longer fits into 900 px, and `scripts/shots.ts` now stops with a message instead of cutting a picture off. `models.png` and `consumers.png` were not touched. Both new images were looked at after recording.

**2026-11-12 (later): `hero.png` and `endpoints.png` recorded once more** with demo data that matches the new note under the capabilities (the LM Studio demo row carries chat and vision, the Ollama demo row an embedding model, and the fake Ollama server says so), so neither picture shows an endpoint the plugin would warn about. `shots.ts` now refuses to take `hero.png` while the settings search box holds text.

**2026-12-25: `hero.png` removed.** The clip `hero-clip.webp` stands in its place; its recipe is gone from `scripts/shots.ts`.

## Images

| Datei | Klasse | referenziert von | muss zeigen |
| --- | --- | --- | --- |
| `hero-clip.webp` | hero-video | README (oben), with a caption below | The README clip from clipwerk (`plugins/llm-endpoint-manager`, built with `bin/plugin-stueck llm-endpoint-manager`), from the recording `einmal-eintragen/` (§ Store listing; recorded at commit `347ea0b`, LLM Endpoint Manager 0.18.1, Ghostline 0.9.2, Obsidian 1.16.2): click the preset **LM Studio**, choose a model, then a note in which Ghostline suggests the next word. Every action is announced first, the rest of the window is dimmed. 12 s, 1280 px wide, animated WebP. `width="800"`, centered, right after the badges and the introduction. Not recorded by `npm run shots`, copied by hand. |
| `endpoints.png` | feature | README § Features | The lower half of the endpoint list with **two rows of different role**: a reachable one ("reachable, position 2") and an unreachable one (red indicator, "not reachable", "token saved" with the change/remove icons, the warning icon), plus the add field and the preset buttons **LM Studio**, **Ollama**, **OpenAI-compatible cloud**, **Apple Intelligence (on-device)** and **Anthropic (Claude API)** (wrapped onto a second line, nothing cut off) and **Check connections**. The claim: reachability and order are two different things, and tokens show as "saved", never as a value. |
| `models.png` | feature | README § Features | The **Models** group for one endpoint: model rows with a set **Family** ("Qwen 3.8"), a suggested one ("Suggested: Qwen 3.8", "Suggested: Gemma 4"), one row filled in **Other spelling of** (`qwen/qwen3.8-27b@4bit` → `qwen/qwen3.8-27b`) and the **Backend** row with **Detect**. |
| `consumers.png` | feature | README § Features | The groups **API tokens** (keychain status text) and **Plugins using these endpoints** with two calling plugins, each with a capability and a time. The claim: you can see which plugin asked for what. |

## Fixture and recipe

- `fixture/notes/` — one note; `fixture/obsidian/` — vault config: only this plugin enabled, light theme (`moonstone`).
- The plugin's own data is **not** in the fixture: `scripts/shots.ts` sets it through the plugin at run time (three endpoints, one placeholder token `demo-token`, two calls of invented plugins "Notes Assistant" and "Vault Search") and removes it again afterwards.
- Two endpoints answer from small fake servers the recipe starts itself, on ports `1235` and `11435`; the third points at closed port `1237`. The real default ports `1234` and `11434` stay untouched, so a running LM Studio or Ollama cannot change an image.
- Example data is generic and English. The token is an ASCII placeholder, never a masked value.

```bash
npm run build && npm run shots -- --setup        # build the vault from the fixture
# start Obsidian with that vault, English interface (obsidian.json "language": "en" AND
# localStorage["language"] = "en", then restart), own --user-data-dir, own debug port
npm run shots -- --port <port> [--only endpoints|models|consumers]
npm run shots:check                              # must report no findings
```

The recipe needs a display at least 900 px high (the settings window is set to 1000×900) and aborts with a message if the interface language is not English.

## Store listing

The pictures for the Obsidian store and the README clip are composed in clipwerk from recordings of this repo, made by `scripts/listing.ts` (`npm run listing`). It never touches the images above (the finished clip is copied to `hero-clip.webp` by hand) and uses no fake servers and no invented callers: the rows in **Plugins using these endpoints** come from Ghostline and JSON Editor, which the driver copies from their sibling repos (built state) into the staging vault and removes again. The output (`out/listing/`) is not tracked; next to each picture lies a JSON file with its size, the font size of the main spot, commit, versions and date.

State: default theme in dark, no sidebars, no ribbon, no status bar. Desktop without zoom, three image pixels per CSS pixel; phone in Obsidian's mobile emulation, 440 × 956 (iPhone Pro Max), four image pixels per CSS pixel. The emulation is not the device.

The pictures show `http://localhost:1234`, the address the **LM Studio** preset writes. The model server is given in `LISTING_LLM_ZIEL` (`host:port`); the driver forwards `127.0.0.1:1234` to it over TCP while it runs and stops if the port is taken. The name of that server appears in no picture and no log. `LISTING_MODELL` (default `qwen/qwen4-35b-a3b`) must already be loaded there: the driver reads `/api/v0/models` and stops instead of loading a model. On a real phone `localhost` is the phone itself; the phone pictures make no claim about reaching a server.

| Recording | Must show |
|---|---|
| `zeile` | The row the preset adds: address, green status, **active**. |
| `presets` | The same row down to the preset button **LM Studio**. |
| `verbraucher` | `json-editor — chat` above `ghostline — chat` (on the phone only the first, Ghostline is desktop only). |
| `vorher`, `nachher` | JSON Editor without the manager (its own address list) and with it (**Endpoints come from the LLM Endpoint Manager**, endpoint **automatic (first reachable)**). |
| `<name>-mobil` | The same on the phone, whole screen. |
| `einmal-eintragen/` | Sequence: click **LM Studio**, the row turns green, choose a model, switch to the note **Robin's birthday**, type `We could bake a `, Ghostline's suggestion appears. The run fails without a result if the suggestion is missing or cut off. |

```bash
(cd ../ghostline && npm run build) && (cd ../json-editor && npm run build)
npm run build && npm run shots -- --setup
LISTING_LLM_ZIEL=<host:port> npm run listing -- --port <port>   # everything; --only zeile,presets for a selection; --list
```
