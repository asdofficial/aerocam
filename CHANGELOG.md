# Changelog — AeroCam

Semua perubahan penting dicatat di file ini.

## [1.1.3] - 2026-12-27

### Perbaikan
- Memperbaiki `get_data_dir()` agar instalasi di `Program Files` selalu menyimpan konfigurasi & sertifikat TLS di `%LOCALAPPDATA%\AeroCam` (serta menguji izin tulis nyata untuk mode portable), sehingga AeroCam bisa langsung dibuka tanpa perlu *Run as Administrator*.

## [1.1.2] - 2026-12-27

### Perbaikan
- Menambahkan aturan Windows Firewall inbound UDP untuk `msedgewebview2.exe` (`Aerocam WebView2 WebRTC`) di `--configure-firewall` dan installer NSIS agar paket media/ICE WebRTC dari iPhone & Android tidak diblokir Windows Defender Firewall.
- Menampilkan progres koneksi real-time (*Menyambung video...* / peringatan jika ICE terblokir firewall) di desktop & mobile, serta menambahkan integration test E2E signaling Rust.

## [1.1.1] - 2026-12-27

### Perbaikan
- Menambahkan `http://tauri.localhost` (Origin default Tauri v2 WebView2 di Windows) ke `ALLOWED_ORIGINS` pada server IPC lokal (`src-tauri/src/server.rs`) agar koneksi kamera HP tidak tertahan di status *"Menyambung..."* pada build produksi Windows.

## [1.1.0] - 2026-12-27

### Keamanan (P0 & P1)
- **ADB Platform-Tools**: Pin versi resmi `r37.0.1` dengan verifikasi SHA-256 *fail-closed* sebelum ekstraksi, staging privat di `%LOCALAPPDATA%\AeroCam\tools\`, dan validasi anti *Zip Slip*.
- **Auto-Updater Independen**: Backend mengambil metadata rilis dan sidecar `.sha256` langsung dari `asdofficial/aerocam`, menolak downgrade/prerelease, memverifikasi ulang SHA-256 sebelum eksekusi, serta menampilkan status Authenticode `NotSigned` dengan konfirmasi eksplisit.
- **Hardening Signaling & IPC**: Token pairing dipindah dari `?token=` ke `#token=` (langsung dibersihkan di browser HP) + header `X-Aerocam-Token`; WebSocket `/ipc/frames` memakai autentikasi frame pertama; semua `/ipc/*` menolak `Origin` kosong/asing; antrean ICE dibatasi ukuran & rate-limit per sesi; error bind port HTTPS `8443` dilaporkan ke UI.
- **Firewall 1x UAC**: 4 aturan `netsh` digabung ke helper internal `--configure-firewall` dengan 1 prompt UAC (profil `private,domain`).
- **TLS Key ACL**: Kunci privat `aerocam_key.pem` dibuat langsung dengan protected DACL berbasis SID pemilik proses via `CreateFileW`.
- **CSP Produksi**: Menghapus `'unsafe-inline'` dari `style-src` pada konfigurasi CSP produksi Tauri.

### UI/UX & Fitur (P1)
- Redesign total mengikuti **ASD Taste Profile**: 1 aksen resmi Amber (`#F59E0B` Dark / `#D97706` Light), custom titlebar tipis 38px, Auto Tema Sistem + toggle Dark/Light, dan 100% Bahasa Indonesia sehari-hari (desktop & mobile).
- Penyederhanaan 5 layout lama menjadi 2 mode solid: **Mode Lengkap** & **Mode Ringkas** (panel kanan *collapsible* dengan canvas persisten).
- Menghubungkan seluruh kontrol & telemetri ke UI: Flash HP, Redupkan Layar HP, pemilih Output Audio PC (`setSinkId`), Kontras, Saturasi, Preset Warna (`Natural`/`Cerah`/`Studio`/`Mono`), Selalu di Atas (`always_on_top`), banner error (`lastError`), serta RTT & Bitrate jujur (`—` saat belum terukur).
- Menambahkan panduan singkat sertifikat lokal (`/ca.crt`) untuk pengguna awam.

### Performa, Virtual Cam & Build Hygiene (P2)
- Menghentikan loop `requestAnimationFrame` 60Hz saat standby/terputus dan memindahkan backpressure check sebelum `getImageData`.
- Zero-copy `Bytes::slice` untuk payload frame WebSocket di `server.rs`.
- Deteksi frame *stale* (`last_timestamp_ms` > 2 detik / tidak valid) di `AerocamVcam.cpp` agar kamera virtual kembali ke standby jika host crash.
- Flag hardening DLL (`--dynamicbase`, `--high-entropy-va`, `--nxcompat`, `-fstack-protector-strong`, `-s`) di `vcam-dll/build_vcam.ps1`.
- Identitas resmi **ASD Open Source Project**, *single source of truth* versi `1.1.0`, `package.py` dengan test gate + generator `.sha256`, serta `LICENSE`, `SECURITY.md`, dan GitHub Actions CI.

## [1.0.6] - 2026-12-26
- Hardening awal token pairing, seqlock DirectShow VCam, unit test dasar, dan perbaikan responsivitas.
