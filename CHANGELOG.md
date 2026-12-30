# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.19.1] — 2026-12-30

### Fixed

- **Profile values reach LM Studio.** The presets “LM Studio” and “Ollama” set the field “Backend” of a new endpoint, so plugins send values such as top k and min p there. When such an entry moves to another server or protocol, the field is cleared again. Endpoints you already have are not changed.
- The model row and the profile card say which profile values an endpoint does not send; the field “Backend” of the endpoint decides that.

## [0.19.0] — 2026-12-30

### Added

- **Model profiles.** A profile holds values for one or more models: temperature (also per task), top p, top k, min p, presence penalty, thinking level, context window and answer length, each optional. Create it under “Model profiles” and assign it next to a model under “Models”. Plugins that know profiles take the values when you switch to such a model; a value you set in the plugin itself wins. Without a profile nothing changes.
- API: `profileFor(model)` and `adoptProfile(model, values)` (both additive, `version` stays 1).

### Security

- A token now belongs to the server it was entered for on this device (scheme, host and port). If the address of an entry changes to another server, the token is not sent there and other plugins get `secret-missing`; the row says which server it was entered for and offers “Use it here too”. Endpoints that are set up already keep working: on the first start with this version, a stored token counts for the address in the settings. The row also says when the token is missing on this device.
- A request with a token accepts `http` and `https` addresses only, and a failed request on mobile no longer quotes a header value or a password.

### Fixed

- A model list whose address cannot be read is called that.
- Rare losses in the settings file: a damaged file arriving from another device is no longer overwritten by the first change, and changes are still saved when the start of the plugin failed after reading the settings.

### Changed

- `data.json` has a new key `profiles`. A second device on an older version drops it when it saves; the manager keeps a copy per device and puts the profiles back, with a notice.

## [0.18.3] — 2026-12-26

### Documentation

- Troubleshooting and the README explain what to do when the plugin does not start because its settings file cannot be read. The plugin itself is unchanged.

## [0.18.2] — 2026-12-25

### Changed

- If `data.json` is there but cannot be read (damaged or half synced), the plugin does not start. Until now it started with default settings. The file stays as it is. A notice names it and offers “Start over with default settings”, which keeps the damaged file under another name. As soon as a readable version arrives, for example from Obsidian Sync, the plugin starts by itself.
- While the LLM Endpoint Manager waits for a readable `data.json`, plugins that get their endpoints from it send nothing to a model. Until now they could fall back to an older list of their own and send your text to an endpoint you no longer use. This also holds for plugins that have not been updated yet.

### Fixed

- If a settings change cannot be saved, for example on a full disk, a notice says so. Until now it was lost without a message when Obsidian closed.
- If settings from another device replace a change you have just made, a notice says so.
- Command line: a control character in an answer can no longer clear the terminal or cover earlier lines.

## [0.18.1] — 2026-12-25

### Changed

- An endpoint with a token now shows as not reachable if its server redirects to another host, port or protocol, for example from `http` to `https`. On phones and tablets this applies to every redirect. Enter the final address instead.
- On phones and tablets, checking an endpoint with a token only works if the server allows requests from the app (CORS). For Claude endpoints the plugin sends the header Anthropic requires for that; this was not measured on a phone.
- Documentation, troubleshooting: the entry on `0.0.0.0` as an address now says that Obsidian on Windows refuses it. Use `127.0.0.1` for a server on the same computer.

### Fixed

- If the plugin's settings file (`data.json`) is damaged or half written when Obsidian starts, the plugin no longer replaces it with an empty endpoint list on its own.
- A setting you change while settings from another device arrive through sync is no longer set back to the older value.

### Security

- On phones and tablets, a token is no longer sent on when the server redirects to another address.

## [0.18.0] — 2026-12-24

### Added

- Each model can be marked as reading images or not (**Images** next to the model: automatic, yes or no). Plugins and the command line get your choice instead of the value derived from the name.

### Changed

