/**
 * Lab definition schema + loader.
 *
 * A lab is a declarative YAML document under `labs/<track>/<dir>/lab.yaml`.
 * Nothing in the frontend, the API routes, the orchestrator, or the verifier
 * hardcodes lab content: adding `labs/kubernetes/k8s-011-example/lab.yaml` is
 * sufficient to make a new lab appear in the catalog and become verifiable.
 *
 * The schema is strict on purpose:
 *   - Every object is `.strict()`, so an unknown key is an error rather than
 *     silently ignored data.
 *   - `requirements[]` is drawn from the closed vocabulary in
 *     `requirements.ts`. There is no requirement type that executes anything,
 *     and no field anywhere in this schema carries a command, script, or
 *     shell fragment.
 *   - Setup manifest paths are confined to the lab's own directory.
 *   - At least one reference must point at official upstream documentation.
 */
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { parse as parseYaml } from 'yaml';
import { LAB_ID_PATTERN } from './validation.js';
import {
  isSupportedRequirementType,
  requirementFamily,
  REQUIREMENT_TYPES,
  requirementSchema,
  type Requirement,
  type RequirementFamily,
} from './requirements.js';
import {
  ISOLATION_MODES,
  LAB_NETWORK_MODES,
  SANDBOX_CAPABILITIES,
  LAB_PROVIDERS,
  PROVIDER_ISOLATION,
  type IsolationMode,
  type LabNetworkMode,
  type SandboxCapability,
  type LabProviderId,
} from './providers/catalog.js';
import { dockerSetupSchema, isEmptyDockerSetup } from './docker/setup.js';
import { LAB_CAPABILITIES } from './session/isolation.js';

/**
 * Official documentation hosts, per track.
 *
 * The platform's content rule is that teaching material is written from
 * upstream documentation. This is data, not logic — a new track adds an entry
 * here rather than a branch anywhere else.
 *
 * The Linux entry lists the authorities the Linux track is written from: the
 * GNU Coreutils and Bash manuals, the Linux man-pages project, the kernel's
 * own documentation, and Ubuntu/Debian manpages where distribution behaviour
 * is what the lab is teaching.
 */
