/**
 * `LabProvider` backed by one throwaway container per session.
 *
 * This is the engine behind the Linux and Terraform providers (and, when its
 * sandbox is genuinely safe, the Docker one). The three differ only in image,
 * provider id, and the label on the terminal — everything about the lifecycle,
 * the guardrails, the reset, the cleanup and the verification reads is here.
 *
 * ```text
 *   Student session
 *        ↓
 *   ContainerLabProvider
 *        ↓
 *   docker run --network none --cap-drop ALL --user student
 *              --cpus … --memory … --pids-limit …
 *        ↓
 *   jtt-lab-3f9c1a7b2d40      one container, one session, no host mounts
 *        ↓
 *   bash (docker exec, as student)      ← the browser terminal attaches here
 *        ↓
 *   verifier reads files back through the same runtime
 * ```
 *
 * ## What bounds a sandbox
 *
 * | Concern | Control |
 * |---|---|
 * | host filesystem | no bind mounts at all, and the Docker socket is never passed in |
 * | privilege | `--user student`, `--cap-drop ALL`, `--security-opt no-new-privileges` |
 * | network | `--network none` by default — a Linux or Terraform lab needs none |
 * | CPU / memory | `--cpus`, `--memory`, `--memory-swap` from `SessionPolicy.sandbox` |
 * | fork bombs | `--pids-limit` |
 * | lifetime | the session's own deadlines, plus the reaper |
 *
 * ## What this is *not*
 *
 * A container is not a virtual machine. Everything shares one kernel, and a
 * kernel or runtime escape crosses every boundary above. This is stated in the
 * README too, and it is why the AWS provider does not hand out real
 * credentials: the isolation here is good enough for a single-tenant teaching
 * laptop, not for hostile multi-tenancy.
 */
import { labHasCapability } from '../../session/isolation.js';
import {
  ProviderUnavailableError,
  sandboxRefOf,
  type CreateResult,
  type DestroyResult,
  type EnvironmentInfo,
  type SandboxListOptions,
  type ExecRequest,
  type ExecResult,
  type LabError,
  type LabProvider,
  type LabProviderId,
  type LabSessionContext,
  type SessionTeardownContext,
  type ManagedSandbox,
  type ProvisionStep,
  type ResetResult,
  type SandboxPathRead,
  type TerminalContext,
} from '../../types.js';
import {
  assertValidContainerSandboxRef,
  isContainerSandboxRef,
  networkRefForSandbox,
  peerRefForSandbox,
  sandboxRefForNetwork,
  isContainerNetworkRef,
} from '../../session/identifiers.js';
import { resolveSandboxPath, sandboxParent } from '../../session/sandbox-paths.js';
import { loadSetupFiles, type LoadedSetupFile } from '../../session/setup-files.js';
import { loadSeedScripts, type LoadedSeedScript } from '../../session/seed-scripts.js';
import { AVAILABLE, unavailable, type ProviderAvailability } from '../catalog.js';
import {
  CONTAINER_EXPIRES_LABEL,
  CONTAINER_LAB_LABEL,
  CONTAINER_PROVIDER_LABEL,
  CONTAINER_SESSION_LABEL,
  ContainerRuntimeError,
  MANAGED_CONTAINER_LABEL,
  MANAGED_CONTAINER_SELECTOR,
  MAX_SANDBOX_READ_BYTES,
  type ContainerExecRequest,
  type ContainerExecResult,
  type ContainerInfo,
  type ContainerRuntimePort,
  type NetworkInfo,
} from './runtime.js';
import {
  DEFAULT_RUNTIME_OWNER,
  RUNTIME_OWNER_LABEL,
  ownedByRuntime,
  runtimeOwnerPermits,
  runtimeOwnerRefusal,
} from '../../k8s/labels.js';

/** Binaries the provider itself may run inside a sandbox, for reads and setup. */
/** Bounds on a `listSandboxFiles` sweep. A lab cannot widen either. */
const MAX_LIST_DEPTH = 6;
const MAX_LIST_ENTRIES = 200;

/*
 * Every path here must exist in EVERY shipped sandbox image — Debian (linux,
 * terraform) and Alpine/BusyBox (ansible, cicd) alike.
 * `sandbox-image-binaries-integration.test.ts` checks that against the real
 * images. BETA-P0-019: this named `/usr/bin/stat`, which Alpine does not have
 * (BusyBox installs it at `/bin/stat`), so every file read on an Ansible or
 * CI/CD sandbox returned "not found" and no file check in either track could
 * pass. `/bin/stat` exists on both, and BusyBox prints the same `-c` format.
 */
export const INTERNAL_EXEC_ALLOWLIST: ReadonlySet<string> = new Set([
  '/bin/stat',
  '/bin/cat',
  '/usr/bin/tee',
  '/bin/mkdir',
  '/bin/chmod',
  '/bin/rm',
  '/usr/bin/id',
  '/usr/bin/env',
  '/bin/sh',
  '/usr/bin/find',
]);

/**
 * Where a lab's seed scripts land inside the sandbox.
 *
 * Root-owned and mode 0700, and emptied again the moment seeding finishes —
 * successfully or not. The deletion is not tidiness: a troubleshooting lab's
 * seed script *describes the fault it injects*, and a student with `sudo` in
 * their own container would otherwise be able to read the answer key.
 */
const SEED_DIR = '/opt/jumptotech/seed';

/**
 * The sudo grant the Linux sandbox image ships for the student account.
 *
 * Removed for labs declaring `unprivileged_shell`; see `#dropSudo`. Pinned as
 * a constant so the image and the provider cannot drift apart silently — if
 * the image renames this file, the privilege step fails loudly at session
 * creation rather than quietly leaving the student as root.
 */
const SUDOERS_DROP_IN = '/etc/sudoers.d/010-student';

/** Cap on what one inspection command may return to the verifier. */
const MAX_INSPECT_OUTPUT_BYTES = 256 * 1024;

/** How long one seed script may take before the sandbox is declared broken. */
const SEED_TIMEOUT_MS = 120_000;

/**
 * How many times a peer measurement may be taken before it is given up on.
 *
 * Only attempts that produced *no verdict* are repeated — see
 * `requestFromPeer`. A refused connection answers on the first try, so this
 * never slows down the failing case a lab is actually built around.
 */
const PEER_REQUEST_ATTEMPTS = 3;

/**
 * The curl exit codes that mean the peer looked and could not get there.
 *
 * 6 is "could not resolve host" and 7 is "failed to connect": both are the far
 * side reporting what it observed, which is a real answer. Notably absent is
 * 28, "operation timed out" — under contention that is as likely to be this
 * host as the network, and it is not evidence a student should be failed on.
 */
const CURL_COULD_NOT_CONNECT = new Set([6, 7]);

