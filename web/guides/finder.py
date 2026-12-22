# Gift finder pages: /<lang>/gifts (pick who, occasion, budget, interests) and one page per
# person / occasion (/<lang>/gifts/<facet>) with the same tool preset. Readable without
# JavaScript (every idea is in the HTML), ItemList + FAQPage + BreadcrumbList JSON-LD.
# Built by build.py, which also lists the pages in sitemap.xml.
import html, json, os, datetime
from gifts import WHO, OCC, INTEREST, BUDGET, TIER, IDEAS, FACETS, H1
from content import APP, TG, SITE, PAGES as GPAGES, UI as GUI

e = html.escape
LANGS = ["uk", "ru", "en"]
FACET_OF = {v: k for k, v in FACETS.items()}  # ("who","kid") -> "kids"

T = {
 "uk": {
  "title": "Підбір подарунка: ідеї за людиною, приводом і бюджетом | Wishpool",
  "desc": "Безкоштовний підбір подарунків: обери, кому, привід, бюджет та інтереси й отримай ідеї з поясненням. Для дівчини, хлопця, мами, тата, колеги, дитини, на день народження, Новий рік, Таємного Санту.",
  "h1": "Підбір подарунка",
  "lead": "Обери, кому подарунок, привід, бюджет і що людина любить, і отримай ідеї, які справді радують. А найточніший подарунок той, що вже є в її вішлисті.",
  "flead": "Ідеї з поясненням, чому вони працюють. Уточни бюджет і що людина любить, а якщо хочеш напевно, попроси вішлист у Wishpool.",
  "fdesc": "{h1}: {n} ідей з поясненням і бюджетом. Підбери за інтересами або попроси вішлист у Wishpool, щоб подарувати точно те, що хочуть.",
  "who": "Кому", "occ": "Привід", "budget": "Бюджет", "int": "Що любить", "any": "Усі",
  "found": "Ідей: ", "reset": "Скинути", "random": "Випадкова ідея", "find": "Шукати", "share": "Поділитися підбіркою", "copied": "Посилання скопійовано",
  "none": "Нічого не знайшлося. Прибери якийсь фільтр.",
  "season": "Зараз у сезоні", "seasons": {"winter": "зима", "spring": "весна", "summer": "літо", "autumn": "осінь"},
  "aiT": "Новинка: Wishpool AI", "aiP": "У застосунку Wishpool тепер допомагає AI: підбирає ідеї за вішлистом друга і збирає набір під твій бюджет.", "aiBtn": "Спробувати",
  "pitchT": "Не вгадуй, а знай",
  "pitch": "Попроси людину зробити вішлист у Wishpool. Бажання додаються за посиланням з будь якого магазину, ти потай бронюєш подарунок, і ніхто не подарує те саме.",
  "get": "Завантажити в App Store", "tg": "Відкрити в Telegram", "home": "Головна", "finder": "Підбір подарунка",
  "byWho": "Кому", "byOcc": "За приводом", "faq": "Часті питання",
  "qa": [
   ["Як вибрати подарунок, який точно сподобається?", "Подумай, чим людина живе зараз: хобі, плани, що вона нещодавно згадувала. Обери привід і бюджет у підборі вище. Найнадійніше попросити вішлист: у Wishpool людина сама додає бажання, а ти бачиш, що їй справді потрібно."],
   ["Як не подарувати те саме, що й інші?", "У Wishpool друзі бронюють бажання потай: заброньоване бачать усі в кімнаті, крім іменинника, тож подарунки не повторюються."],
   ["Що подарувати, якщо бюджет невеликий?", "Постав бюджет «до 800 ₴»: книга, ароматична свічка, іменна ялинкова іграшка, настільна гра, полуниця в шоколаді. А якщо хочеш влучити точно, попроси вішлист у Wishpool."],
  ],
 },
 "ru": {
  "title": "Подбор подарка: идеи по человеку, поводу и бюджету | Wishpool",
  "desc": "Бесплатный подбор подарков: выбери, кому, повод, бюджет и интересы и получи идеи с объяснением. Для девушки, парня, мамы, папы, коллеги, ребёнка, на день рождения, Новый год, Тайного Санту.",
  "h1": "Подбор подарка",
  "lead": "Выбери, кому подарок, повод, бюджет и что человек любит, и получи идеи, которые правда радуют. А самый точный подарок тот, что уже есть в его вишлисте.",
  "flead": "Идеи с объяснением, почему они работают. Уточни бюджет и что человек любит, а если хочешь наверняка, попроси вишлист в Wishpool.",
  "fdesc": "{h1}: {n} идей с объяснением и бюджетом. Подбери по интересам или попроси вишлист в Wishpool, чтобы подарить точно то, что хотят.",
  "who": "Кому", "occ": "Повод", "budget": "Бюджет", "int": "Что любит", "any": "Все",
  "found": "Идей: ", "reset": "Сбросить", "random": "Случайная идея", "find": "Искать", "share": "Поделиться подборкой", "copied": "Ссылка скопирована",
  "none": "Ничего не нашлось. Убери какой нибудь фильтр.",
  "season": "Сейчас в сезоне", "seasons": {"winter": "зима", "spring": "весна", "summer": "лето", "autumn": "осень"},
  "aiT": "Новинка: Wishpool AI", "aiP": "В приложении Wishpool теперь помогает AI: подбирает идеи по вишлисту друга и собирает набор под твой бюджет.", "aiBtn": "Попробовать",
  "pitchT": "Не угадывай, а знай",
  "pitch": "Попроси человека сделать вишлист в Wishpool. Желания добавляются по ссылке из любого магазина, ты втайне бронируешь подарок, и никто не подарит то же самое.",
  "get": "Скачать в App Store", "tg": "Открыть в Telegram", "home": "Главная", "finder": "Подбор подарка",
  "byWho": "Кому", "byOcc": "По поводу", "faq": "Частые вопросы",
  "qa": [
   ["Как выбрать подарок, который точно понравится?", "Подумай, чем человек живёт сейчас: хобби, планы, что он недавно упоминал. Выбери повод и бюджет в подборе выше. Надёжнее всего попросить вишлист: в Wishpool человек сам добавляет желания, а ты видишь, что ему правда нужно."],
   ["Как не подарить то же самое, что и другие?", "В Wishpool друзья бронируют желания втайне: забронированное видят все в комнате, кроме именинника, поэтому подарки не повторяются."],
   ["Что подарить, если бюджет маленький?", "Поставь бюджет «до 20 $»: книга, ароматическая свеча, именная ёлочная игрушка, настольная игра, клубника в шоколаде. А чтобы попасть точно, попроси вишлист в Wishpool."],
  ],
 },
 "en": {
  "title": "Gift finder: ideas by person, occasion and budget | Wishpool",
  "desc": "A free gift finder: pick who it is for, the occasion, your budget and their interests, and get ideas with a reason why. For her, him, mom, dad, colleagues, kids, birthdays, Christmas and Secret Santa.",
  "h1": "Gift finder",
  "lead": "Pick who the gift is for, the occasion, your budget and what they love, and get ideas that really land. The surest gift is the one already on their wishlist.",
  "flead": "Ideas with a reason why they work. Narrow it down by budget and interests, or ask for their Wishpool wishlist to be sure.",
  "fdesc": "{h1}: {n} ideas with a reason and a budget. Filter by interests, or ask for their Wishpool wishlist and give exactly what they want.",
  "who": "Who", "occ": "Occasion", "budget": "Budget", "int": "They love", "any": "Any",
  "found": "Ideas: ", "reset": "Reset", "random": "Surprise me", "find": "Search", "share": "Share this list", "copied": "Link copied",
  "none": "Nothing here. Try removing a filter.",
  "season": "In season now", "seasons": {"winter": "winter", "spring": "spring", "summer": "summer", "autumn": "autumn"},
  "aiT": "New: Wishpool AI", "aiP": "The Wishpool app now has an AI helper: it suggests ideas from your friend's wishlist and builds a set for your budget.", "aiBtn": "Try it",
  "pitchT": "Skip the guessing",
  "pitch": "Ask them to make a wishlist in Wishpool. They add wishes from any shop by link, you reserve a gift in secret, and nobody gives the same thing twice.",
  "get": "Download on the App Store", "tg": "Open in Telegram", "home": "Home", "finder": "Gift finder",
  "byWho": "By person", "byOcc": "By occasion", "faq": "FAQ",
  "qa": [
   ["How do I pick a gift they will really like?", "Think about what they are into right now: hobbies, plans, things they mentioned lately. Set the occasion and budget in the finder above. The surest way is to ask for a wishlist: in Wishpool they add their own wishes, so you see what they actually want."],
   ["How do I avoid giving the same gift as someone else?", "In Wishpool friends reserve wishes in secret: everyone in the room sees what is taken except the person whose birthday it is, so gifts never repeat."],
   ["What can I give on a small budget?", "Set the budget to under $20: a book, a scented candle, a personalised ornament, a board game, chocolate strawberries. To get it exactly right, ask for their Wishpool wishlist."],
  ],
 },
}

