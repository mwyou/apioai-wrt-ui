"""Build the three architecture-independent appearance downloads and their pinned catalog."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile

root = Path(__file__).resolve().parents[1]
cli = argparse.ArgumentParser()
cli.add_argument("output", type=Path)
cli.add_argument("--update-catalog", action="store_true")
args = cli.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
styles = root / "styles"
licenses = root / "LICENSES"
catalog = {"version": re.search(r"^PKG_VERSION:=(.+)$", (root / "Makefile").read_text(), re.M)[1], "packs": {}}
for style in ("dream", "liquid-glass", "glassmorphism"):
    files = sorted((styles / style).glob("*"))
    if style in ("liquid-glass", "glassmorphism"):
        files.append(styles / "optical-glass.webp")
    if any(source.suffix == ".js" for source in files):
        files.append(licenses / "GPL-2.0-only.txt")
    files.extend((root / "LICENSE", licenses / "LicenseRef-APIOAI-NC-1.0.txt"))
    filename = f"apioai-{style}.tar"
    target = args.output / filename
    with tarfile.open(target, "w", format=tarfile.USTAR_FORMAT) as pack:
        for source in files:
            data = source.read_bytes() if source.suffix == ".webp" else source.read_text(encoding="utf-8").encode()
            info = tarfile.TarInfo(source.name)
            info.size, info.mode = len(data), 0o644
            pack.addfile(info, io.BytesIO(data))
    catalog["packs"][style] = {"sha256": hashlib.sha256(target.read_bytes()).hexdigest(), "bytes": target.stat().st_size}
manifest = root / "root/usr/share/apioai-wrt-ui/styles.json"
if args.update_catalog:
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8", newline="\n")
elif catalog != json.loads(manifest.read_text(encoding="utf-8")):
    raise SystemExit("Style downloads differ from the catalog embedded in the base package")
