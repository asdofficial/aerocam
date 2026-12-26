import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys


ROOT = os.path.dirname(os.path.abspath(__file__))
TAURI_DIR = os.path.join(ROOT, "src-tauri")
RELEASE_DIR = os.path.join(ROOT, "release")


def run_step(cmd, cwd=ROOT, shell=False):
    print(f"\n==> Running: {' '.join(cmd) if isinstance(cmd, list) else cmd}")
    subprocess.run(cmd, cwd=cwd, shell=shell, check=True)


def read_versions():
    with open(os.path.join(ROOT, "VERSION.txt"), "r", encoding="utf-8") as f:
        v_txt = f.read().strip()

    with open(os.path.join(ROOT, "package.json"), "r", encoding="utf-8") as f:
        v_pkg = json.load(f)["version"].strip()

    with open(os.path.join(TAURI_DIR, "tauri.conf.json"), "r", encoding="utf-8") as f:
        v_tauri = json.load(f)["version"].strip()

    with open(os.path.join(TAURI_DIR, "Cargo.toml"), "r", encoding="utf-8") as f:
        m = re.search(r'^version\s*=\s*"([^"]+)"', f.read(), re.MULTILINE)
        if not m:
            raise RuntimeError("Could not parse version from src-tauri/Cargo.toml")
        v_cargo = m.group(1).strip()

    versions = {
        "VERSION.txt": v_txt,
        "package.json": v_pkg,
        "src-tauri/tauri.conf.json": v_tauri,
        "src-tauri/Cargo.toml": v_cargo,
    }
    if len(set(versions.values())) != 1:
        raise RuntimeError(f"Version mismatch detected: {versions}")
    return v_pkg


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def write_sha256_sidecar(file_path):
    digest = sha256_file(file_path)
    filename = os.path.basename(file_path)
    sidecar = f"{file_path}.sha256"
    with open(sidecar, "w", encoding="utf-8", newline="\n") as f:
        f.write(f"{digest}  {filename}\n")
    print(f" [SHA-256] {filename}: {digest}")
    return sidecar


def main():
    parser = argparse.ArgumentParser(description="Build, verify, and package AeroCam release")
    parser.add_argument("--skip-gates", action="store_true", help="Skip test/lint gates")
    parser.add_argument("--skip-build", action="store_true", help="Skip VCam & NSIS rebuild")
    args = parser.parse_args()

    version = read_versions()
    print(f"Version parity verified: v{version}")

    if not args.skip_gates:
        run_step("npx tsc --noEmit", cwd=ROOT, shell=True)
        run_step("npx vitest run", cwd=ROOT, shell=True)
        run_step("npm run build", cwd=ROOT, shell=True)
        run_step(["cargo", "test"], cwd=TAURI_DIR)
        run_step(["cargo", "clippy", "--all-targets", "--", "-D", "warnings"], cwd=TAURI_DIR)

    if not args.skip_build:
        run_step(
            [
                "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                os.path.join(ROOT, "vcam-dll", "build_vcam.ps1"),
            ],
            cwd=ROOT,
        )
        run_step("npx tauri build --bundles nsis", cwd=ROOT, shell=True)

    os.makedirs(RELEASE_DIR, exist_ok=True)

    installer_name = f"Aerocam_{version}_x64-setup.exe"
    installer_src = os.path.join(
        TAURI_DIR, "target", "release", "bundle", "nsis", installer_name
    )
    exe_src = os.path.join(TAURI_DIR, "target", "release", "aerocam.exe")
    dll_src = os.path.join(TAURI_DIR, "resources", "AerocamVcam.dll")

    required_files = [
        (installer_src, os.path.join(RELEASE_DIR, installer_name)),
        (exe_src, os.path.join(RELEASE_DIR, "Aerocam.exe")),
        (dll_src, os.path.join(RELEASE_DIR, "AerocamVcam.dll")),
    ]
    for src, _ in required_files:
        if not os.path.exists(src):
            raise FileNotFoundError(f"Required build output missing: {src}")

    for src, dst in required_files:
        shutil.copy2(src, dst)

    for fname in ("Install_VirtualCam.bat", "Uninstall_VirtualCam.bat", "README.md", "LICENSE"):
        src = os.path.join(ROOT, fname)
        if not os.path.exists(src):
            raise FileNotFoundError(f"Required package file missing: {src}")
        shutil.copy2(src, os.path.join(RELEASE_DIR, fname))

    write_sha256_sidecar(os.path.join(RELEASE_DIR, installer_name))
    write_sha256_sidecar(os.path.join(RELEASE_DIR, "AerocamVcam.dll"))

    print("\nPrepared AeroCam release package:")
    for item in sorted(os.listdir(RELEASE_DIR)):
        p = os.path.join(RELEASE_DIR, item)
        if os.path.isfile(p):
            print(f" - {item} ({os.path.getsize(p)} bytes)")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\nERROR: {exc}", file=sys.stderr)
        sys.exit(1)