CSS = """
@font-face{font-family:Montserrat;font-weight:500;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-500-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:700;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-700-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:800;font-display:swap;src:url(/about/fonts/montserrat-cyrillic-800-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Montserrat;font-weight:500;font-display:swap;src:url(/about/fonts/montserrat-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:Montserrat;font-weight:700;font-display:swap;src:url(/about/fonts/montserrat-latin-700-normal.woff2) format("woff2")}
@font-face{font-family:Montserrat;font-weight:800;font-display:swap;src:url(/about/fonts/montserrat-latin-800-normal.woff2) format("woff2")}
:root{--bg:#15181D;--card:#1E2228;--tile:#252B36;--t2:#AEB7C4;--t3:#8B93A3;--blue:#0A82F9;--line:rgba(255,255,255,.07)}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;background:var(--bg);color:#fff;font:500 16px/1.5 Montserrat,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:#4DA3FF}
header{position:sticky;top:0;z-index:5;background:rgba(21,24,29,.82);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:inset 0 -1px 0 var(--line)}
.bar{max-width:1040px;margin:0 auto;height:64px;padding:0 16px;display:flex;align-items:center;gap:16px}
.logo{display:flex;align-items:center;gap:8px;font-weight:800;color:#fff;text-decoration:none}.logo img{width:32px;height:32px}
.langs{margin-left:auto;display:flex;gap:4px}.langs a{color:var(--t2);text-decoration:none;font-weight:700;font-size:13px;padding:8px}.langs a.on{color:#fff}
.dl{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:999px;background:var(--blue);color:#fff;font-weight:700;font-size:14px;text-decoration:none}
.w{max-width:1040px;margin:0 auto;padding:32px 16px 64px}
.crumbs{font-size:13px;color:var(--t3);margin-bottom:16px}.crumbs a{color:var(--t3);text-decoration:none}
h1{font-weight:800;font-size:40px;line-height:1.1;margin:0 0 12px;letter-spacing:-.02em}
.lead{font-size:18px;color:#DDE3EE;max-width:720px;margin:0 0 24px}
.aibar{display:flex;align-items:center;gap:16px;background:linear-gradient(135deg,#0A3F86,#0A82F9);border-radius:24px;padding:16px 20px;margin:0 0 24px;color:#fff;text-decoration:none}
.aibar img{width:48px;height:48px;flex-shrink:0}
.aibar span{flex:1;font-size:15px;line-height:1.45;color:#E6F0FF}
.aibar b{display:block;font-size:16px;color:#fff;margin-bottom:2px}
.aibar i{font-style:normal;font-weight:700;background:#fff;color:#0A62C8;border-radius:999px;padding:10px 16px;white-space:nowrap;font-size:14px}
@media (max-width:600px){.aibar{flex-wrap:wrap}.aibar i{width:100%;text-align:center}}
h2{font-weight:800;font-size:24px;margin:48px 0 16px}
.panel{background:var(--card);border-radius:24px;padding:16px 24px 24px}
.grp{margin-top:12px}.grp b{display:block;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--t3);margin:0 0 8px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:999px;background:var(--tile);color:#fff;font:600 14px Montserrat,system-ui,sans-serif;border:0;cursor:pointer;text-decoration:none;white-space:nowrap}
.chip:hover{background:#2D3442}.chip.on{background:var(--blue)}
.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:24px 0 16px}.tools .count{font-weight:800;margin-right:auto}
.tools button{height:40px;padding:0 16px;border-radius:999px;border:0;background:var(--tile);color:#fff;font:700 14px Montserrat,system-ui,sans-serif;cursor:pointer}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.idea{background:var(--card);border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:8px;transition:transform .2s}
.idea.hl{animation:hl 1.2s ease}@keyframes hl{0%{box-shadow:0 0 0 2px var(--blue)}100%{box-shadow:0 0 0 2px transparent}}
.idea .st{width:64px;height:64px;object-fit:contain}
.idea h3{font-size:17px;font-weight:800;margin:4px 0 0;line-height:1.25}
.idea p{margin:0;color:var(--t2);font-size:14px;flex:1}
.idea .meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px}
.price{font-weight:800;font-size:14px;letter-spacing:.08em}.price i{font-style:normal;color:#3A4250}
.idea .meta a{font-size:13px;font-weight:700;text-decoration:none;color:#4DA3FF}
.none{color:var(--t2);padding:24px 0}
.season{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px;scrollbar-width:none}.season::-webkit-scrollbar{display:none}
.season .idea{min-width:200px;max-width:200px}
.pitch{margin-top:32px;background:linear-gradient(160deg,#0A5FC0,#0A82F9);border-radius:24px;padding:32px 24px;text-align:center}
.pitch img{width:72px;height:72px}.pitch h2{margin:8px 0}.pitch p{max-width:620px;margin:0 auto 24px;color:#E6F0FF}
.cta{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:52px;padding:0 24px;border-radius:999px;background:#fff;color:#15181D;font-weight:700;text-decoration:none}
.btn.ghost{background:rgba(255,255,255,.16);color:#fff}
.links{display:grid;grid-template-columns:1fr 1fr;gap:24px}.links a{display:block;margin:8px 0;text-decoration:none}
.faq h3{font-size:17px;font-weight:700;margin:20px 0 4px}.faq p{margin:0;color:#C9D0DC}
.toast{position:fixed;left:50%;top:16px;transform:translate(-50%,-80px);background:#2A303B;color:#fff;font-weight:700;padding:12px 20px;border-radius:999px;transition:transform .3s;z-index:9}.toast.in{transform:translate(-50%,0)}
@media(max-width:600px){h1{font-size:30px}.panel{padding:12px 16px 16px}.links{grid-template-columns:1fr}.dl{display:none}
 .chips{flex-wrap:nowrap;overflow-x:auto;margin:0 -16px;padding:0 16px;scrollbar-width:none}.chips::-webkit-scrollbar{display:none}
 .grid{grid-template-columns:1fr 1fr;gap:8px}.idea{padding:12px;border-radius:20px}.idea .st{width:52px;height:52px}.idea h3{font-size:15px}.idea p{font-size:13px}}
"""

