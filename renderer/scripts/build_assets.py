"""Generate the placeholder asset library (original artwork, free to use).

Characters share one body template so the cast looks consistent; the CK Online
presenter always wears the same maroon jacket + yellow 'CK' badge.
Replace these PNGs with final illustrated art later; keep the same file names.

Run:  python3 scripts/build_assets.py      (needs rsvg-convert and ffmpeg)
"""
from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "assets"
INK = "#1b1b25"
SW = 7  # outline width


def svg_to_png(svg: str, out: Path, width: int | None = None, height: int | None = None) -> None:
    tmp = out.with_suffix(".svg")
    tmp.write_text(svg, encoding="utf-8")
    args = ["rsvg-convert", str(tmp), "-o", str(out)]
    if width:
        args += ["-w", str(width)]
    if height:
        args += ["-h", str(height)]
    subprocess.run(args, check=True)
    tmp.unlink()


def person(skin: str, hair: str, top: str, pants: str, *, hair_style: str = "short",
           extras: str = "", pose: str = "idle", mustache: bool = False, shoes: str = "#3b2a1e",
           top_detail: str = "", female: bool = False) -> str:
    base = 'stroke-linejoin="round" stroke-linecap="round"'
    s = f'stroke="{INK}" {base} stroke-width="{SW}"'
    def arm(d: str, hand: tuple[int, int]) -> str:
        return (f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="72" stroke-linecap="round"/>'
                f'<path d="{d}" fill="none" stroke="{top}" stroke-width="58" stroke-linecap="round"/>'
                f'<circle cx="{hand[0]}" cy="{hand[1]}" r="30" fill="{skin}" {s}/>')
    if pose == "point":
        right = arm("M410 410 Q500 360 540 250", (548, 232))
        right += f'<path d="M555 215 L585 170" stroke="{INK}" {base} stroke-width="16"/>'
    elif pose == "wave":
        right = arm("M410 410 Q490 330 500 230", (502, 212))
    else:
        right = arm("M410 410 Q460 520 450 650", (450, 668))
    left = arm("M190 410 Q140 520 150 650", (150, 668))

    hair_svg = {
        "short": f'<path d="M205 235 Q200 120 300 115 Q400 120 395 235 Q385 170 300 165 Q215 170 205 235Z" fill="{hair}" {s}/>',
        "side": f'<path d="M200 245 Q190 110 310 110 Q410 115 400 240 Q370 160 280 175 Q230 185 200 245Z" fill="{hair}" {s}/>',
        "long": f'<path d="M205 235 Q200 120 300 115 Q400 120 395 235 Q385 170 300 165 Q215 170 205 235Z" fill="{hair}" {s}/>',
        "bald": f'<path d="M207 250 Q205 205 225 190" fill="none" {s}/><path d="M393 250 Q395 205 375 190" fill="none" {s}/>',
    }[hair_style]
    stache = f'<path d="M262 292 Q300 275 338 292 Q300 305 262 292Z" fill="{INK}"/>' if mustache else ""
    lips = f'<path d="M278 302 Q300 320 322 302" fill="none" stroke="{INK}" {base} stroke-width="6"/>' if not mustache else \
           f'<path d="M282 312 Q300 324 318 312" fill="none" stroke="{INK}" {base} stroke-width="5"/>'
    lashes = (f'<path d="M248 232 l-12 -8" stroke="{INK}" {base} stroke-width="4"/><path d="M352 232 l12 -8" stroke="{INK}" {base} stroke-width="4"/>'
              if female else "")
    back_hair = (f'<path d="M195 230 Q190 110 300 108 Q410 110 405 230 L410 420 Q300 440 190 420Z" fill="{hair}" {s}/>'
                 if hair_style == "long" else "")
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 1000">
  <ellipse cx="300" cy="975" rx="170" ry="18" fill="#000" opacity="0.18"/>
  {back_hair}
  <!-- legs -->
  <rect x="222" y="690" width="70" height="270" rx="26" fill="{pants}" {s}/>
  <rect x="308" y="690" width="70" height="270" rx="26" fill="{pants}" {s}/>
  <ellipse cx="250" cy="962" rx="52" ry="22" fill="{shoes}" {s}/>
  <ellipse cx="352" cy="962" rx="52" ry="22" fill="{shoes}" {s}/>
  {left}
  <!-- torso -->
  <path d="M175 440 Q175 385 240 372 L360 372 Q425 385 425 440 L415 720 L185 720 Z" fill="{top}" {s}/>
  {top_detail}
  {right}
  <!-- neck + head -->
  <rect x="270" y="320" width="60" height="62" rx="12" fill="{skin}" {s}/>
  <ellipse cx="206" cy="250" rx="18" ry="26" fill="{skin}" {s}/>
  <ellipse cx="394" cy="250" rx="18" ry="26" fill="{skin}" {s}/>
  <ellipse cx="300" cy="240" rx="98" ry="112" fill="{skin}" {s}/>
  {hair_svg}
  <path d="M248 213 Q265 203 282 211" fill="none" stroke="{INK}" {base} stroke-width="7"/>
  <path d="M318 211 Q335 203 352 213" fill="none" stroke="{INK}" {base} stroke-width="7"/>
  <ellipse cx="265" cy="240" rx="11" ry="14" fill="{INK}"/><circle cx="269" cy="235" r="4" fill="#fff"/>
  <ellipse cx="335" cy="240" rx="11" ry="14" fill="{INK}"/><circle cx="339" cy="235" r="4" fill="#fff"/>
  {lashes}
  <path d="M300 250 Q292 272 304 276" fill="none" stroke="{INK}" {base} stroke-width="5"/>
  {stache}{lips}
  <ellipse cx="245" cy="282" rx="16" ry="9" fill="#e8806a" opacity="0.35"/>
  <ellipse cx="355" cy="282" rx="16" ry="9" fill="#e8806a" opacity="0.35"/>
  {extras}