- The Claude API preset hint names several plugins with Claude support instead of LingoTuner only.

### Security

- Endpoint addresses that carry a user, password or key are no longer saved, whether typed or imported; put the key into the token field. Existing entries stay and show a warning.

### Fixed

- Docs: the plugins that support Claude are up to date, and the fixed Apple Intelligence test question is named.

## [0.17.0] — 2026-12-22

### Added

- Per endpoint, "Never steps in" (preselected for new Claude endpoints) keeps it from replacing another endpoint; image servers marked for chat get a warning. Update all your devices first: an older version drops the switch, and existing Claude entries stay without it.

## [0.16.0] — 2026-12-17

### Security

- The endpoint key is only sent over https, to this device, or when the endpoint is allowed in the LLM Endpoint Manager (Allow unencrypted in the home network). An endpoint at a plain-http home network address no longer receives its key until you switch that on for it; the permission lapses when the endpoint's address moves to another host.

## [0.15.1] — 2026-12-13

### Fixed

- Changes made to data.json from outside (sync, other tools) are now picked up instead of being overwritten by the next save.

## [0.15.0] — 2026-12-11

### Added

- New command line action `llm-endpoint-manager:inspect id=<id>` (context length and model type, read-only).
- The plugin API and command line report per model whether it can read images.
- The help row in the settings has a new **Request a feature** button.

## [0.14.2] — 2026-12-10

### Fixed

- Republishes 0.14.1 so that the community store can verify the release. No changes to the plugin itself.

## [0.14.1] — 2026-12-10

### Changed

- Errors returned by the plugin API now carry a message that explains the reason.

### Fixed

- Several settings rows no longer have doubled spacing at the sides.
- The API key field of an endpoint row is wide enough to show its placeholder in full.

## [0.14.0] — 2026-12-06

### Changed

- The settings page is now an overview with sections (Connection, Advanced) and a help line on top. Stored values keep working; no keys change.

## [0.13.0] — 2026-12-06

### Added

- Commands for the official Obsidian command line (needs Obsidian 1.12.2 or newer): `llm-endpoint-manager:status`, `:list`, `:models`, `:check` and `:move-to-front`. No answer carries a token, and credentials, query strings and long path parts of an address are left out. Setting a token and importing endpoints stay in the app.

### Changed

- The plugin's code now lives in the shared Kit as one app and is only vendored here; the public plugin API v1 is unchanged. Nothing you configured is lost.
- Endpoint rows of the Claude API now send the extra header `anthropic-dangerous-direct-browser-access: true` when asking for the model's context length, like the chat transport already does.
- Kit pins move to obsidian-kit 0.131.0 and code-kit 0.109.0.

## [0.12.0] — 2026-12-02

### Changed

- The plugin now needs **Obsidian 1.15.1** or newer (the current public version). Older versions keep the last release they can run. The keychain notice and the documentation no longer name the old version 1.11.4.
- The settings tab is drawn only from the declarative setting definitions; the old drawing path for versions before 1.13 is gone. What you see is unchanged.
- Kit pins move to obsidian-kit 0.116.0 and code-kit 0.97.0.

## [0.11.0] — 2026-12-01

### Changed

- Apple Intelligence (Shortcuts) endpoints now report the models entered on the endpoint (by default `apple-fm`) as their model list. Before, the list was always empty, so the model row of other plugins kept showing the hint that the endpoint gives no model list. An endpoint whose `/v1/models` fails still reports an empty list.
- Kit pins move to obsidian-kit 0.115.0 and code-kit 0.96.0. Requests with a time limit, reading the settings and choosing the language now use the shared Kit building blocks; error messages from a failed request no longer contain keys or passwords.

## [0.10.0] — 2026-11-14

### Added

