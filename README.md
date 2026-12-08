<div align="center">

<img src="src-tauri/icons/128x128.png" alt="npmrc Studio icon" width="84" height="84" />

# npmrc Studio

**A cross-platform, zero-install portable desktop GUI to inspect, edit, validate, and safeguard `.npmrc` configurations.**

[![CI](https://img.shields.io/github/actions/workflow/status/Oneiros90/npmrc-studio/ci.yml?style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/Oneiros90/npmrc-studio/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Oneiros90/npmrc-studio?style=for-the-badge&logo=github&label=Release&color=10b981)](https://github.com/Oneiros90/npmrc-studio/releases)
[![Downloads](https://img.shields.io/github/downloads/Oneiros90/npmrc-studio/total?style=for-the-badge&logo=icloud&logoColor=white&label=Downloads&color=0ea5e9)](https://github.com/Oneiros90/npmrc-studio/releases)
[![License](https://img.shields.io/github/license/Oneiros90/npmrc-studio?style=for-the-badge&color=f59e0b)](LICENSE)

[![Stars](https://img.shields.io/github/stars/Oneiros90/npmrc-studio?style=flat-square&logo=github&color=fbbf24)](https://github.com/Oneiros90/npmrc-studio/stargazers)
[![Forks](https://img.shields.io/github/forks/Oneiros90/npmrc-studio?style=flat-square&logo=github&color=38bdf8)](https://github.com/Oneiros90/npmrc-studio/network/members)
[![Issues](https://img.shields.io/github/issues/Oneiros90/npmrc-studio?style=flat-square&logo=github&color=fb7185)](https://github.com/Oneiros90/npmrc-studio/issues)
[![Last Commit](https://img.shields.io/github/last-commit/Oneiros90/npmrc-studio?style=flat-square&logo=git&color=a78bfa)](https://github.com/Oneiros90/npmrc-studio/commits/main)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-1f2937?style=flat-square)](https://github.com/Oneiros90/npmrc-studio/releases)

![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![Tauri v2](https://img.shields.io/badge/Tauri_v2-24C8D8?style=flat-square&logo=tauri&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8)

[Features](#key-features) • [Security](#security--privacy) • [Download](#download--run) • [Development](#development--building) • [License](#license)

<br />

<img src="screenshots/preview.png" alt="npmrc Studio screenshot showing registry grouping, inline inheritance overrides, Base64 PAT rotation, and nvm switcher" width="960" />

</div>

---

## Why npmrc Studio?

Managing `.npmrc` files across user-level configs, monorepos, private registries (Azure Artifacts, GitHub Packages, Artifactory, Verdaccio), and multiple projects quickly gets error-prone:

- **Hidden precedence rules** make it hard to see which `.npmrc` overrides which setting.
- **Auth blocks** split across `:username`, `:_password`, `:email`, and `:_authToken` break silently on trailing-slash or `//https://` typos.
- **Expiring Base64 PATs** have to be re-encoded and updated manually across multiple feeds and files.
- **Unencrypted backups or accidental commits** can expose credentials in Git repositories.

**npmrc Studio** brings everything into one fast, portable desktop app with zero background services and zero telemetry.

---

## Key Features

| Area | Capabilities |
| :--- | :--- |
| **Zero-Install Portable** | Double-click to run directly on **Windows** (`.exe`), **macOS** (`.app`), and **Linux** (`.AppImage` / binary) — no installer required. |
| **Smart Discovery** | Defaults to your User Home on first launch, scans enabled workspaces up to a configurable depth, walks all parent directories up to root, skips noisy OS/package-manager folders (`AppData`, `Library`, `node_modules`, `.git`, `.pnpm-store`, etc.), and silently refreshes on window focus. |
| **Registry Grouping & Overrides** | Groups registry-scoped rules (`//host/.../:username`, `:_password`, `:email`, `:_authToken`) under parent registry cards, shows struck-through overridden rules inline with 1-click jump to the overridden file, supports drag-and-drop (`⋮⋮`) reordering, and toggles rules ON/OFF (`; key=value`). |
| **Live Diagnostics & Auth Test** | Detects malformed protocols (`//https://...`), trailing-slash mismatches, unscoped credentials, deprecated keys, and hardcoded secrets missing from `.gitignore` with 1-click quick-fixes; displays live `${ENV_VAR}` status and tests registry auth via `npm whoami` / `pnpm whoami`. |
| **Base64 PAT & Multi-Update** | Inline Base64 encoding/decoding for `_password` / `_auth` fields, plus optional one-click propagation across all identical secret occurrences across files and feeds. |
| **Syntax-Highlighted Raw Editor** | Synchronized line numbers, highlighting for comments, registries, scopes, secrets, booleans, and `${ENV_VAR}`, with a **Word Wrap** toggle. |
| **Encrypted History Vault** | Automatically saves an **AES-256-GCM** encrypted snapshot before every write, keyed via the **OS Keychain** (with optional **Argon2id passphrase** lock), complete with secret-masked **Diff Viewer** and 1-click **Restore**. |
| **`npm` & `nvm` Switcher** | Compact sidebar footer showing the active `npm` version and a quick Node.js version switcher when `nvm` is installed. |
| **Themes & Localization** | **Carbon Dark Glass** & **Frosted Pearl Light** themes, system locale detection, and **10 languages**: English, Italiano, Español, Français, Deutsch, Português, 日本語, 中文, 한국어, Русский. |

---

## Security & Privacy

> [!IMPORTANT]
> All parsing, diagnostics, Base64 encoding/decoding, and AES-256-GCM encryption run **100% locally** on your machine. There is **zero telemetry** and **no external network access** unless you explicitly click `Test` to run `npm whoami` / `pnpm whoami` against a registry.

- **Key Management**: Master encryption key lives in your **OS Keychain** (Windows Credential Manager, macOS Keychain, Linux Secret Service) with optional **Argon2id passphrase** protection.
- **Metadata Separation**: Vault `index.json` stores only file paths, SHA-256 hashes, timestamps, and notes — never file contents or plaintext secrets.
- **Authenticated Encryption**: Snapshot blobs (`blobs/*.enc`) use unique 96-bit random nonces and AAD bound to `(file_path_hash, snapshot_id)`.

---

## Download & Run

Grab the latest portable executable for your platform from the **[GitHub Releases](https://github.com/Oneiros90/npmrc-studio/releases)** page:

- **Windows**: `npmrc-studio.exe`
- **macOS**: `npmrc Studio.app` / `.dmg`
- **Linux**: `.AppImage` / portable binary

No installation, runtime, or admin privileges required.

---

## Development & Building

### Prerequisites

- **Rust** (`stable` toolchain via `rustup`)
- **Node.js** 20+ and `npm`
- Native WebView dependencies:
  - **Windows**: WebView2 Runtime (pre-installed on Windows 10/11)
  - **macOS**: Xcode Command Line Tools
  - **Linux**: `libwebkit2gtk-4.1-dev` (and Tauri Linux prerequisites)

### Commands

```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri:dev

# Run Rust unit tests (parser, scanner, inheritance, diagnostics, nvm, vault)
cd src-tauri && cargo test

# Type-check and build frontend bundle
npm run build

# Build portable standalone executable (no installer)
npm run tauri:build:portable
```

---

## Star History

<div align="center">

<a href="https://www.star-history.com/#Oneiros90/npmrc-studio&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Oneiros90/npmrc-studio&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Oneiros90/npmrc-studio&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Oneiros90/npmrc-studio&type=Date" width="760" />
 </picture>
</a>

</div>

---

## License

Released under the [MIT License](LICENSE).
