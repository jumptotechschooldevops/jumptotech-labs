"""Run offline with python3 -B. Pass --hcl to also parse snippets via terraform fmt."""
import collections
import itertools
import os
import re
import subprocess
import sys
from difflib import SequenceMatcher
from urllib.parse import urlsplit
from inspect_history import h, old, objs, base, D
from learning import ROOT, BANK, INTERVIEWS, RULES, MAPPING, read, score, recommend

if not __debug__:
    raise RuntimeError("Run without -O so checks execute")
codes = {str(d)+chr(97+i) for d, n in enumerate([3,4,7,8,4,4,3,4], 1) for i in range(n)}
levels = ["Beginner", "Intermediate", "Advanced"]
types = {"single","multiple","true_false","configuration","scenario","troubleshooting"}
units = read("study")
checks = [k for u in units for k in u["checks"]]
links = read("review/links")
labs = {re.search(r"^id: (TF-\d+)", f.read_text(), re.M)[1]
        for f in (base/"labs/terraform").glob("tf-*/lab.yaml")}
assert len(labs) == 35 and set(RULES["unavailableLabs"]) <= labs
assert len(objs) == sum(len(x["objectives"]) for x in h[0]["domains"]) == 37
assert set(objs) == codes == set(MAPPING)
assert len(old) == len({x["id"] for x in old}) == 101 and len(h[9:]) == 4
for x in old:
    assert x["objective"] == BANK[x["id"]]["objective"]
    assert set(x["correct_answer"]) <= set(x.get("choices", ["True","False"]))
    assert len(x["correct_answer"]) == (2 if x["type"]=="multiple" else 1)
for item in h[9:]:
    assert set(item["review_questions"]) <= BANK.keys() and set(item["objectives"]) <= codes
assert len(units) == 37 and len(checks) == 185
assert len(BANK) == len(read("bank")) == 300
assert len(INTERVIEWS) == len(read("interviews")) == 150
records = units + list(BANK.values()) + list(INTERVIEWS.values())
ids = [x["id"] for x in records + checks]
assert len(ids) == len(set(ids)) and all(ids)
assert all(x["question"].strip() and x["answer"].strip() for x in checks)
review = read("review/status")
assert set(review["pendingReview"]) | set(review["independentApproval"]) == {x["id"] for x in records} | {f"E{i}" for i in range(1,6)}
assert not set(review["pendingReview"]) & set(review["independentApproval"])
assert set(review["failedReferences"]) == {k for k,v in links.items() if v != "200"}
for x in records:
    assert len(x["concepts"]) >= 2
    assert x["objective"] in codes and x["labs"] and set(x["labs"]) <= labs, x["id"]
    assert all(v for k,v in x.items() if k != "configuration"), x["id"]
for u in units:
    c = u["objective"]
    row = MAPPING[c]
    assert row["unit"] == u["id"] and row["labs"] == u["labs"]
    assert row["recovery"] == [s["id"] for s in h[9:] if c in s["objectives"]]
    for field, source in [("practice", BANK), ("interviews", INTERVIEWS)]:
        assert row[field] and row[field] == [k for k,x in source.items() if x["objective"]==c]
    assert len(u["checks"]) == 5 and u["minutes"] > 0
    assert all(u[k] for k in "title explanation production example command mistake troubleshooting interview references".split())
    if "--hcl" in sys.argv and u["configuration"]:
        subprocess.run(["terraform","fmt","-"], input=u["configuration"], text=True,
                       env={"PATH":os.environ["PATH"],"CHECKPOINT_DISABLE":"1"},
                       stdout=subprocess.DEVNULL, check=True)
assert {x["objective"] for x in units} == codes
for x in INTERVIEWS.values():
    assert all(x[k] for k in "question answer technical simple example followUp misconception concepts".split())
    assert len(x["rubric"]) == len(set(x["rubric"])) == 6
for k,x in BANK.items():
    opts, right = x["options"], x["correct"]
    assert x["domain"] == int(x["objective"][0]) and x["type"] in types
    assert len({o.strip() for o in opts if o.strip()}) == len(opts) >= 2, k
    assert all(type(i) is int and i in range(len(opts)) for i in right)
    assert sorted(set(right)) == right and 0 < len(right) < len(opts)
    assert (len(right)>1) == (x["type"]=="multiple")
    assert opts == ["True","False"] if x["type"]=="true_false" else len(opts)>=3
    assert set(x["incorrect"]) == {str(i) for i in range(len(opts)) if i not in right}
    assert min(len(s.split()) for s in x["incorrect"].values()) >= 3, k
    assert len(x["explanation"].split()) >= 7 and x["concepts"] and x["question"].strip(), k
