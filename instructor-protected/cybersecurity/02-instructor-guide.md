# Instructor Guide — Today's Assignment

**INSTRUCTOR-ONLY.** This file contains answers and assessment material. Do
not share it, link it, or paste it into the student channel. Students receive
[01-first-assignment.md](../../docs/cybersecurity-expansion/01-first-assignment.md) only.

## Assignment at a glance

- 5 mandatory labs (existing platform content, no changes made): `LINUX-001`,
  `LINUX-002`, `LINUX-003`, `LINUX-004`, `LINUX-007`
- 5 optional/stretch labs: `NET-002`, `NET-003`, `LINUX-006`, `NET-006`, `NET-008`
- All labs are automatically graded by the platform's verifier, which reads
  live sandbox state (filesystem, accounts, processes). You do not need to
  manually check student work — the catalog/progress view shows pass status
  per lab per student.
- Each lab's `prerequisites` field is advisory only on this platform
  (`prerequisitesEnforced: false`) — nothing blocks a student from starting
  out of order, so remind them to follow the recommended order anyway.

## Confirmed objectives and prerequisites (verified against `lab.yaml`)

| Lab | Difficulty | Prerequisites (platform-recorded) | Verified objectives |
|---|---|---|---|
| LINUX-001 | beginner | none | navigate filesystem, create dirs/files, move (not copy) a file |
| LINUX-002 | beginner | LINUX-001 | read permission bits, set exact octal mode, reason about file vs. script permissions |
| LINUX-003 | beginner | LINUX-002 | primary vs. supplementary groups, create group/service account, shared-directory permissions |
| LINUX-004 | beginner | LINUX-003 | find process by name, understand PID/signals, send SIGTERM, background a job |
| LINUX-007 | intermediate | LINUX-006 | read head/tail without opening whole file, `grep -c` counts, recursive search, record evidence |
| NET-002 | beginner | none | CIDR network/broadcast/host-range math, public/private classification, non-overlapping subnet allocation |
| NET-003 | beginner | none | reproduce refused/unreachable/DNS failures, map OSI layer names, encapsulation order |
| LINUX-006 | intermediate | **LINUX-005** (per its own file — not in this assignment) | read interfaces/addresses, list listening sockets, query local HTTP service |
| NET-006 | intermediate | **NET-005** (per its own file — not in this assignment) | socket inventory, loopback-bound vs. down, repair bind address |
| NET-008 | intermediate | **NET-006** | three-way handshake, refusal vs. timeout, UDP statelessness, TCP close state |

> Two prerequisite gaps to flag in class, since the platform does not enforce
> prerequisites and will let a student start anyway:
> - `LINUX-007`'s own `prerequisites:` field names `LINUX-006`, which is
>   listed here as optional/stretch rather than mandatory for day one.
> - `LINUX-006`'s own `prerequisites:` field names `LINUX-005` (Services),
>   and `NET-006`'s names `NET-005` (Routing and Reachability) — neither is
>   part of today's assignment. Students can still complete `LINUX-006` and
>   `NET-006` without them; the concepts needed are self-contained in each
>   lab's own task description. Mention this so nobody is confused by the
>   platform showing a lab as "waiting on" something you didn't assign.

## Recommended completion order (as given to students)

Linux core → Linux core → Linux core → Linux core → Logs, then networking
stretch labs in the order listed. See the student doc for the exact table.

## Estimated completion time

- Mandatory core: **~2 hours 20 minutes** (20+25+30+25+30 minutes)
- Full assignment including all stretch labs: **~5 hours 25 minutes**
- Plan a single classroom session around the mandatory core; assign the
  stretch labs as take-home practice before the next SOC-focused session.

## Assessment rubric

Grade out of 20. Automated platform pass/fail is the primary signal; use the
qualitative column to calibrate borderline cases (e.g., a student who passes
by trial-and-error vs. one who clearly understood the task).

