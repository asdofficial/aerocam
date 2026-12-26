# Kebijakan Keamanan — AeroCam

Proyek ini dikelola oleh **ASD Open Source Project** (`https://github.com/asdofficial/aerocam`).

## Versi yang Didukung

| Versi | Status |
| --- | --- |
| `1.1.x` | Didukung (rilis aktif) |
| `< 1.1.0` | Tidak didukung |

## Melaporkan Kerentanan

Jika menemukan celah keamanan (autentikasi pairing, WebSocket/IPC, updater, TLS lokal, atau DirectShow Virtual Cam):

1. **Jangan** membuat issue publik yang mengekspos detail eksploitasi.
2. Laporkan melalui **GitHub Security Advisories** di repositori `asdofficial/aerocam` (tab *Security* → *Report a vulnerability*).
3. Sertakan versi AeroCam, langkah reproduksi, dan dampak yang diamati.

## Catatan Arsitektur Keamanan

- **Pairing lokal**: Token acak 256-bit dibuat setiap sesi via `getrandom` dan dikirim lewat URL fragment (`#token=`) + header `X-Aerocam-Token` (constant-time compare).
- **IPC lokal**: Endpoint `/ipc/*` dan WebSocket `/ipc/frames` mewajibkan `Origin` Tauri/dev yang diizinkan serta autentikasi frame pertama WebSocket.
- **Auto-updater**: Backend memverifikasi rilis langsung ke `github.com/asdofficial/aerocam`, memvalidasi sidecar `.sha256` secara *fail-closed*, dan menampilkan status tanda tangan Authenticode (`NotSigned` meminta konfirmasi eksplisit pengguna).
- **Android Platform-Tools (ADB)**: Diunduh ke folder privat `%LOCALAPPDATA%\AeroCam\tools\` dengan pin versi resmi & verifikasi SHA-256 sebelum ekstraksi (plus proteksi *Zip Slip*).
- **Kunci TLS lokal**: Dibuat langsung dengan DACL owner-only berbasis SID pengguna proses.