JS = r"""
(function(){
var D=window.WPG,L=D.lang,t=D.t,ideas=D.ideas,st=D.state;
var $=function(s){return document.querySelector(s)};
function match(x){
 if(st.who&&x.w.indexOf(st.who)<0)return false;
 if(st.occ&&x.o.indexOf(st.occ)<0)return false;
 if(st.b&&x.p>st.b)return false;
 if(st.i.length&&!st.i.some(function(i){return x.i.indexOf(i)>=0}))return false;
 return true}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function card(x){
 var p='';for(var k=1;k<=4;k++)p+=k<=x.p?t.cur:'<i>'+t.cur+'</i>';
 return '<div class="idea" id="i-'+x.id+'"><img class="st" src="/stickers/'+x.s+'.webp" alt="" loading="lazy" width="64" height="64"><h3>'+esc(x.n)+'</h3><p>'+esc(x.d)+'</p><div class="meta"><span class="price">'+p+'</span><a href="https://www.google.com/search?q='+encodeURIComponent(x.n)+'" target="_blank" rel="nofollow noopener" data-ev="find_'+x.id+'">'+t.find+' ›</a></div></div>'}
function render(){
 var list=ideas.filter(match);
 if(st.i.length)list.sort(function(a,b){return cnt(b)-cnt(a)});
 $('#grid').innerHTML=list.length?list.map(card).join(''):'<div class="none">'+t.none+'</div>';
 $('#count').textContent=t.found+list.length;
 document.querySelectorAll('[data-f]').forEach(function(c){
  var f=c.getAttribute('data-f'),v=c.getAttribute('data-v');
  var on=f==='i'?(v?st.i.indexOf(v)>=0:!st.i.length):String(st[f]||'')===v;
  c.classList.toggle('on',on)});
 var q=[];if(st.who)q.push('who='+st.who);if(st.occ)q.push('occ='+st.occ);if(st.b)q.push('b='+st.b);if(st.i.length)q.push('i='+st.i.join(','));
 try{history.replaceState(null,'',location.pathname+(q.length?'?'+q.join('&'):''))}catch(e){}
 return list}
function cnt(x){return st.i.filter(function(i){return x.i.indexOf(i)>=0}).length}
document.addEventListener('click',function(ev){
 var c=ev.target.closest('[data-f]');if(!c)return;
 ev.preventDefault();var f=c.getAttribute('data-f'),v=c.getAttribute('data-v');
 if(f==='i'){if(!v)st.i=[];else{var k=st.i.indexOf(v);k<0?st.i.push(v):st.i.splice(k,1)}}
 else if(f==='b')st.b=v?+v:0;
 else st[f]=st[f]===v?'':v;
 render()});
$('#reset').onclick=function(){st.who=D.base.who||'';st.occ=D.base.occ||'';st.b=0;st.i=[];render()};
$('#random').onclick=function(){var l=render();if(!l.length)return;var x=l[Math.floor(Math.random()*l.length)],el=document.getElementById('i-'+x.id);
 el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.remove('hl');void el.offsetWidth;el.classList.add('hl')};
$('#share').onclick=function(){var u=location.href;
 if(navigator.share){navigator.share({title:document.title,url:u}).catch(function(){})}
 else if(navigator.clipboard){navigator.clipboard.writeText(u).then(function(){var o=$('#toast');o.textContent=t.copied;o.classList.add('in');setTimeout(function(){o.classList.remove('in')},1600)})}};
var q=new URLSearchParams(location.search);
if(q.get('who'))st.who=q.get('who');if(q.get('occ'))st.occ=q.get('occ');if(q.get('b'))st.b=+q.get('b')||0;if(q.get('i'))st.i=q.get('i').split(',').filter(Boolean);
var s=$('#season');if(s){var m=new Date().getMonth(),se=m<2||m>10?'winter':m<5?'spring':m<8?'summer':'autumn';
 if(se!==D.season){var pick=ideas.filter(function(x){return x.z.indexOf(se)>=0}).slice(0,10);
  if(pick.length){s.innerHTML=pick.map(card).join('');$('#seasonName').textContent=t.seasons[se]}}}
render();
})();
"""

