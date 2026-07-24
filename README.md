# @weslleycapelari/adapter-antigravity-local

[![npm version](https://img.shields.io/npm/v/@weslleycapelari/adapter-antigravity-local.svg?style=flat-square)](https://www.npmjs.com/package/@weslleycapelari/adapter-antigravity-local)
[![Build & Test Status](https://img.shields.io/github/actions/workflow/status/weslleycapelari/adapter-antigravity-local/publish.yml?style=flat-square)](https://github.com/weslleycapelari/adapter-antigravity-local/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Tests Passed](https://img.shields.io/badge/Tests--Passed-124%20/%20124-brightgreen?style=flat-square)](tests)

An official-grade, high-performance **Paperclip AI** adapter designed for running **Google Antigravity** (`agy` CLI) agents locally.

This adapter acts as a drop-in, robust, and type-safe replacement for the deprecated Gemini CLI integrations. It allows Paperclip agents to execute prompts through the modern Google Antigravity engine while supporting workspace synchronization, dynamic model selection, environment bindings, and sandboxed execution.

---

## ⚡ Key Features

* **🚀 Native Go CLI Performance**: Spawns the local `agy` binary with fast startup times, low system footprint, and real time terminal stdout streaming.
* **📂 Multi Workspace Sync**: Automatically registers and mounts multiple active Paperclip workspaces into `agy` using repeatable `--add-dir <cwd>` arguments.
* **⚙️ Governed Headless Execution**: Honors Antigravity permission prompts by default. The bypass is available only through the named, auditable `dangerouslySkipPermissions` field.
* **🔒 Isolated Sandboxing**: Enforces strict execution limits and file system restrictions by appending the `--sandbox` parameter.
* **🛠️ Transport Diagnostics**: The bounded `testEnvironment` probe checks directory access, command resolution, authentication transport, quota responses, timeout behavior, and process execution.
* **🛡️ Edge Case Mitigation**: Built in regex parsers resistant to irregular spacing, multiline empty logs, case insensitive outputs, and rate limits (HTTP 429).

---

## 🤖 Supported Models

Every run uses the same approved model in `ANTIGRAVITY_MODEL` and the explicit `--model` argument. The explicit argument is the final routing authority. Free form arguments are not supported.

| Model Family | Supported Profiles & Identifiers |
|---|---|
| **Gemini 3.6 Flash** | `gemini-3.6-flash-high`, `gemini-3.6-flash-medium`, `gemini-3.6-flash-low` |
| **Gemini 3.5 Flash** | `gemini-3.5-flash-high`, `gemini-3.5-flash-medium`, `gemini-3.5-flash-low` |
| **Gemini 3.1 Pro** | `gemini-3.1-pro-high`, `gemini-3.1-pro-low` |
| **Claude Sonnet 4.6** | `claude-sonnet-4-6` |
| **Claude Opus 4.6** | `claude-opus-4-6-thinking` |
| **GPT-OSS 120B** | `gpt-oss-120b-medium` |

This exact inventory and the accepted long flag spellings were locally reverified against Agy 1.1.6. No short model or permission bypass alias is accepted by that parser.

### Removed model migration

Update stored agent configurations before reloading the adapter. Every removed value requires an explicit replacement:

| Removed value | Required replacement before reload |
| --- | --- |
| `auto` | Choose one exact supported model identifier. |
| `gemini-3.5-flash` | Choose the exact high, medium, or low route. Medium is the usual parity choice. |
| `claude-sonnet-4.6-thinking` or `claude-sonnet-4.6-standard` | Use `claude-sonnet-4-6`. |
| `claude-opus-4.6-thinking` | Use `claude-opus-4-6-thinking`. |
| `gpt-oss-120b` | Use `gpt-oss-120b-medium`. |

Stored `extraArgs` and `args` values are also rejected. Remove them and replace each required behavior with a named configuration field before reload.

---

## 📦 Quick Installation

Install the adapter globally or within your Paperclip workspace scope via NPM:

```bash
npm install @weslleycapelari/adapter-antigravity-local

```

For complete installation and configuration instructions, please refer to the full setup guide:
👉 **[SETUP.md](./SETUP.md)**

---

## 🔌 Linking in the Paperclip Web UI

1. Open your **Paperclip Web Console**.
2. Navigate to **Settings** ➔ **Adapters** ➔ **Install Custom Adapter**.
3. Choose the **Local Path** method.
4. Select the absolute path to this project's root folder:
`/home/<user>/projects/adapter-antigravity-local`
5. Click **Install**. The adapter will automatically load the compiled JavaScript bundle from `./dist/index.js`.

### Configuration Schema

When configuring a Paperclip Agent, define the following variables in the settings panel:

| Option Key | Type | Description | Default |
| --- | --- | --- | --- |
| `command` | `string` | Binary command executable path or system command name. | `"agy"` |
| `model` | `string` | Approved model ID, enforced through the environment and explicit CLI argument. | `"gemini-3.1-pro-high"` |
| `sandbox` | `boolean` | Enforces strict OS and terminal sandbox isolation. | `true` through the Web UI; `false` when omitted from raw config |
| `dangerouslySkipPermissions` | `boolean` | Named opt in gate for `--dangerously-skip-permissions`. | `false` |
| `cwd` | `string` | Absolute working directory context path fallback. | `process.cwd()` |
| `timeoutSec` | `number` | Inactivity/run timeout duration in seconds. | `0` (Disabled) |
| `probePrompt` | `string` | Optional transport probe prompt, bounded to 2000 characters. | `"Respond with hello."` |
| `envVars` | `string` | Multi-line `KEY=VALUE` environment variables. | `""` |
| `envBindings` | `object` | Structured credentials mappings and secrets references. | `{}` |

The environment test reports transport and process execution only. Nonempty output is returned as sanitized, bounded evidence. It is not capability certification. Certify real repository behavior separately through a governed Paperclip capability canary and crossed review.

---

## 🛠️ Development

To work on modifications locally, clone the repository and build the distribution assets:

```bash
# Clone and enter the repository
git clone https://github.com/weslleycapelari/adapter-antigravity-local.git
cd adapter-antigravity-local

# Install developer dependencies
npm install

# Compile TypeScript production files
npm run build

# Validate types
npm run typecheck

```

---

## 🧪 Architecture Quality & Testing (TDD)

We maintain a quality gate enforced by **124 unit and integration tests** running on **Vitest**. The test suite is isolated from production compilation bundles.

Execute the Test Suite:

```bash
npm test

```

*Runs 124 tests across CLI color event formatters, UI config builders, session serializers, skills symlink managers, execution governance, and environment probes.*

---

## 🚀 DevOps & CI/CD Pipeline

We bundle a production-ready GitHub Action (`publish.yml`) that automates releases.

Whenever you push a version tag starting with `v` (e.g., `v1.0.0`), the pipeline will automatically:

1. Setup Node 20 and install clean dependencies (`npm ci`).
2. Run strict compiler typechecks (`npm run typecheck`).
3. Run all **124 quality tests**. *Any failure aborts publication.*
4. Compile production assets.
5. Publish to the public npm registry.
6. Create a formal **GitHub Release** with automated notes.

> **Note:** Configure a secret named `NPM_TOKEN` in your GitHub Repository settings with an npm Access Token to allow automated publishing.

---

## 📖 Documentation

* **[SETUP.md](./SETUP.md)** — Detailed installation, configuration guide, and troubleshooting.

---

## 🙌 Acknowledgements

Special thanks to **Ryan Lee** for testing the Paperclip integration, documenting the installation process, and providing vital feedback on adapter registration and model configuration.

---

## 👥 Authors & Maintainers

* Designed, built, and maintained by **Weslley Capelari**.
* Open-source repository: [GitHub: weslleycapelari/adapter-antigravity-local](https://github.com/weslleycapelari/adapter-antigravity-local).

License: **[MIT](LICENSE)** — Feel free to use, modify, and distribute.