export const OFFICIAL_DOC_HOSTS: Record<string, readonly string[]> = {
  kubernetes: ['kubernetes.io', 'www.kubernetes.io', 'github.com/kubernetes'],
  linux: [
    'man7.org',
    'www.man7.org',
    'www.gnu.org',
    'gnu.org',
    'www.kernel.org',
    'kernel.org',
    'help.ubuntu.com',
    'ubuntu.com',
    'manpages.ubuntu.com',
    'manpages.debian.org',
    'www.debian.org',
    'pubs.opengroup.org',
  ],
  terraform: ['developer.hashicorp.com', 'www.terraform.io', 'terraform.io'],
  docker: ['docs.docker.com', 'docker.com', 'www.docker.com', 'github.com/docker'],
  aws: ['docs.aws.amazon.com', 'aws.amazon.com'],
  /*
   * Cybersecurity's primary sources are standards and advisory bodies rather
   * than a single vendor: NIST defines incident-handling practice, MITRE
   * maintains ATT&CK (adversary technique taxonomy) and CWE (weakness
   * taxonomy), CISA and CIS publish defensive guidance, IANA assigns the port
   * numbers a traffic-classification lab reads, and FIRST maintains CVSS. The
   * OpenSSH and Linux manual pages (shared with the `linux` track's own
   * allowance of man7.org) are the authority for sshd_config, chmod, ps and
   * kill — this track asks nothing of a tool that is not documented there.
   */
  cybersecurity: [
    'csrc.nist.gov',
    'attack.mitre.org',
    'cwe.mitre.org',
    'www.cisa.gov',
    'cisa.gov',
    'www.cisecurity.org',
    'cisecurity.org',
    'www.iana.org',
    'iana.org',
    'www.first.org',
    'first.org',
    'man7.org',
    'www.man7.org',
    'man.openbsd.org',
  ],
  /*
   * Networking is the one track whose primary sources are standards bodies
   * rather than a vendor: addressing, DHCP, NAT and DNS behaviour is *defined*
   * by the IETF and the numbers are *assigned* by IANA, so an RFC is the
   * upstream document here in the way kubernetes.io is for a Kubernetes lab.
   *
   * Every host below is required by a lab in the track's own curriculum plan:
   *   rfc-editor.org  NET-002 (RFC 4632/1918/1122/950/3927), NET-010 (RFC 2131
   *                   DHCP), NET-019 (RFC 2663/3022/6888 NAT)
   *   iana.org        NET-002 — the IPv4 Special-Purpose Address Registry, the
   *                   assignment authority the RFCs delegate to
   *   man7.org        NET-002 `ip-route(8)`, NET-021 `ip-netns(8)` — iproute2
   *   docs.kernel.org NET-021 — network namespaces, documented by the kernel
   *   kubernetes.io   NET-024/025/026/027/032/033 — Services, EndpointSlices,
   *                   NetworkPolicy, CoreDNS, Ingress, Gateway API
   *   docs.docker.com NET-010/019/021/022/023 — IPAM, network drivers,
   *                   published ports, the embedded DNS resolver
   *   docs.aws.amazon.com  the plan grounds its AWS-flavoured labs in AWS
   *                   technical documentation only, and claims no AWS exam
   */
  networking: [
    'www.rfc-editor.org',
    'rfc-editor.org',
    'www.iana.org',
    'iana.org',
    'man7.org',
    'www.man7.org',
    'docs.kernel.org',
    'kubernetes.io',
    'docs.docker.com',
    'docs.aws.amazon.com',
  ],
  /*
   * Computer Science fundamentals is a `FOUNDATIONAL SKILL` track that claims
   * no certification, so its authorities are the primary specifications and
   * reference manuals for the things it teaches — each one named in the
   * track's own source review:
   *   docs.python.org     the language and standard library (~40 pages cited)
   *   peps.python.org / packaging.python.org / pip.pypa.io
   *                       dependency specification and resolution
   *   man7.org            syscalls, `proc(5)`, signals, inodes, limits
   *   docs.kernel.org     memory management, cgroup v2, the scheduler, procfs
   *   gnu.org             Bash (redirection, exit status, environment) and
   *                       coreutils (block size, MB vs MiB)
   *   rfc-editor.org      HTTP, JSON, URI, UTF-8, ASCII, TCP, bearer tokens
   *   iana.org            the HTTP status code and character set registries
   *   unicode.org         The Unicode Standard
   *   yaml.org            the YAML 1.2.2 specification
   *   sqlite.org          the engine students actually run — SQL, planner, txns
   *   postgresql.org      the production engine — indexes, MVCC, connections
   *   kubernetes.io / docs.docker.com
   *                       where these concepts are consumed (Pod lifecycle,
   *                       container resource limits)
   *
   * Deliberately absent: training.linuxfoundation.org. The track's source
   * review read the LFCS page once, in order to *decline* claiming LFCS
   * coverage. A certification vendor's training site is not a technical source
   * of truth, and this allowlist is what "official documentation" means.
   */
  /*
   * Ansible has a single upstream: the project's own documentation. Every
   * reference in the track's ten labs is a page under docs.ansible.com — the
   * module index, the inventory and playbook guides, and the user guide pages
   * on variables, conditionals, handlers, templating and roles.
   *
   * Deliberately narrow. Red Hat's product documentation and its training
   * pages are not here: the track teaches ansible-core, claims no
   * certification, and a vendor's course catalogue is not a technical source
   * of truth.
   */
  ansible: ['docs.ansible.com'],
  /*
   * CI/CD has no single upstream, because the track deliberately teaches two
   * systems rather than one: a pipeline is a portable idea and a student who
   * has only seen Actions has learned a vendor, not the subject. Each host is
   * the primary documentation for something a lab actually asks for:
   *   docs.github.com   workflow syntax, events, jobs, steps, artifacts
   *   www.jenkins.io    declarative Pipeline syntax, stages, credentials
   *   github.com        the Actions the labs use, documented in their repos
   *   docs.docker.com   CICD-005 — the Dockerfile a build step consumes
   *   git-scm.com       the repository model the whole track assumes
   */
  cicd: [
    'docs.github.com',
    'www.jenkins.io',
    'jenkins.io',
    'github.com',
    'docs.docker.com',
    'git-scm.com',
  ],
  cs: [
    'docs.python.org',
    'peps.python.org',
    'packaging.python.org',
    'pip.pypa.io',
    'man7.org',
    'www.man7.org',
    'docs.kernel.org',
    'www.gnu.org',
    'gnu.org',
    'www.rfc-editor.org',
    'rfc-editor.org',
    'www.iana.org',
    'iana.org',
    'www.unicode.org',
    'unicode.org',
    'yaml.org',
    'www.yaml.org',
    'www.sqlite.org',
    'sqlite.org',
    'www.postgresql.org',
    'postgresql.org',
    'kubernetes.io',
    'docs.docker.com',
  ],
};

/**
 * Which requirement families a provider can actually verify.
 *
 * The check this table exists for: a Linux lab cannot ask for `pod_running`,
 * because there is no Kubernetes API behind a Linux sandbox to read it from,
 * and a Kubernetes lab cannot ask for `file_mode`, because the verifier has no
 * sandbox filesystem to look at. Catching that at load time turns a runtime
 * "unsupported" into a precise authoring error.
 *
 * The `linux` family is the one that additionally needs the sandbox to answer
 * an inspection command (process table, listening sockets, account databases).
 * Only the Linux provider claims it: a Terraform sandbox has a filesystem but
 * runs no services, so a Terraform lab asking `port_listening` is an authoring
 * error rather than a check that would quietly never pass.
 */
export const PROVIDER_REQUIREMENT_FAMILIES: Record<LabProviderId, readonly RequirementFamily[]> = {
  kubernetes: ['kubernetes'],
  // `iam` is a *parse* of a document on disk, so any provider with a sandbox
  // filesystem can answer it. The Linux sandbox is where simulated AWS labs
  // run until the real AWS provider exists, so it is the provider that claims
  // it — see docs/aws-production-security-spec.md.
  linux: ['filesystem', 'linux', 'iam', 'cloudformation'],
  terraform: ['filesystem', 'terraform'],
  // Docker labs are graded against the session's own daemon and its workspace,
  // never against the sandbox filesystem — see the `docker` family.
  docker: ['docker'],
  aws: [],
  // An Ansible lab reads its own project files through the control node's
  // filesystem, and everything else through the Ansible reader. It does not
  // get `linux`: an inspection command answered by the control node would say
  // nothing about the managed nodes, which is where the lab's state lives.
  ansible: ['filesystem', 'ansible'],
  // A CI/CD lab reads its project through the sandbox filesystem and its
  // pipeline definitions through the CI/CD reader. It does not get `linux`:
  // the track grades artefacts and build results, not a process table.
  cicd: ['filesystem', 'cicd'],
};