refs = {x["reference"] for x in BANK.values()} | {v for u in units for v in u["references"]}
for url in refs:
    p = urlsplit(url)
    assert p.scheme=="https" and p.netloc=="developer.hashicorp.com" and p.path and links[url]=="200", url
assert not any(re.search(r'(?:AKIA|ASIA)[A-Z0-9]{16}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{32,}|(?i:(?:password|token|secret_access_key)\s*=\s*"[^"]{12,}")', f.read_text())
               for f in ROOT.rglob("*") if f.is_file())
print(f"PASS 37 units / 185 checks / 300 practice / 150 interviews / {len(labs)} lab IDs / {len(refs)} active URLs")
for src,target in [(BANK,[100,130,70]),(INTERVIEWS,[50,60,40])]:
    assert collections.Counter(x["difficulty"] for x in src.values()) == dict(zip(levels,target))
assert {x["type"] for x in BANK.values()} == types
# Compare stems across and within collections, including short recall checks.
stems = {}
for x in list(BANK.values()) + list(INTERVIEWS.values()) + checks:
    s = " ".join(re.findall(r"\w+",x["question"].lower()))
    assert s and s not in stems, (x["id"],stems.get(s))
    stems[s] = x["id"]
tokens = {k:set(k.split()) for k in stems}
for a,b in itertools.combinations(stems,2):
    shared = len(tokens[a]&tokens[b])
    similarity = shared/len(tokens[a]|tokens[b])
    if similarity>=.45:
        assert similarity < .8 and SequenceMatcher(None,a,b).ratio()<.89, (stems[a],stems[b],a,b)
print("PASS unique IDs, answer partitions, difficulty, mappings, references, secret patterns and lexical similarity")
used, counts = [], []
for i in range(1,6):
    e = read(f"student/exam{i}")
    assert set(e)=={"id","items","minutes","passingPercent","instructions"}
    assert e["minutes"]==60 and e["passingPercent"]==80 and len(e["items"])==60 and e["id"]==f"E{i}"
    for item in e["items"]:
        assert set(item)=={"id","question","type","options"}
        assert all(v==BANK[item["id"]][k] for k,v in item.items())
    keys = [x["id"] for x in e["items"]]
    used.extend(keys)
    count = collections.Counter(BANK[k][attr] for k in keys for attr in ["domain","objective","difficulty","type"])
    assert [count[l] for l in levels]==[20,26,14]
    assert codes | types | set(range(1,9)) <= count.keys()
    counts.append(count)
    for n in (0,47,48,60):
        result = score(e["id"], {k:BANK[k]["correct"][::-1] for k in keys[:n]})
        assert result["points"]==n and result["passed"]==(n>=48)
        assert sum(d["correct"] for d in result["domains"].values())==n
        assert bool(result["recommendations"])==(n<60)
    multi = next(k for k in keys if BANK[k]["type"]=="multiple")
    assert score(e["id"],{multi:BANK[multi]["correct"][:1]})["points"]==0
    for bad in ({multi:[True]},{multi:[0,0]},{multi:[99]},{"bad":[]},[]):
        try:
            score(e["id"],bad)
        except ValueError:
            continue
        raise AssertionError(bad)
assert sorted(used)==sorted(BANK)
for k in counts[0]:
    values=[c[k] for c in counts]
    assert max(values)-min(values)<=1, k
for mode in ("beginner","weak","interview","certification","practical"):
    rows = recommend(mode,["6b"] if mode=="weak" else None)
    assert rows and all("TF-014" not in r["labs"] for r in rows)
    if mode=="weak":
        assert rows[0]["labs"]==["TF-028"]
print("PASS 5 disjoint exams, coverage, balance, student payloads, scores, malformed submissions and tracks")
if "--hcl" in sys.argv:
    print("PASS Terraform fmt parsed",sum(bool(u["configuration"]) for u in units),"snippets")

# Local documentation targets and reported inventory must match the release.
for path in D.glob("*.md"):
    for link in re.findall(r'\]\(([^)]+)\)', path.read_text()):
        if link.startswith("https://"):
            assert links.get(link) == "200", link
        else:
            assert (D / link).is_file(), link
inventory = (D / "02-study-center-inventory.md").read_text()
for u in units:
    row = MAPPING[u["objective"]]
    assert f'| {u["id"]} | {u["title"]} |' in inventory
    assert any(line.startswith(f'| {u["id"]} |') and
               line.endswith(f'| {len(row["practice"])} | {len(row["interviews"])} |')
               for line in inventory.splitlines())
