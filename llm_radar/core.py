from __future__ import annotations

import argparse
import concurrent.futures
import csv
import datetime as dt
import difflib
import email.utils
import hashlib
import html
import json
import math
import os
import re
import sys
import unicodedata
import urllib.parse as urlparse
import urllib.request as request
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass, replace
from html.parser import HTMLParser
from pathlib import Path

UTC = dt.timezone.utc
LOCAL = dt.timezone(dt.timedelta(hours=8))
ROOT = Path(__file__).resolve().parent.parent
REPO = "https://github.com/lululu123890/llm-daily-radar"
SITE = "https://lululu123890.github.io/llm-daily-radar/"
MAX_BYTES = 8 * 1024 * 1024
MAX_AGE_DAYS = 2
FALLBACK_HOUR = 21  # UTC+8; wait for same-day releases before using recent news

# A model-specific anchor is required; generic AI marketing is not enough.
ANCHORS = re.compile(
    r"\b(?:llms?|large language models?|language models?|foundation models?|"
    r"frontier models?|generative ai|multimodal|audio language|speech language|"
    r"gpt(?:-[\w.]+)?|chatgpt|gemini|claude|qwen|llama|deepseek|mistral|gemma|"
    r"whisper|kimi|grok|lfm\d*|olmo|phi-\d|agentic ai|reasoning models?)\b"
    r"|大语言模型|大模型|多模态|生成式人工智能",
    re.I,
)
TAGS = {
    "语音音频": r"\b(?:speech|audio|voice|asr|tts|spoken|whisper|full.duplex)\b|语音|音频|声学",
    "多模态": r"\b(?:multimodal|vision|video|image|visual|omni)\b|多模态|视觉|视频",
    "模型发布": r"\b(?:introducing|announce|release[ds]?|launch(?:es|ed)?|checkpoint|model card|version)\b|发布|开源",
    "推理智能体": r"\b(?:reasoning|agent(?:s|ic)?|inference|tool calling|tool-use|planning|test-time)\b|推理|智能体|工具调用",
    "训练与数据": r"\b(?:train(?:ing|ed)?|fine.tun(?:e|ing)|dataset|distill|supervision|alignment|rlhf|pretrain)\b|训练|数据|微调|蒸馏",
    "安全与评测": r"\b(?:safety|security|benchmark|eval(?:uation|s)?|robust(?:ness)?|red.team|guardrails?|safeguards?|cryptanalysis)\b|安全|评测|鲁棒",
    "开源与部署": r"\b(?:open.source|open.weight|quantiz|deploy|efficient|latency|speed|throughput|on.device|edge|dflash)\b|开源|部署|量化",
    "应用与产品": r"\b(?:app|product|api|assistant|enterprise|chatgpt|copilot|workflow)\b|应用|产品",
}
REFLECTIONS = {
    "语音音频": "从语音模型视角：关注实时延迟、打断恢复、跨语言识别、噪声鲁棒性和真实音频的评测协议。可把这些指标变成独立的小型对照实验。",
    "多模态": "关注模态间对齐、消融对照和跨模态冲突，而不只看总体分数；先核对实际输入与评价口径是否相同。",
    "模型发布": "先检查模型卡、权重/接口可用性、许可证以及评测条件。若要复现，应锁定版本并建立同口径基线，避免直接比较厂商宣传分数。",
    "推理智能体": "关注准确率与计算成本的权衡：固定输入与工具权限，分别记录成功率、延迟、token 消耗，以及失败模式。",
    "训练与数据": "重点核查数据来源、训练与选型隔离、监督量是否匹配。对方法收益最好做可复现的消融，而不是直接接受总体提升。",
    "安全与评测": "先确定测试集与真实应用的对应关系，报告分组错误与不确定性；不要将单个指标等同于模型安全性或普遍能力。",
    "开源与部署": "部署时同时记录实际延迟、显存、吞吐、许可证和精度变化；使用同硬件和固定解码设定对比才有说服力。",
    "应用与产品": "考虑功能能否解决真实任务，以及可用性、可靠性和成本的取舍；产品演示不是独立算法评测。",
    "其他研究": "把新闻当作线索，阅读原文与方法，明确可验证的假设、基线和测量指标，再决定是否值得复现。",
}
TRACK = {"fbclid", "gclid", "ref", "source", "mc_cid", "mc_eid"}

