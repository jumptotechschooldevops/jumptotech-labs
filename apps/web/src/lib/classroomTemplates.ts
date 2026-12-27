type Plan = { title: string; labs: string[]; instructions: string; mode: 'Hybrid' | 'Instructor' };
const plans: Plan[] = [
  {
    title: 'Linux and Networking Fundamentals',
    labs: ['LINUX-001', 'LINUX-002', 'NET-002', 'NET-006'],
    mode: 'Hybrid',
    instructions:
      'Build the file tree and correct permissions. Explain your subnet allocation and identify which sockets accept remote connections.',
  },
  {
    title: 'Cybersecurity Fundamentals',
    labs: ['CYB-001', 'CYB-002', 'CYB-003', 'CYB-004', 'CYB-005'],
    mode: 'Instructor',
    instructions:
      'Prioritize the risks and classify the incidents. Cite the log evidence, record permission changes and explain how account access was restricted.',
  },
  {
    title: 'Linux Security',
    labs: ['CYB-006', 'CYB-007', 'CYB-008', 'CYB-009', 'CYB-010'],
    mode: 'Hybrid',
    instructions:
      'Investigate the Linux events. Describe how you validated the SSH configuration, process state and remaining privileges. Separate staged files from enforced changes.',
  },
  {
    title: 'Network Security',
    labs: ['CYB-011', 'CYB-012', 'CYB-013', 'CYB-014', 'CYB-015'],
    mode: 'Hybrid',
    instructions:
      'Classify traffic and review policy order, DNS activity and segmentation. Explain which conclusions still require live reachability evidence.',
  },
  {
    title: 'SOC Operations',
    labs: ['CYB-016', 'CYB-017', 'CYB-018', 'CYB-019'],
    mode: 'Instructor',
    instructions:
      'Prioritize alerts, correlate accounts and build a timeline. Include your evidence handling decisions and escalation rationale.',
  },
  {
    title: 'Windows Security',
    labs: ['CYB-021', 'CYB-022', 'CYB-023', 'CYB-024', 'CYB-025'],
    mode: 'Instructor',
    instructions: 'Review Windows logon events and permissions. Identify gaps in audit coverage.',
  },
  {
    title: 'Identity and Access Management',
    labs: ['CYB-026', 'CYB-027', 'CYB-028', 'CYB-029', 'CYB-030'],
    mode: 'Instructor',
    instructions: 'Trace effective group membership, review stale accounts and justify least privilege.',
  },
  {
    title: 'SIEM and Log Analysis',
    labs: ['CYB-031', 'CYB-032', 'CYB-033', 'CYB-034', 'CYB-035'],
    mode: 'Instructor',
    instructions: 'Validate ingestion, correlate events across sources and document gaps in coverage.',
  },
  {
    title: 'Incident Response',
    labs: ['CYB-036', 'CYB-037', 'CYB-038', 'CYB-039', 'CYB-040'],
    mode: 'Instructor',
    instructions:
      'Submit a timeline, containment rationale, evidence custody notes and an escalation handoff.',
  },
  {
    title: 'Identity Governance',
    labs: ['CYB-041', 'CYB-042', 'CYB-043', 'CYB-044', 'CYB-045'],
    mode: 'Hybrid',
    instructions: 'Reconcile permissions with approvals, identify residual access and justify follow-up checks.',
  },
  {
    title: 'Cloud Audit Investigations',
    labs: ['CYB-046', 'CYB-047', 'CYB-048', 'CYB-049', 'CYB-050'],
    mode: 'Hybrid',
    instructions: 'Use synthetic cloud records to distinguish access from observed impact. Cite each decision.',
  },
  {
    title: 'Incident Decisions',
    labs: ['CYB-051', 'CYB-052', 'CYB-053', 'CYB-054', 'CYB-055'],
    mode: 'Hybrid',
    instructions: 'Reconstruct the timeline, defend severity and assign an escalation owner and deadline.',
  },
  {
    title: 'SOC Shift and Interview Practicum',
    labs: ['CYB-056', 'CYB-057', 'CYB-058', 'CYB-059', 'CYB-060'],
    mode: 'Instructor',
    instructions: 'Defend the five decisions and submit both shift reports before ending the final sandbox.',
  },
  {
    title: 'SOC Analyst Final Assessment',
    labs: ['CYB-020','CYB-035','CYB-040'],
    mode: 'Instructor',
    instructions:
      'Complete the first-shift, correlation and recovery challenges. Explain your triage order, containment choices and residual risk in a shift handoff.',
  },
];
export function classroomTemplates(catalog: { id: string; track: string }[]) {
  const tracks = new Map(catalog.map((l) => [l.id, l.track]));
  return plans.map((plan) => ({
    ...plan,
    available:
      plan.labs.length > 0 &&
      plan.labs.every(
        (id) =>
          tracks.get(id) ===
          (id.startsWith('CYB-') ? 'cybersecurity' : id.startsWith('NET-') ? 'networking' : 'linux'),
      ),
  }));
}