/**
 * Hosts that must never appear in a lab definition.
 *
 * Lab wording, scenarios, hints, and verification are original JumpToTech
 * content. Referencing a commercial training platform would both breach that
 * rule and mislead students about the source of truth.
 */
export const DISALLOWED_DOC_HOSTS: readonly string[] = [
  'kodekloud.com',
  'udemy.com',
  'acloudguru.com',
  'pluralsight.com',
  'linuxacademy.com',
  'whizlabs.com',
  'examtopics.com',
];

const referenceSchema = z
  .object({
    title: z.string().min(1).max(160),
    url: z
      .string()
      .url()
      .refine((u) => /^https:\/\//i.test(u), { message: 'reference url must be https' }),
  })
  .strict();

/**
 * One step of the progressive hint ladder.
 *
 * Level is the *order in which hints unlock*, not a severity: a student opens
 * level 1 before level 2 becomes available. Level 1 is conceptual, level 2
 * points at where to look, level 3 names the objects and documentation. No
 * level may contain a copy-pasteable solution — see `checkHints`.
 */
const hintSchema = z
  .object({
    /** 1 = nudge, 2 = where to look, 3 = concrete guidance. Never a full solution. */
    level: z.number().int().min(1).max(5),
    text: z.string().min(1).max(2000),
  })
  .strict();

const certificationSchema = z
  .object({
    certification: z.string().min(1).max(32),
    relevant: z.boolean(),
    /**
     * Exam domain slugs. Deliberately free-form strings: official objectives
     * and their weights change, and nothing in application logic may depend on
     * a fixed set. Percentages are intentionally absent.
     */
    domains: z.array(z.string().min(1).max(64)).default([]),
  })
  .strict();

/**
 * A path to a manifest inside the lab directory.
 *
 * Rejects absolute paths, parent traversal, and backslashes before the loader
 * ever touches the filesystem.
 */
function labRelativePath(what: string, extension: RegExp, extensionMessage: string) {
  return z
    .string()
    .min(1)
    .max(255)
    .refine((p) => !path.isAbsolute(p), { message: `${what} path must be relative to the lab directory` })
    .refine((p) => !p.includes('\\'), { message: `${what} path must use forward slashes` })
    .refine((p) => !p.split('/').includes('..'), { message: `${what} path must not traverse upwards` })
    .refine((p) => extension.test(p), { message: extensionMessage });
}

const manifestPath = labRelativePath('manifest', /\.ya?ml$/i, 'manifest path must be a .yaml file');

/**
 * A baseline script for a Linux lab, shipped in the lab's own directory.
 *
 * This is the Linux equivalent of `setup.manifests`: platform-authored content
 * that establishes the lab's starting condition — seeded log files, a broken
 * permission, a misconfigured service. It is copied into the *session's own
 * container* and run there as that container's root, exactly once, before the
 * student's terminal opens. It never runs on the host, never runs in another
 * student's container, and is never reachable from the browser.
 */
const seedScriptPath = labRelativePath('seed script', /\.sh$/, 'seed script path must be a .sh file');

/**
 * A starter file seeded into a container sandbox.
 *
 * `source` is read from the lab directory; `path` is where it lands inside the
 * session's sandbox home. Both are constrained — see `setup-files.ts` — and the
 * mode has its execute bits cleared, so lab content cannot ship a script.
 */
const setupFileSchema = z
  .object({
    source: z
      .string()
      .min(1)
      .max(255)
      .refine((p) => !path.isAbsolute(p), { message: 'source must be relative to the lab directory' })
      .refine((p) => !p.includes('\\'), { message: 'source must use forward slashes' })
      .refine((p) => !p.split('/').includes('..'), { message: 'source must not traverse upwards' }),
    /** Destination relative to the sandbox home. Never absolute, never `..`. */
    path: z
      .string()
      .min(1)
      .max(255)
      .refine((p) => !p.startsWith('/') && !p.startsWith('~'), {
        message: 'path must be relative to the sandbox home directory',
      })
      .refine((p) => !p.includes('\\'), { message: 'path must use forward slashes' })
      .refine((p) => !p.split('/').includes('..'), { message: 'path must not traverse upwards' }),
    /** Octal mode. Execute bits are stripped when the file is written. */
    mode: z
      .string()
      .regex(/^0?[0-7]{3}$/, 'mode must be an octal permission string such as 644')
      .default('644'),
  })
  .strict();

/**
 * A directory name inside the lab's own folder. One segment, no traversal.
 *
 * Deliberately not a path: `workspace` and `files`, never `../../etc` and
 * never a nested route. The lab directory is the boundary, and one segment is
 * the simplest rule that cannot be argued with.
 */
const workspaceDirName = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'must be a single directory name such as workspace');

