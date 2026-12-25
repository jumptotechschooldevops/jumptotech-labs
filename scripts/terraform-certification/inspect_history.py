"""Read the recovered snapshot without depending on a live remote branch."""
import json
import pathlib
import sys

base = pathlib.Path(__file__).resolve().parents[2]
C = base / "content/terraform-certification"
D = base / "docs/terraform-certification"
h = json.loads((C / "review/history.json").read_text())
old = [q for file in h for q in file.get("questions", [])]
objs = {o["id"]: o for domain in h[0]["domains"] for o in domain["objectives"]}

if __name__ == "__main__":
    for item in old:
        if item["id"][4:] in sys.argv:
            print(item["id"], item["question"], item.get("choices", ["True", "False"]),
                  item["correct_answer"])