</svg>'''


def build_characters() -> None:
    out = ROOT / "characters"
    out.mkdir(parents=True, exist_ok=True)
    badge = (f'<rect x="318" y="430" width="70" height="46" rx="8" fill="#0D4164" stroke="{INK}" stroke-width="5"/>'
             f'<text x="353" y="463" font-family="Noto Sans" font-weight="700" font-size="28" text-anchor="middle" fill="#ffffff">CK</text>'
             f'<path d="M300 372 L270 520 M300 372 L330 520" stroke="#fff" stroke-width="10"/>'
             f'<path d="M300 380 L300 700" stroke="{INK}" stroke-width="5"/>')
    turban = (f'<path d="M195 205 Q190 95 300 92 Q410 95 405 205 Q380 150 300 150 Q220 150 195 205Z" fill="#F2F2F2" stroke="{INK}" stroke-width="7"/>'
              f'<path d="M205 175 Q300 120 395 175" fill="none" stroke="{INK}" stroke-width="5"/>'
              f'<path d="M215 145 Q300 100 385 145" fill="none" stroke="{INK}" stroke-width="5"/>')
    gamcha = f'<path d="M240 375 Q200 420 215 560 L255 555 Q245 450 285 380Z" fill="#D64545" stroke="{INK}" stroke-width="6"/>'
    apron = (f'<path d="M230 470 L370 470 L380 715 L220 715Z" fill="#2E86AB" stroke="{INK}" stroke-width="6"/>'
             f'<rect x="265" y="560" width="70" height="50" rx="6" fill="#1f5f7a" stroke="{INK}" stroke-width="5"/>')
    straps = (f'<path d="M230 380 L215 600" stroke="#E07A1F" stroke-width="24"/>'
              f'<path d="M370 380 L385 600" stroke="#E07A1F" stroke-width="24"/>')
    glasses = (f'<circle cx="265" cy="240" r="28" fill="none" stroke="{INK}" stroke-width="6"/>'
               f'<circle cx="335" cy="240" r="28" fill="none" stroke="{INK}" stroke-width="6"/>'
               f'<path d="M293 238 L307 238" stroke="{INK}" stroke-width="6"/>')
    tie = f'<path d="M300 380 L285 420 L300 560 L315 420Z" fill="#2C3E91" stroke="{INK}" stroke-width="5"/>'
    dupatta = f'<path d="M190 400 Q300 520 410 400 L420 450 Q300 580 180 450Z" fill="#E94F7C" stroke="{INK}" stroke-width="6"/>'

    cast = {
        "presenter": person("#C68863", "#20160f", "#E8731A", "#14263F", hair_style="side",
                            top_detail=badge, pose="point"),
        "presenter_wave": person("#C68863", "#20160f", "#E8731A", "#14263F", hair_style="side",
                                 top_detail=badge, pose="wave"),
        "farmer": person("#A86F4C", "#3a3a3a", "#F4F1E8", "#F4F1E8", hair_style="bald",
                         extras=turban, mustache=True, top_detail=gamcha, shoes="#6b4a2b"),
        "shopkeeper": person("#B97A56", "#1c1c1c", "#F3C969", "#5B4636", hair_style="short",
                             mustache=True, top_detail=apron),
        "student": person("#C98E6A", "#151515", "#3FA34D", "#2F3E9E", hair_style="short",
                          top_detail=straps, pose="wave"),
        "customer_woman": person("#B87B5A", "#1a1210", "#7B3FA0", "#7B3FA0", hair_style="long",
                                 top_detail=dupatta, female=True),
        "teacher": person("#BF8460", "#5a5a5a", "#E8E2D0", "#4A4A4A", hair_style="short",
                          extras=glasses, mustache=True),
        "office_worker": person("#C48A66", "#111111", "#DDE7F2", "#2D3142", hair_style="side",
                                top_detail=tie),
    }
    for name, svg in cast.items():
        svg_to_png(svg, out / f"{name}.png", height=1000)


def build_backgrounds() -> None:
    out = ROOT / "backgrounds"
    out.mkdir(parents=True, exist_ok=True)
    dots = ('<defs><pattern id="d" width="36" height="36" patternUnits="userSpaceOnUse">'
            '<circle cx="9" cy="9" r="5" fill="#ffffff" opacity="0.10"/></pattern></defs>')
    bgs = {
        "studio_red": f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">{dots}
  <rect width="1080" height="1920" fill="#7A1626"/>
  <path d="M540 900 L-200 -100 L200 -100Z M540 900 L500 -100 L900 -100Z M540 900 L1300 -100 L1300 300Z M540 900 L1300 700 L1300 1100Z M540 900 L-200 600 L-200 1000Z" fill="#8E1B2C"/>
  <rect width="1080" height="1920" fill="url(#d)"/>
  <rect y="1480" width="1080" height="440" fill="#5A101C"/></svg>''',
        "studio_blue": f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">{dots}
  <rect width="1080" height="1920" fill="#0D4164"/>
  <path d="M540 900 L-200 -100 L200 -100Z M540 900 L500 -100 L900 -100Z M540 900 L1300 -100 L1300 300Z M540 900 L1300 700 L1300 1100Z M540 900 L-200 600 L-200 1000Z" fill="#14507A"/>
  <rect width="1080" height="1920" fill="url(#d)"/>
  <rect y="1480" width="1080" height="440" fill="#0A3150"/></svg>''',
        "csc_office": f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="#F3E3C3"/>
  <rect y="1450" width="1080" height="470" fill="#B98B5E"/>
  <rect x="80" y="330" width="380" height="300" rx="10" fill="#9FD3F0" stroke="{INK}" stroke-width="8"/>
  <path d="M270 330 V630 M80 480 H460" stroke="{INK}" stroke-width="8"/>
  <rect x="620" y="300" width="360" height="420" rx="10" fill="#fff" stroke="{INK}" stroke-width="8"/>
  <rect x="660" y="340" width="280" height="40" rx="6" fill="#C0392B"/>
  <rect x="660" y="410" width="240" height="18" rx="6" fill="#ccc"/><rect x="660" y="450" width="200" height="18" rx="6" fill="#ccc"/>
  <rect x="660" y="490" width="260" height="18" rx="6" fill="#ccc"/><rect x="660" y="530" width="180" height="18" rx="6" fill="#ccc"/>
  <rect x="100" y="1180" width="880" height="60" rx="8" fill="#8B5A2B" stroke="{INK}" stroke-width="8"/>
  <rect x="560" y="930" width="320" height="220" rx="12" fill="#2B2D42" stroke="{INK}" stroke-width="8"/>
  <rect x="580" y="950" width="280" height="170" rx="6" fill="#5DADE2"/>
  <rect x="690" y="1150" width="60" height="30" fill="#2B2D42" stroke="{INK}" stroke-width="6"/>
  <rect x="160" y="1080" width="200" height="100" rx="8" fill="#E8E8E8" stroke="{INK}" stroke-width="6"/></svg>''',
        "village": f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="#9FD8F5"/>
  <circle cx="860" cy="330" r="110" fill="#FFD166" stroke="{INK}" stroke-width="8"/>
  <path d="M0 1050 Q270 900 540 1010 Q810 1110 1080 960 V1920 H0Z" fill="#7CB342" stroke="{INK}" stroke-width="8"/>
  <path d="M0 1300 Q300 1200 600 1290 Q850 1360 1080 1250 V1920 H0Z" fill="#558B2F" stroke="{INK}" stroke-width="8"/>
  <rect x="120" y="820" width="300" height="220" fill="#D7A86E" stroke="{INK}" stroke-width="8"/>
  <path d="M90 830 L270 690 L450 830Z" fill="#A0522D" stroke="{INK}" stroke-width="8"/>
  <rect x="235" y="920" width="70" height="120" fill="#5D4037" stroke="{INK}" stroke-width="6"/>
  <path d="M700 1000 V760" stroke="{INK}" stroke-width="10"/><circle cx="700" cy="720" r="110" fill="#388E3C" stroke="{INK}" stroke-width="8"/></svg>''',
        "shop": f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="#FCE9C9"/>
  <rect x="40" y="240" width="1000" height="80" fill="#C0392B" stroke="{INK}" stroke-width="8"/>
  <path d="M40 320 h1000" stroke="#F6C445" stroke-width="14" stroke-dasharray="60 40"/>
  <rect x="60" y="380" width="960" height="760" fill="#E3B778" stroke="{INK}" stroke-width="8"/>
  <path d="M60 620 H1020 M60 870 H1020" stroke="{INK}" stroke-width="8"/>
  <g stroke="{INK}" stroke-width="5">
    <rect x="100" y="480" width="90" height="140" fill="#E74C3C"/><rect x="210" y="510" width="90" height="110" fill="#3498DB"/>
    <rect x="320" y="470" width="90" height="150" fill="#F1C40F"/><rect x="700" y="500" width="120" height="120" fill="#27AE60"/>
    <rect x="850" y="470" width="120" height="150" fill="#9B59B6"/>
    <rect x="120" y="730" width="140" height="140" fill="#E67E22"/><rect x="600" y="740" width="110" height="130" fill="#1ABC9C"/>
    <rect x="760" y="720" width="200" height="150" fill="#D35400"/></g>
  <rect y="1450" width="1080" height="470" fill="#A9744F"/>
  <rect x="0" y="1230" width="1080" height="220" fill="#8E5B3A" stroke="{INK}" stroke-width="8"/></svg>''',
    }
    for name, svg in bgs.items():
        svg_to_png(svg, out / f"{name}.png", width=1080)


