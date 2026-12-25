# Learning recommendations

Use objective codes to join the study, practice, interview and lab collections. The function recommend in learning.py accepts a mode, optional ordered objective list and optional difficulty. It returns IDs without learner data or answer keys. Use the output as candidates for assignments.

| Mode | Decision |
|---|---|
| beginner | Start with 1a, 1b, 3a, 3b, 2d and 3d. Select beginner practice. |
| weak | Score each objective by exact matches. Rank those below the internal 80% threshold by lowest accuracy and return their units, questions and labs. |
| certification | Work through mapped study and practice, then take a timed form and review misses. |
| interview | Select prompts at the desired level, ask the follow-up and use the rubric before assigning an exercise. |
| practical | Start with the related lab and prioritize troubleshooting items in the returned list. Recheck the unit afterward. |

For example, a missed locking question yields U6b, TF-028 and the mapped 6b items. Have the student identify the active writer and decide whether waiting is appropriate. For a separate drift problem choose U6d and TF-023. Use more observations before treating a single miss as persistent weakness. A score from one form contains only a few observations per objective.

The mapping marks 1a, 1b, 1c, 5d and 7c as supplemental because the baseline lacks dedicated labs. Other links indicate relevance, including partial exercises. Suppress TF-014 until runtime support is confirmed. TF-024 evidence does not independently prove tests ran.

A future Career AI consumer can supply a role, preferred difficulty and ordered weak codes. Assignment Management can resolve each result into an eligible unit, one unseen item and a lab. Check availability, permissions, prior exposure and due dates in the host. Exclude reserved exam items if a fresh attempt matters. This release has no holdout pool beyond the five forms. No learner profiles, service calls or assignment writes are included.

## Compatibility after TF-CERTIFICATION-001A

Interview mode derives the lab list from the selected prompts, including their difficulty filter. Other modes use the objective’s lab list. Empty difficulty matches are skipped. Display the returned labNotes beside the relevant IDs. TF-018 offers expression practice for dynamic-block questions. It does not teach dynamic blocks directly. TF-020 teaches redaction and TF-028 demonstrates local locking. The newer language and S3 examples require a newer runtime. TF-024 carries an explicit reminder that a student-supplied result cannot establish execution.
