#!/usr/bin/env python3
"""Prepare reviewable corresponding source without reading signing material.

Run from a clean CI checkout after npm ci and the frontend build. The archive
is a release candidate, not a claim that public distribution is approved.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

FRONTEND = Path(__file__).resolve().parents[1]
REPO = FRONTEND.parents[1]
ENGINE_COMMIT = '93c994592dcf3b4b21052ab925e9b534df9c0918'
ENGINE_SHA = 'ef9b6e9bd66de9869dc4715979ada23c6ab4fa96648025823a0a865f300667b2'
ENGINE_URL = f'https://codeload.github.com/nmrugg/stockfish.js/tar.gz/{ENGINE_COMMIT}'
VERSION = os.environ.get('QK_APP_VERSION', '1.6.24')


def sha256(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def allowed(path):
    parts = Path(path).parts
    if any(p in {'.git', 'node_modules', 'dist', 'build', 'output', 'test-results',
                 'playwright-report', 'animal-kingdom'} for p in parts):
        return False
    name = parts[-1].lower()
    if name.startswith('.env') or name.endswith(('.jks', '.keystore', '.p12', '.pfx', '.key', '.pem', '.apk', '.aab')):
        return False
    if name in {'generate-animal-assets.mjs', 'animal-assets.test.mjs'}:
        return False
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    out = Path(args.output).resolve()
    out.mkdir(parents=True, exist_ok=True)
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=REPO, text=True).strip()
    if os.environ.get('GITHUB_SHA') and os.environ['GITHUB_SHA'] != commit:
        raise SystemExit('Source checkout does not match the CI commit.')
    subprocess.run(['git', 'diff', '--exit-code', 'HEAD', '--',
                    'quiet-knight-server', 'android-store',
                    '.github/workflows/quiet-knight-store-preflight.yml'],
                   cwd=REPO, check=True, stdout=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix='qk-corresponding-source-') as temp:
        stage = Path(temp) / f'Quiet-Knight-Forest-{VERSION}-source'
        stage.mkdir()
        tracked = subprocess.check_output(['git', 'ls-files', '-z', '--',
            'quiet-knight-server', 'android-store',
            '.github/workflows/quiet-knight-store-preflight.yml'], cwd=REPO).decode().split('\0')
        for relative in tracked:
            if not relative or not allowed(relative):
                continue
            src = REPO / relative
            if not src.is_file() or src.is_symlink():
                continue
            target = stage / 'application' / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)

        # GPL runtime package sources, and the exact licensed JS dependencies.
        lock = json.loads((FRONTEND / 'package-lock.json').read_text())
        dependencies = []
        for path, data in sorted(lock['packages'].items()):
            if not path or data.get('dev'):
                continue
            source = FRONTEND / path
            if not source.is_dir():
                if data.get('optional'):
                    continue
                raise SystemExit(f'Missing runtime source package: {path}')
            name = path.split('node_modules/')[-1]
            dest = stage / 'runtime-packages' / path
            for item in sorted(source.rglob('*')):
                rel = item.relative_to(source)
                if item.is_symlink() or not item.is_file() or 'node_modules' in rel.parts:
                    continue
                # Stockfish's exact C++ source is supplied separately; include
                # only the engine variant actually shipped, not all variants.
                if name == 'stockfish' and rel.parts[0] == 'bin' and rel.name not in {
                    'stockfish-18-lite-single.js', 'stockfish-18-lite-single.wasm'}:
                    continue
                target = dest / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(item, target)
            dependencies.append({'name': name, 'version': data['version'],
                'license': data.get('license'), 'integrity': data.get('integrity')})
        if not (stage / 'runtime-packages/node_modules/chessops/src').is_dir():
            raise SystemExit('Corresponding TypeScript source for chessops is missing.')

        engine = stage / 'stockfish-corresponding-source'
        engine.mkdir()
        archive = engine / f'stockfish.js-{ENGINE_COMMIT}.tar.gz'
        request = urllib.request.Request(ENGINE_URL, headers={'User-Agent': 'QuietKnight-Source-Packager/1'})
        with urllib.request.urlopen(request, timeout=90) as response, archive.open('wb') as target:
            shutil.copyfileobj(response, target)
        if sha256(archive) != ENGINE_SHA:
            raise SystemExit('Pinned Stockfish source archive hash mismatch.')
        subprocess.run(['node', 'scripts/recover-engine-net.cjs', str(engine)], cwd=FRONTEND, check=True)
        shutil.copyfile(FRONTEND / 'node_modules/stockfish/Copying.txt', engine / 'GPL-3.0.txt')
        provenance = {
            'applicationCommit': commit,
            'version': VERSION,
            'sourceRepository': 'https://github.com/andrefiker/appfarm',
            'engineSource': {'url': ENGINE_URL, 'commit': ENGINE_COMMIT, 'sha256': ENGINE_SHA},
            'network': {'file': 'nn-9067e33176e8.nnue',
                'sha256': sha256(engine / 'nn-9067e33176e8.nnue')},
            'runtimePackages': dependencies,
            'notIncluded': ['private signing material', 'credentials', 'user data',
                'unused legacy Animal Kingdom artwork'],
            'status': 'Prepared source candidate; public publication and licensing approval remain separate.',
        }
        (stage / 'PROVENANCE.json').write_text(json.dumps(provenance, indent=2) + '\n')
        (stage / 'README.txt').write_text(
            f'Quiet Knight Forest {VERSION}: source review candidate\n'
            f'Application commit: {commit}\n\n'
            'The application directory contains the tracked application and build sources.\n'
            'runtime-packages contains the exact installed runtime package contents, including\n'
            'chessops TypeScript. stockfish-corresponding-source contains the pinned upstream\n'
            'C++/Emscripten archive, GPL text and verified Lite NNUE network. Extract the engine\n'
            'archive and place nn-9067e33176e8.nnue in its src directory. The upstream\n'
            'release uses Emscripten 3.1.7; with that SDK active, its Lite single-thread\n'
            'build command is: node build.js --single-threaded --lite -f. Consult the\n'
            'included upstream build script and package documentation for prerequisites.\n'
            'The browser package contains the exact unmodified JS/WASM distribution used by\n'
            'the application. An independent bit-identical engine rebuild is NOT claimed.\n\n'
            'Application rebuild: Node 22; cd application/quiet-knight-server/frontend; npm ci;\n'
            f'GITHUB_SHA={commit} QK_APP_VERSION={VERSION} npm run build -- --base=./;\n'
            f'GITHUB_SHA={commit} QK_APP_VERSION={VERSION} node scripts/prepare-store-assets.mjs.\n'
            'Use the included store-preflight workflow for the Android SDK/Gradle build.\n'
            'It deliberately creates unsigned APK/AAB artifacts. No private signing key is included.\n\n'
            'Legacy art with unverified redistribution provenance is omitted. Its asset-only\n'
            'tests/generator are excluded; current runtime piece rendering does not use it.\n'
            'This archive is prepared for review. The owner must approve the application\n'
            'distribution license and a durable public source download before store publication.\n'
        )
        manifest = [{ 'path': str(p.relative_to(stage)), 'bytes': p.stat().st_size, 'sha256': sha256(p)}
                    for p in sorted(stage.rglob('*')) if p.is_file()]
        (stage / 'FILES.json').write_text(json.dumps(manifest, indent=2) + '\n')
        target = out / f'Quiet-Knight-Forest-{VERSION}-corresponding-source.tar.gz'
        with tarfile.open(target, 'w:gz') as tar:
            tar.add(stage, arcname=stage.name)
        receipt = {'file': target.name, 'bytes': target.stat().st_size,
                   'sha256': sha256(target), 'sourceCommit': commit,
                   'sourceFiles': len(manifest), 'status': 'review candidate'}
        (out / 'corresponding-source-evidence.json').write_text(json.dumps(receipt, indent=2) + '\n')
        print(json.dumps(receipt))


if __name__ == '__main__':
    main()
