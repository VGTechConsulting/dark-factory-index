#!/usr/bin/env python3
"""Download the brand icons named in assets/icons.js into assets/icons/.

Usage: python3 tools/fetch_icons.py            # fetch missing icons
       python3 tools/fetch_icons.py --force    # re-fetch every icon

Sources are pinned npm packages served by jsDelivr:
  lobe -> @lobehub/icons-static-svg (MIT)
  si   -> simple-icons (CC0)
Icons in the `brand` set are not downloaded: they are cut from a project's own logo file and committed by hand.
  brand-langgraph.svg -> github.com/langchain-ai/langgraph/.github/images/logo-light.svg (tile only, March 2026)
This script still checks that they exist and are plain SVGs.
Each file is checked to be a plain SVG (no scripts, event handlers, foreign objects or external references)
before it is written. The site shows icons with <img> or a CSS mask, so they never run as documents either way.
"""
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    'lobe': 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.106.0/icons/{}.svg',
    'si': 'https://cdn.jsdelivr.net/npm/simple-icons@16.39.0/icons/{}.svg',
}
UNSAFE = re.compile(r'<script|<foreignObject|\son\w+\s*=|javascript:|(?:xlink:)?href\s*=\s*["\'](?!#)|@import|url\(\s*["\']?(?!#)', re.I)


def clean(svg: str) -> str:
    svg = re.sub(r'<\?xml[^>]*\?>|<!--.*?-->|<title>.*?</title>', '', svg, flags=re.S)
    svg = re.sub(r'>\s+<', '><', svg.strip())
    if not svg.startswith('<svg') or not svg.endswith('</svg>'):
        raise ValueError('not a plain SVG document')
    if UNSAFE.search(svg):
        raise ValueError('contains active or external content')
    return svg


def main() -> int:
    force = '--force' in sys.argv
    js = (ROOT / 'assets/icons.js').read_text()
    names = sorted(set(re.findall(r"'(lobe|si):([a-z0-9-]+)'", js)))
    themed = set(re.findall(r"'(lobe|si):([a-z0-9-]+)'", re.search(r'themed:\s*\[(.*?)\]', js).group(1)))
    out = ROOT / 'assets/icons'
    out.mkdir(exist_ok=True)
    failed = []
    brand = sorted(set(re.findall(r"'brand:([a-z0-9-]+)'", js)))
    for name in brand:
        f = out / f'brand-{name}.svg'
        try:
            clean(f.read_text())
        except Exception as e:
            failed.append(f'brand:{name} ({e})')
    for src, name in names:
        dest = out / f'{src}-{name}.svg'
        if dest.exists() and not force:
            continue
        try:
            req = urllib.request.Request(SOURCES[src].format(name), headers={'User-Agent': 'icon-fetch'})
            with urllib.request.urlopen(req, timeout=20) as r:
                svg = clean(r.read(200_000).decode('utf-8'))
            if (src, name) in themed:
                # a colour logo that also uses the text colour: an <img> cannot inherit it, so write one copy per theme
                dest.write_text(svg.replace('currentColor', '#191919') + '\n')
                (out / f'{src}-{name}.dark.svg').write_text(svg.replace('currentColor', '#efefef') + '\n')
            else:
                if name.endswith('-color') and 'currentColor' in svg:
                    print(f'WARN {src}:{name} uses currentColor: add it to `themed` in assets/icons.js')
                dest.write_text(svg + '\n')
            print('ok  ', dest.name, len(svg), 'bytes')
        except Exception as e:  # report and carry on, so one missing icon does not block the rest
            failed.append(f'{src}:{name} ({e})')
    wanted = {f'{s}-{n}.svg' for s, n in names} | {f'{s}-{n}.dark.svg' for s, n in themed} | {f'brand-{n}.svg' for n in brand}
    for stale in out.glob('*.svg'):
        if stale.name not in wanted:
            print('unused', stale.name)
    print(f'{len(names)} icons referenced, {len(failed)} failed')
    for f in failed:
        print('FAIL', f)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
