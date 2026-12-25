# Student API

Use the existing authenticated same-origin client under `/api/me/certification`. GET `/available` returns true for eligible students. GET `/catalog` returns study content, prompts, exam metadata and eligible labs. GET `/state` returns the learner snapshot, server time in milliseconds and active items. Use the standard response data envelope.

POST `/action` takes JSON. Use the latest state revision on each command. For example, with revision zero, send `{"action":"start","key":"E1","revision":0}`. Keep the returned attempt UUID for subsequent saves.

| Action | Key | Other fields |
| --- | --- | --- |
| open, complete | lesson ID | none |
| check | check ID | text |
| bookmark | question or interview ID | on boolean |
| interview, reveal | interview ID | text, again boolean, optional integer score after reveal |
| start | E1 to E5 | none |
| start | practice | mode all, random, wrong or bookmarks. Send domain, objective and difficulty strings, empty for any. Size 5, 10, 20, 30 or 50 |
| save | attempt UUID | zero-based index, optional values array of distinct zero-based option indexes, optional exam flag boolean |
| finish | attempt UUID | none |
| review | attempt UUID | zero-based index |

Use the returned snapshot even if a deadline elapsed during a save. Render feedback only when returned. Active exams accept only saves and finish. Exact choice sets earn one point, including multi-select. Blank, partial and extra selections earn zero. JumpToTech requires 48 of 60.

Handle invalid input (400), missing login (401), restricted access (403), missing or foreign attempts (404) and conflicts (409). On conflict fetch state again before retrying. The client cannot select a student ID.
