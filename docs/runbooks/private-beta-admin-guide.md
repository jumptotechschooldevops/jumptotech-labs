# Administrator guide — the 10-student, 14-day private beta

Everything below uses functionality that already exists and is already
tested. There is no new code for onboarding or access management — only
configuration, and the commands you run as the operator. See
[commercial-access.md](../commercial-access.md) and
[instructor-guide.md](instructor-guide.md) for the full reference this guide
is a quick-start for.

## 1. Before you invite anyone

Run these checks on the production host once, before sending any invitation.
Every command below is `prod exec -T api … operator-cli.ts`, abbreviated
`ops` per [private-beta-operations.md §1](private-beta-operations.md#1-the-production-command).

1. **Confirm the access policy is `entitlement`, not `open`.** This is what
   makes "no public registration" real: a signed-in account gets zero lab
   access until you explicitly grant it. It defaults to `entitlement`
   automatically whenever the deployment runs with `NODE_ENV=production` —
   confirm it rather than assume it:

   ```bash
   ops access list
   ```

   The first line prints `policy: entitlement`. If it says `policy: open`,
   stop and fix the deployment's `NODE_ENV`/`ACCESS_POLICY` before inviting
   anyone.

2. **Confirm the capacity limits.**

   ```bash
   ops status
   ```

   Look for `slots: 0 of 5 held` and `per student: 1`. `MAX_ACTIVE_SESSIONS`
   defaults to 20 in code, not 5 — it needs an explicit environment variable
   at deploy time. `make production-config-check` (already in the
   Infrastructure team's deployment sequence) hard-fails unless this is
   exactly 5/1, so a wrong value cannot silently deploy — but confirm it here
   too.

3. **Confirm the Docker track is off.**

   ```bash
   ops status
   ```

   Under `providers:`, `docker` should read `off (by configuration)`
   (`DOCKER_TRACK_ENABLED=false`), pending an independent isolation review.
   Leave it as-is.

## 2. Set up Google Sign-In

The platform's sign-in is standard OpenID Connect with no provider-specific
code — verified this session against Google's real configuration (issuer,
endpoints and supported scopes all line up with what the client already
expects). **No code changes are needed.** This is a one-time setup in Google
Cloud Console plus a few environment variables.

1. **Create an OAuth client.** Google Cloud Console → APIs & Services →
   Credentials → Create Credentials → OAuth client ID → Application type
   *Web application*. Add an authorized redirect URI of
   `https://<your-domain>/auth/callback`. Save the Client ID and Client
   Secret.

2. **Leave the OAuth consent screen in "Testing" status, and add your 10
   students as test users.** A consent screen in Testing status only lets the
   email addresses you've explicitly listed (up to 100) sign in at all —
   everyone else is refused by Google itself, before the application ever
   sees them. In effect, this *is* your allowlist, enforced one layer earlier
   than the application's own access grants. (The platform's own design
   intentionally has no email-based pre-invitation — see §3 — so this
   Google-side list is the real gate on "who may even sign in.")

3. **Set these environment variables** on the api service (coordinate the
   actual deployment with Infrastructure):

   ```bash
   AUTH_MODE=oidc
   OIDC_ISSUER=https://accounts.google.com
   OIDC_CLIENT_ID=<from step 1>
   OIDC_CLIENT_SECRET=<from step 1>
   ```

   `OIDC_REDIRECT_URI` and `OIDC_SCOPES` don't need to be set — their
   defaults (`<app url>/auth/callback` and `openid profile email`) are
   already exactly right for Google.

4. **Smoke-test it yourself first.** Sign in with your own Google account
   before telling any student to. You should land back on the app signed in,
   and see "Your account does not have lab access yet" — that message means
   sign-in worked and access-gating is doing its job.

## 3. Invite and grant your 10 students

The platform does not support granting access to an email address before
someone signs in — access is always granted to an account, and an account is
only created on first sign-in. So "inviting" a student is two steps: tell
them to sign in, then grant them access once they have. This is the
platform's documented, intended design, not a workaround.

1. Add the student's email as a Google test user (§2.2) if you haven't
   already — that's what actually lets them sign in at all.
2. Ask them to sign in once (the [student guide](../private-beta-student-guide.md)
   covers exactly what to tell them). After they do, they have an account
   but no lab access yet.
3. Find their account:

   ```bash
   ops access find --email student@example.com
   ```

   Every grant command uses the internal user id this prints, never the
   email — the platform deliberately refuses to accept an email as the
   target of a grant.

4. Grant them 14 days of access, labelled as a beta participant, no plan, no
   payment, no subscription:

   ```bash
   ops access grant <user-id> --until 2027-01-01T23:59:59Z --kind beta \
     --by <your name> --reason "private beta cohort 1, 14 days"
   ```

   Replace `--until` with exactly 14 days from today, in UTC with the `Z`
   suffix — a bare date or local time is refused on purpose, because it would
   mean a different moment on every host. `--kind beta` is a label; it
   doesn't change what they can access. No `--plan` is needed: without one,
   they get every track the deployment has turned on, which is already
   everything except Docker.

