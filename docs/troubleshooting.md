---
plugin: llm-endpoint-manager
bereich: how-to
summary: "Each entry gives the message as it appears in the settings tab (English interface; the German texts are the same messages), the cause and what to do."
---

# Troubleshooting

Each entry gives the message as it appears in the settings tab (English interface; the German texts are the same messages), the cause and what to do. Rows show the status messages as a tooltip on the status indicator.

## The plugin has not started

### "LLM Endpoint Manager has not started, because its settings file cannot be read (…)."

This is a notice, because the settings tab is missing in this state.

**Cause:** the plugin's `data.json` is damaged, only half synced or held by another program. Until it can be read, the settings tab and the command line commands are missing, and other plugins get no endpoint from the manager. They do not switch to an older list of their own, so nothing goes to an endpoint you no longer use. The file stays as it is. If you closed the notice, run **LLM Endpoint Manager: Check settings file** from the command palette to see it again.

**What to do:** if a sync is still running or another program is using the file, let it finish. Otherwise restore the file from a backup or from the version history of Obsidian Sync. The plugin then starts by itself with your endpoints. Their tokens are in the keychain and stay there.

If there is no good version, press **Start over with default settings** in the notice. Your endpoints are then gone, and your synced devices get the empty list too. Add the endpoints again, enter their tokens again, and choose the endpoint again in every plugin where you had picked one. The damaged file stays in the plugin folder as `data-unreadable-….json`. It can contain passwords or tokens, so delete it when you no longer need it.

### "LLM Endpoint Manager: The damaged settings file could not be renamed, so nothing was changed (…)."

**Cause:** the file is write-protected or in use by another program. **What to do:** remove the write protection or close the other program, then run **LLM Endpoint Manager: Check settings file** and try again.

## An endpoint is not reachable

### "Connection refused — server not running or wrong port."

**Cause:** nothing listens on that address and port. **What to do:** start the server (for LM Studio: turn on the local server, default port 1234; Ollama: port 11434) and click **Check connections**. Check the port in the address.

### "Unknown host — typo in the address?"

**Cause:** the host name does not resolve. **What to do:** check for typos; on the same machine use `localhost`; for another machine use its IP address or a name your system can resolve.

### "Timeout — network unreachable (wrong network / VPN off?)."

**Cause:** the server or a firewall does not answer in time — often a wrong IP or a sleeping machine. **What to do:** open the address in a browser, wake the server, allow the port in the firewall, then **Check connections**.

### "Responds, but is not an OpenAI-compatible endpoint — wrong path/service?"

**Cause:** something answers, but not with a model list at the expected path (any answer other than a model list, and other than 401/403, lands here). Typical: the address points at a web page, a reverse proxy without the API path, or carries a path beyond the base (for example `…/v1/chat/completions`). **What to do:** enter the base address only — `http://host:1234`. A trailing `/v1` is fine, the plugin strips it; anything deeper is not stripped. For image protocols check that the row's **Protocol** matches the server (**Automatic1111 (image)**, **ComfyUI (image)**). The [local LLM setup guide](https://jkaindl.de/uplink/llm-setup/) explains the right address per server.

### Draw Things (or another image app) shows "not connected" although the server runs

**Cause:** in 0.9.1 and older the check of an **Automatic1111 (image)** row asked only `/sdapi/v1/sd-models`; Draw Things answers that with 404 (it has no model list on its API) and was reported as "Responds, but is not … compatible". **What to do:** update the plugin (the check asks `/sdapi/v1/options` when the first answer is 404). Set the row's **Protocol** to **Automatic1111 (image)** (the plugin then switches on **image** under capabilities and drops the chat defaults of a row that came from a text preset; check the capabilities if you had changed them), and enter the base address, for example `http://127.0.0.1:7860`. Draw Things needs **API Server** switched on with protocol **HTTP** in its settings. The model name is typed by hand, because there is no list to pick from.

