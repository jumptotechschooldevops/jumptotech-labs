# Authorization and isolation

The assignments router inherits browser CORS, origin checks and authentication. It accepts OIDC identities. The assignments:manage policy grants management to INSTRUCTOR and ADMIN within each owner's book. Staff cannot edit another owner's batches or tasks. Directory discovery spans same-issuer students. Deployment owners should verify this scope against organizational privacy requirements before launch.

Student reads use the recipient index and filter each assignment and work item again. Staff groups, other students, batch names, private reasons and internal user IDs are excluded. A supplied student selector or score fails student writes. All responses use private no-store caching. Changes use parameterized SQL. Audit metadata includes the authenticated actor, time, action, target and grade change where applicable.

Lab permission is re-evaluated through access.decide. Start and submission require access to every required lab. Provider readiness and the launch pause gate lab links. Normal lab routes still control launch and session authorization. Assignment membership creates no entitlement. Staff can plan assignments during outages. A student missing access sees guidance to contact the instructor.

Restrict database access to assessment notes and audit records. No data retention or deletion schedule was introduced. Review retention and privileged operations before real use.