@dataclass(frozen=True)
class Article:
    title: str
    url: str
    published: str
    source: str
    source_id: str
    kind: str
    weight: int
    description: str = ""
    date_basis: str = "published"

def clean_text(value: str) -> str:
    value = re.sub(r"<[^>]*>", " ", html.unescape(value or ""))
    return " ".join(value.split())

def normalize_title(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold()
    return " ".join(re.findall(r"[\w]+", value))

def canonical_url(value: str) -> str:
    try:
        p = urlparse.urlsplit(value.strip())
        if p.scheme.lower() != "https" or not p.hostname or p.username or p.password:
            return ""
        if p.port not in (None, 443):
            return ""
        trim = [(k, v) for k, v in urlparse.parse_qsl(p.query, keep_blank_values=True)
                if not k.casefold().startswith("utm_") and k.casefold() not in TRACK]
        path = p.path.rstrip("/") or "/"
        return urlparse.urlunsplit(("https", p.netloc.lower(), path, urlparse.urlencode(sorted(trim)), ""))
    except ValueError:
        return ""

def parse_date(value: str) -> dt.datetime | None:
    if not value:
        return None
    try:
        d = email.utils.parsedate_to_datetime(value)
    except (ValueError, TypeError, OverflowError):
        try:
            d = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        except (ValueError, TypeError):
            return None
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=UTC)
    return d.astimezone(UTC)

def field(element, *names):
    for name in names:
        f = element.find(name)
        if f is None:
            f = element.find("{*}" + name)
        if f is not None:
            s = "".join(f.itertext()).strip()
            if s:
                return s
    return ""

def parse_feed(xml: bytes, source: dict) -> list[Article]:
    # ElementTree does not resolve external entities. Reject DTDs outright.
    if len(xml) > MAX_BYTES or b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise ValueError("feed is too large or contains DTD/entity declarations")
    root = ET.fromstring(xml)
    items = root.findall("./channel/item") or root.findall("{*}entry") or root.findall("{*}item")
    if not items and root.tag.rsplit("}", 1)[-1].lower() not in ("rss", "feed", "rdf"):
        raise ValueError("not an RSS or Atom feed")
    articles = []
    for item in items:
        title = clean_text(field(item, "title"))
        raw_link = field(item, "link")
        if not raw_link:
            for node in item.findall("{*}link"):
                if node.attrib.get("rel", "alternate") == "alternate" and node.attrib.get("href"):
                    raw_link = node.attrib["href"]
                    break
        link = canonical_url(urlparse.urljoin(source["url"], raw_link)) if raw_link else ""
        if not link:
            link = canonical_url(field(item, "guid", "id"))
        # An Atom updated timestamp may merely be an edit to an old article.
        original = field(item, "pubDate", "published", "date")
        date_basis = "published" if original else "updated_only"
        date = parse_date(original or field(item, "updated"))
        if not title or not link or not date:
            continue
        desc = clean_text(field(item, "description", "summary", "content"))
        articles.append(Article(title[:350], link, date.isoformat(), source["name"],
                                source["id"], source["kind"], int(source["weight"]), desc[:6000], date_basis))
    return articles

def fetch_one(source: dict):
    try:
        req = request.Request(source["url"], headers={
            "User-Agent": "LLMDailyRadar/0.1 (public RSS reader; metadata only)",
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
        })
        with request.urlopen(req, timeout=15) as response:
            if not canonical_url(response.geturl()):
                raise ValueError("redirected outside HTTPS")
            data = response.read(MAX_BYTES + 1)
        rows = parse_feed(data, source)
        return rows, {"source": source["name"], "ok": True, "parsed": len(rows)}
    except Exception as e:
        # Do not publish raw error bodies or environment details.
        return [], {"source": source["name"], "ok": False, "error": type(e).__name__}

class MetadataParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.description = ""
        self.priority = 0
    def handle_starttag(self, tag, attrs):
        if tag != "meta":
            return
        a = dict(attrs)
        k = (a.get("property") or a.get("name") or "").casefold()
        priority = {"og:description": 3, "description": 2, "twitter:description": 1}.get(k, 0)
        if priority > self.priority and a.get("content"):
            self.description = clean_text(a["content"])
            self.priority = priority