const setupSchema = z
  .object({
    /** Applied into the session namespace, in order, before the terminal opens. */
    manifests: z.array(manifestPath).max(10).default([]),
    /** Seeded into the session's sandbox home, for container-backed providers. */
    files: z.array(setupFileSchema).max(20).default([]),
    /**
     * Run inside the session's own container, in order, before the terminal
     * opens.
     *
     * The container equivalent of `manifests`: `files` can only place content a
     * student could have written themselves, which is not enough to stage a
     * lab about accounts, services or logs owned by root. A seed script is
     * platform-authored content shipped in the lab's own directory — it is not
     * a field a lab can put a command *string* into, and it runs only in the
     * throwaway container belonging to one session.
     */
    seed_scripts: z.array(seedScriptPath).max(10).default([]),
    /**
     * A directory in the lab's own folder, seeded whole into the sandbox home.
     *
     * `files` names one source and one destination at a time, which is right
     * for a lab that stages two or three files. An Ansible lab stages a
     * *project* — `ansible.cfg`, an inventory, `group_vars/`, `host_vars/`,
     * `templates/`, a playbook — and listing fifteen paths per lab would put
     * the shape of the project in the lab definition rather than in the
     * directory a reader can look at.
     *
     * It is not a new seeding mechanism: the loader expands it into `files`,
     * so the same size ceiling, the same path validation and the same
     * container-only rule apply to every file that arrives this way.
     */
    workspace_dir: workspaceDirName.optional(),
    /**
     * The Docker track's equivalent of `manifests`.
     *
     * Structured rather than free text — see `docker/setup.ts` for why no field
     * in it can carry a shell fragment.
     */
    docker: dockerSetupSchema.optional(),
    /**
     * Checks that must pass before the lab is handed to the student. Reuses the
     * requirement vocabulary, so setup verification and solution verification
     * run through exactly the same registry.
     */
    verify: z.array(requirementSchema).max(20).default([]),
    /** How long to poll `verify` before declaring the setup broken. */
    verify_timeout_seconds: z.number().int().min(1).max(600).default(180),
  })
  .strict();

/**
 * What a Docker reset is allowed to remove from the session's own daemon.
 *
 * Defaults purge everything a student can create *except* images: re-pulling
 * base images after every reset would make a reset cost minutes rather than
 * seconds. A lab whose point is image management (`docker rmi`, tagging) opts
 * into `images: true` so its reset genuinely restores the starting condition.
 */
const dockerResetSchema = z
  .object({
    containers: z.boolean().default(true),
    volumes: z.boolean().default(true),
    networks: z.boolean().default(true),
    /** Remove images the student built or pulled, keeping the lab's own. */
    images: z.boolean().default(false),
    /** Restore workspace files declared in `setup.docker.files`, discarding edits. */
    workspace: z.boolean().default(true),
  })
  .strict();

const resetSchema = z
  .object({
    /** Docker-track reset policy. Ignored by Kubernetes labs, and vice versa. */
    docker: dockerResetSchema.prefault({}),
    /** Namespaced kinds a reset is allowed to purge before re-applying setup. */
    purge_namespaced_resources: z
      .array(z.string().min(1).max(63))
      .default([
        'pods',
        'deployments',
        'replicasets',
        'statefulsets',
        'daemonsets',
        'jobs',
        'cronjobs',
        'services',
        'configmaps',
        'secrets',
        'ingresses',
        'persistentvolumeclaims',
        'roles',
        'rolebindings',
        'serviceaccounts',
        'horizontalpodautoscalers',
      ]),
    /** Objects the cluster or the platform owns, which must survive a reset. */
    protected_resources: z.array(z.string().min(1).max(253)).default([]),
  })
  .strict();

