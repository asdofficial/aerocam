# AeroCam

**AeroCam** adalah aplikasi Windows ringan dari **ASD Open Source Project** untuk menjadikan kamera dan mikrofon HP (Android / iPhone) sebagai webcam PC lewat Wi-Fi lokal atau kabel USB — tanpa install aplikasi di HP.

## Unduh & Instalasi

1. Jalankan installer resmi `Aerocam_1.1.3_x64-setup.exe` (verifikasi checksum dengan file `Aerocam_1.1.3_x64-setup.exe.sha256` yang menyertainya).
   - *Catatan:* Installer open-source ini belum bertanda tangan digital Authenticode (`NotSigned`). Verifikasi SHA-256 sebelum menjalankan.
2. Atau pakai mode portable di folder `release/`: jalankan `Install_VirtualCam.bat` (Run as Administrator) lalu buka `Aerocam.exe`.
3. Pilih **`Aerocam Virtual Camera`** di Zoom, Discord, OBS, Google Meet, atau Microsoft Teams.

## Fitur Utama

- **Tanpa Aplikasi HP**: Scan QR di browser Safari/Chrome HP (Wi-Fi lokal) atau sambungkan via kabel USB (Android ADB / iPhone Hotspot USB).
- **Desain Compact Pro (ASD)**: Custom titlebar tipis, tema otomatis mengikuti sistem (Dark/Light), dan 2 mode tampilan (**Mode Lengkap** & **Mode Ringkas**).
- **Kontrol Kamera Lengkap**: 720p / 1080p / 4K, 24 / 30 / 60 FPS (4K maks 30 FPS), Mirror, Rotasi 90°, Pencahayaan, Kontras, Saturasi, Zoom Digital, Preset Warna (`Natural`/`Cerah`/`Studio`/`Mono`), Flash HP, Redupkan Layar HP, dan pemilih Output Audio PC.
- **Keamanan Lokal**: Token pairing acak 256-bit per sesi (`#token=` + header `X-Aerocam-Token`), kunci TLS lokal owner-only berbasis SID, validasi `Origin` ketat pada IPC, serta verifikasi SHA-256 *fail-closed* untuk auto-updater dan Android Platform-Tools.

## Build & Verifikasi dari Source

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

Untuk memaketkan rilis + sidecar `.sha256`:

```powershell
python package.py
```

## Lisensi & Keamanan

- Lisensi: [MIT License](LICENSE) — © 2026 **ASD Open Source Project**.
- Pelaporan keamanan: lihat [SECURITY.md](SECURITY.md).
- Riwayat perubahan: lihat [CHANGELOG.md](CHANGELOG.md).