- Settings, endpoint list: the **Claude** row now shows the context length of its model ("Context: max N tokens"), like the LM Studio and Ollama rows. It is read from the model list of the Anthropic API (`max_input_tokens`, one request, with the key of the row); if the list gives no number for the model, the row stays empty as before.
- Plugin API: the new method `modelList(id, { force })` returns `{ models, reachable }`. Until now `models(id)` returned `[]` both for an endpoint that is switched off and for one that answers without a model list, so a model dropdown could not say "not reachable". The API version stays 1; the method is additive, and a plugin that does not know it keeps using `models(id)`, which behaves as before.

## [0.9.5] — 2026-11-12

### Changed

- Settings, presets: the **LM Studio** preset no longer switches on the capability **embedding**. An endpoint holds one default model, and for LM Studio that is a chat model, so a plugin asking for an embedding endpoint was handed the chat model and got "No models loaded". Endpoints you already created keep their capabilities; switch **embedding** off there, or add a separate endpoint with an embedding model such as `text-embedding-nomic-embed-text-v1.5`.

### Added

- Settings, endpoint list: a row with the capability **embedding** now shows a note under the capabilities when its model is not an embedding model. Red: the server says the model is a chat model (a plugin asking for embeddings would be handed this endpoint and fail). Yellow: it cannot be checked (no model entered, server not answering). The model type comes from the server (LM Studio, Ollama), never from the name.
- Once per installation, on the first start, **embedding** is switched off on every LM Studio endpoint whose model LM Studio itself names as a chat model, and a notice says which (older endpoints created from the LM Studio preset carried it). A mark in `data.json` (`migrations.embeddingOnChatModels`) records that this ran; if you switch **embedding** on again later, it stays. Nothing is switched off on Ollama endpoints (Ollama embeds with most chat models; the red note under the capabilities is all it gets), and endpoints whose server does not answer are left as they are; the clean-up then runs again at the next start, until every endpoint has answered once.

### Fixed

- Documentation, troubleshooting: the entry on `0.0.0.0` as an address now says what was measured on a Mac (the connection check reaches a server through it) and what is not (other systems).
- Documentation: the README images **hero** and **endpoints** show the settings as they look since 0.9.4 (the extra rows of an endpoint with their own labels).
- API, `materialize(id)`: an endpoint that speaks another wire format (the Claude endpoint) is no longer handed out to a plugin that did not ask for it in `transports`, even when it names the endpoint by id; the call answers `not-found`, like `list()` and `resolve()` already do. A plugin that opts in (`transports: ["http", "anthropic"]`) gets it as before.

## [0.9.4] — 2026-11-11

### Changed

- Settings, endpoint list: the rows **Capabilities** and **Backend** now carry a short name with the explanation as a description underneath, instead of a whole sentence as the name. The wording is unchanged.
- Settings, endpoint list: the short, unevenly long divider lines inside an endpoint's block (above **Protocol** and **Enabled**) are gone on Obsidian 1.13 and newer; the block reads as one unit, and the line between two endpoints stays. In a narrow window the name **Enabled** no longer sits right-aligned and offset from its switch.

### Fixed

- Settings, endpoint list: after you enter an address or an API token and move on to the next field, the settings page no longer drops you out of the field you were in. The list is rebuilt after such an entry (the rows lock while the entry is saved); the page now keeps its scroll position and puts the cursor back into the same field of the same row, instead of leaving nothing focused.
- Settings, endpoint list: tapping next to a field after editing an address no longer jumps the page to the address field of the first endpoint. Obsidian refocuses the first field of the whole list whenever it redraws a list that holds the focused element; the page now lets go of the focus before the redraw, so nothing is pulled to the top.

## [0.9.3] — 2026-11-09

### Changed

- Settings, endpoint list: switching a row's **Protocol** to **Automatic1111 (image)** or **ComfyUI (image)** now switches on the capability **image**. If the capabilities still match a preset's defaults (for example chat, vision and embedding from the LM Studio preset), they are replaced by **image** alone, so a plugin asking for a chat endpoint is not handed an image server. If you set the capabilities yourself (any other combination), they stay as they are and **image** is only added. Other protocols leave the capabilities alone, and switching back from an image protocol does not undo the change.