def article_metadata(article: Article, sources: list[dict]):
    # Only the selected official same-host link, not arbitrary feed-provided URLs.
    if article.description or article.kind != "official":
        return article
    source = next((s for s in sources if s["id"] == article.source_id), None)
    if not source:
        return article
    host = urlparse.urlsplit(source["url"]).hostname
    if urlparse.urlsplit(article.url).hostname != host:
        return article
    class SameOrigin(request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            if not canonical_url(newurl) or urlparse.urlsplit(newurl).hostname != host:
                raise ValueError("off-origin redirect refused")
            return super().redirect_request(req, fp, code, msg, headers, newurl)
    try:
        opener = request.build_opener(SameOrigin())
        req = request.Request(article.url, headers={"User-Agent":"LLMDailyRadar/0.1 (public metadata only)"})
        with opener.open(req, timeout=8) as response:
            page = response.read(350_000).decode("utf-8", "replace")
        parser = MetadataParser()
        parser.feed(page)
        return replace(article, description=parser.description[:1000]) if parser.description else article
    except Exception:
        return article

def fetch_all(sources: list[dict]):
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(sources) or 1)) as pool:
        batches = list(pool.map(fetch_one, sources))
    return [entry for rows, _ in batches for entry in rows], [status for _, status in batches]

def classify(article: Article) -> tuple[list[str], list[str]]:
    body = article.title + " " + article.description
    tags = [name for name, pattern in TAGS.items() if re.search(pattern, article.title, re.I)]
    if not tags:
        tags = [name for name, pattern in TAGS.items() if re.search(pattern, body, re.I)][:3]
    terms = []
    for match in ANCHORS.finditer(body):
        term = match.group(0)
        if term.casefold() not in [x.casefold() for x in terms]:
            terms.append(term)
    return (tags[:4] or ["其他研究"]), terms[:8]

def titles_similar(a, b):
    a, b = normalize_title(a), normalize_title(b)
    if not a or not b:
        return False
    if a == b:
        return True
    if min(len(a), len(b)) < 24:
        return False
    sa, sb = set(a.split()), set(b.split())
    jaccard = len(sa & sb) / max(1, len(sa | sb))
    return jaccard >= 0.83 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.86

def rank_candidates(articles: list[Article], history: list[dict], now: dt.datetime, *, allow_recent=True):
    used_urls = {x["url"] for x in history}
    prior_titles = [x["title"] for x in history]
    recent_sources = Counter(x["source_id"] for x in history[-7:])
    scored = []
    for a in articles:
        date = parse_date(a.published)
        if not date or a.date_basis != "published":
            continue
        age = (now.astimezone(UTC) - date).total_seconds() / 86400
        if age < 0 or age > MAX_AGE_DAYS:
            continue
        if not allow_recent and date.astimezone(LOCAL).date() != now.astimezone(LOCAL).date():
            continue
        if a.url in used_urls or any(titles_similar(a.title, t) for t in prior_titles):
            continue
        title_match = bool(ANCHORS.search(a.title))
        if not title_match and not ANCHORS.search(a.description):
            continue
        tags, terms = classify(a)
        # Transparent ranking: title relevance, recency, primary-source weight,
        # topic evidence, with a small recent-source diversity penalty.
        points = {
            "relevance": 5 if title_match else 2,
            "recency": round(6 * math.exp(-max(0, age) / 3), 3),
            "source": a.weight,
            "topic": min(2, len(tags) * 0.5),
            "diversity": -0.3 * min(4, recent_sources[a.source_id]),
        }
        scored.append((a, tags, terms, points, round(sum(points.values()), 3), age))
    # Calendar date outranks source and score. In each newest date tier,
    # prefer official releases; a same-day preprint outranks yesterday's blog.
    if not scored:
        return []
    latest_day = max(parse_date(x[0].published).astimezone(LOCAL).date() for x in scored)
    newest = [x for x in scored if parse_date(x[0].published).astimezone(LOCAL).date() == latest_day]
    official = [x for x in newest if x[0].kind == "official"]
    pool = official or newest
    pool.sort(key=lambda x: (-x[4], x[-1], x[0].url))
    unique = []
    for x in pool:
        if not any(x[0].url == y[0].url or titles_similar(x[0].title, y[0].title) for y in unique):
            unique.append(x)
    return unique

def short_evidence(value):
    # Publisher-supplied description may be absent. Keep a tiny attributed
    # excerpt, never copy body/abstract. Limit 18 whitespace words / 100 chars.
    text = clean_text(value)
    if not text:
        return ""
    words = text.split()
    short = " ".join(words[:18])
    if len(short) > 100:
        short = short[:100].rstrip()
    return short + ("…" if short != text else "")