**`0.0.0.0` as the address:** it is what a server shows as "listens on every interface", not an address to connect to. The plugin warns under the address (**Looks like an example or placeholder address**). **On Windows it does not work:** Obsidian refuses the address (`net::ERR_ADDRESS_INVALID`), while the same server answers through `127.0.0.1` and `localhost` (measured with Obsidian 1.16.2 on Windows Server; other programs on the same computer may still accept `0.0.0.0`). On macOS it works (measured with the plugin's connection check in Obsidian 1.15.1). Linux is not measured. Use `127.0.0.1` for a server on the same computer, or the computer's network address from another device. The plugin does not rewrite the address you typed.

### "Access denied — API key missing or invalid."

**Cause:** the server answered 401 or 403 — it demands an API token and got none or a wrong one. **What to do:** paste the token into **API token (optional)** on the row (see below if the field is locked). If the row says **A token is referenced but not in the keychain — enter it again.**, the keychain entry is gone (for example on a new device) — enter the token again.

### "Not reachable — the model list could not be loaded." / "Reachable, but the server did not return a model list — type the model name."

**Cause:** the first: the server did not answer. The second: it answers but offers no list (some servers and image backends do not). **What to do:** for the first, see the entries above. For the second nothing is broken — type the name into the row's model field.

### "The key is not sent: this address is plain http to another device."

**Cause:** the row has a token and an `http` address that is not this computer; the token is not sent unencrypted without your consent (since 0.16.0). **What to do:** use `https`, or, for a server in your own home network, switch on **Allow unencrypted on the home network** on the row.

### A warning under the address

These messages point at a typo and never block saving: **Address needs http:// or https://** (a scheme is missing), **Address is not a valid URL** (the text is not a valid URL — also what the empty **OpenAI-compatible cloud** preset, which starts as just `https://`, shows until you complete it with your provider's address), **Local LLM servers almost always need a port (e.g. :1234)** (a local `http://` address without a port such as `:1234`) and **Looks like an example or placeholder address** (`0.0.0.0` or an example address from the documentation ranges).

## The Apple Intelligence (on-device) endpoint

See [Set up the Apple shortcut](apple-shortcut.md) for the full setup. These are the **Run test prompt** failure reasons.

### "Test failed (error): …"

**Cause:** the shortcut itself reported a failure — often a guardrail rejection (the on-device model declined the prompt) or an action inside the shortcut that failed. **What to do:** read the message text; try a shorter or plainer test prompt; open the shortcut in the Shortcuts app and run it once by hand to see where it stops.

### "Test failed (cancel): …"

**Cause:** the app switch to Shortcuts was cancelled (for example by tapping away, or a system prompt was dismissed). **What to do:** run **Run test prompt** again and stay in Shortcuts until it returns to Obsidian.

### "Test failed (timeout): …"

**Cause:** no reply arrived within the configured **Timeout (seconds)** — most often the shortcut's name does not exactly match **Shortcut name**, so it never launches; less often a slow device or a long prompt. **What to do:** check the exact spelling of the shortcut name in the Shortcuts app; raise the timeout for long prompts.

### "Test failed (busy): …"

**Cause:** another shortcut run is still in flight — only one run is allowed at a time (the app switch cannot tell two runs apart). **What to do:** wait for the first run to finish (or its timeout to pass), then try again.

### The plugin does not know whether Apple Intelligence is actually on

**Cause:** the endpoint's reachability check only confirms the device is iOS or macOS — it cannot ask whether Apple Intelligence is enabled or which iOS/macOS version is running. **What to do:** use **Run test prompt** as the real check; if it fails with **error**, confirm in **Settings → Apple Intelligence & Siri** (iOS/macOS) that it is turned on and the device meets the requirements.

## Tokens and the keychain

### "Tokens need the Obsidian keychain, and it is not available here. Endpoints without a token still work." / "Keychain not available — tokens cannot be stored."

**Cause:** your Obsidian has no working keychain — the system keychain is unavailable. **What to do:** check that the system keychain is set up and unlocked, then reload Obsidian. Until then use endpoints that need no token. The plugin never falls back to storing a token in a file.

### "The keychain did not store the token. Nothing was saved."

**Cause:** the keychain refused the write. **What to do:** try again; if it keeps failing, check that the system keychain is unlocked and reload Obsidian. Nothing was stored, so there is nothing to clean up.

### "This endpoint carries a token — requests may leave your machine."

Not an error: a reminder. A token usually means a hosted service, so what plugins send to it leaves your computer.

## Nothing seems to happen

### "No plugin has asked for an endpoint yet."

**Cause:** the manager only stores and checks endpoints; it does not use them itself. The list under **Plugins using these endpoints** fills only when another plugin asks (and only for the current session). **What to do:** install or enable a plugin that supports the manager, and select it there. A plugin that supports the manager asks for a capability; make sure your endpoint has the capability switched on and is **Enabled**.

### A plugin says it found no endpoint

**Cause:** no enabled, reachable endpoint offers the capability the plugin asked for. **What to do:** on the row, switch on the capability (**Capabilities**), make sure **Enabled** is on and the status is **Connected**. Plugins built on the shared endpoint source use their own endpoint list only when the manager is not installed or disabled; once the manager is active, it alone decides. An endpoint with **Never steps in** is not offered as a replacement for one listed above it: the plugin then finds nothing while the one above is down, which is intended. Move it up with **Use first** or choose it in the plugin if you want to use it.

### The manager is disabled or missing

Plugins read the manager's API fresh on every call; without the plugin they behave as if it were not installed. Enable **LLM Endpoint Manager** under **Settings → Community plugins**.

## Other messages

### "Saving failed — the list was rebuilt."

The settings could not be written (disk full or file locked). The list shows what is really stored; repeat your last change.

### "LLM Endpoint Manager: The settings could not be saved (…)."

Your latest change is lost when Obsidian closes. Check the free disk space and whether `data.json` in the plugin folder is write-protected, then make the change again.

### "Could not detect the backend — set it by hand if you know it."

**Detect** asks the server only read-only questions; not every server answers them. Choose the entry in the **Backend** dropdown by hand, or leave it unset.

### `localhost` does not work on my phone

On a phone, `localhost` is the phone itself. Use your computer's network address or a name that resolves on your network, and make sure the server listens on it — the [local LLM setup guide](https://jkaindl.de/uplink/llm-setup/) covers mobile access.

## Getting help

Open an issue on GitHub: <https://github.com/johannes-kaindl/llm-endpoint-manager/issues>. Include your Obsidian version, the exact message and the protocol of the endpoint — never your token.

## The Claude API (Anthropic) endpoint

See [Use the Claude API](claude-api.md) for the setup.

### "Access denied — API key missing or invalid."

**Cause:** Anthropic rejected the key (it is missing, mistyped, revoked, or from another organization).

**What to do:** Click the key icon on the row, paste the key again from the Anthropic Console and click **Check connections**. The key is checked with a read-only request for the model list; no model is run and nothing is billed.

### The Claude endpoint is green, but a plugin does not offer it

**Cause:** The plugin does not know about Claude yet. A plugin asks the manager for Claude explicitly; one that does not never sees the endpoint.

**What to do:** Update the plugin. If its current version still does not offer the endpoint, it does not support Claude yet. lingotuner, Koda, Slide Deck, Transmute, Settings Assistant and Image to Markdown are among those that do.