## [0.9.2] — 2026-11-09

### Fixed

- Connection check of an **Automatic1111 (image)** row: a server that answers `GET /sdapi/v1/sd-models` with 404 (Draw Things has no model list on its API) was reported as "Responds, but is not … compatible". The check now asks `GET /sdapi/v1/options` when the first answer is 404 and shows the row as connected if that answers. A real AUTOMATIC1111 answers the first request and needs no second one; a 401, a server error or no answer is reported as before. The model list still only comes from `/sdapi/v1/sd-models`, so a Draw Things row shows no list and you type the model name.

## [0.9.1] — 2026-10-22

### Changed

- Docs: Koda (koda-agent 0.28.0) can use the Claude API endpoint as well, not only lingotuner (README, Claude API guide, troubleshooting).

## [0.9.0] — 2026-10-16

### Added

- New preset **Anthropic (Claude API)**: adds the Claude API as an endpoint of its own kind (protocol "Anthropic (Claude API)", chat and vision). Your Anthropic key goes into the keychain and is only ever sent to Anthropic, directly from your device; the connection check asks `GET /v1/models` with `x-api-key` and `anthropic-version`. Plugins that know about Claude (lingotuner now, the others with their next update) list the endpoint in their own endpoint choice; a plugin that does not never sees it, so an older plugin cannot be handed an endpoint it cannot speak to. New how-to: `docs/claude-api.md`.
- API: `resolve(capability, { caller?, transports? })` takes the same opt-in as `list()`. Without it only `http` endpoints are chosen; `"anthropic"` has to be named, and an Apple shortcut endpoint is still never chosen by `resolve()`. An older caller that does not send the field gets the old behavior.
- Settings, keychain section: tokens in the keychain that belong to no endpoint (left over after an endpoint was removed while the plugin was off, or after a reset of the settings file) are counted, and a "Clean up" button removes them after a confirmation. Nothing is removed automatically, because another device with a settings file that has not synced yet may still need them.

### Changed

- Settings, endpoint list: the row of preset buttons wraps onto a second line instead of being cut off at the right edge (it had six buttons with the Claude preset, and the last one, "Check connections", was already clipped in a 1000 px window).
- Kit pins raised to `obsidian-kit` 0.62.0 and `code-kit` 0.28.1 (from 0.60.1 and 0.27.1). Of the skipped releases (obsidian-kit 0.60.2, 0.60.3, 0.61.0, 0.61.1; code-kit 0.27.2, 0.28.0) the visible effects are the Claude family in the family list of a model row and "Anthropic" in the backend row (new sampling table entries). Everything else is internal: the Gemma 4 thinking channel and the streaming answer area are not used here, the keychain adapter without typed access (`secret-store-loose`) is not vendored, and the endpoint list, status texts and the settings walker behave as before.

## [0.8.0] — 2026-10-14

### Fixed

- API: a `"changed"` listener that subscribes again while it is being called (for example one that re-subscribes on every redraw) is no longer called a second time in the same round. Before, such a listener looped endlessly.
- Import by another plugin: a token that already sits in the keychain under the endpoint's standard name is linked to the merged endpoint again instead of staying orphaned (the endpoint showed "no token" although one existed). A token that comes with the import never overwrites an existing one.
- Import by another plugin: the model list of a merged endpoint is dropped, so a new token no longer leaves the old (empty) list in place.
- `models(id, { force: true })` also forgets the cached reachability of that endpoint; `resolve()` no longer keeps answering "no endpoint" for up to 30 seconds while the model list already shows models.
- Settings: when another plugin imports endpoints while the tab is open, the list updates by itself.

### Changed