| Criterion | Points | What "full marks" looks like |
|---|---|---|
| Mandatory labs completed (platform-verified pass) | 10 | All 5 core labs show a green check |
| Time-to-completion reasonable for skill level | 2 | Finished core within ~3 hours without excessive hint escalation |
| Hint usage | 3 | Used hint level 1 before 3; did not jump straight to level 3 on every lab |
| Evidence quality (LINUX-007 specifically) | 3 | Correct error count, correct transaction id, *and* correct source file path — all three, not just one |
| Stretch labs attempted | 2 | Attempted at least 2 of the 5 optional labs |

A student who passes every mandatory lab's automated check but cannot answer
the knowledge-check questions below in their own words has memorized a
command sequence rather than learned the concept — flag this for a follow-up
conversation, not a lower score on this assignment alone.

## Five interview questions (ask verbally, no platform access during the answer)

1. "You `chmod 777` a file to make a permission error go away. What did you
   just do wrong, and what should you have checked first?"
2. "A process won't die when you send it a normal kill signal. What do you try
   next, and why does that one work when the first one didn't?"
3. "You're asked to find 'the error' in a log file that's 50,000 lines long.
   Walk me through your first three commands."
4. "What is the difference between a user's primary group and a supplementary
   group, and why would giving a shared folder to a group instead of a single
   user matter for security?"
5. "A teammate says a service 'is running but nobody can reach it.' What two
   things do you check before assuming the firewall is the problem?"

## Five knowledge-check questions (written, can be done on paper or in chat)

1. What command moves a file without leaving a copy behind, and how is that
   different from the command that would leave one?
2. In the permission string `rwxr-x---`, who can write to this file, and who
   can execute it?
3. What is the difference between `kill <pid>` and `kill -9 <pid>`?
4. What does it mean if `grep -c ERROR app.log` returns `0`? Is that the same
   as the file not existing?
5. If a service is bound to `127.0.0.1` instead of `0.0.0.0`, can another
   machine on the network reach it? Why or why not?

## Instructor-only answers

**Interview questions**

1. `chmod 777` grants world write and execute, which is almost never correct
   and often creates a new vulnerability instead of fixing the original
   error. Check who actually needs access and the minimum mode that grants
   it — usually something like `640` or `750` — before touching the mode at
   all.
2. The default `kill` sends `SIGTERM`, which the process can ignore or trap.
   If it doesn't respond, escalate to `kill -9` (`SIGKILL`), which the kernel
   delivers unconditionally and the process cannot intercept.
3. `head`/`tail` to get a feel for the file first, then `grep -c PATTERN
   file` to count matches, then `grep PATTERN file` (or `grep -n`) to see the
   actual matching lines before concluding anything.
4. A primary group is fixed at account creation and is what new files the
   user creates belong to by default; supplementary groups are added
   memberships that grant access without changing that default. Giving a
   folder to a group (not a person) means access survives personnel changes —
   add/remove group membership instead of re-chmod'ing the folder every time
   someone joins or leaves.
5. Check whether the process is actually listening on the expected port
   (`ss -ltnp` or similar), and check what address it's bound to — a
   service bound to loopback only will never be reachable from the network
   regardless of firewall rules.

**Knowledge-check answers**

1. `mv` moves (no copy left behind); `cp` copies and leaves the original in
   place. The lab specifically checks that the original is gone.
2. Owner has read/write/execute (`rwx`); group has read/execute (`r-x`);
   others have none (`---`). Only the owner can write.
3. `kill <pid>` sends `SIGTERM` (default signal 15), a polite request the
   process can catch and handle gracefully. `kill -9 <pid>` sends `SIGKILL`,
   which terminates the process immediately and cannot be caught, blocked, or
   ignored.
4. It means zero lines contain the word "ERROR" in that file — a real,
   meaningful result. It is not the same as the file not existing; a missing
   file produces an error from `grep` itself (`No such file or directory`),
   not a count of `0`.
5. No. `127.0.0.1` is the loopback interface — only processes on the same
   host can reach it. `0.0.0.0` binds to all interfaces and is reachable from
   the network (subject to firewall rules). This is the exact fix taught in
   `NET-006`.

## Delivery notes

- Verified against the live `lab.yaml` files in this repository as of
  2026-12-24; re-check prerequisites and durations if labs are edited later.
- No new labs, verifiers, or platform code were touched to produce this
  assignment — it uses only labs that shipped before this task began.
