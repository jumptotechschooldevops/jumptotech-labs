"""Offline, server-side example. Never expose the content root directly."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "content/terraform-certification"


def read(name):
    return json.loads((ROOT / (name + ".json")).read_text())


BANK = {item["id"]: item for item in read("bank")}
MAPPING = read("mapping")
RULES = read("rules")
INTERVIEWS = {item["id"]: item for item in read("interviews")}


def recommend(mode, objectives=None, difficulty=None):
    if mode not in ("beginner", "weak", "certification", "interview", "practical"):
        raise ValueError("unknown track")
    if mode == "weak" and not objectives:
        raise ValueError("supply weak objectives")
    if mode == "beginner":
        difficulty = "Beginner"
        objectives = objectives or RULES["beginner"]
    if difficulty and difficulty not in {"Beginner", "Intermediate", "Advanced"}:
        raise ValueError("unknown difficulty")
    results = []
    for code in dict.fromkeys(MAPPING if objectives is None else objectives):
        entry = MAPPING[code]
        labs = [lab for lab in entry["labs"] if lab not in RULES["unavailableLabs"]]
        row = dict(objective=code, unit=entry["unit"], labs=labs, labScope=entry["labScope"])
        if mode == "interview":
            row["interviews"] = [k for k in entry["interviews"]
                                 if not difficulty or INTERVIEWS[k]["difficulty"] == difficulty]
        else:
            candidates = [k for k in entry["practice"]
                          if not difficulty or BANK[k]["difficulty"] == difficulty]
            if mode == "practical":
                candidates.sort(key=lambda k: BANK[k]["type"] != "troubleshooting")
            row["practice"] = candidates
        if mode == "interview":
            if not row["interviews"]:
                continue
            row["labs"] = list(dict.fromkeys(
                lab for key in row["interviews"] for lab in INTERVIEWS[key]["labs"]
                if lab not in RULES["unavailableLabs"]))
        elif not row["practice"]:
            continue
        row["labNotes"] = {lab: RULES["labNotes"][lab] for lab in row["labs"]
                           if lab in RULES["labNotes"]}
        results.append(row)
    return results


def score(exam, submitted, *, release_review=False):
    """Pass a trusted exam ID and a dictionary of question IDs to index lists."""
    if exam not in ("E1", "E2", "E3", "E4", "E5"):
        raise ValueError("unknown exam")
    paper = read("student/exam" + exam[1])
    if not isinstance(submitted, dict) or submitted.keys() - {x["id"] for x in paper["items"]}:
        raise ValueError("unexpected submission")
    stats, review = {}, {}
    points = 0
    for item in paper["items"]:
        key = item["id"]
        question = BANK[key]
        chosen = submitted.get(key, [])
        if (not isinstance(chosen, list)
                or any(type(i) is not int or not 0 <= i < len(item["options"]) for i in chosen)
                or len(set(chosen)) != len(chosen)
                or (item["type"] != "multiple" and len(chosen) > 1)):
            raise ValueError(key)
        hit = sorted(chosen) == question["correct"]
        points += hit
        for category in ("domain", "objective"):
            bucket = stats.setdefault(question[category], dict(correct=0, total=0))
            bucket["total"] += 1
            bucket["correct"] += hit
        review[key] = {field: question[field] for field in
                       ("correct", "incorrect", "explanation", "reference")}
    for value in stats.values():
        value["percent"] = round(100 * value["correct"] / value["total"], 2)
        value["weak"] = value["percent"] < RULES["weaknessThreshold"]
    weak = sorted((k for k in MAPPING if stats[k]["weak"]), key=lambda k: stats[k]["percent"])
    result = dict(points=points, percent=round(points * 100 / len(paper["items"]), 2),
                passed=points * 100 >= paper["passingPercent"] * len(paper["items"]),
                domains={k: stats[k] for k in range(1, 9)},
                objectives={k: stats[k] for k in MAPPING},
                recommendations=recommend("weak", weak) if weak else [])
    if release_review is True:
        result["review"] = review
    return result