def season_now():
    m = datetime.date.today().month - 1
    return "winter" if m < 2 or m > 10 else "spring" if m < 5 else "summer" if m < 8 else "autumn"

def split(s):
    n, d = s.split("|"); return n, d

def idea_data(lang):
    out = []
    for (iid, stk, tier, who, occ, ints, seas, uk, ru, en) in IDEAS:
        if iid == "wishlist": continue
        n, d = split({"uk": uk, "ru": ru, "en": en}[lang])
        out.append({"id": iid, "s": stk, "p": tier, "w": who, "o": occ, "i": ints, "z": seas, "n": n, "d": d})
    return out

def card(x, lang):
    cur = TIER[lang]
    p = "".join(cur if k <= x["p"] else f"<i>{cur}</i>" for k in range(1, 5))
    q = e(x["n"]).replace(" ", "+")
    return (f'<div class="idea" id="i-{x["id"]}"><img class="st" src="/stickers/{x["s"]}.webp" alt="" loading="lazy" width="64" height="64">'
            f'<h3>{e(x["n"])}</h3><p>{e(x["d"])}</p><div class="meta"><span class="price">{p}</span>'
            f'<a href="https://www.google.com/search?q={q}" target="_blank" rel="nofollow noopener" data-ev="find_{x["id"]}">{e(T[lang]["find"])} ›</a></div></div>')

