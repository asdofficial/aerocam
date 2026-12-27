# Contributing to AeroCam

Thanks for contributing to AeroCam.

## Prerequisites

- Windows 10 or Windows 11 (x64)
- Node.js 20+ and npm
- Rust toolchain (stable) with Clippy
- PowerShell (for building `vcam-dll`)
- Python 3.10+ (for `package.py`)

## Build and test checks

Run these checks before opening a pull request:

```powershell
npm ci
npx tsc --noEmit
npx vitest run
npm run build
powershell -ExecutionPolicy Bypass -File vcam-dll/build_vcam.ps1
cd src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

To package a release locally:

```powershell
python package.py
```

## Guidelines

- Keep each pull request focused on one fix or change.
- Preserve local security checks (`X-Aerocam-Token` pairing, TLS key permissions, strict `Origin` validation, and SHA-256 verification).
- Do not commit build artifacts, release binaries, or local TLS keys.