- Settings, endpoint list: the row of the endpoint a plugin would get for chat now reads "active" instead of "reachable, position 1". It follows the same rule as the API call `resolve` (first enabled, reachable endpoint with a usable token); the rows below it keep "reachable, position N".
- Kit pins raised to `obsidian-kit` 0.60.1 and `code-kit` 0.27.1 (from 0.59.1 and 0.24.0). Of the skipped releases (obsidian-kit 0.60.0, 0.60.1; code-kit 0.25.0, 0.26.0, 0.27.0, 0.27.1) nothing reaches this plugin visibly: the endpoint list only had its internals tidied, `sampling-profiles` lists dropped request settings sorted instead of in stored order (order of a warning only), and the new error texts per manager code, `tool-provider`, share export, plugin-ID check and thinking button do not apply to the plugin that is the source of the endpoints. The plugin API stays at version 1 and the `ApiErrorCode` values are unchanged.

## [0.7.0] — 2026-10-12

### Changed

- Settings, endpoint list: the "move to top" and "remove endpoint" buttons stay together in one row instead of the bin icon sitting alone on a second line. The address and the model ID stay fully visible at normal window width (a very long ID gets a row of its own); in a narrow window the block of model and buttons moves to a second line as a whole, aligned to the right. Only the empty key field shows a shorter placeholder. This plugin's own stylesheet carries the same copy of the kit rules.
- Kit pins raised to `obsidian-kit` 0.59.1 and `code-kit` 0.24.0 (from 0.56.0 and 0.23.0). The plugin API stays at version 1 and answers as before. Of the skipped releases (0.56.1, 0.56.2, 0.57.0, 0.58.0, 0.59.0, 0.59.1 and code-kit 0.24.0) only the endpoint list reaches this plugin; the new "no model row" option of the endpoint-source section does not apply here, because this plugin is the source of endpoints, not a consumer.

## [0.6.1] — 2026-10-12

### Fixed

- A new Apple Intelligence row is named after its preset ("Apple Intelligence (on-device)", "Apple Intelligence (auf dem Gerät)" in German) instead of "on-device", the host part of its internal address. A preset row with a cloud address and no host (OpenAI-compatible cloud) now also takes the translated preset name. Rows created from a typed address still take the host.

## [0.6.0] — 2026-10-12

### Added

- A reachable endpoint row that has a model now shows the model's context length under the role line: "Context: loaded 65,536 · max 262,144 tokens" (only "max …" when the model is not loaded; nothing when the server does not report a number). LM Studio is asked first, then Ollama; the row's token goes with the request, each attempt gives up after 5 seconds, and "Reload models" asks again. Apple Intelligence, Automatic1111 and ComfyUI rows are never asked.
- The model dropdown of an endpoint row offers "— (server picks)" ("— (Server wählt)") again. Choosing it removes the model from the row, so the server answers with whatever it has loaded.

### Changed

- The status tooltips and the address hints under an endpoint row now read as in every other plugin built on the shared kit (EN and DE). Status: "Reachable" is now "Connected"; "Connection refused — is the server running?" is "Connection refused — server not running or wrong port."; "Host not found" is "Unknown host — typo in the address?"; "No answer within the time limit" is "Timeout — network unreachable (wrong network / VPN off?)."; "Answers, but not like a model API" is "Responds, but is not an OpenAI-compatible endpoint — wrong path/service?"; "Rejected: token missing or wrong" is "Access denied — API key missing or invalid."; an unknown failure reads "Not reachable — …" with the raw reason. Hints: "Address needs http:// or https://", "Address is not a valid URL", "Local LLM servers almost always need a port (e.g. :1234)", "Looks like an example or placeholder address". Troubleshooting and the getting-started guide quote the new wording. The plugin's own tables are gone.
- Kit pins raised to `obsidian-kit` 0.56.0 and `code-kit` 0.23.0 (from 0.46.0 and 0.9.0). The plugin API stays at version 1 and answers as before (17 API tests and the list/resolve smoke points unchanged). Of the skipped kit releases, these reach this plugin: the model dropdown, the status wording and the context line above (obsidian-kit 0.52.0, 0.56.0); `<think>` blocks are cut out in linear time in the sampling-profile response check (code-kit 0.22.0, no visible effect here, the manager sends no requests); the keychain helpers `secrets` moved from obsidian-kit to code-kit (0.15.0, same behaviour). The key-redaction rules (code-kit 0.18.0/0.21.0), the remote-source guard and the removal of the global model field (obsidian-kit 0.55.0) concern parts of the kit this plugin does not vendor.