report = (D / "05-practice-exam-report.md").read_text()
columns = [*range(1,9), "single", "multiple", "true_false", "configuration",
           "scenario", "troubleshooting"]
for i, count in enumerate(counts, 1):
    assert f"| E{i} | " + " | ".join(str(count[k]) for k in columns) + " |" in report
print("PASS documentation links and inventory tables")

# Independently resolve the expected option text before any shuffling.
patches = read("review/edits")
feedback = {s[:3]: s[4:].split("|") for s in (ROOT/"feedback.txt").read_text().splitlines()}
expected = {}
for source in old:
    key = source["id"]
    patch = patches[key]
    original = source.get("choices", ["True", "False"])
    labels = patch.get("choices", original)
    explanation = patch.get("explanation", source["explanation"]).strip()
    reasons = iter(feedback.get(key[4:], [explanation]))
    expected[key] = {label: None if raw in source["correct_answer"] else next(reasons)
                     for raw, label in zip(original, labels, strict=True)}
    assert BANK[key]["explanation"] == explanation
    assert BANK[key]["question"] == patch.get("question", source["question"]).strip()
    assert next(reasons, None) is None
extras = {}
for line in (ROOT/"distractors.txt").read_text().splitlines():
    number, option = line.split(" ", 1)
    extras[int(number)] = option.split("|")
for number, line in enumerate((ROOT/"practice.txt").read_text().splitlines(), 1):
    spec, stem, answer, wrong, why, reason = line.split("|")
    key = f"JQ{number:03}"
    expected[key] = {answer: None, wrong: reason}
    if number in extras:
        label, reason = extras[number]
        expected[key][label] = reason
    assert BANK[key]["question"] == stem and BANK[key]["explanation"] == why
    assert BANK[key]["objective"] == spec[:2]
assert expected.keys() == BANK.keys()
for key, labels in expected.items():
    item = BANK[key]
    assert set(item["options"]) == set(labels)
    for i, label in enumerate(item["options"]):
        assert (i in item["correct"]) == (labels[label] is None), (key, label)
        assert item["incorrect"].get(str(i)) == labels[label], (key, label)
    assert item["labs"] == MAPPING[item["objective"]]["labs"]
assert not any(set(r["labs"]) & set(RULES["unavailableLabs"]) for r in records)
assert set(RULES["labNotes"]) <= labs
assert "TF-014" in RULES["unavailableLabs"]
assert "TF-024" in recommend("interview", ["3c"])[0]["labNotes"]
for mode in ["weak", "beginner", "certification", "practical", "interview"]:
    for r in recommend(mode, ["6b"] if mode == "weak" else None):
        assert r["unit"] == MAPPING[r["objective"]]["unit"]
        assert r["labs"] and set(r["labs"]) <= labs - set(RULES["unavailableLabs"])
        if mode == "beginner":
            assert all(BANK[k]["difficulty"] == "Beginner" for k in r["practice"])
        if mode == "interview":
            assert set(r["interviews"]) <= INTERVIEWS.keys()
        else:
            assert set(r["practice"]) <= BANK.keys()

subsets = 0
for n in range(1, 6):
    paper = read(f"student/exam{n}")
    exam_id = paper["id"]
    answers = {}
    for item in paper["items"]:
        key = item["id"]
        correct = {v for v, reason in expected[key].items() if reason is None}
        answers[key] = [i for i, v in enumerate(item["options"]) if v in correct]
        assert score(exam_id, {key: []})["points"] == 0
        if item["type"] == "multiple":
            indices = range(len(item["options"]))
            for size in range(len(indices) + 1):
                for selection in itertools.combinations(indices, size):
                    response = {key: list(reversed(selection))}
                    got = score(exam_id, response)
                    assert got["points"] == int(set(selection) == set(answers[key]))
                    subsets += 1
        else:
            for i in range(len(item["options"])):
                assert score(exam_id, {key: [i]})["points"] == int(i in answers[key])
    for hits in range(61):
        result = score(exam_id, dict(list(answers.items())[:hits]))
        assert "review" not in result and result["points"] == hits
        assert result["percent"] == round(100 * hits / 60, 2)
        assert result["passed"] == (hits >= 48)
        assert sum(r["correct"] for r in result["objectives"].values()) == hits
    released = score(exam_id, answers, release_review=True)
    assert released["points"] == 60 and released["review"].keys() == answers.keys()
    for k, indices in answers.items():
        assert released["review"][k]["correct"] == indices
print(f"PASS 300 shuffled keys and feedback, 305 score totals, {subsets} multi-select subsets, review gating and lab restrictions")
