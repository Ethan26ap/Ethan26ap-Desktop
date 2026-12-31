"""Builds the single Windows setup file. Needs Node, Go, NSIS and Pillow."""
import os, pathlib, subprocess, zipfile
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
os.chdir(root)
version = os.environ.get("BUILD_NUMBER", "0")
repo = os.environ.get("GITHUB_REPOSITORY", "")

def run(*cmd, **kw):
    subprocess.run(cmd, check=True, **kw)

run("npm", "run", "build")
out = root / "release"
out.mkdir(exist_ok=True)

# The service worker is not used on the desktop, and only images the app names are needed.
dist = root / "dist"
code = "".join(p.read_text(errors="ignore") for p in dist.rglob("*") if p.suffix in (".js", ".css", ".html"))
with zipfile.ZipFile(out / "web.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for p in sorted(dist.rglob("*")):
        rel = p.relative_to(dist).as_posix()
        if not p.is_file() or rel == "sw.js" or rel.startswith("workbox-"):
            continue
        if rel.startswith("src/assets/") and p.name not in code:
            continue
        z.write(p, rel)

(root / "desktop/launcher/web.zip").write_bytes((out / "web.zip").read_bytes())
Image.open(root / "public/pwa-512x512.png").save(out / "icon.ico", sizes=[(16, 16), (32, 32), (48, 48), (256, 256)])
run("go", "build", "-trimpath", "-ldflags", f"-s -w -H windowsgui -X main.version={version} -X main.repo={repo}",
    "-o", str(out / "LedgerSheet.exe"), ".", cwd="desktop/launcher",
    env={**os.environ, "GOOS": "windows", "GOARCH": "amd64", "CGO_ENABLED": "0"})
run("makensis", "-V2", "desktop/installer.nsi")
