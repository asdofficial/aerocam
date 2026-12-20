import os
import shutil

src_dir = r"C:\Users\diori\.gemini\antigravity\scratch\Aerocam"
pkg_dir = r"C:\Users\diori\.gemini\antigravity\scratch\Aerocam_Package\Aerocam"
os.makedirs(pkg_dir, exist_ok=True)

exe_src = os.path.join(src_dir, "src-tauri", "target", "release", "aerocam.exe")
dll_src = os.path.join(src_dir, "src-tauri", "resources", "AerocamVcam.dll")

shutil.copy2(exe_src, os.path.join(pkg_dir, "Aerocam.exe"))
shutil.copy2(dll_src, os.path.join(pkg_dir, "AerocamVcam.dll"))
shutil.copy2(os.path.join(src_dir, "Install_VirtualCam.bat"), os.path.join(pkg_dir, "Install_VirtualCam.bat"))
shutil.copy2(os.path.join(src_dir, "Uninstall_VirtualCam.bat"), os.path.join(pkg_dir, "Uninstall_VirtualCam.bat"))
shutil.copy2(os.path.join(src_dir, "README.md"), os.path.join(pkg_dir, "README.md"))

print("Prepared Aerocam package:")
for item in sorted(os.listdir(pkg_dir)):
    p = os.path.join(pkg_dir, item)
    print(f" - {item} ({os.path.getsize(p)} bytes)")
