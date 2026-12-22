#!/usr/bin/env python3
"""Builds the guide pages: plain HTML (no JavaScript needed to read them), one per topic
and language, with FAQPage / HowTo / BreadcrumbList JSON-LD, hreflang and canonical, and
refreshes sitemap.xml. Run: python3 web/guides/build.py"""
import html, json, os, datetime, sys
sys.path.insert(0, os.path.dirname(__file__))
from content import PAGES, UI, APP, TG, SITE
import finder
from finder import T as FT

OUT = os.path.join(os.path.dirname(__file__), "..", "public")
TODAY = datetime.date.today().isoformat()
LANGS = ["uk", "ru", "en"]
e = html.escape

CSS = """
@font-face{font-family:Montserrat;font-weight:500;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-500-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:700;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-700-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:800;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-800-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:500;font-display:swap;src:url(/about/fonts/montserrat-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:Montserrat;font-weight:700;font-display:swap;src:url(/about/fonts/montserrat-latin-700-normal.woff2) format("woff2")}
@font-face{font-family:Montserrat;font-weight:800;font-display:swap;src:url(/about/fonts/montserrat-latin-800-normal.woff2) format("woff2")}
*{box-sizing:border-box}body{margin:0;background:#15181D;color:#fff;font:500 17px/1.6 Montserrat,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:#4DA3FF}.w{max-width:720px;margin:0 auto;padding:24px 16px 64px}
.top{display:flex;align-items:center;gap:8px;font-weight:800;color:#fff;text-decoration:none;margin-bottom:32px}.top img{width:32px;height:32px}
h1{font-weight:800;font-size:34px;line-height:1.15;margin:0 0 16px}h2{font-weight:800;font-size:22px;margin:40px 0 12px}h3{font-weight:700;font-size:17px;margin:20px 0 4px}
.lead{font-size:19px;color:#DDE3EE}.upd{font-size:13px;color:#8B93A3;margin:-4px 0 16px}.card{background:#1E2228;border-radius:24px;padding:16px 24px;margin:12px 0}
ol,ul{padding-left:22px}li{margin:6px 0}p{margin:0 0 12px;color:#C9D0DC}
.cta{display:flex;flex-wrap:wrap;align-items:center;gap:16px;margin:24px 0}.btn{display:inline-flex;align-items:center;height:52px;padding:0 24px;border-radius:999px;background:#fff;color:#15181D;font-weight:700;text-decoration:none}
.more a{display:block;margin:8px 0}.lang{margin-top:40px;color:#8B93A3;font-size:14px}.lang a{margin-right:12px}
"""