const labDefinitionSchema = z
  .object({
    id: z.string().regex(LAB_ID_PATTERN, 'lab id must look like K8S-001'),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'slug must be kebab-case'),
    title: z.string().min(1).max(120),
    track: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/, 'track must be kebab-case'),
    topic: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/, 'topic must be kebab-case'),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
    level: z.enum(['practice', 'challenge', 'assessment']).default('practice'),
    /**
     * How a completed submission reaches a final grade.
     *
     * `automatic` (the default) means the verifier's own pass/fail is the
     * grade — no lab that shipped before this field existed changes
     * behaviour. `instructor_review` means the verifier result is evidence
     * only; a human must confirm before the assignment counts as graded.
     * `hybrid` means the verifier gates completion (a failing submission is
     * still rejected automatically) but a passing one still needs instructor
     * sign-off before the grade is final — for labs where the technical
     * check alone is not sufficient evidence of mastery.
     */
    grading_mode: z.enum(['automatic', 'instructor_review', 'hybrid']).default('automatic'),
    duration_minutes: z.number().int().positive().max(600),
    /** Sort position within the track. Ties fall back to lab id. */
    order: z.number().int().min(0).max(9999).default(0),

    /**
     * Which kind of sandbox this lab needs.
     *
     * The provider is *lab metadata*, not a frontend concern: nothing in React
     * maps a track to a provider, and nothing in the API branches on one. The
     * registry resolves it at Start Lab. `isolation` may be omitted — the
     * loader fills in what the provider actually implements, so a lab author
     * cannot claim isolation the provider does not give them.
     */
    environment: z
      .object({
        provider: z.enum(LAB_PROVIDERS),
        /**
         * The isolation model. Each provider delivers exactly one (see
         * `PROVIDER_ISOLATION`); declaring another is a validation error
         * rather than a silently ignored field.
         */
        isolation: z.enum(ISOLATION_MODES).optional(),
        /**
         * The network this lab's sandbox needs.
         *
         * Absent means `none`, which is the existing behaviour for every lab
         * that shipped before this field existed: `--network none`, no
         * interface but loopback. A lab must opt in to `link` explicitly, and
         * only a provider that creates a container can honour it.
         */
        network: z.enum(LAB_NETWORK_MODES).default('none'),
        /**
         * Optional session capabilities beyond the base student Role.
         * `rbac_authoring` activates the create-only RBAC overlay for RBAC labs.
         */
        capabilities: z.array(z.enum(LAB_CAPABILITIES)).max(4).default([]),
        /**
         * Linux kernel capabilities the sandbox container is granted back
         * after `--cap-drop ALL`.
         *
         * Not the same thing as `capabilities` above, which is a session
         * concept the Kubernetes provider reads. This one reaches `--cap-add`
         * on a container, so it is validated three times over: a closed
         * vocabulary here, the provider/network gate below, and
         * `GRANTABLE_CAPABILITIES` at the daemon boundary.
         *
         * Absent means what every lab has always had: nothing beyond the
         * narrow set its provider grants unconditionally.
         */
        sandbox_capabilities: z.array(z.enum(SANDBOX_CAPABILITIES)).max(2).default([]),
        /**
         * A second host on this session's segment.
         *
         * Some lessons are only true from somewhere else: "this service
         * answers on the box and nowhere else" cannot be demonstrated from the
         * box. A lab that declares a peer gets one more container on its own
         * private bridge, which the platform owns — the student has no shell in
         * it and cannot reach it except over the network, which is the point.
         *
         * Needs `network: link` for the same reason the capture capability
         * does: a peer with no segment to sit on is meaningless, and a peer on
         * a shared segment would be reachable from another session.
         */
        peer: z.boolean().default(false),
      })
      .strict(),

    /**
     * The realistic situation the student is dropped into.
     *
     * Labs are written as small DevOps scenarios on the JumpToTech banking
     * platform, not as exam questions. The story is what makes "scale to three
     * replicas" mean something; it is original JumpToTech content built on
     * documented Kubernetes behaviour.
     */
    story: z.string().min(1).max(2000).optional(),

    /** What the student should be able to do afterwards. Rendered as a list. */
    objectives: z.array(z.string().min(1).max(300)).max(8).default([]),

    /**
     * Labs that should come first, by id.
     *
     * PLATFORM-003 exposes this as guidance only. There are no authenticated
     * users and no stored progress yet, so nothing is *enforced* per student —
     * see `prerequisitesEnforced` on the catalog payload, which reports `false`
     * rather than letting the UI imply a guarantee that does not exist.
     */
    prerequisites: z.array(z.string().regex(LAB_ID_PATTERN, 'prerequisite must be a lab id like K8S-001')).max(10).default([]),

    task: z
      .object({
        summary: z.string().min(1).max(400),
        description: z.string().min(1).max(4000),
      })
      .strict(),

    requirements: z.array(requirementSchema).min(1).max(20),

    setup: setupSchema.prefault({
      manifests: [],
      files: [],
      verify: [],
      verify_timeout_seconds: 180,
    }),
    reset: resetSchema.prefault({}),

    hints: z.array(hintSchema).max(5).default([]),
    references: z.array(referenceSchema).min(1).max(10),
    skills: z
      .array(
        z
          .string()
          .min(3)
          .max(64)
          .regex(/^[a-z0-9]+(\.[a-z0-9-]+)+$/, 'skill must be dotted lowercase, e.g. kubernetes.pods.create'),
      )
      .min(1)
      .max(12),
    certification: z.array(certificationSchema).max(6).default([]),
  })
  .strict();

/**
 * A validated lab definition.
 *
 * `environment.isolation` is required here even though the schema allows it to
 * be omitted: the loader resolves it from the provider, so every downstream
 * consumer sees a concrete value rather than an optional one.
 */
export type LabDefinition = Omit<z.infer<typeof labDefinitionSchema>, 'environment'> & {
  environment: {
    provider: LabProviderId;
    isolation: IsolationMode;
    network: LabNetworkMode;
    sandbox_capabilities: SandboxCapability[];
    peer: boolean;
    capabilities: (typeof LAB_CAPABILITIES)[number][];
  };
};
export type LabReference = z.infer<typeof referenceSchema>;
export type LabHint = z.infer<typeof hintSchema>;
export type LabCertification = z.infer<typeof certificationSchema>;
export type LabSetup = z.infer<typeof setupSchema>;
export type LabSetupFile = z.infer<typeof setupFileSchema>;

/** A lab definition that also knows where it came from. */
export interface LoadedLabDefinition extends LabDefinition {
  /** Absolute path of the directory containing lab.yaml. Setup manifests resolve against it. */
  readonly directory: string;
  readonly sourcePath: string;
}

export class LabDefinitionError extends Error {
  readonly code = 'LAB_DEFINITION_INVALID';
  constructor(
    message: string,
    readonly path: string,
    readonly issues: string[] = [],
    readonly labId?: string,
  ) {
    super(message);
    this.name = 'LabDefinitionError';
  }

  /**
   * The operator-facing form required by the story:
   *
   *   LAB_DEFINITION_INVALID
   *
   *   K8S-004:
   *   requirements[1].type is not supported
   */
  format(): string {
    const heading = this.labId ? `${this.labId}:` : `${this.path}:`;
    const body = this.issues.length > 0 ? this.issues.join('\n') : this.message;
    return `${this.code}\n\n${heading}\n${body}`;
  }
}

function issueLines(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const location = issue.path
      .map((segment) => (typeof segment === 'number' ? `[${segment}]` : `.${String(segment)}`))
      .join('')
      .replace(/^\./, '');
    return `${location || '<root>'}: ${issue.message}`;
  });
}

/**
 * Report unsupported requirement types before schema parsing.
 *
 * A union failure would otherwise produce a wall of per-variant errors; this
 * yields the single precise line the story asks for.
 */
