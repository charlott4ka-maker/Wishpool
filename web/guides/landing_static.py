"""Bakes the landing's Ukrainian copy into its HTML.

The landing (web/public/about/index.html) fills every [data-t] element from the T
dictionary in its own script, so a crawler that doesn't run JavaScript (most AI
crawlers) used to see empty headings. This writes T.uk into those elements and a
Ukrainian FAQPage JSON-LD (script#faqLd, which apply() then replaces per language).
T stays the source of truth; run after editing it (build.py runs it).
"""
import html, json, os, re

P = os.path.join(os.path.dirname(__file__), "..", "public", "about", "index.html")


def uk_strings(s):
    i = s.find("\n  uk: {"); j = s.find("\n  },", i)
    out = {}
    for m in re.finditer(r'\b(\w+): "((?:[^"\\]|\\.)*)"', s[i:j]):
        out[m.group(1)] = json.loads('"' + m.group(2) + '"')
    return out


def run():
    s = open(P).read()
    T = uk_strings(s)
    b0 = s.index("<body"); b1 = s.rindex("<script", 0, s.index("const T = {"))
    head, body, tail = s[:b0], s[b0:b1], s[b1:]
    # plain-text elements: <tag ... data-t="k" ...>text</tag> (anchors with an icon keep theirs)
    body = re.sub(r'(<(\w+)\b[^>]*\bdata-t="(\w+)"[^>]*>)([^<]*)(?=</\2>)',
                  lambda m: m.group(1) + (html.escape(T[m.group(3)], quote=False) if m.group(3) in T else m.group(4)), body)

    n = max(int(x) for x in re.findall(r'data-t="q(\d+)"', body))
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "inLanguage": "uk",
           "mainEntity": [{"@type": "Question", "name": T[f"q{i}"], "acceptedAnswer": {"@type": "Answer", "text": T[f"a{i}"]}} for i in range(1, n + 1)]}
    tag = '<script type="application/ld+json" id="faqLd">' + json.dumps(faq, ensure_ascii=False, separators=(",", ":")) + "</script>"
    head = re.sub(r'<script type="application/ld\+json" id="faqLd">.*?</script>\n?', "", head, flags=re.S)
    head = head.replace("</head>", tag + "\n</head>", 1)
    open(P, "w").write(head + body + tail)
    empty = len(re.findall(r'data-t="\w+"[^>]*></', body))
    print("landing: baked uk copy,", empty, "elements still empty")


if __name__ == "__main__":
    run()