def digest_record(chosen, day, candidate_count):
    a, tags, terms, points, score, age = chosen
    kind = "研究预印本" if a.kind == "preprint" else "官方来源动态"
    term_text = "、".join(terms[:4]) or "大模型"
    record = {
        "id": hashlib.sha256(a.url.encode()).hexdigest()[:16],
        "day": day, "published": a.published, "title": a.title,
        "publication_day": parse_date(a.published).astimezone(LOCAL).date().isoformat(),
        "freshness": "same_day" if parse_date(a.published).astimezone(LOCAL).date().isoformat() == day else "recent_fallback",
        "date_basis": a.date_basis,
        "url": a.url, "source": a.source, "source_id": a.source_id,
        "kind": kind, "tags": tags, "keywords": terms,
        "summary": f"{a.source} 的{kind}；核心主题为{'、'.join(tags)}，相关概念：{term_text}。原文标题与发布日期见记录，具体结论须核对发布方资料。",
        "evidence": short_evidence(a.description),
        "reflection": REFLECTIONS.get(tags[0], REFLECTIONS["其他研究"]),
        "summary_method": "透明规则：基于标题与RSS元数据提取主题；非全文摘要",
        "score": score, "score_breakdown": points,
        "candidate_count": candidate_count, "age_days_at_selection": round(age, 2),
    }
    return record

def load_json(path, default):
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default

def atomic_write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(text, encoding="utf-8")
    os.replace(temp, path)

def save_json(path, value):
    atomic_write(path, json.dumps(value, ensure_ascii=False, indent=2) + "\n")

def md_escape(text):
    return html.escape(str(text)).replace("|", "\\|").replace("\n", " ").replace("[", "\\[").replace("]", "\\]")

def search(history, query="", tag=None, source=None):
    terms = [x.casefold() for x in query.split() if x.strip()]
    rows = []
    for item in reversed(history):
        if tag and tag not in item["tags"]:
            continue
        if source and source.casefold() != item["source"].casefold():
            continue
        content = " ".join([item["title"], item.get("title_zh",""), item["summary"], item["reflection"], item["source"],
                            " ".join(item["tags"]), " ".join(item["keywords"])]).casefold()
        if all(t in content for t in terms):
            rows.append(item)
    return rows

def stats(history):
    return {"total": len(history),
            "by_tag": dict(Counter(t for x in history for t in x["tags"])),
            "by_source": dict(Counter(x["source"] for x in history)),
            "by_month": dict(Counter(x["day"][:7] for x in history))}

