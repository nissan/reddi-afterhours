"""SC-010-01: keep the judge instructions aligned with Android navigation."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class JudgePath(unittest.TestCase):
    def test_navigation(self):
        guide = (ROOT / "README.md").read_text()
        layout = (ROOT / "src/app/(gaps)/_layout.tsx").read_text()
        self.assertIn('href="/alerts"', layout)
        self.assertIn('accessibilityLabel="Alert settings"', layout)
        self.assertIn('name="options-outline"', layout)
        self.assertNotIn("Alerts tab", guide)
        self.assertRegex(guide, r"(?is)Gaps.*sliders.*Alert settings.*Sign in with your wallet and\s+save.*Send me a test")
        self.assertNotIn("Alerts with the app closed", (ROOT / "docs/demo/DEMO-SCRIPT.md").read_text())

    def test_visuals_and_downloads(self):
        guide = (ROOT / "README.md").read_text()
        images = re.findall(r"!\[.*?\]\(([^)]+)\)", guide)
        self.assertIn(len(images), range(2, 5))
        for path in images:
            self.assertTrue((ROOT / path).is_file(), path)
        self.assertIn("docs/screenshots/alert.gif", images)
        self.assertEqual(len(re.findall(r"\]\(https://github.com/nissan/reddi-afterhours/releases/download/[^)]+\.apk\)", guide)), 2)