## [0.5.1] — 2026-10-03

### Changed

- The changelog is now written entirely in English.

## [0.5.0] — 2026-09-30

### Added

- The Apple Intelligence (on-device) preset now carries its one model row (`apple-fm`, display family "Apple Foundation Models"), and the model table draws that block from this data instead of a fixed paragraph; the limits text (4096-token context, no streaming, no sampling parameters, no tool calls, no vision input) stays underneath as a supplement. Consumers see the model with `displayFamily: "apple-fm"` through `list()`/`get()` (additive, plugin API stays at version 1). Kit: `obsidian-kit` 0.46.0, `code-kit` 0.9.0.

### Fixed

- The limits text under the Apple Intelligence model block no longer renders in heading size (it had no style rule).
- The preset buttons under the endpoint list no longer stay English in a German interface: "OpenAI-compatible cloud" now reads "OpenAI-kompatible Cloud" and "Apple Intelligence (on-device)" reads "Apple Intelligence (auf dem Gerät)" (brand names such as LM Studio and Ollama stay as they are). The tooltip "Add …" follows the same wording.
- The empty "Other spelling of" field in the model table no longer shows a truncated label as its placeholder; it now says "Model id" / "Modell-ID", the full explanation stays in the field's accessible label.

## [0.4.0] — 2026-09-30

### Added

- The GitHub release now also carries a ready-to-unpack `llm-endpoint-manager.zip` (the plugin folder with `main.js`, `manifest.json` and `styles.css`) and a `checksums.sha256` file. For a manual install, download the zip and unpack it into `.obsidian/plugins/` instead of creating the folder and saving three files by hand.
- New endpoint type "Apple Intelligence (on-device)": a preset that runs chat through the Shortcuts app instead of a server address (iOS and macOS, no network, no cloud). Add it from the endpoint list's preset row, set the shortcut's exact name and a timeout, and use the new "Run test prompt" button to confirm the round trip on your device. The plugin API stays at version 1: existing consumers never see this endpoint unless they explicitly ask for it (`list({ transports: ["shortcuts"] })`); `resolve()` continues to pick only HTTP endpoints, unaware consumers are unaffected. See the new how-to "Set up the Apple shortcut" for setup.
- Kit modules updated from `obsidian-kit` 0.43.0 to 0.45.1 (full re-vendoring; adds `shortcuts-bridge` and `clock`, and the extended `endpoint-source` with `EndpointTransport`/`ShortcutTransportConfig`/`ListFilter.transports`).

### Known limitations

