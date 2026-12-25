# Application architecture

TrackPage checks preview availability in development. The hash router loads the React center on demand. Center owns navigation, server snapshots and commands. Learning renders lessons and interviews. Assessment handles practice, timed attempts and review. Shared components use the application theme, the existing request client and catalog progress.

The Express app mounts an authenticated student router only for the isolated preview. Course reads the private Terraform files on the server, joins objectives to lessons and prompts and grades by question ID. Keep the repository content directory available to the local API. The web client needs no content files. PostgreSQL stores progress independently from laboratory records.

For another track, supply its own course loader, domain and objective mapping, content version, entitlement and catalog route. Reuse the assessment presentation and attempt protocol. The current server adapter assumes numbered Terraform domains and the committed forms.
