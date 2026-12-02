import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).parents[2]
OUT = ROOT / ".tmp-neo-project-catalog-test"

class ProjectCatalogImportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUT.mkdir(exist_ok=True)
        subprocess.run(["py", str(ROOT / "scripts/import-project-catalog.py"), "--output-dir", str(OUT)], cwd=ROOT, check=True, capture_output=True, text=True)

    def test_catalog_has_105_records_and_stable_ids(self):
        data = json.loads((OUT / "projects.json").read_text(encoding="utf-8"))
        self.assertEqual(data["recordCount"], 105)
        self.assertEqual(len({p["projectId"] for p in data["projects"]}), 105)

    def test_original_values_are_preserved(self):
        data = json.loads((OUT / "projects.json").read_text(encoding="utf-8"))
        project = data["projects"][0]
        self.assertEqual(project["original"]["RUTA"], project["RUTA"])
        self.assertIn("start", project["AÑO_NORMALIZADO"])

    def test_quality_report_and_match_buckets_exist(self):
        report = json.loads((OUT / "quality-report.json").read_text(encoding="utf-8"))
        self.assertEqual(report["recordCount"], 105)
        self.assertIn("matchCounts", report)
        for key in ("exact", "normalized", "folder", "ambiguous", "not-found"):
            self.assertIn(key, report["matchCounts"])

if __name__ == "__main__":
    unittest.main()