5. Confirm it:

   ```bash
   ops access show <user-id>
   ```

   Should read `access: ACTIVE — may use labs` with the correct window.

6. Repeat for all 10. `ops access list --state ACTIVE` shows everyone
   currently granted.

This grant goes through the operator's own row, entirely separate from
anything billing touches. There's no credit card anywhere in this flow, and
nothing here can turn into an automatic subscription.

## 4. Day-to-day: status, progress, capacity

- `ops status` — how many of the 5 slots are in use right now.
- `ops access list --state ACTIVE` — all 10 students and their windows.
- `ops access show <user-id>` — one student: state, window, running labs,
  last 20 access changes.
- **To see what students are actually doing** — live sessions and recent
  attempts — give yourself the INSTRUCTOR or ADMIN role and open the in-app
  classroom view:

  ```bash
  ops role set <your-user-id> ADMIN --by <your name> --reason "run the beta"
  ```

  Then sign in and open the Classroom link in the app. It shows every
  running lab (student, lab, state, last activity, last Check), refreshed
  every 15 seconds, and per student their **recent activity and last 20
  attempts** — that's your view into progress. ADMIN can also end a stuck
  lab from that view; INSTRUCTOR is read-only there. Giving yourself the role
  to *view* the classroom is separate from having lab *access* yourself — to
  run labs as a test, grant your own account the same way you grant a
  student's.

Capacity-full messaging is already built and tested: hitting the 5-concurrent
limit shows "All lab environments are in use... One frees up as soon as
another student finishes or goes idle." Nothing to configure.

## 5. Removing a student's access

**Always include `--end-sessions --yes` if you mean right now.** Verified
directly this session, down to the exact mechanism. `ops access revoke` or
`ops access suspend` *without* `--end-sessions` blocks every *new* action
immediately, but deliberately leaves an already-running lab and its open
terminal alone — so an accidental revoke can't destroy someone's unsaved
work. If the student happens to be mid-session, that terminal stays usable
until their next keystroke triggers the next access check (at most 30
seconds of further typing), or indefinitely if they simply stop typing and
leave it open. Add `--end-sessions --yes` and the platform tears the lab down
through its real teardown path, which proactively closes the terminal
connection immediately — the same mechanism "End Lab" uses, confirmed this
session by a test run against the actual server.

```bash
ops access revoke <user-id> --by <your name> --reason "left the beta" --end-sessions --yes
```

For a full, clean removal — also end any browser sign-in they're currently
holding so a cached session can't linger:

```bash
ops sign-out <user-id> --by <your name> --reason "left the beta"
```

Revocation deletes nothing: their account, sign-in history and progress are
untouched. A later `grant` brings the same person back exactly as they were.

## 6. What happens at day 14

Nothing you need to run. Access ends by itself the instant the clock passes
the `--until` you set — verified this session against the platform's own
access-evaluation logic: active right up to that exact moment, expired from
that moment on, with no job or sweep required for it to take effect. The
student's next request after that is refused with "Your lab access has
ended." Use `--end-sessions --yes` too if you want it to end immediately
rather than when they next touch the keyboard.

To extend someone past 14 days, grant again with a later `--until`. To end it
early, either grant with an earlier (still-future) `--until`, or revoke.

## 7. Feedback and bugs

Collected outside the application, in a dedicated Telegram group — no in-app
feedback or bug-report feature was built for this beta, by decision. Share
the Telegram group's invite link with your 10 students.

## 8. What was verified this session, and how

| Claim | Evidence |
|---|---|
| Auth & access control intact | 1,157 / 1,157 passed — the full `test:security` suite, fresh run |
| 14-day-style expiry is correct at the exact boundary | 24 / 24 passed, including the specific test for a half-open window: in at `startsAt`, out at `expiresAt` |
| Operator grant/suspend/restore/revoke, with and without `--end-sessions` | 16 / 16 passed |
| Ending a session proactively closes an already-open terminal, for real | 23 / 23 passed against the real terminal server and a real WebSocket, including direct tests of the internal endpoint the api calls when a session ends |
| Google OIDC compatibility | Read the client's discovery/validation code for provider-specific assumptions (found none), then fetched Google's actual live discovery document and confirmed every field the client checks lines up |

No application code was changed to reach any of this — every item exercises
functionality that already existed before this session.

## 9. Command cheat-sheet

| Do this | Command |
|---|---|
| Check policy & capacity | `ops status` |
| Find a student by email | `ops access find --email <addr>` |
| Grant 14 days, beta | `ops access grant <id> --until <+14d ISO8601> --kind beta --by <you> --reason <text>` |
| Check one student | `ops access show <id>` |
| List everyone active | `ops access list --state ACTIVE` |
| Remove now, fully | `ops access revoke <id> --end-sessions --yes --by <you> --reason <text>` |
| …and kill any browser sign-in | `ops sign-out <id> --by <you> --reason <text>` |
| Pause, keep their lab running | `ops access suspend <id> --by <you> --reason <text>` |
| Un-pause | `ops access restore <id> --by <you> --reason <text>` |
| Make yourself ADMIN (classroom view) | `ops role set <id> ADMIN --by <you> --reason <text>` |
