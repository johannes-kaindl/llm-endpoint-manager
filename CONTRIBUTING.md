# Contributing to LLM Endpoint Manager

Thanks for your interest in improving **LLM Endpoint Manager**, an Obsidian plugin. One place for your LLM endpoints: URLs, models, capabilities and API tokens in the keychain — shared with other plugins through a small API.

Bug reports, fixes, documentation and feature ideas are all welcome. Before you start, please skim [`AGENTS.md`](AGENTS.md) in the repo root: it holds the architecture and the engineering conventions. This document is the contributor-facing summary. Deviate when you have a good reason, and say why in the pull request.

## Issues and pull requests

[Forgejo](https://git.jkaindl.de/jkaindl/llm-endpoint-manager) is the canonical remote (`origin`); [GitHub](https://github.com/johannes-kaindl/llm-endpoint-manager) is the mirror that carries the releases. Open issues and pull requests on GitHub.

## Branch model

- `main` is always green: it must pass the quality gate at every commit.
- Do feature work on a `feat/<name>` branch and merge into `main` with `--no-ff`.

## Commits and tags

- Follow [Conventional Commits](https://www.conventionalcommits.org/): `feat|fix|docs|chore|refactor|test(scope): …`. The description may be written in German.
- Stage only the files you touched. Never use `git add -A`.
- When an AI tool made a substantial contribution, add a `Co-Authored-By:` trailer naming it.
- Releases are tagged with [SemVer](https://semver.org/) without a `v` prefix, for example `1.2.3`.

## Quality gate

Run `npm install` once, then `npm run gate` before you commit. It runs the project's full set of checks and has to pass without errors. New behaviour comes with tests.

For changes you can see in the app, also walk through the checks in [`docs/SMOKE.md`](docs/SMOKE.md).

## Vendored code

Files under `src/vendor/` are copied from the shared libraries ([obsidian-kit](https://git.jkaindl.de/jkaindl/obsidian-kit)). Don't edit them here: a change belongs in the library and is copied back with `tools/sync-kit.sh`.

## License of contributions

- Code is licensed under **AGPL-3.0-or-later** ([`LICENSE`](LICENSE)), documentation and other text under **CC BY-SA 4.0** ([`LICENSE-DOCS`](LICENSE-DOCS)).
- By submitting a contribution you accept the [Contributor License Agreement](CLA.md). A commercial dual license is available on request, see [`LICENSING.md`](LICENSING.md).
