# Local review ready · production hold

The feature is available for synthetic review on feat/assignment-management. Certification content and its release checks remain unchanged. See [the final integration audit](14-integration-handoff.md) for current evidence.

Before release:

1. Extend the verified Linux, Networking and Terraform sample to additional labs. Review automatic eligibility per lab and version. Confirm TF-014 readiness and TF-024 evidence with the lab owner before any change.
2. Confirm staff directory scope, same-name disambiguation, accessibility and privacy policy. Validate identity changes, entitlement expiration and suspended accounts under the target deployment.
3. Load test row locking and access checks with large rosters. The current book stores an instructor's entire history and reads the directory on staff requests. Add pagination and retention policies before scaling.
4. Rehearse migration and rollback on disposable data. Add operational monitoring and independent security review. Audit entries preserve sensitive commands but are not tamper-proof against a database administrator.
5. Validate additional browsers and real devices. Review the 15-second student refresh and manual staff refresh with instructors. External notifications remain disabled.
