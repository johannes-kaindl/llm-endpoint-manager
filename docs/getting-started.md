---
plugin: llm-endpoint-manager
bereich: tutorial
summary: "This walk-through takes you from installing LLM Endpoint Manager to a first endpoint that shows Connected, with a token stored in the keychain."
---

# Getting started

This walk-through takes you from installing LLM Endpoint Manager to a first endpoint that shows **Connected**, with a token stored in the keychain. It takes about five minutes and needs a model server you can reach — for example [LM Studio](https://lmstudio.ai) on the same machine (the [local LLM setup guide](https://jkaindl.de/uplink/llm-setup/) covers installing one).

## 1. Install and enable

Install the plugin by one of the ways in the [README](https://github.com/johannes-kaindl/llm-endpoint-manager#install) — the sideloader catalog, or by hand: put `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/llm-endpoint-manager/`. Then enable **LLM Endpoint Manager** under **Settings → Community plugins**.

The plugin adds no command and no ribbon icon. Everything is in its settings tab.

## 2. Add your first endpoint

Open **Settings → LLM Endpoint Manager**. Under **Endpoints** you see the **LLM endpoints** list and, below it, preset buttons: **LM Studio**, **Ollama**, **OpenAI-compatible cloud**, **Apple Intelligence (on-device)** and **Anthropic (Claude API)**.

Click **LM Studio** (or **Ollama**, if that is what you run). A row appears with the address `http://localhost:1234` (Ollama: `http://localhost:11434`), the protocol and the capabilities the preset sets.

Have another server? Type its address into the empty field **Add an endpoint: http://localhost:1234** and click outside the field — a row is saved when a field loses focus. Base addresses work with or without a trailing `/v1`; the plugin strips it.

## 3. Read the status

Every row has a status indicator next to its address. Hover it to read the result: **Connected** means the server answered like a model API. Anything else names the reason, for example **Connection refused — server not running or wrong port.** — see [Troubleshooting](troubleshooting.md).

Click **Check connections** to test all rows again.

Below the address, the row shows one of these roles:

- **active** — the first enabled, reachable endpoint with a usable token: this is the endpoint a plugin asking for chat gets right now (the row follows the same rule as the API call `resolve`).
- **reachable, position 2** — reachable, but an endpoint above it comes first. **Use first** moves a row to the top.
- **not reachable** — plugins skip it.

## 4. Choose what the endpoint can do

Look at the row's lines **Protocol** and **Capabilities**. Switch on what the server really offers: **chat**, **embedding**, **vision** (understanding images) or **image** (generating images). A plugin asks for a capability, not for a server, so a row without any capability is invisible to all plugins and shows *Without a capability no plugin will find this endpoint.* **embedding** belongs on a row whose model is an embedding model (for example `text-embedding-nomic-embed-text-v1.5` in LM Studio, `qwen3-embedding:8b` in Ollama): an endpoint carries one default model, and a plugin asking for embeddings would otherwise be handed a chat model. The plugin asks the server what the model is (LM Studio and Ollama say it) and shows a red note under the capabilities if **embedding** sits on a chat model, a yellow one if it cannot tell (no model entered, server not answering).

To keep a cloud service from taking over when your own server is down, switch on **Never steps in** on its row. The endpoint is then used automatically only while it is the first one in the list for a capability; a note under the row says which of the two applies. New Claude endpoints start with the switch on; rows you already had stay as they are.

## 5. Store a token (optional)

If the server needs an API token, paste it into the field **API token (optional)** on the row. The value goes into Obsidian's keychain — never into your notes or the plugin's `data.json` — and the row then reads **token saved**, with the actions **Change token** and **Remove token**. For a plain `http` address of another device the token is only sent after you switch on **Allow unencrypted on the home network** on the row.

If the field is locked and says **Keychain not available — tokens cannot be stored.**, your Obsidian has no working keychain (the system keychain is unavailable). Endpoints without a token keep working.

## 6. Look at the models

Scroll to **Models**. For each endpoint the plugin lists the models the server reports. For a model you can pick a **Family** — a suggestion such as *Suggested: gpt-oss* is offered from the name — set **Images** to yes or no if the automatic guess about reading images is wrong, and fill in **Another spelling of** when the same model appears under two ids and plugins should send one of them. The **Backend** dropdown, with the **Detect** button, names the server software; **Detect** only reads and never loads a model.

**Model profiles** (optional) keep your values for a model in one place. Under **Model profiles**, choose **New profile**, fill in only what you want to change — temperature, sampling values, thinking level, context window, answer length — and pick the profile in the **Profile** dropdown next to a model. Plugins that support profiles then use these values when you switch to that model; a value you set in the plugin itself wins, and the context window never exceeds what the server has loaded.

## 7. See who uses it

The last group, **Plugins using these endpoints**, stays empty — *No plugin has asked for an endpoint yet.* — until another plugin that supports the manager asks for an endpoint. Then a line like `<plugin> — Chat` appears with the time of the request. That is the sign that everything is wired up.

**Next:** keep [Troubleshooting](troubleshooting.md) at hand for the first time an endpoint turns red.
