# LLM Endpoint Manager

> 🇬🇧 English · [🇩🇪 Deutsch](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/README.de.md)

**One place for your LLM endpoints: URLs, models, capabilities and API tokens in the Obsidian keychain — shared with other plugins through a small API.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/llm-endpoint-manager?label=release)](https://github.com/johannes-kaindl/llm-endpoint-manager/releases) ![Platform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20%C2%B7%20desktop%20%26%20mobile-7c3aed)

If several plugins in your vault talk to language models, each one normally asks you for the same server address and the same API token. LLM Endpoint Manager is the one place where you enter them once. A token you enter in the token field is not written to `data.json` — it lives in Obsidian's keychain. The endpoint address is stored there in plain text. A new address with a user name, password or key is not saved, whether you type it or another plugin imports it. Entries from earlier versions stay and show a warning; move their key into the token field. Other plugins reach the endpoint list through a small API. It owns endpoints, tokens, model lists and reachability checks; prompts, roles and requests with your content stay with the plugins that consume the API. The one prompt the manager sends itself is a fixed test question, and only when you click **Run test prompt** on an Apple Intelligence endpoint.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/hero-clip.webp" width="800" alt="The settings of LLM Endpoint Manager: a click on the preset LM Studio adds a server, a model is chosen for it, and in a note the separate plugin Ghostline suggests the next word in grey."></p>

<p align="center">Pick a preset, choose a model, and other plugins can use the server. Ghostline, which suggests the grey word, is a separate plugin; no address was entered there. The pauses are edited for reading.</p>

## Features

- **One endpoint list for all plugins** — URL, protocol (OpenAI-compatible, Ollama, Automatic1111, ComfyUI), capabilities (`chat`, `embedding`, `vision`, `image`), default model and an on/off switch per endpoint. The order is the priority: a plugin gets the first enabled, reachable endpoint that can do what it asked for.
- **Keep a cloud service from stepping in** — an endpoint with **Never steps in** is not used as a replacement for one listed above it, so vault content does not move to an external service just because your own server is down. New Claude endpoints have it switched on.
- **Tokens in the keychain, never in your notes** — the token field writes straight into Obsidian's keychain. Without a working keychain the field is locked and says so; endpoints without a token keep working.
- **Live reachability** — every row shows a status indicator and, on hover, the reason (connection refused, host not found, timeout, "answers, but not like a model API", token rejected). "Check connections" re-tests all rows. A reachable row with a model also shows the model's context length ("Context: loaded N · max M tokens") when the server reports it (for the Claude endpoint: "Context: max N tokens", read from the model list of the Anthropic API).
- **Model table** — per endpoint, every model the server reports plus the ones you already configured. Set a model's **family** (a suggestion is offered from the model name) and mark it as **another spelling of** a second model id, so plugins send the id you prefer.
- **Model profiles** — values for one or more models (temperature, also per task, sampling values, thinking level, context window, answer length), each optional. Assign a profile next to a model; plugins that know profiles take its values when you switch to that model, and a value you set in the plugin itself wins. Profiles from a plugin's “Copy into model profile” only fill what a profile leaves open.
- **Backend detection** — "Detect" recognizes LM Studio, Ollama, Open WebUI or a plain OpenAI-compatible server with read-only requests; it never loads a model.
- **Claude API (Anthropic)** — a preset adds the Claude API as an endpoint of its own kind. Your Anthropic key goes into the keychain, and the request goes from your device straight to Anthropic (the native Messages API, answers streamed, thinking shown as a summary). Only plugins that support Claude see the endpoint; several do already, among them lingotuner, Koda, Slide Deck, Transmute, Settings Assistant and Image to Markdown. See [Use the Claude API](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/claude-api.md).
- **See who uses it** — the settings tab lists which plugins asked for an endpoint during the current session, and for which capability.

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/endpoints.png" width="820" alt="The lower endpoint list: an Ollama row that is reachable at position 2, an Office server row with a red indicator, a saved token and the label not reachable, then the add field and the preset buttons LM Studio, Ollama, OpenAI-compatible cloud, Apple Intelligence and Anthropic (Claude API), wrapped onto two lines, and Check connections">

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/models.png" width="820" alt="The Models group for an LM Studio endpoint: four models with family dropdowns, one suggested family, one model entered as another spelling of qwen/qwen3.8-27b, and the Backend row set to LM Studio with a Detect button">

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/consumers.png" width="820" alt="The API tokens and Plugins using these endpoints groups: the keychain status text and two calling plugins, Vault Search for embedding and Notes Assistant for chat, each with a time">

## Requirements

- **Obsidian 1.16.2+** (desktop and mobile).
- **A model server you can reach** — for example [LM Studio](https://lmstudio.ai) or [Ollama](https://ollama.com) on your own machine, or a hosted OpenAI-compatible API if you add its token. New to local LLMs? The **[local LLM setup guide](https://jkaindl.de/uplink/llm-setup/)** covers server setup, the endpoint address including the `/v1` question, and access from a phone.
- **At least one plugin that uses the API.** The manager works on its own, but it only stores and checks endpoints — it does nothing else until another plugin asks it for one.

## Install

### Plugin catalog (recommended)

Install [AnySource Sideloader](https://git.jkaindl.de/jkaindl/anysource-sideloader), add the catalog `https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json`, then install **LLM Endpoint Manager** from it and enable it under **Settings → Community plugins**. Or download `llm-endpoint-manager.zip` from the release — it contains exactly these files — and unpack it into `.obsidian/plugins/`; `checksums.sha256` lets you verify the download.

### Manual

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/johannes-kaindl/llm-endpoint-manager/releases), put them into `<vault>/.obsidian/plugins/llm-endpoint-manager/`, then enable **LLM Endpoint Manager** under **Settings → Community plugins**.

### From source

```bash
git clone https://github.com/johannes-kaindl/llm-endpoint-manager
cd llm-endpoint-manager && npm install && npm run build
# copy main.js, manifest.json and styles.css into <vault>/.obsidian/plugins/llm-endpoint-manager/
```

## Usage

The plugin adds nothing to the command palette and has no ribbon icon; everything happens in **Settings → LLM Endpoint Manager**. For scripts there are a few [command line](#command-line) commands. Only while its settings file cannot be read does **Check settings file** appear in the command palette, see [Troubleshooting](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/troubleshooting.md#the-plugin-has-not-started).

1. Under **Endpoints**, type an address into the field **Add an endpoint: http://localhost:1234** and click out of the field (rows are saved when a field loses focus) — or click a one-click preset button (**LM Studio**, **Ollama**, **OpenAI-compatible cloud**, **Apple Intelligence (on-device)**, **Anthropic (Claude API)**).
2. Check the row's **Protocol** and **Capabilities**. A row without a capability is invisible to every plugin and shows a warning.
3. Optional: paste an **API token (optional)** into the row. It goes into the keychain; the row then shows **token saved**.
4. Read the status indicator on the row: **active** means this is the endpoint a plugin asking for chat gets right now (the first enabled, reachable one with a usable token), **reachable, position 2** means a better one comes first. Use **Use first** to change the order.
5. Under **Models**, review the model list per endpoint, set a **Family** where the suggestion is wrong, and use **Detect** to fill in the **Backend**.

### Configuration

| Setting | Effect | Default |
|---|---|---|
| Address | Base URL of the server. A trailing `/v1` is stripped automatically. | — |
| Label | Name shown in this tab and to other plugins. | derived from the address |
| Protocol | Wire format: OpenAI-compatible, Ollama, Automatic1111 (image), ComfyUI (image), Apple Intelligence (on-device), Anthropic (Claude API). | OpenAI-compatible |
| Capabilities | `chat`, `embedding`, `vision`, `image` — what the endpoint can do. | `chat` (presets set more; switching the protocol to Automatic1111 or ComfyUI sets `image`) |
| Enabled | Disabled endpoints are never handed to a plugin. | on |
| Never steps in | The endpoint is not used as a replacement for one listed above it with the same capability, whether that one does not answer, is switched off or lacks its token. It is still used when it is first in the list for a capability, or when you choose it in a plugin. | off; on for a new Claude endpoint (existing ones stay as they are) |
| Allow unencrypted on the home network | Shown when the row has a token and a plain `http` address of another device. Without it the token is not sent there. Anyone on that network can read a token sent this way, so switch it on only for a server in your own home network. | off |
| API token | Stored in the Obsidian keychain, never in `data.json`. It belongs to the server it was entered for on this device; after a change to another server the row offers “Use it here too”. | none |
| Default model | Hint that plugins may use; each plugin decides for itself. | empty |
| Family (per model) | Which model family a model belongs to. | suggested from the name |
| Images (per model) | Whether the model reads images: **automatic**, **yes** or **no**. Plugins and the command line get your choice instead of the value derived from the name. | automatic |
| Another spelling of (per model) | Model id that plugins send instead of this one. | empty |
| Backend (per endpoint) | Server software; decides which request values (such as top k) are sent. The presets LM Studio, Ollama and Anthropic set it, **Detect** fills it in. | set by the preset, else not set |
| Profile (per model) | Model profile whose values plugins take for this model name, on every endpoint. | none |

## Command line

The plugin adds commands to Obsidian's command line interface (it has to be switched on in Obsidian's general settings; the interface exists since Obsidian 1.12.2, and this plugin needs 1.16.2 anyway). They run as `obsidian <command>`, work against the running desktop app and answer in English. Put `vault=<name>` **in front of** the command to pick a vault; without it, a vault that is not the default one answers `Error: Command … not found`. Add `format=json` for scripts, and read `ok` in that answer: the exit code of the CLI is 0 even when a call fails, and without `format=json` a failure is a line that starts with `Error:`.

| Command | Parameters | What it does |
|---|---|---|
| `llm-endpoint-manager:status` | | Lists the commands; counts of endpoints and switched-on endpoints, whether the keychain works, tokens without an endpoint, and which plugins asked since the start |
| `llm-endpoint-manager:list` | `id=` (alone), or `capability=`, `transports=`, `limit=` (default 50) | Reads: the endpoints in the order of priority. Without `transports=` every endpoint is listed, the Claude and Apple Intelligence ones too |
| `llm-endpoint-manager:models` | `id=` (required), `force`, `limit=` (default 200) | Reads the model list of one endpoint; answered from the cache of the session unless `force` is given |
| `llm-endpoint-manager:check` | `id=` (optional) | Asks every endpoint, switched-off ones too, whether it answers; without `id=` it also names the endpoint a plugin asking for chat would get |
| `llm-endpoint-manager:inspect` | `id=` (required) | Reads what the server says about the default model of the endpoint: context length (loaded and maximum) and whether it is a chat or an embedding model, including a note when **embedding** is switched on for a chat model |
| `llm-endpoint-manager:move-to-front` | `id=` (required), `dry-run` | The same as **Use first**: changes the order of the list. Writes the settings of the plugin (`data.json`), no note |

**What leaves the app.** No answer carries a token. In an address, credentials before the `@`, the query, the fragment and path parts longer than 24 characters are left out. A stored token or a credential from an address that a server echoes back is masked, as are texts that look like a key; a token shorter than 8 characters is not recognised in such an echo. `models`, `check` and `inspect` send the stored token to the server of the endpoint, as the settings tab does, and load no model. `check` keeps nothing; `models` fills the model cache of the session.

**Waiting.** `models`, `check` and `inspect` wait for the servers: every request has a limit of 5 seconds, and the command waits at most 60 seconds in total and then ends with an error. Setting a token, adding, importing or removing endpoints stays in the app.

The examples come from a test run against a stand-in server with invented endpoints:

```text
$ obsidian llm-endpoint-manager:list
6 endpoints, in the order of priority.
1. Alpha Dead [dead] http://127.0.0.1:1 (openai; chat; on; no token)
2. Beta [beta] http://127.0.0.1:58815/beta (openai; chat, vision; on; no token; model stand-in-writer)
3. 127.0.0.1:1 [gamma] http://127.0.0.1:1/gamma (openai; chat; off; no token)
4. Delta [delta] http://127.0.0.1:58815/delta (anthropic; chat; on; token missing from the keychain)
5. Slow [slow] http://127.0.0.1:58815/slow (openai; embedding; on; no token)
6. Toggle [toggle] http://127.0.0.1:58815/toggle (openai; image; on; no token)
```

The stored address of the third row carried credentials and a query; neither is shown.

```text
$ obsidian llm-endpoint-manager:check id=beta
Beta [beta] answered.
2. Beta [beta] http://127.0.0.1:58815/beta reachable: Connected

$ obsidian llm-endpoint-manager:move-to-front id=beta dry-run format=json
{"contract":1,"ok":true,"command":"llm-endpoint-manager:move-to-front","effect":"none","paths":[],"dry_run":true,"planned":{"effect":"changed","paths":[]},"state_only":true,"data":{"id":"beta","label":"Beta","from_position":2,"to_position":1,"order":["beta","dead","gamma","delta","slow","toggle"]}}

$ obsidian llm-endpoint-manager:models id=gamma format=json
{"contract":1,"ok":false,"command":"llm-endpoint-manager:models","error":{"code":"refused","message":"the endpoint is switched off","hint":"Switch it on in the settings of the plugin."}}
```

## How it works

The manager keeps the endpoint list in the plugin's `data.json` and the tokens from the token field in Obsidian's keychain (addresses are part of the list, in plain text). A plugin that wants to talk to a model asks the manager for a capability; the manager checks reachability (cached for 30 seconds, so a dozen plugins asking about one server do not send a dozen requests), walks the list in your order and returns the first enabled, reachable endpoint with a ready-to-use base URL, passing over endpoints that never step in unless they are first for that capability. It never sends your content; its only prompt is the fixed test question behind **Run test prompt** on an Apple Intelligence endpoint. The code layout is described in [`AGENTS.md`](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/AGENTS.md).

## Documentation

- [Documentation index](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/README.md)
- [Getting started](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/getting-started.md) — from installation to your first working endpoint
- [Troubleshooting](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/troubleshooting.md) — what a message means and what to do about it

## API

Other plugins reach this plugin's API at `app.plugins.plugins["llm-endpoint-manager"].api`. **Read the API object fresh on every call — never cache it** — the plugin can be disabled at any time, in which case `app.plugins.plugins["llm-endpoint-manager"]` is `undefined`.

The contract is vendored into `src/vendor/kit/endpoint-source.ts` (from `obsidian-kit`'s `endpoint-source` module, re-exported unchanged by `src/vendor/kit-app/llm-endpoint-manager/core/api-types.ts`) — see that file for the full `LlmEndpointManagerApi` interface (`version`, `list`, `get`, `resolve`, `materialize`, `models`, `importEndpoints`, `on`), the `ApiEndpoint`/`ResolvedEndpoint`/`ImportResult` shapes and the `ApiErrorCode` union. It also exports `LLM_ENDPOINT_MANAGER_PLUGIN_ID` (`"llm-endpoint-manager"`), the id this plugin registers itself under in `app.plugins.plugins[...]`.

- `Provider` is `"openai" | "ollama" | "a1111" | "comfy" | "apple-shortcuts" | "anthropic"`, `EndpointTransport` is `"http" | "shortcuts" | "anthropic"`, `Capability` is `"chat" | "embedding" | "vision" | "image"`.
- **Errors are values, not exceptions.** Every method that can fail returns `ApiError` instead of throwing — callers check `"error" in result` rather than wrapping every call in `try/catch`.
- `list`/`get` return a snapshot for display; they never carry a token. An entry with **Never steps in** carries `neverFallback: true` (additive, `version` stays 1). `resolve()` already follows it; a plugin that walks `list()` and `materialize()` itself to find a replacement should skip such entries.
- **Endpoints with another wire format are opt-in.** `list()` and `resolve()` return `http` endpoints only, unless the caller names more in `transports` (`list({ transports: ["http", "anthropic"] })`, `resolve("chat", { transports: ["http", "anthropic"] })`). A plugin that does not ask never sees the Claude endpoint, so an older plugin cannot be handed an endpoint it cannot speak to (in a test, such a plugin either crashed or sent an OpenAI-style request to Anthropic). `materialize(id)` follows the same opt-in: without `transports` it hands out `http` and Apple shortcut endpoints by id, but not the Claude endpoint (`{ error: "not-found" }`); with `transports` exactly the listed ones. An Apple shortcut endpoint is never chosen by `resolve()`, with or without opt-in. An older manager ignores the `transports` field of `resolve()`.
- `resolve(capability)` finds the first enabled, reachable endpoint offering that capability (in configured order) and returns it materialized — the fastest way for a caller that just wants "something that can do `chat`".
- `materialize(id)` resolves one specific endpoint the caller already knows about (e.g. one the user picked explicitly).
- `models(id)` lists the models a specific endpoint currently reports (cached until the endpoint changes or `force: true` is passed — the list does not expire on its own; `resolve()`/ `materialize()` use a separate 30 s reachability cache, so twelve plugins asking about the same server don't send twelve requests).
- `modelList(id)` (additive, not part of the vendored v1 interface; `version` stays 1) does what `models(id)` does and also tells whether the endpoint is reachable: `{ models, reachable }`. `models: []` with `reachable: true` means the server answers but gives no list; with `reachable: false` it is off or unreachable — `models(id)` returns `[]` in both cases. It shares the cache and `force` with `models(id)`. A caller checks for the method (`typeof api.modelList === "function"`) and falls back to `models(id)` on an older manager. Errors are values as everywhere else.
- `profileFor(model)` (additive) returns the profile assigned to a model name, or `null`. `adoptProfile(model, values)` (additive) writes values into that model's profile, or into a new one named after the model, and only where the profile leaves them open. A plugin calls it on an explicit click only, because a profile applies to every plugin. `changed` also fires for profile changes.
- `importEndpoints` lets a caller (e.g. a migration from an older, plugin-local endpoint list) add or merge endpoint configs in bulk, including their secret values.
- `on("changed", cb)` subscribes to endpoint list changes and returns an unsubscribe function.

### Security boundary

**Trust model.** Any installed plugin can call `resolve("chat")` and receive an endpoint together with its token, without asking you first. The `caller` name a plugin passes is self-declared and not verified; the "Consumers" list in the settings only shows what plugins claim. Install plugins you trust, as you would for any plugin that can read your vault.

**Tokens never cross the API.** `list()` and `get()` return an `ApiEndpoint` with a boolean `hasSecret` flag only — the token value itself is not part of that shape (`toApiEndpoint` in `src/vendor/kit-app/llm-endpoint-manager/core/api.ts` builds the object field by field and never touches `secretId`/`apiKey`). Only `resolve()` and `materialize()` hand back a `ResolvedEndpoint` whose `config` carries the token — and only to a caller that explicitly asked to send a request to that endpoint, at the moment it needs it, never as part of a listing.

## Contributing

Issues and pull requests on [GitHub](https://github.com/johannes-kaindl/llm-endpoint-manager/issues). Test-driven (`npm run gate`); see [`AGENTS.md`](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/AGENTS.md).

## License

- **Code:** AGPL-3.0-or-later ([`LICENSE`](LICENSE)).
- **Docs/Text:** CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).

Copyright © 2026 Johannes Kaindl.
