"""Renders diagram specs (JSON) into inline SVG. Colors come from CSS classes in docs.css."""
import html
import textwrap

FONT = 15
LINE_H = 19


def esc(s):
    return html.escape(str(s), quote=True)


def wrap(label, width):
    out = []
    for part in str(label).split("\n"):
        out.extend(textwrap.wrap(part, width) or [""])
    return out


def text(x, y, label, width, cls="dg-t", anchor="middle"):
    lines = wrap(label, width)
    top = y - (len(lines) - 1) * LINE_H / 2
    spans = "".join(
        f'<tspan x="{x}" y="{top + i * LINE_H + 5:.1f}">{esc(line)}</tspan>' for i, line in enumerate(lines)
    )
    return f'<text class="{cls}" text-anchor="{anchor}">{spans}</text>'


def svg(w, h, body, title):
    return (
        f'<figure class="diagram"><svg viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">'
        '<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">'
        '<path d="M0 0L10 5L0 10z" class="dg-arrow"/></marker></defs>'
        f"{body}</svg><figcaption>{esc(title)}</figcaption></figure>"
    )


def layers(spec):
    rows = spec["layers"]
    w, pad = 860, 16
    row_h = 74
    h = pad * 2 + len(rows) * row_h + (len(rows) - 1) * 10
    out = []
    for i, row in enumerate(rows):
        y = pad + i * (row_h + 10)
        out.append(f'<rect class="dg-layer k{i % 4}" x="{pad}" y="{y}" width="{w - 2 * pad}" height="{row_h}"/>')
        out.append(text(pad + 92, y + row_h / 2, row["label"], 14, "dg-t dg-b"))
        items = row["items"]
        avail = w - 2 * pad - 190
        iw = avail / len(items)
        for j, item in enumerate(items):
            x = pad + 180 + j * iw
            out.append(f'<rect class="dg-box" x="{x + 4:.1f}" y="{y + 12}" width="{iw - 8:.1f}" height="{row_h - 24}"/>')
            out.append(text(x + iw / 2, y + row_h / 2, item, max(8, int(iw / 8.4))))
    return svg(w, h, "".join(out), spec["title"])


def flow(spec):
    cw, ch = spec.get("cw", 190), spec.get("ch", 110)
    bw, bh = spec.get("bw", 150), spec.get("bh", 56)
    nodes = {n["id"]: n for n in spec["nodes"]}
    cols = max(n["col"] for n in nodes.values()) + 1
    rows = max(n["row"] for n in nodes.values()) + 1
    w, h = cols * cw + 20, rows * ch + 10

    def pos(n):
        return 10 + n["col"] * cw + cw / 2, 5 + n["row"] * ch + ch / 2

    def anchor(n, side):
        x, y = pos(n)
        half_w = bw / 2 + (10 if n.get("kind") == "decision" else 0)
        half_h = bh / 2 + (12 if n.get("kind") == "decision" else 0)
        return {"l": (x - half_w, y), "r": (x + half_w, y), "t": (x, y - half_h), "b": (x, y + half_h)}[side]

    out = []
    for edge in spec["edges"]:
        a, b = nodes[edge[0]], nodes[edge[1]]
        label = edge[2] if len(edge) > 2 else ""
        dashed = " dg-dash" if len(edge) > 3 and edge[3] == "dash" else ""
        ax, ay = pos(a)
        bx, by = pos(b)
        if a["row"] == b["row"]:
            side_a, side_b = ("r", "l") if bx > ax else ("l", "r")
            p1, p2 = anchor(a, side_a), anchor(b, side_b)
            d = f"M{p1[0]} {p1[1]}L{p2[0]} {p2[1]}"
            lx, ly = (p1[0] + p2[0]) / 2, p1[1] - 10
        elif a["col"] == b["col"]:
            side_a, side_b = ("b", "t") if by > ay else ("t", "b")
            p1, p2 = anchor(a, side_a), anchor(b, side_b)
            d = f"M{p1[0]} {p1[1]}L{p2[0]} {p2[1]}"
            lx, ly = p1[0] + 10, (p1[1] + p2[1]) / 2
        else:
            side_a = "r" if bx > ax else "l"
            side_b = "t" if by > ay else "b"
            p1, p2 = anchor(a, side_a), anchor(b, side_b)
            d = f"M{p1[0]} {p1[1]}L{p2[0]} {p1[1]}L{p2[0]} {p2[1]}"
            lx, ly = (p1[0] + p2[0]) / 2, p1[1] - 10
        out.append(f'<path class="dg-line{dashed}" d="{d}" marker-end="url(#ar)"/>')
        if label:
            anchor_cls = "start" if a["col"] == b["col"] else "middle"
            out.append(f'<text class="dg-t dg-small" text-anchor="{anchor_cls}"><tspan x="{lx}" y="{ly + 4}">{esc(label)}</tspan></text>')
    for n in nodes.values():
        x, y = pos(n)
        kind = n.get("kind", "step")
        if kind == "decision":
            hw, hh = bw / 2 + 10, bh / 2 + 12
            out.append(f'<polygon class="dg-box dg-decision" points="{x},{y - hh} {x + hw},{y} {x},{y + hh} {x - hw},{y}"/>')
        elif kind == "start":
            out.append(f'<rect class="dg-box dg-start" x="{x - bw / 2}" y="{y - bh / 2}" width="{bw}" height="{bh}" rx="{bh / 2}"/>')
        elif kind == "store":
            out.append(f'<rect class="dg-box dg-store" x="{x - bw / 2}" y="{y - bh / 2}" width="{bw}" height="{bh}" rx="10"/>')
        else:
            out.append(f'<rect class="dg-box" x="{x - bw / 2}" y="{y - bh / 2}" width="{bw}" height="{bh}"/>')
        out.append(text(x, y, n["label"], int(bw / (11 if kind == "decision" else 8.2))))
    return svg(w, h, "".join(out), spec["title"])


