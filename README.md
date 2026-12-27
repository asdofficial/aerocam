# AeroCam

Lightweight Windows application from the ASD Open Source Project that turns an Android or iPhone camera and microphone into a PC webcam over local Wi-Fi or USB, with no mobile app required.

## Download and install

1. Run the installer `Aerocam_1.1.3_x64-setup.exe` and verify its checksum against the accompanying `Aerocam_1.1.3_x64-setup.exe.sha256` file. This open-source installer is currently unsigned (`NotSigned` Authenticode), so check the SHA-256 hash before running it.
2. For portable use inside `release/`, run `Install_VirtualCam.bat` as Administrator and launch `Aerocam.exe`.
3. Select `Aerocam Virtual Camera` in Zoom, Discord, OBS, Google Meet, or Microsoft Teams.

## Features

- Works without a phone app: scan the QR code in Safari or Chrome on local Wi-Fi, or connect over USB using Android ADB or iPhone USB hotspot.
- Compact desktop interface with a slim custom titlebar, automatic system Dark/Light theme, and Full and Compact window modes.
- Camera controls: 720p, 1080p, and 4K resolutions at 24, 30, or 60 FPS (4K capped at 30 FPS), mirror, 90-degree rotation, exposure, contrast, saturation, digital zoom, color presets (`Natural`, `Cerah`, `Studio`, `Mono`), phone flash, phone screen dimmer, and PC audio output selection.
- Local security: 256-bit per-session random pairing token (`#token=` and `X-Aerocam-Token` header), owner-only SID-restricted local TLS key, strict `Origin` IPC validation, and fail-closed SHA-256 verification for the auto-updater and Android Platform-Tools.

## Build and verify from source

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

To package a release and its `.sha256` sidecar files:

```powershell
python package.py
```

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [CHANGELOG.md](CHANGELOG.md)
- [LICENSE](LICENSE) (MIT License, Copyright 2026 ASD Open Source Project)