function checkRequirementTypes(raw: unknown, field: string, issues: string[]): void {
  const list = (raw as { [k: string]: unknown })?.[field];
  if (!Array.isArray(list)) return;
  list.forEach((entry, index) => {
    const type = (entry as { type?: unknown } | null)?.type;
    if (type === undefined) {
      issues.push(`${field}[${index}].type is missing`);
      return;
    }
    if (!isSupportedRequirementType(type)) {
      issues.push(
        `${field}[${index}].type is not supported ('${String(type)}'; supported types: ${REQUIREMENT_TYPES.join(', ')})`,
      );
    }
  });
}

/**
 * Refuse a lab that asks its provider for something the provider cannot do.
 *
 * Four ways to get this wrong, all authoring bugs that would otherwise fail
 * confusingly at Start Lab or, worse, mark a lab passed on a check that never
 * ran:
 *
 *   1. requirement types from a family the provider cannot verify;
 *   2. Kubernetes setup manifests on a provider with no Kubernetes API;
 *   3. sandbox starter files on a provider with no sandbox filesystem;
 *   4. seed scripts on a provider with no container to run them in;
 *   5. a `setup.docker` block on a provider with no Docker daemon.
 *
 * A Docker lab asking for `pod_running`, or a Kubernetes lab asking for
 * `docker_image_exists`, would otherwise load happily and then fail at *check*
 * time with a confusing message — the student would be told their correct
 * solution was wrong. Catching it here names the exact requirement instead.
 */
function checkProviderCapabilities(def: LabDefinition, issues: string[]): void {
  const provider = def.environment.provider;
  const supported = PROVIDER_REQUIREMENT_FAMILIES[provider];

  const check = (list: readonly Requirement[], field: string): void => {
    list.forEach((requirement, index) => {
      const family = requirementFamily(requirement.type);
      if (!supported.includes(family)) {
        issues.push(
          `${field}[${index}].type '${requirement.type}' is a ${family} check, which the '${provider}' provider cannot verify (it supports: ${supported.join(', ') || 'no requirement families yet'})`,
        );
      }
    });
  };

  check(def.requirements as readonly Requirement[], 'requirements');
  check(def.setup.verify as readonly Requirement[], 'setup.verify');

  if (def.setup.manifests.length > 0 && provider !== 'kubernetes') {
    issues.push(
      `setup.manifests are Kubernetes objects and cannot be applied by the '${provider}' provider — use setup.files or setup.seed_scripts instead`,
    );
  }
  if (def.setup.files.length > 0 && PROVIDER_ISOLATION[provider] !== 'container') {
    issues.push(
      `setup.files are seeded into a sandbox filesystem, which the '${provider}' provider does not have`,
    );
  }
  // A kernel capability reaches `--cap-add` on a real container, so where it is
  // allowed *is* the security control rather than a convenience.
  //
  // `NET_RAW` lets a student capture every frame on their link. That is safe
  // only where the link carries nothing but their own traffic, which is exactly
  // what `network: link` provides — a per-session `--internal` bridge holding
  // one container. On a shared segment the same capability would let one
  // student read another's traffic, so the two are required together rather
  // than merely recommended.
  //
  // The Docker provider is refused by the same rule without needing to be named:
  // its sandboxes sit on the shared `jumptotech-sandboxes` network, which also
  // carries the terminal service, and it cannot declare `network: link`.
  if (def.environment.sandbox_capabilities.length > 0) {
    if (provider !== 'linux') {
      issues.push(
        `environment.sandbox_capabilities is only available to the 'linux' provider, not '${provider}'`,
      );
    }
    if (def.environment.network !== 'link') {
      issues.push(
        "environment.sandbox_capabilities requires environment.network 'link': a capture capability on a shared or absent segment is not a boundary this platform offers",
      );
    }
  }

  // External egress is a NetworkPolicy allowance, so only the namespace
  // provider can grant it. A container provider accepting the declaration and
  // ignoring it would be worse than refusing it here.
  if (def.environment.capabilities.includes('external_egress') && provider !== 'kubernetes') {
    issues.push(
      `environment.capabilities 'external_egress' is only available to the 'kubernetes' provider, not '${provider}'`,
    );
  }

  // A peer is a second container on the session's own segment. Same two
  // conditions as the capture capability, for the same reason: it needs a
  // segment to sit on, and that segment must belong to one session.
  if (def.environment.peer) {
    if (provider !== 'linux') {
      issues.push(`environment.peer is only available to the 'linux' provider, not '${provider}'`);
    }
    if (def.environment.network !== 'link') {
      issues.push(
        "environment.peer requires environment.network 'link': a peer needs a private segment to be a peer on",
      );
    }
  }

  // A lab network is a container on a private bridge. A provider that creates
  // no container cannot be given one, and saying so here turns a silently
  // ignored field into a precise authoring error.
  if (def.environment.network === 'link' && PROVIDER_ISOLATION[provider] !== 'container') {
    issues.push(
      `environment.network 'link' needs a sandbox container, which the '${provider}' provider does not create`,
    );
  }

  if (def.setup.workspace_dir !== undefined && PROVIDER_ISOLATION[provider] !== 'container') {
    issues.push(
      `setup.workspace_dir is seeded into a sandbox container, which the '${provider}' provider does not create`,
    );
  }

  if (def.setup.seed_scripts.length > 0 && PROVIDER_ISOLATION[provider] !== 'container') {
    issues.push(
      `setup.seed_scripts run inside a sandbox container, which the '${provider}' provider does not create`,
    );
  }
  if (!isEmptyDockerSetup(def.setup.docker) && provider !== 'docker') {
    issues.push(
      `setup.docker is a Docker-only field, but this lab declares environment.provider '${provider}'`,
    );
  }
}

