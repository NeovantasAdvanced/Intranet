"""Import and validate the private project catalog from an XLSX workbook.

The importer uses only Python's standard library to read XLSX XML, so it does
not require a spreadsheet package or network access. Outputs default to the
ignored .tmp-neo-project-catalog directory.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

EXPECTED_FIELDS = [
    "PROYECTO", "CLIENTE", "SECTOR", "PRODUCTO / ÁREA", "PAÍS", "IDIOMA",
    "AÑO", "PERSONA DE CONTACTO", "RESPONSABLE", "ÁREA PROPUESTA VALOR",
    "RESUMEN", "IMPACTO", "SESGOS", "KEYWORDS", "ENTREGABLES", "FICHA",
    "ESTADO FICHA", "COMENTARIOS", "RUTA",
]
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}

def norm(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    return " ".join(value.encode("ascii", "ignore").decode().lower().split())

def clean(value):
    if value is None:
        return None
    value = str(value).replace("\r\n", "\n").replace("\r", "\n").strip()
    return value or None

def split_values(value):
    value = clean(value)
    if not value:
        return []
    return [part.strip() for part in re.split(r"[,;\n]+", value) if part.strip()]

def parse_year(value):
    original = clean(value)
    if not original:
        return {"original": None, "start": None, "end": None, "ongoing": False}
    years = [int(x) for x in re.findall(r"\b(?:19|20)\d{2}\b", original)]
    ongoing = bool(re.search(r"act|actual|presente", original, re.I))
    return {"original": original, "start": years[0] if years else None, "end": years[-1] if len(years) > 1 else (years[0] if years else None), "ongoing": ongoing}

def canonical_project_id(row):
    # Identity deliberately excludes the editable project name and route.
    identity = "|".join(norm(row.get(key)) for key in ("CLIENTE", "RESUMEN", "AÑO", "PERSONA DE CONTACTO"))
    return "proj-" + hashlib.sha256(identity.encode("utf-8")).hexdigest()[:20]

def read_xlsx(path):
    with zipfile.ZipFile(path) as book:
        shared = []
        if "xl/sharedStrings.xml" in book.namelist():
            root = ET.fromstring(book.read("xl/sharedStrings.xml"))
            for item in root.findall("x:si", NS):
                shared.append("".join(node.text or "" for node in item.iter() if node.tag.endswith("}t")))
        root = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
        rows = []
        for row in root.findall(".//x:sheetData/x:row", NS):
            values = {}
            for cell in row.findall("x:c", NS):
                ref = cell.attrib.get("r", "")
                col = re.sub(r"\d", "", ref)
                value = cell.find("x:v", NS)
                text = value.text if value is not None else ""
                if cell.attrib.get("t") == "s" and text:
                    text = shared[int(text)]
                values[col] = text
            rows.append(values)
        columns = sorted(rows[0], key=lambda c: (len(c), c))
        header = [rows[0].get(col, "") for col in columns]
        if header != EXPECTED_FIELDS:
            raise ValueError(f"Unexpected headers. Expected {EXPECTED_FIELDS}, got {header}")
        return [{header[i]: rows[n].get(columns[i], "") for i in range(len(header))} for n in range(1, len(rows))]

def normalize_row(row):
    project = {"projectId": canonical_project_id(row), "original": {key: clean(row.get(key)) for key in EXPECTED_FIELDS}}
    for key in EXPECTED_FIELDS:
        project[key] = clean(row.get(key))
    project["AÑO_NORMALIZADO"] = parse_year(row.get("AÑO"))
    for key in ("SESGOS", "KEYWORDS", "ENTREGABLES"):
        project[key + "_LISTA"] = split_values(row.get(key))
    return project

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="scripts/fixtures/Tabla proyectos.xlsx")
    parser.add_argument("--sharepoint", default="api/data/sharepointCatalog.json")
    parser.add_argument("--output-dir", default=".tmp-neo-project-catalog")
    args = parser.parse_args()
    output = Path(args.output_dir)
    output.mkdir(parents=True, exist_ok=True)
    rows = read_xlsx(Path(args.input))
    projects = [normalize_row(row) for row in rows]
    ids = [p["projectId"] for p in projects]
    if len(set(ids)) != len(ids):
        raise ValueError("Stable project id collision detected")
    resources = json.loads(Path(args.sharepoint).read_text(encoding="utf-8"))["resources"]
    by_name = {norm(item.get("title")): item for item in resources if item.get("title")}
    matches = Counter({"exact": 0, "normalized": 0, "folder": 0, "ambiguous": 0, "not-found": 0})
    correspondences = []
    for project in projects:
        route = project["RUTA"] or ""
        filename = route.replace("/", "\\").split("\\")[-1]
        exact = next((item for item in resources if item.get("title") == filename), None)
        normalized = by_name.get(norm(filename))
        client = project["CLIENTE"]
        folder = next((item for item in resources if item.get("itemType") == "folder" and item.get("scope") == "projects" and norm(item.get("title")) == norm(client)), None)
        candidates = [item for item in resources if norm(item.get("title")) == norm(filename)]
        if exact:
            status, item, method = "exact", exact, "filename-exact"
        elif normalized:
            status, item, method = "normalized", normalized, "filename-normalized"
        elif len(candidates) > 1:
            status, item, method = "ambiguous", None, "filename-ambiguous"
        elif folder:
            status, item, method = "folder", folder, "client-folder"
        else:
            status, item, method = "not-found", None, "none"
        matches[status] += 1
        correspondences.append({"projectId": project["projectId"], "routeOriginal": route, "status": status, "matchMethod": method, "sharePointResourceId": item.get("id") if item else None, "sharePointUrl": item.get("href") if item else None, "candidateCount": len(candidates)})
    catalog = {"schemaVersion": "1.0", "generatedAt": datetime.now(timezone.utc).isoformat(), "source": Path(args.input).name, "recordCount": len(projects), "projects": projects}
    report = {"generatedAt": catalog["generatedAt"], "recordCount": len(projects), "uniqueProjectIds": len(set(ids)), "duplicateProjectNames": [name for name, count in Counter(p["PROYECTO"] for p in projects).items() if name and count > 1], "emptyFields": {key: sum(not p[key] for p in projects) for key in EXPECTED_FIELDS}, "matchCounts": dict(matches), "warnings": ["Impactos se conservan literalmente; no se clasifican como demostrados.", "AÑO puede contener rangos o proyectos activos."]}
    (output / "projects.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (output / "sharepoint-correspondences.json").write_text(json.dumps(correspondences, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (output / "quality-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Import failed: {error}", file=sys.stderr)
        raise SystemExit(1)
