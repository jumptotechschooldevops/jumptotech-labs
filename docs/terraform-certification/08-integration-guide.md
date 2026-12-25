# Integrating the draft

Treat `content/terraform-certification` as private editorial data. Publish only explicitly selected fields after review. None of the files changes an application or database. The Python example uses the standard library and the repository-relative directory layout.

## Contracts

| File | Record shape and use |
|---|---|
| study.json | Array keyed by id. Fields include objective, title, concepts, explanation, production, example, configuration, command, mistake, troubleshooting, interview, minutes, labs, references and checks. Each check has id, question and answer. Configuration may be null. Snippets may rely on omitted resources and inputs. |
| bank.json | Private array with id, integer domain, objective, difficulty, type, question, options, correct, incorrect, explanation, concepts, labs and reference. Correct is an array of zero-based option indices. Incorrect maps each wrong index as a JSON string to feedback. |
| interviews.json | Private array with id, objective, difficulty, question, answer, technical, simple, example, followUp, misconception, concepts, rubric and labs. The rubric array index is the integer score. |
| student/exam1.json through exam5.json | Each object has id, minutes, passingPercent, instructions and items. Each item contains only id, type, question and options. The order must match the private key. |
| mapping.json | Object keyed by objective. Each row supplies unit, practice, interviews, labs, labScope and historical recovery IDs. Resolve historical IDs only in the private archive. |
| rules.json | Beginner sequence, internal weakness threshold, learning paths and unavailable lab IDs. |
| review/ | Snapshot, link results and draft review status. Unit approval also covers its checks. The build leaves review decisions untouched. Editors must reconcile new IDs or link status changes in the review file before validation can pass. |

## Local example

From the repository root, the following example uses a synthetic empty attempt and emits only aggregate results.

```sh
cd scripts/terraform-certification
python3 -B - <<'PY'
from learning import recommend, score
print(recommend("weak", ["6b"])[0]["labs"])
print(recommend("interview", ["6d"], "Advanced")[0]["interviews"])
result = score("E1", {})
print(result["points"], result["passed"], result["domains"][6])
PY
```

## Delivery boundary

1. Assign a reviewed immutable content version and exam ID on the server. Persist the start, deadline and submitted status there. A client timer is informational. The local scorer accepts already authorized, finalized submissions and does not implement sessions, access control, replay protection or timing.
2. Serve the exact student projection. Render plain text and code safely. Use checkboxes only for multiple and a radio group for every other type. Keep the order fixed or translate displayed indices back to canonical positions on the server.
3. Accept a dictionary such as `{"JQ010":[1]}` only if the question belongs to the assigned form. Values are arrays even for single answers. Missing entries and empty arrays earn zero. Reject unknown IDs, invalid indices and duplicate selections.
4. Call score with the trusted ID. Return points, percent, passed, domains, objectives and recommendations. JSON converts integer domain keys to strings. The scorer omits the review field by default. Only a trusted server may pass release_review=True after finalization and authorization. Never accept this flag from a client. Avoid logging answer keys, raw free text or student identifiers.
5. For practice outside exams, project question and options before submission. Hide check answers and interview rubrics until the exercise is complete. Filter all linked labs against live availability and the exclusion list, including those on individual interview records.

## Editing and rebuild

The pipe-delimited sources are UTF-8. Do not reorder or insert practice or interview rows without a deliberate ID migration. Existing releases should be immutable.

- lessons.txt stores code, space-separated lab numbers, explanation, production relevance, example, HCL with escaped newlines, command, mistake, remedy, interview angle and five question/answer pairs separated at the question mark. concepts.txt adds keywords and a second paragraph.
- practice.txt has a four-character key, stem, correct choice, first distractor, explanation and first rationale. The key combines objective, one type letter (b single, c configuration, s scenario, t troubleshooting, f true/false) and difficulty initial. distractors.txt gives a second distractor and rationale by one-based JQ number. feedback.txt follows historical incorrect choices in source order. review/edits.json holds classification and text corrections by historical ID. Preserve the original option order there because historical correct positions are resolved before shuffling.
- prompts.txt starts with objective and optional lab numbers, followed by question, answer, technical detail, simple explanation, example, follow-up and misconception. Difficulty follows the documented ID ranges.
- sources.txt adds official paths for HTTP checking. details.txt assigns specific reference overrides to question IDs. Keep the reference snapshot with each release.

Run the commands in [validation results](07-validation-results.md) after edits. A different Python release or changed item mix may change form membership. Freeze the tested JSON together with its answer keys for every attempt. Use a clean review copy for publishing. Do not expose the raw content directory as static assets.