function checkReferences(def: LabDefinition, issues: string[]): void {
  const hosts = def.references.map((ref) => {
    try {
      return new URL(ref.url).hostname.toLowerCase();
    } catch {
      return '';
    }
  });

  /*
   * Host *and* path, for matching entries that narrow a host to one project.
   *
   * `github.com/kubernetes` means "the Kubernetes project on GitHub", not
   * "GitHub". Matching it against the hostname alone accepted every github.com
   * URL there is — including a stranger's cheatsheet repo and the bare site
   * root — which quietly defeated the rule that lab content is written from
   * official documentation.
   */
  const hostPaths = def.references.map((ref) => {
    try {
      const url = new URL(ref.url);
      return `${url.hostname}${url.pathname}`.toLowerCase().replace(/\/+$/, '');
    } catch {
      return '';
    }
  });

  for (const [index, host] of hosts.entries()) {
    const banned = DISALLOWED_DOC_HOSTS.find((bad) => host === bad || host.endsWith(`.${bad}`));
    if (banned) {
      issues.push(
        `references[${index}].url points at '${banned}'. Lab content must be written from official documentation only.`,
      );
    }
  }

  const official = OFFICIAL_DOC_HOSTS[def.track];
  /*
   * A bare entry matches the hostname exactly. An entry carrying a path is a
   * prefix the reference's own path must actually be under — never something a
   * bare hostname can satisfy.
   */
  const matchesOfficial = (allowed: string): boolean => {
    const normalised = allowed.toLowerCase().replace(/\/+$/, '');
    if (!normalised.includes('/')) return hosts.some((host) => host === normalised);
    return hostPaths.some(
      (hostPath) => hostPath === normalised || hostPath.startsWith(`${normalised}/`),
    );
  };
  if (official && !official.some(matchesOfficial)) {
    issues.push(
      `references must include at least one official ${def.track} documentation link (${official.join(', ')})`,
    );
  }
}

/** Parse and validate a lab definition from raw YAML text. */
export function parseLabDefinition(yamlText: string, sourcePath = '<inline>'): LabDefinition {
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (cause) {
    throw new LabDefinitionError(
      `Invalid YAML in lab definition: ${(cause as Error).message}`,
      sourcePath,
    );
  }

  const declaredId = typeof (raw as { id?: unknown })?.id === 'string' ? String((raw as { id: string }).id) : undefined;

  // Precise messages for the most common authoring mistake, before the union.
  const preIssues: string[] = [];
  checkRequirementTypes(raw, 'requirements', preIssues);
  checkRequirementTypes((raw as { setup?: unknown })?.setup, 'verify', preIssues);
  if (preIssues.length > 0) {
    throw new LabDefinitionError(
      `Lab definition failed validation (${preIssues.length} issue${preIssues.length === 1 ? '' : 's'})`,
      sourcePath,
      preIssues,
      declaredId,
    );
  }

  const result = labDefinitionSchema.safeParse(raw);
  if (!result.success) {
    const issues = issueLines(result.error);
    throw new LabDefinitionError(
      `Lab definition failed validation (${issues.length} issue${issues.length === 1 ? '' : 's'})`,
      sourcePath,
      issues,
      declaredId,
    );
  }

  /*
   * Resolve the isolation mode from the provider.
   *
   * A lab may state it (which reads well, and keeps the seam visible in the
   * file) or omit it. Stating something the provider does not implement is an
   * error rather than a silent override: a `linux` lab claiming `namespace`
   * isolation would be describing a guarantee nobody provides.
   */
  const providerId = result.data.environment.provider;
  const providerIsolation = PROVIDER_ISOLATION[providerId];
  const declaredIsolation = result.data.environment.isolation;

  const def: LabDefinition = {
    ...result.data,
    // Checklist labels are public. Keep the expected output only in the verifier input.
    requirements: result.data.requirements.map((check, index) => {
      if (check.type !== 'terraform_output_equals' || typeof check.value !== 'string' ||
          !check.value || !check.label?.includes(check.value)) return check;
      const label = `Verify output ${check.name} (check ${index + 1})`;
      return { ...check, label: label.includes(check.value) ? '✓' : label };
    }),
    environment: {
      provider: providerId,
      isolation: declaredIsolation ?? providerIsolation,
      network: result.data.environment.network,
      sandbox_capabilities: result.data.environment.sandbox_capabilities,
      peer: result.data.environment.peer,
      capabilities: result.data.environment.capabilities,
    },
  };
  const issues: string[] = [];

  if (declaredIsolation !== undefined && declaredIsolation !== providerIsolation) {
    issues.push(
      `environment.isolation is '${declaredIsolation}', but the '${providerId}' provider isolates with '${providerIsolation}'`,
    );
  }

  checkProviderCapabilities(def, issues);
  checkReferences(def, issues);

  const duplicateSkills = def.skills.filter((skill, i, all) => all.indexOf(skill) !== i);
  if (duplicateSkills.length > 0) {
    issues.push(`skills contains duplicates: ${[...new Set(duplicateSkills)].join(', ')}`);
  }

  const hintLevels = def.hints.map((h) => h.level);
  if (hintLevels.some((level, i) => hintLevels.indexOf(level) !== i)) {
    issues.push('hints must have distinct levels');
  }
  if (hintLevels.some((level, i) => i > 0 && level <= (hintLevels[i - 1] ?? 0))) {
    issues.push('hints must be ordered by ascending level');
  }
  // The ladder has to start at the top rung, or the UI's "reveal the next hint"
  // affordance would begin part-way through a sequence the author intended.
  if (def.hints.length > 0 && def.hints[0]?.level !== 1) {
    issues.push('hints must start at level 1');
  }

  /*
   * Every student-visible requirement needs its own wording.
   *
   * `toLabDetail` renders `requirements[]` as the student's checklist. Without
   * a label it would have to fall back to the raw requirement type, which both
   * reads like an internal identifier and leaks how the check is implemented —
   * exactly what a troubleshooting lab must not reveal.
   */
  def.requirements.forEach((requirement, index) => {
    if (!requirement.label) {
      issues.push(
        `requirements[${index}].label is required — it is the student-facing text for this check`,
      );
    }
  });

  const duplicatePrerequisites = def.prerequisites.filter((id, i, all) => all.indexOf(id) !== i);
  if (duplicatePrerequisites.length > 0) {
    issues.push(`prerequisites contains duplicates: ${[...new Set(duplicatePrerequisites)].join(', ')}`);
  }
  if (def.prerequisites.includes(def.id)) {
    issues.push(`prerequisites must not include the lab's own id (${def.id})`);
  }

  const hasSetupWork =
    def.setup.manifests.length > 0 ||
    def.setup.files.length > 0 ||
    def.setup.seed_scripts.length > 0 ||
    !isEmptyDockerSetup(def.setup.docker);
  if (hasSetupWork && def.setup.verify.length === 0) {
    issues.push(
      'setup.verify must describe at least one check when the lab declares an initial state',
    );
  }

  const duplicateSetupPaths = def.setup.files
    .map((file) => file.path)
    .filter((p, i, all) => all.indexOf(p) !== i);
  if (duplicateSetupPaths.length > 0) {
    issues.push(
      `setup.files declares the same destination twice: ${[...new Set(duplicateSetupPaths)].join(', ')}`,
    );
  }

  const duplicateSeedScripts = def.setup.seed_scripts.filter((p, i, all) => all.indexOf(p) !== i);
  if (duplicateSeedScripts.length > 0) {
    issues.push(
      `setup.seed_scripts names the same script twice: ${[...new Set(duplicateSeedScripts)].join(', ')}`,
    );
  }

  if (issues.length > 0) {
    throw new LabDefinitionError(
      `Lab definition failed validation (${issues.length} issue${issues.length === 1 ? '' : 's'})`,
      sourcePath,
      issues,
      def.id,
    );
  }

  return def;
}