def build_icons() -> None:
    out = ROOT / "icons"
    out.mkdir(parents=True, exist_ok=True)
    base = 'stroke-linejoin="round" stroke-linecap="round"'
    s = f'stroke="{INK}" stroke-width="12" {base}'
    icons = {
        "check": f'<circle cx="100" cy="100" r="85" fill="#2ECC71" {s}/><path d="M60 102 L90 132 L145 72" fill="none" {base} stroke="#fff" stroke-width="18"/>',
        "warning": f'<path d="M100 18 L188 175 H12Z" fill="#F6C445" {s}/><path d="M100 70 V120" stroke="{INK}" {base} stroke-width="18"/><circle cx="100" cy="148" r="10" fill="{INK}"/>',
        "document": f'<path d="M45 15 H125 L160 50 V185 H45Z" fill="#fff" {s}/><path d="M70 80 H135 M70 110 H135 M70 140 H115" stroke="{INK}" {base} stroke-width="9"/>',
        "id_card": f'<rect x="15" y="40" width="170" height="120" rx="14" fill="#5DADE2" {s}/><circle cx="62" cy="95" r="24" fill="#fff" stroke="{INK}" {base} stroke-width="8"/><path d="M105 80 H165 M105 110 H150" stroke="{INK}" {base} stroke-width="9"/>',
        "phone": f'<rect x="55" y="12" width="90" height="176" rx="18" fill="#2B2D42" {s}/><rect x="68" y="35" width="64" height="115" rx="6" fill="#9FD3F0"/><circle cx="100" cy="168" r="8" fill="#fff"/>',
        "calendar": f'<rect x="20" y="35" width="160" height="150" rx="14" fill="#fff" {s}/><rect x="20" y="35" width="160" height="45" rx="12" fill="#C0392B" {s}/><path d="M60 20 V55 M140 20 V55" {s}/><path d="M55 115 H85 M115 115 H145 M55 150 H85" stroke="{INK}" {base} stroke-width="10"/>',
        "question": f'<circle cx="100" cy="100" r="85" fill="#9B59B6" {s}/><path d="M70 75 Q70 45 100 45 Q132 45 132 75 Q132 95 105 105 V125" fill="none" {base} stroke="#fff" stroke-width="18"/><circle cx="105" cy="155" r="11" fill="#fff"/>',
    }
    for name, body in icons.items():
        svg_to_png(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">{body}</svg>',
                   out / f"{name}.png", width=300)


