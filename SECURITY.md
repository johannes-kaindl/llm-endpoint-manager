# Security Policy

## Supported Versions

Security updates are provided for the most recently released version of LLM Endpoint Manager. Older versions do not receive backported fixes; please update to the latest release.

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public issues. Report them privately by email to **code@jkaindl.de** (PGP-encrypted mail is welcome). You will receive a prompt acknowledgement and updates as the fix progresses.

## Data Handling / Scope

LLM Endpoint Manager keeps API tokens and hands them to other plugins. That makes this section worth reading:

- **Tokens live in the Obsidian keychain, not in `data.json`.** Without a keychain on the device, tokens cannot be stored permanently. The endpoint address is stored in plain text, so do not put a key into the address.
- **A token belongs to the server it was entered for.** Each device remembers for which server (scheme, host and port) a token from the token field was entered. If the address of an entry changes to another server, for example through sync, the token is not sent there and plugins do not get it until you enter it again or allow it in the row. A token stored before this version counts for the address found on the first start. This note lives in device storage; if the device cannot keep it, it holds until Obsidian is closed.
- **Every installed plugin can get an endpoint together with its token,** without asking you first. That is the purpose of the API. The name a plugin gives is not verified, and the list of consumers shows what plugins claim, for the current session only. Install only plugins you trust.
- **In the plugin's own requests a token goes only over `https` or to your own machine.** Plain `http` to another device needs a switch on that endpoint. When a server redirects to another origin, the token is not sent along. What a plugin does with a token it was given is up to that plugin.
- **Requests of its own:** the plugin asks your endpoints whether they answer and which models they have. It sends no notes and no prompts, except a short fixed test text when you try out an Apple Shortcut in the settings.
- **No other server is contacted,** and there is no telemetry.
- **What the other plugins send to an endpoint** is described in their own documentation.

If you have questions about the plugin's data handling beyond what is described here, the same private contact applies.
