import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from llm_radar import core

NOW = dt.datetime(2026, 12, 30, 14, 0, tzinfo=core.UTC)
SOURCE = {"id":"lab","name":"Lab","url":"https://example.org/feed","kind":"official","weight":3}

def article(title="New Gemini multimodal model", url="https://example.org/model", age=1, kind="official", desc="Speech and audio model with a benchmark."):
    return core.Article(title,url,(NOW-dt.timedelta(days=age)).isoformat(),"Lab","lab",kind,3,desc)

class RadarTests(unittest.TestCase):
    def test_url_canonicalization(self):
        self.assertEqual(core.canonical_url("https://Example.org/a/?utm_source=x&k=2#section"),"https://example.org/a?k=2")
        self.assertEqual(core.canonical_url("javascript:alert(1)"),"")
        self.assertEqual(core.canonical_url("https://a:b@example.org/"),"")
    def test_rss(self):
        xml=b'<rss version="2.0"><channel><item><title>Gemini update</title><link>https://example.org/g?utm_source=x</link><pubDate>Tue, 29 Dec 2026 12:00:00 GMT</pubDate><description>&lt;p&gt;audio test&lt;/p&gt;</description></item><item><title>Missing date</title></item></channel></rss>'
        rows=core.parse_feed(xml,SOURCE)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0].url,"https://example.org/g")
        self.assertEqual(rows[0].description,"audio test")
    def test_atom(self):
        xml=b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>GPT launch</title><link rel="self" href="https://example.org/feed"/><link rel="alternate" href="/launch"/><updated>2026-12-29T12:00:00Z</updated><summary>New model</summary></entry></feed>'
        row=core.parse_feed(xml,SOURCE)[0]
        self.assertEqual(row.url,"https://example.org/launch")
        self.assertEqual(row.date_basis,"updated_only")
        self.assertEqual(core.rank_candidates([row],[],NOW),[])
    def test_reject_dtd(self):
        with self.assertRaises(ValueError):core.parse_feed(b'<!DOCTYPE rss [<!ENTITY x "x">]><rss/>',SOURCE)
    def test_not_html(self):
        with self.assertRaises(ValueError):core.parse_feed(b'<html></html>',SOURCE)
    def test_date(self):
        self.assertIsNone(core.parse_date("not a date"))
        self.assertEqual(core.parse_date("2026-12-30T08:00:00+08:00").hour,0)
    def test_categories(self):
        tags,terms=core.classify(article("New Whisper speech audio benchmark"))
        self.assertIn("语音音频",tags)
        self.assertIn("安全与评测",tags)
        self.assertIn("Whisper",terms)
    def test_freshness_and_scope(self):
        old=article(age=15)
        future=article(age=-1)
        irrelevant=article("New office building",desc="Office photos")
        hit=article()
        ranked=core.rank_candidates([old,future,irrelevant,hit],[],NOW)
        self.assertEqual(len(ranked),1)
        self.assertEqual(ranked[0][0],hit)
    def test_dedup_and_preprint_fallback(self):
        a=article()
        row=core.digest_record(core.rank_candidates([a],[],NOW)[0],"2026-12-29",1)
        duplicate=article("New Gemini multimodal model","https://example.org/mirror")
        paper=article("LLM reasoning research","https://arxiv.org/abs/123",kind="preprint")
        ranked=core.rank_candidates([a,duplicate,paper],[row],NOW)
        self.assertEqual(len(ranked),1)
        self.assertEqual(ranked[0][0],paper)
    def test_prefer_same_day_even_over_older_official(self):
        a=article(age=1)
        paper=article("LLM reasoning paper","https://arxiv.org/abs/1",age=0,kind="preprint")
        self.assertEqual(core.rank_candidates([paper,a],[],NOW)[0][0],paper)
    def test_same_day_official_over_preprint(self):
        a=article(age=.1)
        paper=article("LLM reasoning research","https://arxiv.org/abs/1",age=0,kind="preprint")
        self.assertEqual(core.rank_candidates([paper,a],[],NOW)[0][0],a)
    def test_utc_plus_8_boundary_and_48_hour_limit(self):
        now=dt.datetime(2026,12,30,17,tzinfo=core.UTC) # Dec 31, 01:00 UTC+8
        a=core.Article("GPT update","https://example.org/a","2026-12-30T16:00:00+00:00","Lab","lab","official",3)
        b=core.Article("Gemini news","https://example.org/b","2026-12-30T15:59:59+00:00","Lab","lab","official",3)
        self.assertEqual([x[0] for x in core.rank_candidates([a,b],[],now,allow_recent=False)],[a])
        self.assertEqual(core.rank_candidates([article(age=3)],[],NOW),[])
        self.assertEqual(core.digest_record(core.rank_candidates([a],[],now)[0],"2026-12-31",1)["freshness"],"same_day")
    def test_morning_waits_even_if_recent_available(self):
        morning=dt.datetime(2026,12,30,1,tzinfo=core.UTC)
        a=article(age=1)
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            (root/"docs").mkdir()
            (root/"dashboard.template.html").write_text("{{RADAR_DATA}}")
            fetch=lambda _:([a],[{"source":"Lab","ok":True,"parsed":1}])
            wait=core.update(root,morning,fetcher=fetch)
            self.assertEqual(wait["status"],"awaiting_same_day_news")
            self.assertEqual(core.load_json(root/"data"/"news.json",[]),[])
            late=core.update(root,NOW,fetcher=fetch)
            self.assertEqual(late["status"],"selected")
            self.assertEqual(late["news"]["freshness"],"recent_fallback")
    def test_all_sources_failed_distinct_from_no_news(self):
        result=core.update(Path("unused"),NOW,dry_run=True,fetcher=lambda _: ([],[{"source":"Lab","ok":False,"error":"HTTPError"}]))
        self.assertEqual(result["status"],"sources_failed")
    def test_determinism(self):
        a,b=article(),article("GPT launch","https://example.org/gpt")
        one=core.rank_candidates([a,b],[],NOW)
        two=core.rank_candidates([b,a],[],NOW)
        self.assertEqual(one,two)
    def test_evidence_limit(self):
        e=core.short_evidence("word "*40)
        self.assertLessEqual(len(e.split()),18)
        self.assertLessEqual(len(e),101)
    def test_update_idempotent_and_safe_render(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); (root/"data").mkdir(); (root/"docs").mkdir()
            (root/"sources.json").write_text(json.dumps([SOURCE]),encoding="utf-8")
            (root/"dashboard.template.html").write_text('<script type="application/json">{{RADAR_DATA}}</script>',encoding="utf-8")
            a=article("Gemini </script> multimodal")
            fetch=lambda _:([a],[{"source":"Lab","ok":True,"parsed":1}])
            out=core.update(root,NOW,fetcher=fetch)
            self.assertEqual(out["status"],"selected")
            self.assertEqual(core.update(root,NOW,fetcher=lambda _:self.fail("should not fetch"))["status"],"already_collected")
            history=core.load_json(root/"data"/"news.json",[])
            self.assertEqual(len(history),1)
            self.assertIn("\\u003c/script\\u003e",(root/"docs"/"index.html").read_text(encoding="utf-8"))
            self.assertEqual(core.search(history,"gemini")[0]["id"],history[0]["id"])
            self.assertEqual(core.search(history,"unmatched"),[])
            self.assertTrue((root/"docs"/"feed.xml").exists())
    def test_no_result_preserves_history(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/"data").mkdir();(root/"docs").mkdir()
            (root/"sources.json").write_text("[]")
            (root/"dashboard.template.html").write_text("{{RADAR_DATA}}")
            result=core.update(root,NOW,fetcher=lambda _: ([], []))
            self.assertEqual(result["status"],"no_eligible_news")
            self.assertEqual(core.load_json(root/"data"/"news.json",[]),[])
    def test_dry_run_never_writes(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            out=core.update(root,NOW,dry_run=True,fetcher=lambda _:([article()],[]))
            self.assertEqual(out["status"],"selected")
            self.assertEqual(list(root.iterdir()),[])

if __name__ == "__main__":
    unittest.main()

