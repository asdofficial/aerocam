import os
import shutil

src_dir = os.path.dirname(os.path.abspath(__file__))
pkg_dir = os.path.join(src_dir, "release")
os.makedirs(pkg_dir, exist_ok=True)

exe_src = os.path.join(src_dir, "src-tauri", "target", "release", "aerocam.exe")
dll_src = os.path.join(src_dir, "src-tauri", "resources", "AerocamVcam.dll")

if os.path.exists(exe_src):
    shutil.copy2(exe_src, os.path.join(pkg_dir, "Aerocam.exe"))
if os.path.exists(dll_src):
    shutil.copy2(dll_src, os.path.join(pkg_dir, "AerocamVcam.dll"))

for fname in ("Install_VirtualCam.bat", "Uninstall_VirtualCam.bat", "README.md"):
    p = os.path.join(src_dir, fname)
    if os.path.exists(p):
        shutil.copy2(p, os.path.join(pkg_dir, fname))

print("Prepared Aerocam package:")
for item in sorted(os.listdir(pkg_dir)):
    p = os.path.join(pkg_dir, item)
    print(f" - {item} ({os.path.getsize(p)} bytes)")