def sequence(spec):
    actors = spec["actors"]
    gap = spec.get("gap", 200)
    w = gap * len(actors) + 40
    top, step = 60, 54
    h = top + (len(spec["messages"]) + 1) * step + 20
    xs = {a: 20 + gap / 2 + i * gap for i, a in enumerate(actors)}
    out = []
    for a, x in xs.items():
        out.append(f'<line class="dg-life" x1="{x}" y1="{top - 8}" x2="{x}" y2="{h - 10}"/>')
        out.append(f'<rect class="dg-box dg-start" x="{x - 70}" y="8" width="140" height="40" rx="6"/>')
        out.append(text(x, 28, a, 17))
    for i, m in enumerate(spec["messages"]):
        src, dst, label = m[0], m[1], m[2]
        dashed = " dg-dash" if len(m) > 3 and m[3] == "dash" else ""
        y = top + (i + 1) * step
        x1, x2 = xs[src], xs[dst]
        if src == dst:
            out.append(f'<path class="dg-line{dashed}" d="M{x1} {y - 12}h40v24h-40" marker-end="url(#ar)"/>')
            out.append(f'<text class="dg-t dg-small" text-anchor="start"><tspan x="{x1 + 48}" y="{y + 4}">{esc(label)}</tspan></text>')
            continue
        out.append(f'<line class="dg-line{dashed}" x1="{x1}" y1="{y}" x2="{x2}" y2="{y}" marker-end="url(#ar)"/>')
        out.append(f'<text class="dg-t dg-small" text-anchor="middle"><tspan x="{(x1 + x2) / 2}" y="{y - 8}">{esc(label)}</tspan></text>')
    return svg(w, h, "".join(out), spec["title"])


def bars(spec):
    data = spec["data"]
    w, left, right, row_h = 860, 220, 60, 38
    h = len(data) * row_h + 30
    peak = max(v for _, v in data)
    unit = spec.get("unit", "")
    out = []
    for i, (label, value) in enumerate(data):
        y = 14 + i * row_h
        width = (w - left - right) * value / peak
        out.append(text(left - 12, y + 13, label, 28, "dg-t", "end"))
        out.append(f'<rect class="dg-bar k{i % 4}" x="{left}" y="{y}" width="{width:.1f}" height="26"/>')
        out.append(f'<text class="dg-t dg-small" text-anchor="start"><tspan x="{left + width + 8:.1f}" y="{y + 18}">{esc(value)}{esc(unit)}</tspan></text>')
    return svg(w, h, "".join(out), spec["title"])


def gantt(spec):
    rows = spec["rows"]
    total = spec["total"]
    unit = spec.get("unit", "")
    w, left, row_h = 860, 210, 38
    h = len(rows) * row_h + 60
    scale = (w - left - 20) / total
    out = []
    for t in range(0, total + 1, spec.get("tick", 1)):
        x = left + t * scale
        out.append(f'<line class="dg-grid" x1="{x:.1f}" y1="10" x2="{x:.1f}" y2="{h - 34}"/>')
        out.append(f'<text class="dg-t dg-small" text-anchor="middle"><tspan x="{x:.1f}" y="{h - 14}">{t}{esc(unit)}</tspan></text>')
    for i, (label, start, length) in enumerate(rows):
        y = 14 + i * row_h
        out.append(text(left - 12, y + 13, label, 26, "dg-t", "end"))
        out.append(f'<rect class="dg-bar k{i % 4}" x="{left + start * scale:.1f}" y="{y}" width="{length * scale:.1f}" height="26"/>')
    return svg(w, h, "".join(out), spec["title"])


def donut(spec):
    import math

    data = spec["data"]
    total = sum(v for _, v in data)
    cx, cy, r, ri = 150, 140, 110, 62
    out = []
    ang = -math.pi / 2
    for i, (label, value) in enumerate(data):
        sweep = 2 * math.pi * value / total
        a2 = ang + sweep
        large = 1 if sweep > math.pi else 0
        p = lambda rad, a: (cx + rad * math.cos(a), cy + rad * math.sin(a))
        x1, y1 = p(r, ang)
        x2, y2 = p(r, a2)
        x3, y3 = p(ri, a2)
        x4, y4 = p(ri, ang)
        out.append(
            f'<path class="dg-bar k{i % 5}" d="M{x1:.1f} {y1:.1f}A{r} {r} 0 {large} 1 {x2:.1f} {y2:.1f}L{x3:.1f} {y3:.1f}A{ri} {ri} 0 {large} 0 {x4:.1f} {y4:.1f}z"/>'
        )
        ly = 50 + i * 34
        out.append(f'<rect class="dg-bar k{i % 5}" x="330" y="{ly - 12}" width="22" height="22"/>')
        out.append(f'<text class="dg-t" text-anchor="start"><tspan x="362" y="{ly + 5}">{esc(label)}: {esc(round(100 * value / total))}%</tspan></text>')
        ang = a2
    return svg(700, 290, "".join(out), spec["title"])


RENDERERS = {"layers": layers, "flow": flow, "sequence": sequence, "bars": bars, "gantt": gantt, "donut": donut}


def render(spec):
    return RENDERERS[spec["type"]](spec)
