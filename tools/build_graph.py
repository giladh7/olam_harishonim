#!/usr/bin/env python3
"""Build data/graph.json for graph.html from ../iggeret-data tables.
Run from the project root:  python3 tools/build_graph.py
Nodes = tenures; edges = relationships.csv (successor = next in
the Iggeret list / predecessor_or_teacher / transmission /
colleague_pair / rival). Unknown years stay null; placement years
(band window) are carried separately and never displayed as fact.
Each teacher edge carries basis (explicit / derived_list_order / undecided),
source (iggeret / rambam / seder_hadorot) and source_ref; each node
carries yeshiva_he, yeshiva_confidence and generation_band so the DAG
can lay out generation rows x yeshiva columns. Node notes are carried
through for the detail card (father/son remains notes only, not edges)."""
import csv, json, collections, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
data = root.parent / "iggeret-data"
def rows(name):
    with open(data / name, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))
people = {p["person_id"]: p for p in rows("people.csv")}
periods = {p["period_id"]: p for p in rows("periods.csv")}
tenures = rows("tenures.csv")
rels = rows("relationships.csv")
degree = collections.Counter()
for r in rels:
    degree[r["from_person_id"]] += 1
    degree[r["to_person_id"]] += 1
nodes = []
for t in tenures:
    pid = t["person_id"]; per = periods[t["period_id"]]
    nodes.append({
        "id": pid,
        "slug": people[pid].get("slug",""),
        "name": people[pid]["name_he"],
        "period_id": t["period_id"],
        "period": t["period_he"],
        "period_order": int(per["sort_order"]),
        "color": per["color_hex"],
        "place": t["place_he"],
        "place_id": t.get("place_id", ""),
        "role": t["role_he"],
        "year_start": int(float(t["year_start_ce"])) if t["year_start_ce"] else None,
        "year_end": int(float(t["year_end_ce"])) if t["year_end_ce"] else None,
        "year_mid": float(t["year_mid_ce"]) if t["year_mid_ce"] else None,
        "placement_year_start": int(float(t["placement_year_start_ce"])) if t.get("placement_year_start_ce") else None,
        "placement_year_end": int(float(t["placement_year_end_ce"])) if t.get("placement_year_end_ce") else None,
        "generation_order": int(t["generation_order"]),
        "date_confidence": t["date_confidence"],
        "yeshiva": t.get("yeshiva_he",""),
        "yeshiva_confidence": t.get("yeshiva_confidence",""),
        "generation_band": int(float(t.get("generation_band") or 0)),
        "source_paragraph": int(float(t["source_paragraph"])),
        "source_paragraph_he": t.get("source_paragraph_he",""),
        "notes": t["notes"],
        "degree": degree[pid],
    })
edges = [{"from": r["from_person_id"], "to": r["to_person_id"],
          "type": r["relation_type"], "source_paragraph": int(float(r["source_paragraph"])),
          "basis": r.get("basis",""), "source": r.get("source",""),
          "source_ref": r.get("source_ref","")}
         for r in rels]
out = {"nodes": nodes, "edges": edges,
       "periods": [{"id": p["period_id"], "name": p["name_he"],
                    "order": int(p["sort_order"]), "color": p["color_hex"]}
                   for p in sorted(periods.values(), key=lambda x: int(x["sort_order"]))]}
dest = root / "data" / "graph.json"
dest.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
print(dest, len(nodes), "nodes", len(edges), "edges")