def render(root, history, health):
    latest = history[-1] if history else None
    out = ["# 大模型每日新闻 · LLM Daily Radar", "",
           "每日精选一条有来源的大模型动态；新闻发布日期与收录日期分开记录。", "",
           f"共收录 **{len(history)}** 条。 [交互检索](docs/index.html) · [数据 JSON](data/news.json) · [RSS](docs/feed.xml)", ""]
    if latest:
        out += [f"## 最新精选 · {latest['day']}", "",
                f"[{md_escape(latest['title'])}](<{latest['url']}>)",
                f"- 来源：{md_escape(latest['source'])} ｜ {latest['kind']} ｜ 发布日期（UTC+8） {parse_date(latest['published']).astimezone(LOCAL).date().isoformat()}",
                f"- 分类：{' / '.join(latest['tags'])}",
                f"- 自动摘要：{md_escape(latest['summary'])}",
                f"- 研究感悟（自动建议，非事实）：{md_escape(latest['reflection'])}", ""]
    out += ["## 历史归档", "", "| 收录日期 | 来源 | 标题 | 分类 |", "|---|---|---|---|"]
    for x in reversed(history):
        out.append(f"| {x['day']} | {md_escape(x['source'])} | [{md_escape(x['title'])}](<{x['url']}>) | {' / '.join(x['tags'])} |")
    atomic_write(root/"NEWS.md", "\n".join(out) + "\n")
    with (root/"docs"/"news.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["collection_date", "published_utc", "source", "kind", "title", "tags", "summary", "reflection", "url"])
        for x in reversed(history):
            # Prevent CSV formula execution when opened in spreadsheets.
            values = [x["day"], x["published"], x["source"], x["kind"], x["title"],
                      ";".join(x["tags"]), x["summary"], x["reflection"], x["url"]]
            writer.writerow([("'" + str(v)) if str(v).startswith(("=", "+", "-", "@", "\t", "\r")) else v for v in values])
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    for k, v in {"title":"LLM Daily Radar", "link":SITE, "description":"Daily curated model-related news, source-linked and archived.", "language":"zh-cn"}.items():
        ET.SubElement(channel, k).text = v
    for x in reversed(history[-60:]):
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = x["title"]
        ET.SubElement(item, "link").text = x["url"]
        ET.SubElement(item, "guid", {"isPermaLink": "false"}).text = x["id"]
        ET.SubElement(item, "pubDate").text = email.utils.format_datetime(parse_date(x["published"]))
        ET.SubElement(item, "description").text = x["summary"]
        for tag in x["tags"]:
            ET.SubElement(item, "category").text = tag
    atomic_write(root/"docs"/"feed.xml", '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(rss, encoding="unicode"))
    package = {"news": history, "health": health, "stats": stats(history)}
    safe_json = json.dumps(package, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    template = (root/"dashboard.template.html").read_text(encoding="utf-8-sig")
    atomic_write(root/"docs"/"index.html", template.replace("{{RADAR_DATA}}", safe_json))
    save_json(root/"docs"/"news.json", package)
    atomic_write(root/"docs"/".nojekyll", "")

def update(root, now=None, dry_run=False, fetcher=fetch_all):
    now = now or dt.datetime.now(UTC)
    day = now.astimezone(LOCAL).date().isoformat()
    history = load_json(root/"data"/"news.json", [])
    existing = next((x for x in history if x["day"] == day), None)
    if existing:
        return {"status": "already_collected", "day": day, "news": existing}
    sources = load_json(root/"sources.json", [])
    articles, statuses = fetcher(sources)
    allow_recent = now.astimezone(LOCAL).hour >= FALLBACK_HOUR
    ranked = rank_candidates(articles, history, now, allow_recent=allow_recent)
    if ranked:
        a, tags, terms, points, score, age = ranked[0]
        # Do not fetch extra metadata during a fixture test; only live collection.
        if fetcher is fetch_all:
            a = article_metadata(a, sources)
            tags, terms = classify(a)
        selected = digest_record((a,tags,terms,points,score,age), day, len(ranked))
    else:
        selected = None
    all_failed = bool(statuses) and not any(s.get("ok") for s in statuses)
    status = ("selected" if selected else "sources_failed" if all_failed
              else "no_eligible_news" if allow_recent else "awaiting_same_day_news")
    health = {"checked_at_utc": now.astimezone(UTC).isoformat(), "day": day,
              "status": status, "policy": "same_day_first_48h_fallback",
              "phase": "evening_fallback" if allow_recent else "same_day_only",
              "sources": [{
                  k: v for k, v in s.items() if k in ("source", "ok", "parsed", "error")
              } for s in statuses], "parsed": len(articles), "eligible": len(ranked)}
    if not dry_run:
        if selected:
            history.append(selected)
        save_json(root/"data"/"news.json", history)
        save_json(root/"data"/"health.json", health)
        render(root, history, health)
    return {"status": health["status"], "day": day, "news": selected, "health": health}

def main(argv=None):
    parser = argparse.ArgumentParser(description="LLM Daily Radar: one source-linked story per UTC+8 calendar day")
    parser.add_argument("--root", type=Path, default=ROOT, help="project/data directory")
    commands = parser.add_subparsers(dest="command", required=True)
    u = commands.add_parser("update", help="collect new item and render outputs")
    u.add_argument("--dry-run", action="store_true", help="do not write files")
    q = commands.add_parser("search", help="find records by keywords")
    q.add_argument("query", nargs="?", default="")
    q.add_argument("--tag")
    q.add_argument("--source")
    e = commands.add_parser("enrich", help="optional local Ollama enrichment of latest item")
    e.add_argument("--model", required=True, help="already installed local Ollama model")
    commands.add_parser("stats")
    commands.add_parser("render", help="rebuild static outputs without fetching")
    args = parser.parse_args(argv)
    root = args.root
    if args.command == "enrich":
        from .enrich import enrich
        result = enrich(root, args.model)
    elif args.command == "update":
        result = update(root, dry_run=args.dry_run)
    else:
        history = load_json(root/"data"/"news.json", [])
        if args.command == "search":
            result = search(history, args.query, args.tag, args.source)
        elif args.command == "stats":
            result = stats(history)
        else:
            render(root, history, load_json(root/"data"/"health.json", {}))
            result = {"status": "rendered", "articles": len(history)}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0



