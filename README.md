# Aerocam

**Aerocam** adalah aplikasi webcam dan mikrofon ringan untuk Windows 11 yang menghubungkan kamera iPhone (Safari) dan Android (Chrome) lewat **QR Wireless (Wi-Fi LAN)** atau **USB Wired (kabel)** tanpa watermark dan tanpa batas resolusi (720p, 1080p, 4K @ 24/30/60fps).

## Cara Pakai Cepat
1. Jalankan installer `Aerocam_1.0.6_x64-setup.exe` di folder `release/` (otomatis mendaftarkan `AerocamVcam.dll` dan membuka port `8443` + WebRTC untuk profil jaringan *Private/Domain* di Windows Firewall).
2. Buka **Aerocam**, lalu pilih mode koneksi:
   - **Wireless (QR):** Scan QR Code dengan kamera iPhone/Android, buka di Safari/Chrome, lalu izinkan kamera & mikrofon.
   - **USB Wired:**
     - **Android (Direct USB / ADB Reverse):** Aktifkan *USB Debugging*, colok kabel USB, lalu klik **Launch on Android via USB**. Jika ADB belum terpasang, klik **Install ADB** sekali saja.
     - **iPhone & Android (USB Tethering):** Colok kabel USB, aktifkan *Personal Hotspot* (iPhone) atau *USB Tethering* (Android), lalu klik **Use USB QR**.
3. Pilih **Aerocam Virtual Camera** di Zoom, Google Meet, Discord, atau OBS Studio.

## Shortcut Keyboard
- `Ctrl+1` .. `Ctrl+5`: Ganti preset tampilan UI (`Continuity`, `Compact HUD`, `Bento Grid`, `Hybrid OLED`, `Glass Aurora`)
- `Ctrl+M`: Mute / Unmute mikrofon
- `Ctrl+F`: Mirror horizontal
- `Ctrl+G`: Toggle garis bantu (Rule of Thirds)
- `Ctrl+Q`: Buka / tutup layar Pairing
