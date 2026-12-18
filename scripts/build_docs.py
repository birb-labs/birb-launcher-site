#!/usr/bin/env python3
"""Builds public/docs/<lang>/*.html from docs-src/<lang>/NN-slug.html fragments and docs-src/diagrams/*.json specs."""
import html
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diagrams  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs-src"
OUT = ROOT / "public" / "docs"

LANGS = {
    "pt-BR": {
        "html": "pt-BR",
        "name": "Português",
        "docs": "Documentação",
        "home": "Início",
        "prev": "Anterior",
        "next": "Próxima",
        "intro": "Como construir um launcher de Minecraft em Rust: arquitetura recomendada para cada parte e como elas se encaixam.",
        "disclaimer": "Birb Launcher é um projeto independente. Não é um produto oficial do Minecraft e não é aprovado nem associado à Mojang ou à Microsoft.",
    }
}

HEADER = """<header class="top"><div class="bar"><a class="brand" href="/"><img src="/logo.svg" alt="" width="46" height="46"><span>Birb Launcher</span></a><div class="tools"><a class="dl-top" href="/docs/{lang}/">{docs}</a><button id="theme" class="sq" type="button" aria-label="Theme"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button></div></div></header>"""

PAGE = """<!doctype html>
<html lang="{html_lang}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | {docs} Birb Launcher</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#0b0410">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/fonts.css">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/docs.css">
</head>
<body>
{header}
<div class="docs">
<aside class="docs-nav"><strong>{docs}</strong><nav>{nav}</nav></aside>
<article class="doc">
{body}
<nav class="pager">{pager}</nav>
<p class="disclaimer">{disclaimer}</p>
</article>
</div>
<script src="/docs.js"></script>
</body>
</html>
"""


def load_diagram(name):
    path = SRC / "diagrams" / f"{name}.json"
    return diagrams.render(json.loads(path.read_text(encoding="utf-8")))


def load_svg(name):
    raw = (SRC / "svg" / f"{name}.svg").read_text(encoding="utf-8")
    m = re.match(r"<!--caption: (.*?)-->\s*", raw)
    caption = m.group(1) if m else ""
    raw = raw[m.end():] if m else raw
    return f'<figure class="diagram illustration">{raw}<figcaption>{html.escape(caption)}</figcaption></figure>'


def expand(body):
    body = re.sub(r"\{\{diagram:([\w-]+)\}\}", lambda m: load_diagram(m.group(1)), body)
    return re.sub(r"\{\{svg:([\w-]+)\}\}", lambda m: load_svg(m.group(1)), body)


def build_lang(lang, cfg):
    pages = []
    for path in sorted((SRC / lang).glob("*.html")):
        raw = path.read_text(encoding="utf-8")
        m = re.match(r"<!--title: (.*?) \| (.*?)-->\s*", raw)
        if not m:
            raise SystemExit(f"{path}: missing title comment")
        slug = re.sub(r"^\d+-", "", path.stem)
        pages.append({"slug": slug, "title": m.group(1), "desc": m.group(2), "body": raw[m.end():]})
    out_dir = OUT / lang
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True)

    def nav(current):
        links = [f'<a href="/docs/{lang}/{p["slug"]}.html"{" aria-current=\"page\"" if p["slug"] == current else ""}>{html.escape(p["title"])}</a>' for p in pages]
        return "".join(links)

    for i, page in enumerate(pages):
        pager = ""
        if i > 0:
            prev = pages[i - 1]
            pager += f'<a class="prev" href="/docs/{lang}/{prev["slug"]}.html"><small>{cfg["prev"]}</small>{html.escape(prev["title"])}</a>'
        if i < len(pages) - 1:
            nxt = pages[i + 1]
            pager += f'<a class="next" href="/docs/{lang}/{nxt["slug"]}.html"><small>{cfg["next"]}</small>{html.escape(nxt["title"])}</a>'
        body = f'<h1>{html.escape(page["title"])}</h1>\n' + expand(page["body"])
        (out_dir / f'{page["slug"]}.html').write_text(
            PAGE.format(
                html_lang=cfg["html"], title=html.escape(page["title"]), desc=html.escape(page["desc"]), docs=cfg["docs"],
                header=HEADER.format(lang=lang, docs=cfg["docs"]), nav=nav(page["slug"]), body=body, pager=pager,
                disclaimer=cfg["disclaimer"],
            ),
            encoding="utf-8",
        )
    cards = "".join(
        f'<a class="doc-card" href="/docs/{lang}/{p["slug"]}.html"><span class="num">{i + 1:02d}</span><strong>{html.escape(p["title"])}</strong><span>{html.escape(p["desc"])}</span></a>'
        for i, p in enumerate(pages)
    )
    index = (
        f'<main class="docs-home"><h1>{cfg["docs"]}</h1><p>{cfg["intro"]}</p><div class="doc-cards">{cards}</div>'
        f'<p class="disclaimer">{cfg["disclaimer"]}</p></main>'
    )
    (out_dir / "index.html").write_text(
        PAGE.replace('<div class="docs">\n<aside class="docs-nav"><strong>{docs}</strong><nav>{nav}</nav></aside>\n<article class="doc">\n{body}\n<nav class="pager">{pager}</nav>\n<p class="disclaimer">{disclaimer}</p>\n</article>\n</div>', "{body}").format(
            html_lang=cfg["html"], title=cfg["docs"], desc=html.escape(cfg["intro"]), docs=cfg["docs"],
            header=HEADER.format(lang=lang, docs=cfg["docs"]), body=index,
        ),
        encoding="utf-8",
    )
    return len(pages)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for stale in OUT.glob("*.html"):
        stale.unlink()
    total = 0
    for lang, cfg in LANGS.items():
        total += build_lang(lang, cfg)
    redirect = '<!doctype html><meta charset="utf-8"><title>Birb Launcher</title><meta http-equiv="refresh" content="0; url=/docs/pt-BR/"><a href="/docs/pt-BR/">Documentação</a>'
    (OUT / "index.html").write_text(redirect, encoding="utf-8")
    print(f"built {total} pages")


if __name__ == "__main__":
    main()
