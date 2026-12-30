# Today's Assignment — Linux & Networking Foundations for Security Analysts

This is your first hands-on assignment on the JumpToTech Labs platform. It uses
labs that already exist on the platform today — nothing here is new or
experimental. The goal is to build the Linux and networking instincts every
SOC Analyst, Security Operations Analyst and Security+ candidate needs before
touching logs, alerts and incident evidence for real.

## Why these labs

Every security investigation starts on a command line. Before you can read an
authentication log or triage a network alert, you need to be fast and certain
with files, permissions, accounts, processes and basic networking. That is
what this assignment covers.

## Learning objectives

By the end of today you will be able to:

- Navigate a Linux filesystem and manage files and directories from the shell
- Read and set file permissions, and explain why a permission is wrong
- Create and inspect user/group accounts and explain shared access
- Find, inspect and signal a running process
- Read and filter a log file to find one specific piece of evidence
- (Stretch) Reason about IP addressing, OSI layers, listening sockets and TCP connection state

## How this works

1. Open the JumpToTech Labs catalog and start each lab in the order below.
2. Each lab gives you a real sandbox (your own private container) and a
   scenario. Nothing you do affects anyone else's session.
3. Use the in-platform hints if you get stuck — they unlock progressively and
   never hand you the final command.
4. A lab is "done" when the platform's automated check turns green. That check
   reads the real state of your sandbox; it does not read what you typed.

## Mandatory exercises (core assignment)

Complete these in order. Budget about **2 hours 20 minutes** total.

| Order | Lab ID | Title | Est. time | What it teaches |
|---|---|---|---|---|
| 1 | `LINUX-001` | Files and Directories | 20 min | Creating, moving and organizing files from the shell |
| 2 | `LINUX-002` | File Permissions | 25 min | Reading and setting exact permission bits with `chmod` |
| 3 | `LINUX-003` | Users and Groups | 30 min | Creating accounts/groups and reasoning about shared access |
| 4 | `LINUX-004` | Processes | 25 min | Finding a process by name, sending signals, backgrounding a job |
| 5 | `LINUX-007` | Reading and Filtering Logs | 30 min | Searching logs for one fact and recording it as evidence |

`LINUX-007` is the closest thing on the platform today to a real SOC task:
you are given a log and a customer complaint, and you have to find and prove
one answer. Treat it as a preview of the triage work ahead.

## Optional / stretch exercises (if you have time)

These build the networking vocabulary used in later SOC and Security+
material. Do as many as you can; none of them block tomorrow's work.

| Lab ID | Title | Est. time | What it teaches |
|---|---|---|---|
| `NET-002` | IPv4, CIDR and Subnet Masks | 30 min | Reading subnets, host ranges, and public/private address classification |
| `NET-003` | Which Layer Is This Failure In? | 30 min | Telling a DNS failure apart from a connection refusal apart from a routing failure |
| `LINUX-006` | Networking Basics | 30 min | Reading a host's own interfaces, addresses and listening ports |
| `NET-006` | Sockets and Listening Ports | 35 min | Why a port number alone does not identify a service; fixing a bind-address mistake |
| `NET-008` | TCP and UDP — Handshake, State and Connection Lifecycle | 40 min | Reading the three-way handshake and connection states — essential for reading packet captures later |

## A note on how grading works

Every lab above is graded automatically by reading the real state of your
sandbox filesystem, accounts and processes — not by scoring what you typed.
There is no way to "fake" a pass by editing a result file; the checks read the
actual system, the same way a senior engineer would verify your work.

## What to submit

When you finish, your instructor can see your completion status directly on
the platform — you do not need to submit anything separately. If you want to
flag something unclear or interesting you found along the way, bring it to
the next session; that observation is often worth more than the lab itself.

## If you get stuck

1. Re-read the lab's **story** and **task** sections — they usually state the
   exact target, including file paths and expected values.
2. Open hint level 1 before trying to guess. It is designed to nudge, not
   spoil.
3. If a check fails and you cannot see why, run the command the lab names in
   its hints (for example `ls -l`, `id`, `ps aux`, `grep -c`) and compare its
   output to what the task describes line by line.
4. If you are still stuck after hint level 3, bring the specific failing
   check's label to your instructor — do not just say "it doesn't work."

---

## Announcement (ready to send)

Copy the text below as-is into the class WhatsApp group.

> 📋 **Today's Lab Assignment — Linux & Networking for Security Analysts**
>
> Hi team! Today's hands-on assignment is live on the platform. 🎯
>
> **Core labs (please complete all 5, ~2h20m total):**
> 1️⃣ LINUX-001 — Files and Directories
> 2️⃣ LINUX-002 — File Permissions
> 3️⃣ LINUX-003 — Users and Groups
> 4️⃣ LINUX-004 — Processes
> 5️⃣ LINUX-007 — Reading and Filtering Logs
>
> **Bonus / stretch labs (optional, do as many as you can):**
> NET-002 • NET-003 • LINUX-006 • NET-006 • NET-008
>
> ✅ Each lab is graded automatically the moment you finish — the green
> checkmark is your proof of completion, no submission needed.
> 💡 Stuck? Use the in-lab hints (they unlock step by step) before asking —
> but don't be shy to ask either!
>
> See you in the next session where we put these skills to work on a real
> SOC-style investigation. Good luck! 🔐

---

*Related: [02-instructor-guide.md](02-instructor-guide.md) for the rubric, interview
questions, knowledge checks and answers (instructor-only — do not share with
students).*