export interface ContainerProviderOptions {
  id: LabProviderId;
  /** Implementation name shown to operators, e.g. `docker-linux`. */
  name: string;
  runtime: ContainerRuntimePort;
  /** Sandbox image. Built on the host by `npm run sandbox:build`. */
  image: string;
  /** Where the student lands, and the root every verifier path resolves under. */
  home?: string;
  /** Binaries a lab's own environment must contain for this provider to be usable. */
  requiredBinaries?: string[];
  /**
   * This provider's sandbox is a *set* of containers and always needs its own
   * private segment, whatever the lab says.
   *
   * `environment.network: link` is a **lab author's** request: this lesson needs
   * a link, an address and a neighbour. That is the right shape for a Linux
   * networking lab, where some labs need one and most do not. It is the wrong
   * shape for Ansible, where the *topology* needs one — a control node and two
   * managed nodes have to be able to reach each other, and no Ansible lab can
   * work without that. Leaving it to the lab meant every Ansible lab had to
   * remember a field that is not really theirs to set, and none of them did:
   * the track could not provision at all, failing with `network
   * jtt-net-<hex> not found` at the first managed node.
   *
   * Setting it here does not widen anything. The network is created
   * `--internal` — a bridge with no route off it — exactly as the lab-declared
   * one is, and the `NET_RAW` gate that `network: link` also unlocks is
   * separate and restricted to the `linux` provider.
   */
  requiresLabNetwork?: boolean;
  /**
   * Capabilities added back after `--cap-drop ALL`, from the closed list in
   * `runtime.ts`. Empty for every provider whose labs do not administer the
   * sandbox itself.
   */
  capabilities?: string[];
  /**
   * Whether `--security-opt no-new-privileges` is applied. Only a provider
   * whose labs teach `sudo` turns it off, and only for its own sandboxes.
   */
  noNewPrivileges?: boolean;
  /**
   * Which runtime owns the sandboxes this provider creates.
   *
   * Production leaves it unset and gets the single default owner. Concurrent
   * runtimes — a second worktree, a parallel test process — set their own, and
   * thereafter neither can discover or delete the other's sandboxes.
   */
  runtimeOwner?: string;
  /**
   * The account the container's **foreground process** runs as.
   *
   * Defaults to the same unprivileged user the student gets, which is right for
   * a sandbox whose foreground process is `sleep infinity`. The Linux sandbox
   * runs a real process supervisor instead, which has to be root to supervise
   * services that drop to their own accounts — so it overrides this.
   *
   * It does **not** change who the student is. Shells, verifier reads and
   * provider health checks all attach with `--user <policy.sandbox.user>`
   * regardless; this is only the init process.
   */
  containerUser?: string;
  /**
   * The sandbox's hostname.
   *
   * Student-visible — it is in the prompt, and a scripting lab may legitimately
   * grade what `hostname` reports — so it is a provider decision rather than a
   * literal buried in the lifecycle.
   */
  hostname?: string;
  /**
   * The container's long-running foreground process.
   *
   * `sleep infinity` is right for a sandbox that is only ever a filesystem with
   * shells exec'd into it. The Linux sandbox runs a real process supervisor
   * instead, because LINUX-005 teaches services and a supervisor that is not
   * actually running is not a service manager.
   */
  foregroundCommand?: string[];
  /**
   * Inspection binaries the verifier may run inside this provider's sandboxes.
   *
   * Empty by default: a provider whose labs verify by reading files needs no
   * exec at all, and `verifyCommand` refuses everything until a provider opts
   * in. `LinuxLabProvider` passes `VERIFIER_COMMANDS`.
   */
  inspectionCommands?: readonly string[];
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Budget for each command that proves a new sandbox is usable; the same as other runtime operations. */
const TOOLING_PROBE_TIMEOUT_MS = 60_000;

/** A new sandbox did not run a probe command in time: a busy host, not a broken image. */
class SandboxNotAnsweringError extends Error {
  constructor(timeoutMs: number) {
    super(`the new sandbox did not answer within ${Math.round(timeoutMs / 1000)} s`);
    this.name = 'SandboxNotAnsweringError';
  }
}

export class ContainerLabProvider implements LabProvider {
  readonly id: LabProviderId;
  readonly name: string;
  readonly sandboxKind = 'container' as const;

  readonly #runtime: ContainerRuntimePort;
  /**
   * Which runtime implementation is behind this provider — `docker` for a local
   * daemon, `sandboxd` for the runtime broker.
   *
   * Diagnostic only, and read-only. It exists because "does this deployment's
   * API hold a container runtime, or does it go through the broker" is a
   * security-relevant question an operator and a regression test both need to
   * be able to answer, and reflecting into private state to answer it is worse
   * than saying it plainly. Nothing routes on this value.
   */
  readonly runtimeName: string;
  readonly #image: string;
  readonly #home: string;
  readonly #requiredBinaries: string[];
  readonly #requiresLabNetwork: boolean;
  readonly #capabilities: string[];
  readonly #containerUser: string | undefined;
  readonly #hostname: string;
  readonly #foregroundCommand: string[];
  readonly #noNewPrivileges: boolean;
  readonly #runtimeOwner: string;
  readonly #inspectionCommands: ReadonlySet<string>;
  readonly #now: () => number;

  constructor(options: ContainerProviderOptions) {
    this.id = options.id;
    this.name = options.name;
    this.#runtime = options.runtime;
    this.runtimeName = options.runtime.name;
    this.#image = options.image;
    this.#home = options.home ?? '/home/student';
    this.#requiredBinaries = options.requiredBinaries ?? [];
    this.#requiresLabNetwork = options.requiresLabNetwork ?? false;
    this.#capabilities = options.capabilities ?? [];
    this.#containerUser = options.containerUser;
    this.#hostname = options.hostname ?? 'lab';
    this.#foregroundCommand = options.foregroundCommand ?? ['sleep', 'infinity'];
    this.#noNewPrivileges = options.noNewPrivileges ?? true;
    this.#runtimeOwner = options.runtimeOwner ?? DEFAULT_RUNTIME_OWNER;
    this.#inspectionCommands = new Set(options.inspectionCommands ?? []);
    this.#now = options.now ?? (() => Date.now());
  }

  get runtimeOwner(): string {
    return this.#runtimeOwner;
  }

  get image(): string {
    return this.#image;
  }

  // Only trusted provider code chooses an image, never a lab file or request.
  protected imageForLab(_labId: string): string {
    return this.#image;
  }

  get home(): string {
    return this.#home;
  }

  // ---------------------------------------------------------- availability

  /**
   * Two questions, answered separately because the fixes differ: can we reach a
   * container runtime at all, and has the sandbox image been built?
   */
  async availability(): Promise<ProviderAvailability> {
    try {
      await this.#runtime.ping();
    } catch (error) {
      return unavailable(
        `no container runtime is reachable (${describe(error)})`,
        'Start Docker Desktop (or your container runtime) and reload the catalog.',
      );
    }

    try {
      if (!(await this.#runtime.imageExists(this.#image))) {
        return unavailable(
          `the sandbox image '${this.#image}' has not been built on this machine`,
          'Build the sandbox images once with: npm run sandbox:build',
        );
      }
    } catch (error) {
      return unavailable(`could not inspect '${this.#image}' (${describe(error)})`);
    }

    return AVAILABLE;
  }

  // ---------------------------------------------------------------- create

  async create(context: LabSessionContext): Promise<CreateResult> {
    const steps: ProvisionStep[] = [];
    const ref = this.#ref(context);

    // One session, one private bridge. Created before the container that joins
    // it, so the sandbox never briefly exists on the wrong network.
    const labNetwork = this.#labNetwork(context);
    // The lab network and the peer carry the full set, owner included: an
    // orphaned network is reclaimed with no session named, so the owner label
    // is the only thing that can prove it is this runtime's.
    const ownership = this.ownershipLabels(context);

    if (labNetwork) {
      const networkStep = await this.#runStep(
        steps,
        'network-created',
        'Lab network created',
        async () => {
          await this.#runtime.networkCreate({ name: labNetwork, labels: ownership });
          return `private lab network ${labNetwork} created (internal: no route off it)`;
        },
      );
      if (!networkStep.ok) {
        return {
          ok: false,
          environment: this.#environment(context, 'error', { message: networkStep.detail }),
          steps,
          error: this.#toLabError(networkStep.error, 'PROVISION_FAILED', {
            remediation: 'Check that Docker is running and can create a bridge network.',
          }),
        };
      }
    }

    const image = this.imageForLab(context.labId);
    const capAdd = this.#capabilitiesFor(context);
    const peer = this.#peer(context);