def page(lang, facet=None):
    t = T[lang]
    ideas = idea_data(lang)
    base = {}
    if facet:
        kind, val = FACETS[facet]; base[kind] = val
    shown = [x for x in ideas if (not base.get("who") or base["who"] in x["w"]) and (not base.get("occ") or base["occ"] in x["o"])]
    path = f"/{lang}/gifts" + (f"/{facet}" if facet else "")
    url = SITE + path
    h1 = H1[facet][lang] if facet else t["h1"]
    title = f"{h1}: {len(shown)} {'ідей' if lang == 'uk' else 'идей' if lang == 'ru' else 'ideas'} | Wishpool" if facet else t["title"]
    desc = t["fdesc"].format(h1=h1, n=len(shown)) if facet else t["desc"]
    lead = t["flead"] if facet else t["lead"]

    def chip(f, v, label, href=None):
        on = (f == "who" and base.get("who") == v) or (f == "occ" and base.get("occ") == v) or (v == "" and f in ("b", "i"))
        tag = "a" if href else "button"
        h = f' href="{href}"' if href else ' type="button"'
        return f'<{tag} class="chip{" on" if on else ""}"{h} data-f="{f}" data-v="{v}" data-ev="f_{f}_{v or "any"}">{e(label)}</{tag}>'

    who_chips = chip("who", "", t["any"], f"/{lang}/gifts") + "".join(
        chip("who", k, v[lang], f"/{lang}/gifts/{FACET_OF[('who', k)]}") for k, v in WHO.items())
    occ_chips = chip("occ", "", t["any"], f"/{lang}/gifts") + "".join(
        chip("occ", k, v[lang], f"/{lang}/gifts/{FACET_OF[('occ', k)]}") for k, v in OCC.items())
    b_chips = "".join(chip("b", "" if k == 4 else str(k), v[lang]) for k, v in BUDGET.items())
    i_chips = chip("i", "", t["any"]) + "".join(chip("i", k, v[lang]) for k, v in INTEREST.items())

    se = season_now()
    season_html = ""
    if not facet:
        pick = [x for x in ideas if se in x["z"]][:10]
        season_html = (f'<h2>{e(t["season"])}: <span id="seasonName">{e(t["seasons"][se])}</span></h2>'
                       f'<div class="season" id="season">{"".join(card(x, lang) for x in pick)}</div>')

    alts = "".join(f'<link rel="alternate" hreflang="{l}" href="{SITE}/{l}/gifts{"/" + facet if facet else ""}" />\n' for l in LANGS)
    alts += f'<link rel="alternate" hreflang="x-default" href="{SITE}/en/gifts{"/" + facet if facet else ""}" />\n'
    crumbs = [{"@type": "ListItem", "position": 1, "name": "Wishpool", "item": f"{SITE}/about?lang={lang}"},
              {"@type": "ListItem", "position": 2, "name": t["finder"], "item": f"{SITE}/{lang}/gifts"}]
    if facet:
        crumbs.append({"@type": "ListItem", "position": 3, "name": h1, "item": url})
    ld = [
        {"@context": "https://schema.org", "@type": "ItemList", "name": h1, "inLanguage": lang, "numberOfItems": len(shown),
         "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": x["n"], "description": x["d"]} for i, x in enumerate(shown)]},
        {"@context": "https://schema.org", "@type": "FAQPage", "inLanguage": lang,
         "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in t["qa"]]},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": crumbs},
    ]
    data = {"lang": lang, "season": se, "base": base,
            "state": {"who": base.get("who", ""), "occ": base.get("occ", ""), "b": 0, "i": []},
            "t": {"cur": TIER[lang], "find": t["find"], "found": t["found"], "none": t["none"], "copied": t["copied"], "seasons": t["seasons"]},
            "ideas": ideas}

    who_links = "".join(f'<a href="/{lang}/gifts/{f}">{e(H1[f][lang])}</a>' for f, (k, _) in FACETS.items() if k == "who" and f != facet)
    guide_links = "".join(f'<a href="/{lang}/{s}">{e(GUI[lang]["names"][s])}</a>' for s in GPAGES)
    occ_links = "".join(f'<a href="/{lang}/gifts/{f}">{e(H1[f][lang])}</a>' for f, (k, _) in FACETS.items() if k == "occ" and f != facet)
    crumb_html = f'<div class="crumbs"><a href="/about?lang={lang}">Wishpool</a> › ' + (
        f'<a href="/{lang}/gifts">{e(t["finder"])}</a> › {e(h1)}' if facet else e(t["finder"])) + "</div>"
    langs = "".join(f'<a href="/{l}/gifts{"/" + facet if facet else ""}" hreflang="{l}" class="{"on" if l == lang else ""}">{l.upper()}</a>' for l in LANGS)

    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}" />