def build_music() -> None:
    """A soft, self-synthesised background pad (no third-party licence needed)."""
    out = ROOT / "music"
    out.mkdir(parents=True, exist_ok=True)
    # C major -> A minor -> F -> G, 4 s each, gentle tremolo, looped
    chords = [(261.63, 329.63, 392.0), (220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (196.0, 246.94, 293.66)]
    expr = []
    for i, (a, b, c) in enumerate(chords):
        gate = f"between(mod(t,16),{i*4},{i*4+4})"
        expr.append(f"{gate}*(sin(2*PI*{a}*t)+sin(2*PI*{b}*t)+0.8*sin(2*PI*{c}*t)+0.5*sin(2*PI*{a/2}*t))")
    formula = "0.12*(" + "+".join(expr) + ")*(0.85+0.15*sin(2*PI*0.5*t))"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                    f"aevalsrc='{formula}':s=48000:d=16",
                    "-af", "lowpass=f=1800,afade=t=in:d=0.3,afade=t=out:st=15.7:d=0.3",
                    "-ac", "1", str(out / "soft_pad.wav")], check=True)


if __name__ == "__main__":
    build_characters()
    build_backgrounds()
    build_icons()
    build_music()
    for p in sorted(ROOT.rglob("*.*")):
        print(p.relative_to(ROOT))
