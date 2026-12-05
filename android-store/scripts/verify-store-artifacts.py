#!/usr/bin/env python3
"""Verify the unsigned Forest preflight outputs without accessing signing keys."""

import argparse
import hashlib
import json
import re
import struct
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


EXPECTED = {
    "package": "com.andrefiker.quietknight.forest",
    "version_name": "1.6.24",
    "version_code": "55",
    "min_sdk": "26",
    "target_sdk": "36",
}
ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_aab_manifest(path):
    manifest = ET.parse(path).getroot()
    sdk = manifest.find("uses-sdk")
    require(sdk is not None, "AAB manifest is missing uses-sdk")
    actual = {
        "package": manifest.get("package"),
        "version_name": manifest.get(ANDROID_NS + "versionName"),
        "version_code": manifest.get(ANDROID_NS + "versionCode"),
        "min_sdk": sdk.get(ANDROID_NS + "minSdkVersion"),
        "target_sdk": sdk.get(ANDROID_NS + "targetSdkVersion"),
    }
    require(actual == EXPECTED, f"Unexpected AAB identity/API metadata: {actual}")
    application = manifest.find("application")
    require(application is not None, "AAB manifest is missing application")
    require(application.get(ANDROID_NS + "debuggable", "false") != "true", "AAB is debuggable")
    require(application.get(ANDROID_NS + "testOnly", "false") != "true", "AAB is test-only")
    return actual


def verify_apk_badging(path):
    text = path.read_text(encoding="utf-8")
    package_line = next((line for line in text.splitlines() if line.startswith("package: ")), "")
    values = dict(re.findall(r"(\w+)='([^']*)'", package_line))
    sdk = re.search(r"^sdkVersion:'([^']+)'$", text, re.MULTILINE)
    target = re.search(r"^targetSdkVersion:'([^']+)'$", text, re.MULTILINE)
    actual = {
        "package": values.get("name"),
        "version_name": values.get("versionName"),
        "version_code": values.get("versionCode"),
        "min_sdk": sdk.group(1) if sdk else None,
        "target_sdk": target.group(1) if target else None,
    }
    require(actual == EXPECTED, f"Unexpected APK identity/API metadata: {actual}")
    require("application-debuggable" not in text, "APK is debuggable")
    return actual


def has_apk_signing_block(path):
    # APK v2/v3 signing blocks immediately precede the ZIP central directory.
    with path.open("rb") as stream:
        size = path.stat().st_size
        stream.seek(max(0, size - 65557))
        tail = stream.read()
        marker = tail.rfind(b"PK\x05\x06")
        require(marker >= 0 and marker + 22 <= len(tail), "APK has no valid ZIP end record")
        require(marker + 22 + struct.unpack_from("<H", tail, marker + 20)[0] == len(tail), "APK end record/comment mismatch")
        central_directory_offset = struct.unpack_from("<I", tail, marker + 16)[0]
        require(central_directory_offset != 0xFFFFFFFF, "Unexpected ZIP64 APK")
        if central_directory_offset < 16:
            return False
        stream.seek(central_directory_offset - 16)
        return stream.read(16) == b"APK Sig Block 42"


def inspect_zip(path, web_dir, prefix, required_entries):
    expected_assets = {
        file.relative_to(web_dir).as_posix(): file
        for file in web_dir.rglob("*") if file.is_file()
    }
    require("index.html" in expected_assets, "Frontend build has no index.html")
    with zipfile.ZipFile(path) as archive:
        require(archive.testzip() is None, f"ZIP CRC validation failed: {path.name}")
        names = archive.namelist()
        require(len(names) == len(set(names)), f"Duplicate ZIP entries: {path.name}")
        require(all(name in names for name in required_entries), f"Missing package structure: {path.name}")
        signatures = [name for name in names if re.match(r"^META-INF/[^/]+\.(SF|RSA|DSA|EC)$", name, re.IGNORECASE)]
        require(not signatures, f"Expected unsigned archive, found JAR signing files: {path.name}")
        actual_assets = {name[len(prefix):] for name in names if name.startswith(prefix) and not name.endswith("/")}
        require(actual_assets == set(expected_assets), f"Bundled asset inventory differs from current frontend: {path.name}")
        for relative, file in expected_assets.items():
            require(archive.read(prefix + relative) == file.read_bytes(), f"Bundled asset mismatch: {path.name}:{relative}")
        return {
            "file": path.name,
            "bytes": path.stat().st_size,
            "sha256": sha256(path),
            "zip_integrity": "passed",
            "web_files_match": len(expected_assets),
            "native_libraries": sorted(name for name in names if name.endswith(".so")),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-dir", required=True, type=Path)
    parser.add_argument("--web-dir", required=True, type=Path)
    parser.add_argument("--commit", required=True)
    args = parser.parse_args()
    require(re.fullmatch(r"[0-9a-f]{40}", args.commit) is not None, "Expected a full immutable source commit")
    output = args.release_dir
    require((output / "source-commit.txt").read_text().strip() == args.commit, "Source commit file mismatch")
    require(any(args.commit.encode() in file.read_bytes() for file in args.web_dir.rglob("*.js")), "Frontend does not embed the source commit")
    apk = output / "Quiet-Knight-Forest-1.6.24-UNSIGNED.apk"
    aab = output / "Quiet-Knight-Forest-1.6.24-UNSIGNED.aab"
    aab_identity = verify_aab_manifest(output / "aab-manifest.xml")
    apk_identity = verify_apk_badging(output / "apk-badging.txt")
    require(not has_apk_signing_block(apk), "APK contains an unexpected signing block")
    artifacts = [
        inspect_zip(apk, args.web_dir, "assets/quiet-knight/", ["AndroidManifest.xml", "classes.dex"]),
        inspect_zip(aab, args.web_dir, "base/assets/quiet-knight/", ["BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/dex/classes.dex"]),
    ]
    report = {
        "status": "unsigned preflight passed; NOT upload-ready or installable",
        "source_commit": args.commit,
        "apk_manifest": apk_identity,
        "aab_manifest": aab_identity,
        "artifacts": artifacts,
        "signing_performed": False,
        "store_submission_performed": False,
        "device_tested": False,
        "limits": [
            "No signing identity was accessed or created.",
            "Play Console verification, declarations and approval remain separate gates.",
            "No Android emulator or physical-device execution is claimed.",
            "A native-library inventory is not a device page-size compatibility test.",
        ],
    }
    (output / "verification.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    checksum_lines = [
        f"{sha256(file)}  {file.relative_to(output).as_posix()}"
        for file in sorted(output.rglob("*"))
        if file.is_file() and file.name != "SHA256SUMS"
    ]
    (output / "SHA256SUMS").write_text("\n".join(checksum_lines) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