/** Read and validate a lab definition from disk. */
export async function loadLabDefinition(filePath: string): Promise<LoadedLabDefinition> {
  let text: string;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (cause) {
    throw new LabDefinitionError(
      `Cannot read lab definition: ${(cause as Error).message}`,
      filePath,
    );
  }
  const def = parseLabDefinition(text, filePath);
  return { ...def, directory: path.dirname(filePath), sourcePath: filePath };
}

/**
 * Resolve a declared asset path to an absolute path inside the lab directory.
 *
 * The schema already rejects `..` and absolute paths; this re-checks the
 * *lexically* resolved result. It does not see through a symlink — for that,
 * a loader that reads the file goes through `resolveLabAssetForRead`.
 */
export function resolveLabAssetPath(
  lab: LoadedLabDefinition,
  relative: string,
  what = 'Setup manifest',
): string {
  const resolved = path.resolve(lab.directory, relative);
  const root = path.resolve(lab.directory) + path.sep;
  if (!resolved.startsWith(root)) {
    throw new LabDefinitionError(
      `${what} '${relative}' resolves outside the lab directory`,
      lab.sourcePath,
      [],
      lab.id,
    );
  }
  return resolved;
}

/**
 * Resolve a declared asset path for reading, following symlinks first.
 *
 * `path.resolve` is lexical, while `readFile` follows symlinks: a lab file
 * `setup/x -> /etc/…` (or a symlinked `setup/` directory) passes the lexical
 * check and would hand the api process's view of that file to a student's
 * sandbox. Comparing *real* paths closes that. `validate:labs` already refuses
 * a symlink in a lab directory in CI; this is the same rule at the point of
 * use, so an image built from an unvalidated tree still fails closed.
 *
 * The window between this check and the read is not student-reachable: lab
 * directories are platform content baked into the image.
 */
export async function resolveLabAssetForRead(
  lab: LoadedLabDefinition,
  relative: string,
  what = 'Setup manifest',
): Promise<string> {
  const lexical = resolveLabAssetPath(lab, relative, what);
  let real: string;
  let root: string;
  try {
    [real, root] = await Promise.all([realpath(lexical), realpath(lab.directory)]);
  } catch (cause) {
    throw new LabDefinitionError(
      `Cannot read ${what.toLowerCase()} '${relative}': ${(cause as Error).message}`,
      lab.sourcePath,
      [],
      lab.id,
    );
  }
  if (!real.startsWith(root + path.sep)) {
    throw new LabDefinitionError(
      `${what} '${relative}' resolves outside the lab directory`,
      lab.sourcePath,
      [],
      lab.id,
    );
  }
  return real;
}

/** Back-compatible alias; setup manifests are the Kubernetes flavour of asset. */
export function resolveManifestPath(lab: LoadedLabDefinition, relative: string): string {
  return resolveLabAssetPath(lab, relative, 'Setup manifest');
}

/** True when a lab seeds a starting state the student inherits. */
export function labHasSetup(def: LabDefinition): boolean {
  return (
    def.setup.manifests.length > 0 ||
    def.setup.seed_scripts.length > 0 ||
    !isEmptyDockerSetup(def.setup.docker)
  );
}
