"""
HairDrama Internal — Documentation HTML Generator
Converts DOCUMENTATION.md → DOCUMENTATION.html (self-contained, all images embedded)
Run: python generate_pdf.py
"""

import subprocess, sys, os, re, base64, pathlib


def pip_install(pkg):
    subprocess.check_call([sys.executable, "-m", "pip", "install", pkg, "-q"])


try:
    import markdown
except ImportError:
    pip_install("markdown")
    import markdown

BASE_DIR = pathlib.Path(__file__).parent
MD_FILE = BASE_DIR / "DOCUMENTATION.md"
HTML_FILE = BASE_DIR / "DOCUMENTATION.html"

# ── Read markdown ──────────────────────────────────────────────────────────────
md_text = MD_FILE.read_text(encoding="utf-8")
print(f"Read {len(md_text):,} chars from {MD_FILE.name}")


# ── Embed images as base64 ─────────────────────────────────────────────────────
def embed_image(match):
    alt = match.group(1)
    path = match.group(2)
    # skip external URLs
    if path.startswith("http://") or path.startswith("https://"):
        return match.group(0)
    abs_p = (BASE_DIR / path).resolve()
    if abs_p.exists():
        ext = abs_p.suffix.lower().lstrip(".")
        mime = {
            "png": "image/png",
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "webp": "image/webp",
            "gif": "image/gif",
        }.get(ext, "image/png")
        b64 = base64.b64encode(abs_p.read_bytes()).decode()
        print(f"  Embedded: {abs_p.name} ({abs_p.stat().st_size//1024} KB)")
        return f"![{alt}](data:{mime};base64,{b64})"
    else:
        print(f"  WARNING: image not found: {abs_p}")
        return match.group(0)


md_embedded = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", embed_image, md_text)

# ── Convert to HTML ────────────────────────────────────────────────────────────
md_engine = markdown.Markdown(extensions=["tables", "fenced_code", "toc", "nl2br"])
body_html = md_engine.convert(md_embedded)
# Fix base64 image tags (markdown already handles this correctly,
# so we avoid global replacement which breaks code blocks)
# body_html = body_html.replace("&lt;", "<").replace("&gt;", ">")

# ── CSS ────────────────────────────────────────────────────────────────────────
CSS = r"""
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#ffffff;--surface:#f8f9fa;--border:#e2e8f0;--text:#1a202c;
  --muted:#64748b;--primary:#1e40af;--primary-lt:#dbeafe;--accent:#0f172a;
  --code-bg:#1e293b;--code-text:#e2e8f0;--radius:8px;
}
.cover{
  display:flex;flex-direction:column;justify-content:center;
  min-height:100vh;padding:80px 60px;
  background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 60%,#1e40af 100%);
  color:white;page-break-after:always;
}
.cover-logo{font-size:12px;letter-spacing:4px;text-transform:uppercase;opacity:0.6;margin-bottom:40px}
.cover-title{font-size:52px;font-weight:700;line-height:1.1;margin-bottom:20px}
.cover-title span{color:#93c5fd}
.cover-sub{font-size:18px;font-weight:300;opacity:0.8;margin-bottom:60px;max-width:500px;line-height:1.7}
.cover-meta{display:flex;gap:40px;font-size:13px;opacity:0.7;border-top:1px solid rgba(255,255,255,0.2);padding-top:28px}
.cover-meta strong{display:block;color:white;opacity:1;font-size:15px;margin-bottom:4px}
body{font-family:'Inter',sans-serif;font-size:14px;line-height:1.75;color:var(--text);background:var(--bg)}
.content{max-width:860px;margin:0 auto;padding:60px 48px}
h1{font-size:30px;font-weight:700;margin:48px 0 14px;padding-bottom:10px;border-bottom:3px solid var(--primary);color:var(--primary)}
h2{font-size:21px;font-weight:700;margin:44px 0 14px;padding:12px 18px;background:var(--surface);border-left:4px solid var(--primary);border-radius:0 var(--radius) var(--radius) 0;page-break-after:avoid}
h3{font-size:16px;font-weight:600;margin:30px 0 10px;color:var(--primary);page-break-after:avoid}
h4{font-size:13.5px;font-weight:600;margin:22px 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:0.5px;page-break-after:avoid}
p{margin:10px 0}
hr{border:none;border-top:2px solid var(--border);margin:36px 0}
blockquote{border-left:4px solid var(--primary);padding:12px 18px;margin:18px 0;background:var(--primary-lt);border-radius:0 var(--radius) var(--radius) 0;color:var(--primary);font-style:italic}
pre{background:var(--code-bg);color:var(--code-text);padding:18px 22px;border-radius:var(--radius);margin:18px 0;font-size:12px;line-height:1.6;overflow-x:auto;page-break-inside:avoid;white-space:pre-wrap;word-break:break-word}
code{font-family:'JetBrains Mono',monospace;font-size:12px}
p code,li code,td code{background:#f1f5f9;color:#be185d;padding:2px 6px;border-radius:4px;font-size:11.5px;border:1px solid var(--border)}
table{width:100%;border-collapse:collapse;margin:20px 0;font-size:13px;page-break-inside:avoid;border-radius:var(--radius);overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08)}
thead tr{background:var(--accent);color:white}
thead th{padding:10px 14px;text-align:left;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:0.3px}
tbody tr:nth-child(even){background:#f8fafc}
td{padding:10px 14px;border-bottom:1px solid var(--border);vertical-align:top}
ul,ol{padding-left:26px;margin:10px 0}
li{margin:4px 0}
a{color:var(--primary);text-decoration:none}
strong{font-weight:600;color:var(--accent)}
img{max-width:100%;border-radius:8px;margin:14px 0;box-shadow:0 2px 14px rgba(0,0,0,0.13);page-break-inside:avoid;display:block}
@media print{
  @page{size:A4;margin:18mm 16mm 22mm 16mm}
  @page :first{margin:0}
  html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .cover{min-height:297mm;page-break-after:always}
  h1,h2{page-break-after:avoid}
  img,pre,table{page-break-inside:avoid}
  .content{padding:0;max-width:100%}
  a{color:var(--text)!important}
}
"""

HTML = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>HairDrama Internal — Technical Documentation</title>
<style>{CSS}</style>
</head>
<body>

<div class="cover">
  <div class="cover-logo">Hair Drama Company &middot; Confidential</div>
  <div class="cover-title">HairDrama<br><span>Internal</span><br>Platform</div>
  <div class="cover-sub">Official Technical Documentation covering Architecture, Technology Stack, Modules, API Reference, Database Schema, Workflows, and Deployment.</div>
  <div class="cover-meta">
    <div><strong>Version</strong>1.0</div>
    <div><strong>Date</strong>April 2026</div>
    <div><strong>Classification</strong>Internal / Management</div>
    <div><strong>Stack</strong>Next.js &middot; Flask &middot; Supabase &middot; Redis</div>
  </div>
</div>

<div class="content">
{body_html}
</div>

</body>
</html>"""

# ── Write output ───────────────────────────────────────────────────────────────
HTML_FILE.write_text(HTML, encoding="utf-8")
size_kb = HTML_FILE.stat().st_size // 1024
print(f"\nDone! {HTML_FILE.name} -- {size_kb} KB")
print(f"\nTo view: double-click DOCUMENTATION.html in Explorer")
print(
    f"To get PDF: open in Chrome > Ctrl+P > Save as PDF > enable 'Background graphics'"
)