def page(slug, lang):
    p, ui = PAGES[slug][lang], UI[lang]
    url = f"{SITE}/{lang}/{slug}"
    alts = "".join(f'<link rel="alternate" hreflang="{l}" href="{SITE}/{l}/{slug}" />\n' for l in LANGS)
    alts += f'<link rel="alternate" hreflang="x-default" href="{SITE}/en/{slug}" />\n'
    steps = p["sections"][0][1]
    ld = [
        {"@context": "https://schema.org", "@type": "FAQPage", "inLanguage": lang,
         "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]},
        {"@context": "https://schema.org", "@type": "HowTo", "name": p["h1"], "inLanguage": lang, "description": p["lead"],
         "tool": {"@type": "SoftwareApplication", "name": "Wishpool"},
         "step": [{"@type": "HowToStep", "position": i + 1, "text": s} for i, s in enumerate(steps)]},
        {"@context": "https://schema.org", "@type": "MobileApplication", "name": "Wishpool: Wishlist & Gifts", "operatingSystem": "iOS, Telegram",
         "applicationCategory": "LifestyleApplication", "url": f"{SITE}/about", "downloadUrl": APP,
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}},
        {"@context": "https://schema.org", "@type": "Article", "headline": p["h1"], "description": p["desc"], "inLanguage": lang, "url": url,
         "dateModified": TODAY, "image": f"{SITE}/about/og3.jpg",
         "author": {"@type": "Organization", "name": "Wishpool", "url": f"{SITE}/about"}, "publisher": {"@type": "Organization", "name": "Wishpool", "url": f"{SITE}/about", "logo": {"@type": "ImageObject", "url": f"{SITE}/about/logo.png"}}},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Wishpool", "item": f"{SITE}/about?lang={lang}"},
            {"@type": "ListItem", "position": 2, "name": ui["names"][slug], "item": url}]},
    ]
    body = [f'<a class="top" href="/about?lang={lang}"><img src="/about/logo.png" alt="" />Wishpool</a>',
            f"<h1>{e(p['h1'])}</h1>", f'<p class="lead">{e(p["lead"])}</p>', f'<p class="upd">{ {"uk": "Оновлено", "ru": "Обновлено", "en": "Updated"}[lang]} <time datetime="{TODAY}">{TODAY[8:10]}.{TODAY[5:7]}.{TODAY[:4]}</time></p>',
            f'<div class="cta"><a class="btn" href="{APP}">{e(ui["get"])}</a><a href="{TG}">{e(ui["tg"])}</a></div>']
    for i, (h, items) in enumerate(p["sections"]):
        tag = "ol" if i == 0 else "ul"
        body.append(f"<h2>{e(h)}</h2><div class=card><{tag}>" + "".join(f"<li>{e(x)}</li>" for x in items) + f"</{tag}></div>")
    body.append(f"<h2>{e(ui['faq'])}</h2>" + "".join(f"<h3>{e(q)}</h3><p>{e(a)}</p>" for q, a in p["faq"]))
    body.append(f'<div class="cta"><a class="btn" href="{APP}">{e(ui["get"])}</a></div>')
    body.append(f"<h2>{e(ui['more'])}</h2><div class=more>" + f'<a href="/{lang}/gifts">{e(FT[lang]["finder"])}</a>' + "".join(f'<a href="/{lang}/{s}">{e(ui["names"][s])}</a>' for s in PAGES if s != slug) + "</div>")
    body.append('<div class="lang">' + "".join(f'<a href="/{l}/{slug}" hreflang="{l}">{l.upper()}</a>' for l in LANGS) + "</div>")
    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{e(p['title'])}</title>
<meta name="description" content="{e(p['desc'])}" />
<link rel="canonical" href="{url}" />
{alts}<meta name="apple-itunes-app" content="app-id=6825104468" />
<meta property="og:type" content="article" />
<meta property="og:url" content="{url}" />
<meta property="og:title" content="{e(p['h1'])}" />
<meta property="og:description" content="{e(p['desc'])}" />
<meta property="og:image" content="{SITE}/about/og3.jpg" />
<meta name="theme-color" content="#15181D" />
<link rel="icon" href="/about/logo.png" />
<link rel="apple-touch-icon" href="/about/apple-touch-icon.png" />
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body><main class="w">
{chr(10).join(body)}
</main><script src="/site.js" defer></script></body>
</html>
"""

urls = []
for slug in PAGES:
    for lang in LANGS:
        d = os.path.join(OUT, lang, slug); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, "index.html"), "w").write(page(slug, lang))
        urls.append((slug, lang))

sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
for l in LANGS:
    sm.append(f'  <url><loc>{SITE}/about?lang={l}</loc><lastmod>{TODAY}</lastmod></url>')
sm.append(f'  <url><loc>{SITE}/about</loc><lastmod>{TODAY}</lastmod></url>')
for slug, lang in urls:
    alts = "".join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{SITE}/{l}/{slug}"/>' for l in LANGS)
    sm.append(f'  <url><loc>{SITE}/{lang}/{slug}</loc><lastmod>{TODAY}</lastmod>{alts}</url>')
for u in finder.build(OUT):
    for lang in LANGS:
        alts = "".join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{SITE}/{l}/{u}"/>' for l in LANGS)
        sm.append(f'  <url><loc>{SITE}/{lang}/{u}</loc><lastmod>{TODAY}</lastmod>{alts}</url>')
for p in ["support", "privacy", "terms"]:
    sm.append(f'  <url><loc>{SITE}/{p}</loc></url>')
sm.append("</urlset>")
open(os.path.join(OUT, "sitemap.xml"), "w").write("\n".join(sm) + "\n")
print(len(urls), "pages")
import landing_static
landing_static.run()