    const createStep = await this.#runStep(steps, 'environment-created', 'Environment created', async () => {
      // Re-entrant by design: a create over an existing sandbox replaces it
      // rather than failing, which is what makes a retried Start Lab safe.
      await this.#runtime.remove(ref).catch(() => undefined);
      await this.#runtime.create({
        name: ref,
        image,
        hostname: this.#hostname,
        user: this.#containerUser ?? context.policy.sandbox.user,
        workdir: this.#home,
        cpus: context.policy.sandbox.cpus,
        memory: context.policy.sandbox.memory,
        pidsLimit: context.policy.sandbox.pidsLimit,
        network: labNetwork ?? context.policy.sandbox.network,
        ...(capAdd.length > 0 ? { capAdd } : {}),
        // Names the asking provider so the runtime's restricted-capability
        // table can answer "may *this* provider have NET_RAW?" rather than
        // only "is NET_RAW grantable at all".
        provider: this.id,
        noNewPrivileges: this.#noNewPrivileges,
        labels: {
          [MANAGED_CONTAINER_LABEL]: 'true',
          [CONTAINER_SESSION_LABEL]: context.sessionId,
          [CONTAINER_LAB_LABEL]: context.labId,
          [CONTAINER_EXPIRES_LABEL]: String(context.expiresAtMs),
          [CONTAINER_PROVIDER_LABEL]: this.id,
          [RUNTIME_OWNER_LABEL]: this.#runtimeOwner,
        },
        env: {
          JTT_LAB_ID: context.labId,
          HOME: this.#home,
        },
        // A container needs a foreground process to stay alive; the student's
        // shells are `docker exec` children of it.
        command: [...this.#foregroundCommand],
      });
      return `sandbox container ${ref} created (cpus=${context.policy.sandbox.cpus} memory=${context.policy.sandbox.memory} pids=${context.policy.sandbox.pidsLimit} network=${labNetwork ?? context.policy.sandbox.network})`;
    });
    if (!createStep.ok) {
      // The network outlived the container that was meant to join it. Take it
      // back rather than leaving an orphan behind on a shared daemon.
      if (labNetwork) {
        await this.#removeLabNetwork(labNetwork, context.sessionId, steps);
      }
      return {
        ok: false,
        environment: this.#environment(context, 'error', { message: createStep.detail }),
        steps,
        error: this.#toLabError(createStep.error, 'PROVISION_FAILED', {
          remediation: `Check that Docker is running and that '${image}' exists: npm run sandbox:build`,
        }),
      };
    }

    if (peer && labNetwork) {
      const peerStep = await this.#runStep(steps, 'peer-created', 'Peer host created', async () => {
        await this.#runtime.remove(peer).catch(() => undefined);
        await this.#runtime.create({
          name: peer,
          image: this.#image,
          hostname: 'jumptotech-peer',
          // The peer is the platform's, not the student's: no capabilities at
          // all, and no shell is ever attached to it. A student reaches it the
          // only way a second host is reachable — over the network.
          user: context.policy.sandbox.user,
          workdir: this.#home,
          cpus: context.policy.sandbox.cpus,
          memory: context.policy.sandbox.memory,
          pidsLimit: context.policy.sandbox.pidsLimit,
          network: labNetwork,
          noNewPrivileges: true,
          labels: { ...ownership },
          command: ['sleep', 'infinity'],
        });
        return `peer host ${peer} created on ${labNetwork}`;
      });
      if (!peerStep.ok) {
        await this.#runtime.remove(peer).catch(() => undefined);
        await this.#runtime.remove(ref).catch(() => undefined);
        await this.#removeLabNetwork(labNetwork, context.sessionId, steps);
        return {
          ok: false,
          environment: this.#environment(context, 'error', { message: peerStep.detail }),
          steps,
          error: this.#toLabError(peerStep.error, 'PROVISION_FAILED'),
        };
      }
    }

    const toolingStep = await this.#runStep(steps, 'sandbox-tooling', 'Sandbox tooling ready', async () =>
      this.#checkTooling(ref, context),
    );
    if (toolingStep.ok && labHasCapability(context.lab, 'unprivileged_shell')) {
      const privilegeStep = await this.#runStep(
        steps,
        'sandbox-privilege',
        'Sandbox privilege reduced',
        async () => this.#dropSudo(ref, context),
      );
      if (!privilegeStep.ok) {
        await this.#runtime.remove(ref).catch(() => undefined);
        return {
          ok: false,
          environment: this.#environment(context, 'error', { message: privilegeStep.detail }),
          steps,
          error: this.#toLabError(privilegeStep.error, 'PROVISION_FAILED', {
            remediation: `Rebuild the sandbox image: npm run sandbox:build`,
          }),
        };
      }
    }
    if (!toolingStep.ok) {
      await this.#runtime.remove(ref).catch(() => undefined);
      return {
        ok: false,
        environment: this.#environment(context, 'degraded', { message: toolingStep.detail }),
        steps,
        error: this.#toLabError(toolingStep.error, 'PROVISION_FAILED', {
          remediation:
            toolingStep.error instanceof SandboxNotAnsweringError
              ? 'The host is busy. Try again in a minute; if it keeps happening, the host is overloaded.'
              : `Rebuild the sandbox image: npm run sandbox:build`,
        }),
      };
    }

    // `workspace_dir` counts. `loadSetupFiles` expands it into ordinary starter
    // files, but this gate predates it and only looked at `files` and
    // `seed_scripts` — so a lab that ships only a workspace (every Ansible and
    // CI/CD lab) skipped seeding entirely and started with an empty project.
    // Found by BETA-P0-019's five-student run: ANSIBLE-001's ansible.cfg, and
    // with it `inventory = inventory.ini`, never reached the control node.
    if (
      context.lab.setup.files.length > 0 ||
      context.lab.setup.workspace_dir !== undefined ||
      context.lab.setup.seed_scripts.length > 0
    ) {
      const setupStep = await this.#runStep(steps, 'lab-initial-state', 'Lab initial state ready', async () =>
        this.#applySetup(context),
      );
      if (!setupStep.ok) {
        await this.#runtime.remove(ref).catch(() => undefined);
        return {
          ok: false,
          environment: this.#environment(context, 'degraded', { message: setupStep.detail }),
          steps,
          error: this.#toLabError(setupStep.error, 'SETUP_FAILED', {
            remediation: `Check the setup files declared by ${context.labId}.`,
          }),
        };
      }
    }

    return { ok: true, environment: this.#environment(context, 'ready'), steps };
  }

  // ---------------------------------------------------------------- status

  async status(context: LabSessionContext): Promise<EnvironmentInfo> {
    const ref = this.#ref(context);
    let info: ContainerInfo | null;
    try {
      info = await this.#runtime.inspect(ref);
    } catch (error) {
      return this.#environment(context, 'error', { message: describe(error) });
    }

    if (!info) {
      return this.#environment(context, 'not_created', {
        message: `sandbox container ${ref} does not exist`,
      });
    }
    if (info.state !== 'running') {
      return this.#environment(context, 'degraded', {
        message: `sandbox container ${ref} is ${info.state}`,
      });
    }
    return this.#environment(context, 'ready');
  }

  // ----------------------------------------------------------------- reset

  /**
   * Restore the lab's starting condition by replacing the sandbox.
   *
   * A Kubernetes reset can purge objects and keep the namespace, because the
   * namespace is not where the student's state lives. A container *is* where it
   * lives: files, background processes, shell history and installed packages
   * are all inside it. Deleting selected files back to a baseline would leave
   * whatever else the student changed, so "reset" here means a genuinely fresh
   * container from the same image, re-seeded with the lab's starter files.
   *
   * The cost is that the student's shell is a `docker exec` into the old
   * container and therefore dies. The reset response asks the UI to reconnect
   * the terminal, which reattaches to the new sandbox with the same session.
   */
  async reset(context: LabSessionContext): Promise<ResetResult> {
    const steps: ProvisionStep[] = [];
    const ref = this.#ref(context);
    const removed: string[] = [];
    let restored: string[] = [];

    const destroyStep = await this.#runStep(steps, 'purge', 'Sandbox contents discarded', async () => {
      const existing = await this.#runtime.inspect(ref);
      if (existing) {
        this.#assertOwned(ref, existing, context.sessionId);
        await this.#runtime.remove(ref);
        removed.push(`container/${ref}`);
        return `discarded the previous sandbox container`;
      }
      return 'no sandbox container to discard';
    });
    if (!destroyStep.ok) {
      return this.#failedReset(context, steps, removed, restored, destroyStep.error);
    }

    const recreated = await this.create(context);
    steps.push(...recreated.steps.map((step) => ({ ...step, id: `recreate-${step.id}` })));
    if (!recreated.ok) {
      return {
        ok: false,
        removed,
        restored,
        steps,
        environment: recreated.environment,
        ...(recreated.error ? { error: recreated.error } : {}),
      };
    }
    restored = [
      ...context.lab.setup.files.map((file) => file.path),
      ...context.lab.setup.seed_scripts,
    ];

    return {
      ok: true,
      removed,
      restored,
      steps,
      environment: await this.status(context),
    };
  }

  // --------------------------------------------------------------- destroy

  async destroy(context: SessionTeardownContext): Promise<DestroyResult> {
    return this.destroySandbox(
      assertValidContainerSandboxRef(sandboxRefOf(context)),
      context.sessionId,
    );
  }

  /**
   * Delete one sandbox container, and confirm it is gone.
   *
   * The same four gates the Kubernetes provider applies, in the same order:
   * name shape, then the *live* ownership label, then the session label when a
   * session was named. Labels are re-read from the runtime immediately before
   * the delete, so a stale record cannot authorise one.
   */
  async destroySandbox(sandboxRef: string, expectedSessionId?: string): Promise<DestroyResult> {
    const steps: ProvisionStep[] = [];

    if (!isContainerSandboxRef(sandboxRef)) {
      return refuse(steps, `'${sandboxRef}' is not a JumpToTech sandbox container name`);
    }

    let info: ContainerInfo | null;
    try {
      info = await this.#runtime.inspect(sandboxRef);
    } catch (error) {
      steps.push({
        id: 'verify-managed',
        label: 'Sandbox ownership verified',
        status: 'failed',
        detail: describe(error),
      });
      return { ok: false, namespaceGone: false, steps, error: this.#toLabError(error, 'DESTROY_FAILED') };
    }

    if (info === null) {
      steps.push({ id: 'delete-sandbox', label: 'Sandbox deleted', status: 'ok', detail: 'already absent' });
      // The container may be gone while its peer and network are not — a
      // hand-removed sandbox, or a create that failed halfway. Teardown is
      // idempotent, so reclaim whatever is left rather than leaving orphans.
      await this.#removePeer(peerRefForSandbox(sandboxRef), expectedSessionId, steps);
      await this.#removeLabNetwork(networkRefForSandbox(sandboxRef), expectedSessionId, steps);
      return { ok: true, namespaceGone: true, steps };
    }

    try {
      this.#assertOwned(sandboxRef, info, expectedSessionId);
    } catch (error) {
      return refuse(steps, describe(error));
    }
    steps.push({ id: 'verify-managed', label: 'Sandbox ownership verified', status: 'ok' });

    try {
      await this.#runtime.remove(sandboxRef);
    } catch (error) {
      steps.push({ id: 'delete-sandbox', label: 'Sandbox deleted', status: 'failed', detail: describe(error) });
      return { ok: false, namespaceGone: false, steps, error: this.#toLabError(error, 'DESTROY_FAILED') };
    }

    const gone = (await this.#runtime.inspect(sandboxRef).catch(() => null)) === null;
    steps.push({
      id: 'delete-sandbox',
      label: 'Sandbox deleted',
      status: gone ? 'ok' : 'pending',
      detail: gone ? sandboxRef : `${sandboxRef} is still shutting down`,
    });

    // The peer, then the network. Ordered after the sandbox and before the
    // bridge, because Docker refuses to remove a network still in use and a
    // peer left behind would hold one open forever.
    await this.#removePeer(peerRefForSandbox(sandboxRef), expectedSessionId, steps);
    await this.#removeLabNetwork(networkRefForSandbox(sandboxRef), expectedSessionId, steps);

    return {
      ok: true,
      namespaceGone: gone,
      steps,
      ...(gone
        ? {}
        : { error: { code: 'DESTROY_FAILED' as const, message: `${sandboxRef} is still shutting down` } }),
    };
  }

  /**
   * The ownership labels every container and network of a session carries.
   *
   * Exposed to subclasses because a provider whose session is more than one
   * container — the Ansible topology — must label the rest of it identically.
   * If the extra containers carried different labels the reaper would not
   * recognise them, and an expired session would leak machines.
   */
  /**
   * The sandbox home, for a subclass that seeds files of its own.
   *
   * Read-only, and deliberately the *same* value the base class resolves every
   * verifier path under, so a subclass cannot seed into a directory the rest of
   * the provider does not know about.
   */
  protected get homeDir(): string {
    return this.#home;
  }

  /**
   * Run one command in a sandbox this provider created.
   *
   * For a subclass whose topology needs more setup than the base lifecycle
   * does — the Ansible control node's SSH identity is the only case today.
   * It goes through the same runtime port, with the same argv-array discipline
   * and the same `stdin` route for file content, so nothing a subclass seeds
   * can become part of a command line.
   */
  protected execInSandbox(ref: string, request: ContainerExecRequest): Promise<ContainerExecResult> {
    assertValidContainerSandboxRef(ref);
    return this.#runtime.exec(ref, { workdir: this.#home, ...request });
  }

  protected ownershipLabels(context: LabSessionContext): Record<string, string> {
    return {
      [MANAGED_CONTAINER_LABEL]: 'true',
      [CONTAINER_SESSION_LABEL]: context.sessionId,
      [CONTAINER_LAB_LABEL]: context.labId,
      [CONTAINER_EXPIRES_LABEL]: String(context.expiresAtMs),
      [CONTAINER_PROVIDER_LABEL]: this.id,
      [RUNTIME_OWNER_LABEL]: this.#runtimeOwner,
    };
  }

  /**
   * Delete one container of this session, having proved it is ours and theirs.
   *
   * The same two gates the sandbox and the peer go through, in the same order:
   * the managed label, then the session label read live from the daemon. A
   * container failing either is left alone rather than removed, which is what
   * stops a stale reference or a wrong argument from reaching into another
   * session's topology.
   */
  protected async removeOwnedContainer(
    ref: string,
    expectedSessionId: string | undefined,
  ): Promise<boolean> {
    let info: ContainerInfo | null;
    try {
      info = await this.#runtime.inspect(ref);
    } catch {
      return false;
    }
    if (!info) return true;
    if (info.labels[MANAGED_CONTAINER_LABEL] !== 'true') return false;
    const owner = info.labels[CONTAINER_SESSION_LABEL];
    if (expectedSessionId && owner && owner !== expectedSessionId) return false;
    if (!runtimeOwnerPermits(info.labels, this.#runtimeOwner, expectedSessionId)) return false;
    try {
      await this.#runtime.remove(ref);
      return true;
    } catch {
      return false;
    }
  }

  // --------------------------------------------------------- lab network

  /**
   * The private network this session's sandbox joins, or `undefined`.
   *
   * `undefined` is the default and the historical behaviour: the container is
   * created with whatever the policy says, which is `--network none`. Only a
   * lab that declared `environment.network: link` gets a name here, and the
   * name is derived from the session's own sandbox reference — trusted platform
   * output, never a string from a lab definition or a browser.
   */
  /**
   * The capabilities this container is created with.
   *
   * The provider's own unconditional set, plus anything the *lab* declared —
   * merged here rather than at construction because a capability like
   * `NET_RAW` belongs to one lab, not to every lab the provider ever runs.
   *
   * Three gates stand between a lab definition and `--cap-add`, and this is the
   * middle one. The schema refuses `sandbox_capabilities` to any provider but
   * `linux` and to any lab that has not also asked for its own segment; this
   * method refuses to honour it for any provider but `linux` even if the schema
   * were somehow bypassed; and the runtime checks every name against
   * `GRANTABLE_CAPABILITIES` before it reaches an argv. `--cap-drop ALL` is
   * applied unconditionally by the runtime regardless of any of this.
   */
  #capabilitiesFor(context: LabSessionContext): string[] {
    const declared = context.lab.environment.sandbox_capabilities ?? [];
    if (declared.length === 0 || this.id !== 'linux') return [...this.#capabilities];
    return [...new Set([...this.#capabilities, ...declared])];
  }

  /**
   * This session's peer container, or `undefined`.
   *
   * Only a lab that declared one gets a name here, and only on the Linux
   * provider — the schema refuses the field elsewhere, and this refuses to
   * honour it elsewhere even if the schema were bypassed.
   */
  #peer(context: LabSessionContext): string | undefined {
    if (!context.lab.environment.peer || this.id !== 'linux') return undefined;
    return peerRefForSandbox(this.#ref(context));
  }

  #labNetwork(context: LabSessionContext): string | undefined {
    // Either the lab asked for a link, or the provider's own topology needs one.
    if (!this.#requiresLabNetwork && context.lab.environment.network !== 'link') return undefined;
    return networkRefForSandbox(this.#ref(context));
  }

  /**
   * Delete one session's peer, having proved it is ours and theirs.
   *
   * The same gates the sandbox teardown applies: the name shape first, then the
   * live ownership labels re-read from the daemon, then the session label when
   * one was named. A peer that fails any of them is left alone.
   */
  async #removePeer(
    peerRef: string,
    expectedSessionId: string | undefined,
    steps: ProvisionStep[],
  ): Promise<void> {
    let info: ContainerInfo | null;
    try {
      info = await this.#runtime.inspect(peerRef);
    } catch {
      return;
    }
    if (!info) return;

    if (info.labels[MANAGED_CONTAINER_LABEL] !== 'true') {
      steps.push({
        id: 'delete-peer',
        label: 'Peer host deleted',
        status: 'failed',
        detail: `${peerRef} is not managed by JumpToTech — left alone`,
      });
      return;
    }
    const owner = info.labels[CONTAINER_SESSION_LABEL];
    if (expectedSessionId && owner && owner !== expectedSessionId) {
      steps.push({
        id: 'delete-peer',
        label: 'Peer host deleted',
        status: 'failed',
        detail: `${peerRef} belongs to another session — left alone`,
      });
      return;
    }
    if (!runtimeOwnerPermits(info.labels, this.#runtimeOwner, expectedSessionId)) {
      steps.push({
        id: 'delete-peer',
        label: 'Peer host deleted',
        status: 'failed',
        detail: `${runtimeOwnerRefusal(peerRef, info.labels, this.#runtimeOwner)} — left alone`,
      });
      return;
    }

    try {
      await this.#runtime.remove(peerRef);
      steps.push({ id: 'delete-peer', label: 'Peer host deleted', status: 'ok', detail: peerRef });
    } catch (error) {
      steps.push({
        id: 'delete-peer',
        label: 'Peer host deleted',
        status: 'failed',
        detail: describe(error),
      });
    }
  }

  /**
   * Ask this session's peer to make one HTTP request to this session's sandbox.
   *
   * The whole point of a peer: "reachable from another machine" is a claim only
   * another machine can settle, and the student controls neither end of this
   * measurement. The argv is built here from validated parts — a port, a path
   * and a status — and the target is the sandbox's own container name, resolved
   * by the segment's embedded DNS rather than by anything a lab supplies.
   *
   * ## "Not reached" and "not measured" are different answers
   *
   * A peer that connects and is refused has *answered the question*. An exec
   * that never produced a verdict has not — and reporting the second as the
   * first fails a student whose repair was correct. That is not hypothetical:
   * on a loaded host one budget covers the `docker exec`, the request, and the
   * fork of the handler that answers it, and a NET-007 run has been observed
   * graded "another host could not reach the service" while the service was
   * bound to `0.0.0.0` and the same peer answered `200` three times a moment
   * later.
   *
   * So a verdict is only accepted when curl actually reached one:
   *
   *   · a parsed status code            → reached, and this is the status
   *   · curl exited 6 or 7              → the peer looked and could not connect
   *                                       or could not resolve. That is a real
   *                                       negative, it is instantaneous, and it
   *                                       is what an unrepaired lab produces —
   *                                       so it is returned immediately and
   *                                       costs no extra time.
   *   · anything else                   → no verdict. Measure again.
   *
   * Retrying cannot turn an unreachable service into a reachable one: a refusal
   * is deterministic and every attempt gets the same one. It only removes the
   * case where the platform failed to look and said "nobody could reach you".
   */
  async requestFromPeer(
    context: LabSessionContext,
    request: { port: number; path: string; timeoutSeconds?: number },
  ): Promise<{ reached: boolean; status?: number; detail?: string }> {
    const peer = this.#peer(context);
    if (!peer) return { reached: false, detail: 'this lab has no peer host' };

    const target = this.#ref(context);
    const timeout = Math.max(1, Math.min(30, request.timeoutSeconds ?? 5));
    let inconclusive = 'the peer could not reach the service';

    for (let attempt = 1; attempt <= PEER_REQUEST_ATTEMPTS; attempt++) {
      const result = await this.#runtime.exec(peer, {
        argv: [
          'curl',
          '--silent',
          '--show-error',
          '--max-time',
          String(timeout),
          '--output',
          '/dev/null',
          '--write-out',
          '%{http_code}',
          `http://${target}:${request.port}${request.path}`,
        ],
        user: context.policy.sandbox.user,
        timeoutMs: (timeout + 5) * 1000,
      });

      const code = Number.parseInt(result.stdout.trim(), 10);
      if (Number.isInteger(code) && code > 0) return { reached: true, status: code };

      if (!result.timedOut && CURL_COULD_NOT_CONNECT.has(result.exitCode)) {
        return { reached: false, detail: 'the peer could not reach the service' };
      }

      inconclusive = result.timedOut
        ? 'the peer host did not answer in time, so reachability could not be measured'
        : 'the request from the peer host did not complete, so reachability could not be measured';
    }

    return { reached: false, detail: inconclusive };
  }

  /**
   * Delete one session's lab network, having proved it is ours and theirs.
   *
   * The same gates the container teardown applies, in the same order: the name
   * shape first, then the *live* ownership labels re-read from the daemon, then
   * the session label when a session was named. A network that fails any of
   * them is left alone rather than deleted — which is what stops a stale record
   * or a wrong argument from taking out `bridge`, `host`, `none`, or another
   * session's topology.
   */
  async #removeLabNetwork(
    networkRef: string,
    expectedSessionId: string | undefined,
    steps: ProvisionStep[],
  ): Promise<void> {
    if (!isContainerNetworkRef(networkRef)) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: `'${networkRef}' is not a JumpToTech lab network name`,
      });
      return;
    }

    let info;
    try {
      info = await this.#runtime.networkInspect(networkRef);
    } catch (error) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: describe(error),
      });
      return;
    }

    if (!info) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'ok',
        detail: 'already absent',
      });
      return;
    }

    if (info.labels[MANAGED_CONTAINER_LABEL] !== 'true') {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: `${networkRef} is not managed by JumpToTech — left alone`,
      });
      return;
    }

    const owner = info.labels[CONTAINER_SESSION_LABEL];
    if (expectedSessionId && owner && owner !== expectedSessionId) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: `${networkRef} belongs to another session — left alone`,
      });
      return;
    }
    if (!runtimeOwnerPermits(info.labels, this.#runtimeOwner, expectedSessionId)) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: `${runtimeOwnerRefusal(networkRef, info.labels, this.#runtimeOwner)} — left alone`,
      });
      return;
    }

    try {
      await this.#runtime.networkRemove(networkRef);
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'ok',
        detail: networkRef,
      });
    } catch (error) {
      steps.push({
        id: 'delete-network',
        label: 'Lab network deleted',
        status: 'failed',
        detail: describe(error),
      });
    }
  }

  // --------------------------------------------------------------- cleanup

  async listManagedSandboxes(): Promise<ManagedSandbox[]> {
    const containers = await this.#runtime.list(MANAGED_CONTAINER_SELECTOR);
    const sandboxes = containers
      .filter((c) => isContainerSandboxRef(c.name))
      // A shared daemon may host several providers' sandboxes; each reaps its own.
      .filter((c) => (c.labels[CONTAINER_PROVIDER_LABEL] ?? this.id) === this.id)
      // …and only this runtime's. Two worktrees run the same provider, so this
      // is the only thing that separates their sandboxes.
      .filter((c) => ownedByRuntime(c.labels, this.#runtimeOwner))
      .map((c) => ({
        providerId: this.id,
        sandboxRef: c.name,
        sandboxKind: this.sandboxKind,
        sessionId: c.labels[CONTAINER_SESSION_LABEL] ?? '',
        labId: c.labels[CONTAINER_LAB_LABEL] ?? '',
        expiresAtMs: parseExpiry(c.labels[CONTAINER_EXPIRES_LABEL]),
        phase: c.state,
      }));

    // A lab network whose container has already gone is an orphan in its own
    // right: nothing else would ever name it, and on a shared daemon it would
    // sit there forever. Surfacing it as a sandbox lets the reaper reclaim it
    // through the same ownership-checked teardown, with no reaper changes.
    const known = new Set(sandboxes.map((s) => s.sandboxRef));
    let networks: NetworkInfo[] = [];
    try {
      networks = await this.#runtime.networkList(MANAGED_CONTAINER_SELECTOR);
    } catch {
      // A daemon that cannot list networks still reports its containers.
      return sandboxes;
    }

    for (const network of networks) {
      if (!isContainerNetworkRef(network.name)) continue;
      if ((network.labels[CONTAINER_PROVIDER_LABEL] ?? this.id) !== this.id) continue;
      if (!ownedByRuntime(network.labels, this.#runtimeOwner)) continue;
      const sandboxRef = sandboxRefForNetwork(network.name);
      if (known.has(sandboxRef)) continue;
      sandboxes.push({
        providerId: this.id,
        sandboxRef,
        sandboxKind: this.sandboxKind,
        sessionId: network.labels[CONTAINER_SESSION_LABEL] ?? '',
        labId: network.labels[CONTAINER_LAB_LABEL] ?? '',
        expiresAtMs: parseExpiry(network.labels[CONTAINER_EXPIRES_LABEL]),
        phase: 'exited',
      });
    }

    return sandboxes;
  }

  // -------------------------------------------------------------- terminal

  /**
   * The terminal binding: attach a PTY to this session's container.
   *
   * The container name is derived from the session id here, server-side. The
   * browser never sends one, and the terminal service re-validates the name
   * shape before it builds an argv — so even a compromised API cannot talk the
   * terminal into exec'ing an arbitrary container.
   */
  async getTerminalContext(context: LabSessionContext): Promise<TerminalContext> {
    const ref = this.#ref(context);
    const info = await this.#runtime.inspect(ref);
    if (!info) {
      throw new ProviderUnavailableError(this.id, `sandbox container ${ref} does not exist`);
    }
    this.#assertOwned(ref, info, context.sessionId);

    return {
      kind: 'container-exec',
      runtime: 'docker',
      containerRef: ref,
      user: context.policy.sandbox.user,
      workdir: this.#home,
      env: { JTT_LAB_ID: context.labId },
      expiresAt: new Date(context.expiresAtMs).toISOString(),
    };
  }

  // --------------------------------------------------------------- execute

  /**
   * Run one allow-listed binary inside the sandbox.
   *
   * Internal health checks and verifier reads only. As with the Kubernetes
   * provider this is deliberately not wired to any REST route: student commands
   * travel through the terminal service, over an authenticated WebSocket.
   */
  async execute(context: LabSessionContext, request: ExecRequest): Promise<ExecResult> {
    if (!INTERNAL_EXEC_ALLOWLIST.has(request.command)) {
      throw new Error(
        `Command '${request.command}' is not allow-listed for provider execution (allowed: ${[...INTERNAL_EXEC_ALLOWLIST].join(', ')})`,
      );
    }
    if (!Array.isArray(request.args) || request.args.some((a) => typeof a !== 'string')) {
      throw new Error('execute() requires args to be an array of strings');
    }

    const result = await this.#runtime.exec(this.#ref(context), {
      argv: [request.command, ...request.args],
      user: context.policy.sandbox.user,
      workdir: this.#home,
      ...(request.timeoutMs !== undefined ? { timeoutMs: request.timeoutMs } : {}),
    });
    return result;
  }

  // ------------------------------------------------------- verifier reads

  /**
   * Read one path back out of the sandbox, for state-based verification.
   *
   * `stat` is run *without* `-L`, so a symlink reports as a symlink rather than
   * as whatever it points at. That is what stops a student satisfying a
   * `file_content` check by linking the expected path at some other file, and
   * it is why `file_content` additionally requires a regular file.
   *
   * The read runs as the unprivileged student user, so it can see exactly what
   * the student can see — no privileged bypass of the permissions the lab is
   * teaching.
   */
  /**
   * List files under one directory in the sandbox.
   *
   * Bounded four ways — a fixed root, a depth ceiling, an entry cap and an
   * optional suffix — because the caller is a verification pass, not a file
   * browser. Four properties make it safe against a student's own filesystem:
   *
   *   · the root is `resolveSandboxPath`, the same resolution every read uses,
   *     so `..` cannot climb out and an absolute path cannot be named;
   *   · `find` is given an argv array with no shell, so no argument can become
   *     syntax;
   *   · `-type f` matches regular files only, so a symlink pointing outside
   *     the workspace is not a match and its target is never read;
   *   · results are re-anchored to the requested directory and anything that
   *     does not start with it is dropped, so nothing outside can be returned
   *     even if the sandbox contrives to emit it.
   *
   * Dot-prefixed segments are skipped: `.terraform/` holds installed provider
   * plugins, which are not the student's work and would swamp any listing.
   */
  async listSandboxFiles(
    context: LabSessionContext,
    relativeDir: string,
    options: SandboxListOptions = {},
  ): Promise<string[]> {
    const ref = this.#ref(context);
    const absolute = resolveSandboxPath(this.#home, relativeDir);
    const depth = Math.min(Math.max(options.maxDepth ?? 4, 1), MAX_LIST_DEPTH);
    const limit = Math.min(Math.max(options.maxEntries ?? MAX_LIST_ENTRIES, 1), MAX_LIST_ENTRIES);

    const argv = ['/usr/bin/find', absolute, '-maxdepth', String(depth), '-type', 'f'];
    if (options.suffix !== undefined) {
      // A single dot-segment (`.yaml`) was the only shape this ever
      // accepted. `.tftest.hcl` — a real Terraform file extension with an
      // embedded dot — is rejected by that pattern; caught live, through
      // the real platform, grading TF-024 (TF-EXPANSION-005A audit): every
      // `terraform test` check crashed with `'.tftest.hcl' is not a valid
      // file suffix`, a 500 no fixture test could have caught, since
      // fixtures mock `list()` directly and never reach this validation.
      // Widened to one or more alphanumeric dot-segments; still rejects
      // anything containing a shell metacharacter, a path separator, or a
      // wildcard.
      if (!/^\.[A-Za-z0-9]{1,16}(?:\.[A-Za-z0-9]{1,16}){0,3}$/.test(options.suffix)) {
        throw new Error(`'${options.suffix}' is not a valid file suffix`);
      }
      argv.push('-name', `*${options.suffix}`);
    }

    const result = await this.#runtime.exec(ref, {
      argv,
      user: context.policy.sandbox.user,
      workdir: this.#home,
      timeoutMs: 15_000,
    });
    /*
     * `find` exits 1 for a directory that does not exist *and* for one
     * unreadable subdirectory in an otherwise listed tree; in both cases every
     * stderr line is its own, and what it printed is what it found. Anything
     * else — a timeout, a stopped container, a daemon error — is not a listing,
     * and reading it as an empty one hid every file the student wrote.
     */
    if (result.exitCode !== 0 && !findReportedOnlyItsOwnErrors(result)) {
      throw new ContainerRuntimeError(unansweredRead('find', result));
    }

    const prefix = `${absolute}/`;
    const seen = new Set<string>();
    for (const line of result.stdout.split('\n')) {
      const found = line.trim();
      if (!found.startsWith(prefix)) continue;
      const relative = found.slice(prefix.length);
      if (relative.length === 0) continue;
      if (relative.split('/').some((segment) => segment.startsWith('.'))) continue;
      seen.add(relative);
      if (seen.size >= limit) break;
    }
    return [...seen].sort((a, b) => a.localeCompare(b));
  }

  async readSandboxPath(
    context: LabSessionContext,
    relativePath: string,
    options: { maxBytes?: number } = {},
  ): Promise<SandboxPathRead | null> {
    const ref = this.#ref(context);
    const absolute = resolveSandboxPath(this.#home, relativePath);
    const user = context.policy.sandbox.user;

    const stat = await this.#runtime.exec(ref, {
      argv: ['/bin/stat', '-c', '%F|%a|%U|%G|%s', '--', absolute],
      user,
      workdir: this.#home,
      timeoutMs: 10_000,
    });
    /*
     * `null` is "this path does not exist", and `path_absent` passes on it, so
     * only stat's own "No such file or directory" / "Not a directory" is null.
     * An unsearchable parent, a stopped container or a stat stopped at its
     * deadline is not an answer about the path, and used to pass `path_absent`
     * without anything having been deleted.
     */
    if (stat.exitCode !== 0) {
      if (statReportedAbsent(stat)) return null;
      throw new ContainerRuntimeError(unansweredRead('stat', stat));
    }

    const [rawType, mode, owner, group, size] = stat.stdout.trim().split('|');
    const type = normalisePathType(rawType);
    const read: SandboxPathRead = {
      type,
      mode: (mode ?? '').padStart(3, '0'),
      owner: owner ?? '',
      group: group ?? '',
      sizeBytes: Number.parseInt(size ?? '0', 10) || 0,
    };

    if (type !== 'file') return read;

    const maxBytes = Math.min(options.maxBytes ?? MAX_SANDBOX_READ_BYTES, MAX_SANDBOX_READ_BYTES);
    const cat = await this.#runtime.exec(ref, {
      argv: ['/bin/cat', '--', absolute],
      user,
      workdir: this.#home,
      timeoutMs: 10_000,
      maxBufferBytes: maxBytes,
    });
    /*
     * A file longer than the cap stops `cat` at the cap: the runner reports it
     * as `outputTruncated`, with the first `maxBytes` in hand. That is the
     * truncated read this was always meant to return — before, the stopped
     * `cat` looked like any failed one, and a large file came back with no
     * content at all: a 70 KiB `terraform.tfstate` read as "no state".
     */
    if (cat.exitCode !== 0 && !cat.outputTruncated) return read;

    read.content = cat.stdout.slice(0, maxBytes);
    if (cat.outputTruncated || cat.stdout.length > maxBytes) read.truncated = true;
    return read;
  }

  // --------------------------------------------------------------- helpers

  #ref(context: LabSessionContext): string {
    return assertValidContainerSandboxRef(sandboxRefOf(context));
  }

  #environment(
    context: LabSessionContext,
    phase: EnvironmentInfo['phase'],
    extra: Partial<EnvironmentInfo> = {},
  ): EnvironmentInfo {
    const ref = sandboxRefOf(context);
    const image = this.imageForLab(context.labId);
    return {
      environmentId: `${this.name}:${image}/${ref}#${context.labId}`,
      provider: this.name,
      providerId: this.id,
      phase,
      sandboxRef: ref,
      sandboxKind: this.sandboxKind,
      namespace: ref,
      sessionId: context.sessionId,
      image,
      ...extra,
    };
  }

  /** Confirm the tools this provider's labs assume are genuinely present. */
  async #checkTooling(ref: string, context: LabSessionContext): Promise<string> {
    /*
     * The first `docker exec` into a container that has just started is the
     * slowest one a busy daemon serves. It had 15 s while creating the
     * container may take 40 (measured with five simultaneous starts on a
     * loaded machine), and a killed probe was reported as a broken image.
     */
    const identity = await this.#runtime.exec(ref, {
      argv: ['/usr/bin/id', '-un'],
      user: context.policy.sandbox.user,
      workdir: this.#home,
      timeoutMs: TOOLING_PROBE_TIMEOUT_MS,
    });
    if (identity.timedOut) throw new SandboxNotAnsweringError(TOOLING_PROBE_TIMEOUT_MS);
    if (identity.exitCode !== 0) {
      throw new Error(identity.stderr.trim() || 'could not run a command inside the sandbox');
    }
    const who = identity.stdout.trim();
    if (who !== context.policy.sandbox.user) {
      throw new Error(`sandbox shell would run as '${who}', expected '${context.policy.sandbox.user}'`);
    }

    const found: string[] = [];
    for (const binary of this.#requiredBinaries) {
      const probe = await this.#runtime.exec(ref, {
        argv: ['/usr/bin/env', binary, versionFlagFor(binary)],
        user: context.policy.sandbox.user,
        workdir: this.#home,
        timeoutMs: TOOLING_PROBE_TIMEOUT_MS,
      });
      if (probe.timedOut) throw new SandboxNotAnsweringError(TOOLING_PROBE_TIMEOUT_MS);
      if (probe.exitCode !== 0) {
        throw new Error(
          `'${binary}' is not usable inside ${this.imageForLab(context.labId)}: ${probe.stderr.trim() || `exit ${probe.exitCode}`}`,
        );
      }
      /*
       * stdout, or stderr when the tool reports its version there.
       *
       * `ssh -V` writes to stderr, which is unusual but long-standing. Reading
       * only stdout made a working `ssh` report an empty version string.
       */
      found.push(`${binary} ${firstLine(probe.stdout) || firstLine(probe.stderr)}`);
    }

    return found.length > 0 ? `${who}; ${found.join('; ')}` : `unprivileged user '${who}'`;
  }

  /**
   * Remove the student's route to root, for labs that declare
   * `unprivileged_shell`.
   *
   * Why this matters more than it looks: the verifier reads state back by
   * running binaries *inside this container* — `/bin/stat` and `/bin/cat`
   * for every file check, and an allow-listed inspection command for the rest.
   * A student who can become root can replace those binaries, and a replaced
   * `cat` can make an empty home directory report whatever the lab was looking
   * for. That is not a hypothetical: it was demonstrated end to end against
   * CS-001 before this step existed.
   *
   * So a lab that does not *teach* administration should not ship the ability
   * to administer. This runs once, as the sandbox's root, after tooling is
   * confirmed and before any seed script or student shell exists, and the
   * student cannot undo it afterwards because undoing it needs the privilege
   * it just removed.
   *
   * It is deliberately not the only protection. Nothing authoritative lives in
   * the sandbox in the first place: expected values live in `lab.yaml`, on the
   * API host, where a student has no reach at all. This step protects the
   * *reading* of student state; keeping the answers outside protects the
   * grading of it. Neither substitutes for the other, and the deeper fix — 
   * reading the sandbox through the container runtime's archive API instead of
   * through binaries the student could replace — remains worth doing for the
   * tracks that genuinely need root.
   */
  async #dropSudo(ref: string, context: LabSessionContext): Promise<string> {
    const removal = await this.#runtime.exec(ref, {
      argv: ['/bin/rm', '-f', '--', SUDOERS_DROP_IN],
      user: 'root',
      workdir: '/',
      timeoutMs: 15_000,
    });
    if (removal.exitCode !== 0) {
      throw new Error(
        `could not remove the sandbox's sudo grant: ${removal.stderr.trim() || `exit ${removal.exitCode}`}`,
      );
    }

    // Verified rather than assumed: a sandbox that still hands out root after
    // this step must not be given to a student, because every file check in
    // the lab would be forgeable from inside it.
    const probe = await this.#runtime.exec(ref, {
      argv: ['/usr/bin/sudo', '-n', '/usr/bin/id', '-u'],
      user: context.policy.sandbox.user,
      workdir: this.#home,
      timeoutMs: 15_000,
    });
    if (probe.exitCode === 0 && probe.stdout.trim() === '0') {
      throw new Error("the sandbox still grants the student root after removing its sudo drop-in");
    }

    return `student cannot escalate to root (${SUDOERS_DROP_IN} removed)`;
  }

  /**
   * Put the lab's declared starting condition into the sandbox.
   *
   * Two mechanisms, in a deliberate order. Starter files land first, as the
   * unprivileged student, so they carry exactly the ownership a student's own
   * work would. Seed scripts run second, as the sandbox's root, because that is
   * the only way to stage the system state an administration lab is *about* —
   * an account that already exists, a service already supervised, a log
   * directory populated by something other than the student.
   */
  async #applySetup(context: LabSessionContext): Promise<string> {
    const ref = this.#ref(context);
    const done: string[] = [];

    const files = await loadSetupFiles(context.lab);
    for (const file of files) {
      await this.#writeFile(ref, context.policy.sandbox.user, file);
    }
    if (files.length > 0) {
      done.push(`seeded ${files.length} starter file${files.length === 1 ? '' : 's'}`);
    }

    const scripts = await loadSeedScripts(context.lab);
    if (scripts.length > 0) {
      await this.#runSeedScripts(ref, scripts);
      done.push(`ran ${scripts.length} seed script${scripts.length === 1 ? '' : 's'}`);
    }

    return done.join('; ');
  }

  /**
   * Install, run, and remove a lab's baseline scripts.
   *
   * Each script is written into a root-only directory, marked executable, run
   * once, and deleted immediately — and the directory is emptied again in a
   * `finally`, so a script survives neither success nor failure. Content
   * travels on stdin rather than in a command line, so there is nothing to
   * quote; the only strings that reach an argv are the platform's own fixed
   * paths and a basename this loader produced.
   */
  async #runSeedScripts(ref: string, scripts: readonly LoadedSeedScript[]): Promise<void> {
    try {
      const prepare = await this.#runtime.exec(ref, {
        argv: ['/bin/mkdir', '-p', '--', SEED_DIR],
        user: 'root',
        workdir: '/',
      });
      if (prepare.exitCode !== 0) {
        throw new Error(`could not prepare the seed directory: ${prepare.stderr.trim()}`);
      }

      for (const script of scripts) {
        const target = `${SEED_DIR}/${script.name}`;

        const write = await this.#runtime.exec(ref, {
          argv: ['/usr/bin/tee', '--', target],
          user: 'root',
          workdir: SEED_DIR,
          stdin: script.content,
        });
        if (write.exitCode !== 0) {
          throw new Error(`could not install '${script.source}': ${write.stderr.trim()}`);
        }

        const chmod = await this.#runtime.exec(ref, {
          argv: ['/bin/chmod', '0700', '--', target],
          user: 'root',
          workdir: SEED_DIR,
        });
        if (chmod.exitCode !== 0) {
          throw new Error(`could not make '${script.source}' executable: ${chmod.stderr.trim()}`);
        }

        const run = await this.#runtime.exec(ref, {
          argv: ['/bin/sh', '-c', 'exec "$0"', target],
          user: 'root',
          workdir: '/',
          timeoutMs: SEED_TIMEOUT_MS,
        });
        if (run.timedOut) {
          throw new Error(`seed script '${script.source}' did not finish within ${SEED_TIMEOUT_MS / 1000}s`);
        }
        if (run.exitCode !== 0) {
          throw new Error(
            `seed script '${script.source}' exited with ${run.exitCode}: ${run.stderr.trim().slice(0, 400)}`,
          );
        }
      }
    } finally {
      // Whatever happened above, nothing a lab shipped stays on disk where a
      // student could read it.
      const cleanup = await this.#runtime.exec(ref, {
        argv: ['/bin/rm', '-rf', '--', SEED_DIR],
        user: 'root',
        workdir: '/',
      });
      if (cleanup.timedOut || cleanup.exitCode !== 0) {
        throw new Error('Could not remove private setup files before student access');
      }
    }
  }

  /**
   * Run one allow-listed inspection command for the verifier.
   *
   * The `linux` requirement family needs answers a file read cannot give: is
   * this process running, is this port listening, is this account in that
   * group. They are read-only questions, and this is the only way to ask them —
   * `command` must be one of the provider's declared `inspectionCommands`,
   * arguments are an argv array with no shell anywhere, and output is capped.
   *
   * A provider that declares no inspection commands (Terraform, Docker) refuses
   * every call, so the capability is opt-in per provider rather than implied by
   * having a container.
   */
  async inspectSandbox(
    context: LabSessionContext,
    command: string,
    args: readonly string[],
    options: { asRoot?: boolean; timeoutMs?: number } = {},
  ): Promise<ExecResult> {
    if (!this.#inspectionCommands.has(command)) {
      throw new Error(
        `'${command}' is not an inspection command the '${this.id}' provider offers the verifier`,
      );
    }
    if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) {
      throw new Error('inspectSandbox() requires args to be an array of strings');
    }

    return this.#runtime.exec(this.#ref(context), {
      argv: [command, ...args],
      // `root` only where the lab explicitly asked for it — reading
      // `/etc/shadow`-adjacent state such as a service directory. Everything
      // else observes exactly what the student can see.
      user: options.asRoot ? 'root' : context.policy.sandbox.user,
      workdir: this.#home,
      timeoutMs: options.timeoutMs ?? 15_000,
      maxBufferBytes: MAX_INSPECT_OUTPUT_BYTES,
    });
  }

  /**
   * Run a script the *student* wrote, inside their own sandbox, as themselves.
   *
   * A separate capability from `inspectSandbox` on purpose. That one runs a
   * fixed set of platform binaries; this one runs student code, which is a
   * different thing to reason about and therefore a different thing to grant.
   * Only `script_runs` uses it, and only a provider that declared inspection
   * commands offers it at all.
   *
   * The path is resolved through the same two-gate rule as every verifier read,
   * so a lab cannot name something outside the sandbox — and there is nothing
   * outside the sandbox to name, because the exec happens inside the container.
   * `sh -c 'exec "$0"'` is used rather than bare argv so that a script without
   * a `#!` line still runs the way a shell would run it; the path arrives as
   * `$0`, never as command text.
   */
  async runSandboxScript(
    context: LabSessionContext,
    scriptPath: string,
    args: readonly string[],
    options: { timeoutMs?: number } = {},
  ): Promise<ExecResult> {
    if (this.#inspectionCommands.size === 0) {
      throw new Error(`the '${this.id}' provider does not run scripts for the verifier`);
    }
    if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) {
      throw new Error('runSandboxScript() requires args to be an array of strings');
    }

    const absolute = resolveSandboxPath(this.#home, scriptPath);
    return this.#runtime.exec(this.#ref(context), {
      argv: ['/bin/sh', '-c', 'exec "$0" "$@"', absolute, ...args],
      user: context.policy.sandbox.user,
      workdir: this.#home,
      timeoutMs: options.timeoutMs ?? 15_000,
      maxBufferBytes: MAX_INSPECT_OUTPUT_BYTES,
    });
  }

  async #writeFile(ref: string, user: string, file: LoadedSetupFile): Promise<void> {
    const absolute = resolveSandboxPath(this.#home, file.path);
    const parent = sandboxParent(absolute);

    const mkdir = await this.#runtime.exec(ref, {
      argv: ['/bin/mkdir', '-p', '--', parent],
      user,
      workdir: this.#home,
    });
    if (mkdir.exitCode !== 0) {
      throw new Error(`could not create '${parent}': ${mkdir.stderr.trim()}`);
    }

    // `tee` reads the body from stdin, so file content never becomes part of a
    // command line — there is nothing to quote and nothing to escape.
    const write = await this.#runtime.exec(ref, {
      argv: ['/usr/bin/tee', '--', absolute],
      user,
      workdir: this.#home,
      stdin: file.content,
    });
    if (write.exitCode !== 0) {
      throw new Error(`could not write '${file.path}': ${write.stderr.trim()}`);
    }

    const chmod = await this.#runtime.exec(ref, {
      argv: ['/bin/chmod', file.mode, '--', absolute],
      user,
      workdir: this.#home,
    });
    if (chmod.exitCode !== 0) {
      throw new Error(`could not set mode on '${file.path}': ${chmod.stderr.trim()}`);
    }
  }

  /**
   * The ownership gate: managed, then *this provider's*, then this session's.
   *
   * The provider check is the one that is easy to leave out and expensive to
   * omit. One daemon carries every provider's sandboxes, and a Docker sandbox
   * is as managed and as validly labelled as a Linux one — so without it, this
   * provider would delete another provider's sandbox on request. Discovery
   * already filtered on the provider, which hid the hole: the reaper never
   * offered such a sandbox, but `destroySandbox` is public and the reaper is
   * not its only caller.
   *
   * A sandbox created before the label existed carries no provider and is
   * treated as this one's, matching how discovery defaults it — otherwise an
   * upgrade would strand every running sandbox as undeletable.
   */
  #assertOwned(ref: string, info: ContainerInfo, expectedSessionId?: string): void {
    if (info.labels[MANAGED_CONTAINER_LABEL] !== 'true') {
      throw new Error(`container '${ref}' is not labelled ${MANAGED_CONTAINER_LABEL}=true`);
    }
    const owningProvider = info.labels[CONTAINER_PROVIDER_LABEL] ?? this.id;
    if (owningProvider !== this.id) {
      throw new Error(
        `container '${ref}' belongs to the '${owningProvider}' provider, not '${this.id}'`,
      );
    }
    if (!runtimeOwnerPermits(info.labels, this.#runtimeOwner, expectedSessionId)) {
      throw new Error(runtimeOwnerRefusal(`container '${ref}'`, info.labels, this.#runtimeOwner));
    }
    if (expectedSessionId !== undefined) {
      const owner = info.labels[CONTAINER_SESSION_LABEL];
      if (owner !== expectedSessionId) {
        throw new Error(
          `container '${ref}' belongs to ${owner ?? '<unlabelled>'}, not ${expectedSessionId}`,
        );
      }
    }
  }

  async #failedReset(
    context: LabSessionContext,
    steps: ProvisionStep[],
    removed: string[],
    restored: string[],
    error: unknown,
    code: LabError['code'] = 'RESET_FAILED',
  ): Promise<ResetResult> {
    return {
      ok: false,
      removed,
      restored,
      steps,
      environment: await this.status(context),
      error: this.#toLabError(error, code),
    };
  }

  async #runStep(
    steps: ProvisionStep[],
    id: string,
    label: string,
    fn: () => Promise<string | undefined>,
  ): Promise<{ ok: boolean; detail?: string; error?: unknown }> {
    const startedAt = this.#now();
    try {
      const detail = await fn();
      const step: ProvisionStep = { id, label, status: 'ok', durationMs: this.#now() - startedAt };
      if (detail) step.detail = detail;
      steps.push(step);
      return { ok: true, ...(detail ? { detail } : {}) };
    } catch (error) {
      const detail = describe(error);
      steps.push({ id, label, status: 'failed', detail, durationMs: this.#now() - startedAt });
      return { ok: false, detail, error };
    }
  }

  #toLabError(
    error: unknown,
    fallback: LabError['code'],
    extra: { remediation?: string } = {},
  ): LabError {
    const code: LabError['code'] =
      error instanceof ProviderUnavailableError ? 'PROVIDER_UNAVAILABLE' : fallback;
    return { code, message: describe(error), ...extra };
  }
}

function refuse(steps: ProvisionStep[], reason: string): DestroyResult {
  const message = `Refusing to delete sandbox: ${reason}`;
  steps.push({
    id: 'verify-managed',
    label: 'Sandbox ownership verified',
    status: 'failed',
    detail: message,
  });
  return {
    ok: false,
    namespaceGone: false,
    steps,
    error: {
      code: 'DESTROY_FAILED',
      message,
      remediation:
        'Cleanup only ever removes sandboxes this platform created and labelled. Remove other containers by hand.',
    },
  };
}

/** stat's own report that the path, or a component of it, does not exist. */
function statReportedAbsent(result: ContainerExecResult): boolean {
  if (result.timedOut || result.exitCode !== 1) return false;
  return /^(?:\/bin\/)?stat: .*: (No such file or directory|Not a directory)\s*$/m.test(
    result.stderr,
  );
}

/** A `find` that exited 1 with nothing on stderr but its own diagnostics. */
function findReportedOnlyItsOwnErrors(result: ContainerExecResult): boolean {
  if (result.timedOut || result.exitCode !== 1) return false;
  const lines = result.stderr.split('\n').filter((line) => line.trim().length > 0);
  return lines.length > 0 && lines.every((line) => line.startsWith('find: '));
}

function unansweredRead(what: string, result: ContainerExecResult): string {
  if (result.timedOut) return `${what} did not finish in the lab environment in time`;
  return result.stderr.trim() || `${what} exited with code ${result.exitCode} in the lab environment`;
}

function normalisePathType(raw: string | undefined): SandboxPathRead['type'] {
  switch (raw) {
    case 'regular file':
    case 'regular empty file':
      return 'file';
    case 'directory':
      return 'directory';
    case 'symbolic link':
      return 'symlink';
    default:
      return 'other';
  }
}

function parseExpiry(raw: string | undefined): number {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}


/**
 * How to ask a binary for its version.
 *
 * `--version` for almost everything, and that is what this probe assumed. It is
 * wrong for exactly one of the binaries the platform requires: OpenSSH's `ssh`
 * has no long options at all, so `ssh --version` is parsed as the option `-`
 * and exits non-zero — which made the Ansible provider refuse to start *every*
 * session with "'ssh' is not usable inside jumptotech/lab-ansible:latest",
 * against an image whose `ssh` works perfectly.
 *
 * That went unnoticed because the Ansible provider was switched off in the
 * shipped stack; turning it on is what surfaced it. A table rather than a
 * special case, so the next tool with its own spelling is one line.
 */
const VERSION_FLAGS: Record<string, string> = {
  // OpenSSH: `-V`, and it prints to stderr.
  ssh: '-V',
};

function versionFlagFor(binary: string): string {
  return VERSION_FLAGS[binary] ?? '--version';
}

function firstLine(text: string): string {
  return text.split('\n')[0]?.trim() ?? '';
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
