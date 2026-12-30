import unittest
from llm_radar import core
from llm_radar.enrich import validate
class ExtraTests(unittest.TestCase):
    def test_metadata_description(self):
        p=core.MetadataParser()
        p.feed('<html><meta name="description" content="short"><meta property="og:description" content="better &amp; concise"></html>')
        self.assertEqual(p.description,"better & concise")
    def test_safeguards_class(self):
        a=core.Article("Dedicated cryptanalysis safeguards for Gemini","https://deepmind.google/blog/x","2026-12-27T14:50:31+00:00","Google DeepMind","deepmind","official",3)
        self.assertIn("安全与评测",core.classify(a)[0])
    def test_ollama_output_validation(self):
        self.assertEqual(validate({"summary":"信息","reflection":"建议"})["summary"],"信息")
        with self.assertRaises(ValueError):validate({"summary":"信息"})
        with self.assertRaises(ValueError):validate({"summary":"信息","reflection":"建议","url":"not allowed"})