<link rel="canonical" href="{url}" />
{alts}<meta name="apple-itunes-app" content="app-id=6825104468" />
<meta property="og:type" content="website" />
<meta property="og:url" content="{url}" />
<meta property="og:title" content="{e(h1)}" />
<meta property="og:description" content="{e(desc)}" />
<meta property="og:image" content="{SITE}/about/og3.jpg" />
<meta name="theme-color" content="#15181D" />
<link rel="icon" href="/about/logo.png" />
<link rel="apple-touch-icon" href="/about/apple-touch-icon.png" />
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body>
<header><div class="bar"><a class="logo" href="/about?lang={lang}"><img src="/about/logo.png" alt="" />Wishpool</a><nav class="langs">{langs}</nav><a class="dl" href="{APP}" data-ev="appstore_header">{e(t["get"])}</a></div></header>
<main class="w">
{crumb_html}
<h1>{e(h1)}</h1>
<p class="lead">{e(lead)}</p>
<a class="aibar" href="{APP}" data-ev="appstore_ai"><img src="/about/ai-star.webp" alt="" width="48" height="48" /><span><b>{e(t["aiT"])}</b>{e(t["aiP"])}</span><i>{e(t["aiBtn"])} ›</i></a>
<div class="panel">
<div class="grp"><b>{e(t["who"])}</b><div class="chips">{who_chips}</div></div>
<div class="grp"><b>{e(t["occ"])}</b><div class="chips">{occ_chips}</div></div>
<div class="grp"><b>{e(t["budget"])}</b><div class="chips">{b_chips}</div></div>
<div class="grp"><b>{e(t["int"])}</b><div class="chips">{i_chips}</div></div>
</div>
<div class="tools"><span class="count" id="count">{e(t["found"])}{len(shown)}</span><button type="button" id="random" data-ev="f_random">{e(t["random"])}</button><button type="button" id="share" data-ev="f_share">{e(t["share"])}</button><button type="button" id="reset" data-ev="f_reset">{e(t["reset"])}</button></div>
<div class="grid" id="grid">{"".join(card(x, lang) for x in shown)}</div>
<section class="pitch" id="pitch"><img src="/stickers/gift.webp" alt="" width="72" height="72" /><h2>{e(t["pitchT"])}</h2><p>{e(t["pitch"])}</p>
<div class="cta"><a class="btn" href="{APP}" data-ev="appstore_pitch">{e(t["get"])}</a><a class="btn ghost" href="{TG}" data-ev="telegram_pitch">{e(t["tg"])}</a></div></section>
{season_html}
<h2>{e(t["faq"])}</h2><div class="faq">{"".join(f"<h3>{e(q)}</h3><p>{e(a)}</p>" for q, a in t["qa"])}</div>
<div class="links"><div><h2>{e(t["byWho"])}</h2>{who_links}</div><div><h2>{e(t["byOcc"])}</h2>{occ_links}</div></div>
<div class="links"><div><h2>{e(GUI[lang]["more"])}</h2>{guide_links}</div></div>
</main>
<div class="toast" id="toast"></div>
<script>window.WPG={json.dumps(data, ensure_ascii=False)};</script>
<script>{JS}</script>
<script src="/site.js" defer></script>
</body>
</html>
"""

def build(out):
    urls = []
    for lang in LANGS:
        for facet in [None] + list(FACETS):
            d = os.path.join(out, lang, "gifts", *( [facet] if facet else [] ))
            os.makedirs(d, exist_ok=True)
            open(os.path.join(d, "index.html"), "w").write(page(lang, facet))
            urls.append(f"gifts/{facet}" if facet else "gifts")
    return sorted(set(urls), key=lambda u: (u != "gifts", u))