- Apple Intelligence via Shortcuts: no streaming (one-shot reply), a ~4096-token context (input and output combined, per Apple's published limit), no sampling parameters, no tool calls, and no image input. The plugin cannot verify Apple Intelligence itself is enabled or that iOS/macOS 26+ is running — reachability is a device-family check only; use the test-prompt button for a real confirmation.

## [0.3.1] — 2026-09-26

### Changed
- Kit modules updated from `obsidian-kit` 0.41.0 to 0.43.0 (full re-vendoring; apart from the endpoint list only the provenance stamps changed). The endpoint list's CSS now uses child selectors (`.okit-ep-row > …`), so the nested extra rows (label, protocol, capabilities, active) keep their labels without a local override. The two override rules in `styles.css` are removed; the endpoint rows look exactly as before, in wide and narrow settings windows.

## [0.3.0] — 2026-09-26

### Added
- Help row at the top of the settings with links to the documentation and the issue tracker.

### Fixed
- The capability row in the endpoint settings is now styled through its own class instead of the `:has()` selector the store review flagged ("Avoid :has"). The layout is unchanged.

## [0.2.3] — 2026-09-26

### Fixed
- The keychain status text and the empty-consumers text in the settings tab now sit inside their group box with the same inset as the rows below (they were flush with the box edge).

### Documentation
- README rewritten after the workspace standard (features, requirements, install, configuration, how it works), plus a German README.
- User documentation under `docs/`: an index, a getting-started tutorial and a troubleshooting guide, linked from both READMEs.

## [0.2.2] — 2026-09-25

### Fixed
- The connection check in the settings tab (status icon, model list) and the backend "Detect" button now send the token from the keychain. Before, a bearer-protected server answered 401 and the row read "unreachable" although the token was right, while plugins using the API worked.
- The Endpoint-, Protocol-, Capabilities- and "Enabled" rows of an endpoint had lost their visible labels (the "Enabled" toggle looked unlabelled). Labels are back, and each capability toggle stays together with its name in a narrow window.
- The "OpenAI-compatible cloud" preset no longer names the new endpoint `https://`; it gets the preset name, or "New endpoint" when there is no host. Endpoints created earlier keep their label until edited.

### Changed
- The keychain status line now says what it means for you ("Your token is safe: it is not written into your notes or plugin settings files") instead of naming the storage.
- `changed` listeners of `importEndpoints` are notified after the tokens are written, so `hasSecret` is already correct inside the listener.
- Provider/capability lists are now checked by the compiler against the kit unions (the guard types were declared but never enforced); `check:pure` fails when it finds no file to check.

## [0.2.1] — 2026-09-24

### Changed
- `authorUrl` in the manifest points to the GitHub profile again (return to the Community Store); no functional change.

## [0.2.0] — 2026-09-23

### Added
- Each endpoint can now carry a model table (family, alias) and a backend (LM Studio, Ollama, Open WebUI, OpenAI-compatible). Family is suggested from the model name (`familyFromName`) and can be overridden per model; an alias marks another spelling of the same model. Backend can be auto-detected ("Detect" button, read-only probe against `/api/config`, `/api/show`, `/api/v1/models`, `/api/v0/models` — never loads a model). New "Models" section in the settings tab, one block per endpoint.
- Plugin API v1 (`version` stays `1`): `get`/`resolve`/`materialize` now carry `backend`/`models` when set on the endpoint — both fields are optional and additive, existing consumers see no change.

### Changed
- Vendoring bumped to `obsidian-kit` 0.41.0 / `code-kit` 0.7.0 (new modules `sampling-profiles`, `capabilities`, `reasoning`).

## [0.1.2] — 2026-09-15

### Changed
- `src/core/api-types.ts` re-exports the API contract from `obsidian-kit` 0.37.0 `endpoint-source` instead of defining it locally — one source for `LlmEndpointManagerApi`, consumers vendor it from the Kit. No behavior change for existing users of the plugin API.

## [0.1.1] — 2026-09-15

### Fixed
- `importEndpoints` no longer throws when the keychain fails to persist a secret — it returns `{error: "secret-missing"}` instead, matching the "errors are values" contract. Settings are now persisted before secrets are written, so a partial failure never leaves an orphaned keychain entry.
- The settings tab's model-list cache is now invalidated when an endpoint's protocol changes, so the model dropdown no longer shows stale results from the previous protocol.

## [0.1.0] — 2026-09-15

### Added
- Endpoint list with label, protocol (OpenAI-compatible, Ollama, Automatic1111, ComfyUI), capabilities (chat, embedding, vision, image), default model, enabled flag; order = priority.
- API tokens live in the Obsidian keychain (1.11.4+), never in `data.json`; without a keychain the token field is locked.
- Plugin API v1 at `app.plugins.plugins["llm-endpoint-manager"].api`: `list`, `get`, `resolve`, `materialize`, `models`, `importEndpoints`, `on("changed")`. Errors are values.
- Reachability cache per endpoint (30 s) so twelve plugins do not ping the same server twelve times.
- Settings tab: keychain status, list of plugins that asked for an endpoint in this session.
