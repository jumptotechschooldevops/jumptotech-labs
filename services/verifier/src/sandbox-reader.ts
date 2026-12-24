/**
 * Memoised, sandbox-scoped reads for one verification run.
 *
 * The container counterpart of `VerifyReader`. Same two properties, for the
 * same reasons:
 *
 *   - **Each path is read at most once per run**, so a lab asking three
 *     questions about one file ("does it exist", "is the mode right", "who owns
 *     it") cannot produce a self-contradictory report by observing three
 *     different states.
 *   - **The sandbox is fixed at construction.** A handler is never given the
 *     chance to name one, so it cannot read another student's sandbox — and the
 *     port it is handed only reaches inside one container, as the unprivileged
 *     student user.
 *
 * Paths were already validated by the lab schema and are re-resolved against
 * the sandbox home by the provider before any read; nothing here can widen
 * that. See `session/sandbox-paths.ts`.
 */
import {
  ContainerRuntimeError,
  scanHclFiles,
  type HclDocument,
  type SandboxInspectResult,
  type SandboxListOptions,
  type SandboxPathRead,
} from '@jumptotech/lab-orchestrator';
import { matchLineValue } from './line-value.js';

/** The primitives a sandbox provider offers the verifier. */
export interface SandboxPort {
  read(relativePath: string, options?: { maxBytes?: number }): Promise<SandboxPathRead | null>;
  /**
   * List files under a directory. Optional, and the reason configuration
   * checks are a separate capability from path reads: a lab cannot name the
   * `.tf` files a student chose to write, and Terraform reads all of them.
   */
  list?(relativeDir: string, options?: SandboxListOptions): Promise<string[]>;
  /**
   * Ask the sandbox one allow-listed, read-only inspection question.
   *
   * Optional, and the whole reason the `linux` requirement family is separate
   * from `filesystem`: "is `ledger-api` running" and "is anything listening on
   * 9105" are not questions a path read can answer. A provider that does not
   * offer it (Terraform, Docker) makes `linux` checks report as skipped, which
   * is the honest outcome — the platform could not look, so the student is not
   * told they failed.
   */
  inspect?(
    command: string,
    args: readonly string[],
    options?: { asRoot?: boolean; timeoutMs?: number },
  ): Promise<SandboxInspectResult>;
  /**
   * Ask this session's peer to make one HTTP request to this session's sandbox.
   *
   * Optional, and offered only by a provider that created a peer. A lab that
   * asks for it without one gets a failed check rather than a silent pass: the
   * platform could not measure reachability, which is not the same as having
   * measured it and found it good.
   */
  httpFromPeer?(request: {
    port: number;
    path: string;
    timeoutSeconds?: number;
  }): Promise<{ reached: boolean; status?: number; detail?: string }>;
  /**
   * Run one path *the student wrote* inside their own sandbox, as themselves.
   *
   * Deliberately a separate capability from `inspect` rather than a widened
   * allow-list. `inspect` runs a fixed set of read-only platform binaries;
   * this runs student code, which is a different thing to reason about and
   * should be a different thing to grant. Only `script_runs` uses it, and only
   * the Linux provider offers it.
   */
  runScript?(
    path: string,
    args: readonly string[],
    options?: { timeoutMs?: number },
  ): Promise<SandboxInspectResult>;
}

/** One entry of the sandbox's process table, as the verifier reads it. */
export interface ProcessEntry {
  pid: number;
  user: string;
  /** Full command line, exactly as `ps` reported it. */
  command: string;
}

/** One listening socket, as `ss` reported it. */
export interface ListeningSocket {
  protocol: 'tcp' | 'udp';
  port: number;
  address: string;
}

/** Raised when a check needs a capability this sandbox does not offer. */
export class SandboxCapabilityMissingError extends Error {
  readonly code = 'SANDBOX_CAPABILITY_MISSING';
  constructor(capability: string) {
    super(`This lab environment cannot ${capability}`);
    this.name = 'SandboxCapabilityMissingError';
  }
}

/** Raised when the sandbox itself could not be reached. Never a failed check. */
export class SandboxUnreachableError extends Error {
  readonly code = 'ENVIRONMENT_UNREACHABLE';
  constructor(message: string) {
    super(message);
    this.name = 'SandboxUnreachableError';
  }
}

/** A configuration file too large to be read whole, so it cannot be judged. */
export class ConfigTooLargeError extends Error {
  constructor(readonly path: string) {
    super(`'${path}' is too large for the checker to read in full`);
    this.name = 'ConfigTooLargeError';
  }
}

/**
 * A read the runtime could not answer — a stopped or removed sandbox, a daemon
 * that is down, a broker that timed out — is an unreadable environment, not a
 * missing file: no check happened. Anything else (a path the lab may not name)
 * is rethrown as it is.
 */
function unreachableIfRuntime(error: unknown): never {
  if (error instanceof ContainerRuntimeError) throw new SandboxUnreachableError(error.message);
  throw error;
}

/**
 * The slice of Terraform state the checks care about.
 *
 * Deliberately minimal, and deliberately read from the state file rather than
 * by running `terraform`: the verifier must not depend on being able to execute
 * a student-influenced working directory, and `terraform.tfstate` is the
 * authoritative record of what an apply actually produced.
 */
export interface TerraformStateSnapshot {
  version: number;
  resources: Array<{
    /** `managed` | `data`. */
    mode: string;
    type: string;
    name: string;
    /**
     * The module path Terraform's own state JSON carries for a resource
     * declared inside a `module` block, e.g. `module.ledger` or, nested,
     * `module.ledger.module.nested`. Absent for a root resource — never an
     * empty string, so "no module" and "module with an empty name" (which
     * Terraform would never produce) cannot be confused.
     */
    module?: string;
    provider?: string;
    instanceCount: number;
    /**
     * One entry per applied instance. `indexKey` is the `count` index
     * (`number`) or `for_each` key (`string`) Terraform recorded for that
     * instance; absent for a resource declared without either meta-argument,
     * which always has exactly one instance.
     */
    instances: Array<{
      indexKey?: string | number;
      attributes: Record<string, unknown>;
      /** Top-level attribute names Terraform's own state marks sensitive for this instance. */
      sensitivePaths?: readonly string[];
    }>;
  }>;
  outputs: Record<string, { value: unknown; type?: unknown; sensitive?: boolean }>;
}

/** Bounds on a configuration scan. A lab cannot widen either. */
const MAX_CONFIG_FILES = 50;
const MAX_CONFIG_BYTES = 256 * 1024;

export const TERRAFORM_STATE_FILE = 'terraform.tfstate';
export const TERRAFORM_LOCK_FILE = '.terraform.lock.hcl';
export const TERRAFORM_WORK_DIR = '.terraform';

export class SandboxReader {
  readonly #cache = new Map<string, Promise<SandboxPathRead | null>>();
  readonly #configs = new Map<string, Promise<HclDocument>>();
  readonly #testConfigs = new Map<string, Promise<HclDocument>>();
  #processes: Promise<ProcessEntry[]> | undefined;
  #sockets: Promise<ListeningSocket[]> | undefined;
  #neighbours: Promise<NeighbourEntry[]> | undefined;

  constructor(private readonly port: SandboxPort) {}

  /** Whether this sandbox can list files, and so answer configuration checks. */
  get canReadConfig(): boolean {
    return typeof this.port.list === 'function';
  }

  /** Whether this sandbox can answer `linux`-family checks at all. */
  get canInspect(): boolean {
    return typeof this.port.inspect === 'function';
  }

  /** Whether this sandbox can run a student's own script. */
  get canRunScripts(): boolean {
    return typeof this.port.runScript === 'function';
  }

  path(relativePath: string, options?: { maxBytes?: number }): Promise<SandboxPathRead | null> {
    const key = `${relativePath}#${options?.maxBytes ?? 'default'}`;
    const existing = this.#cache.get(key);
    if (existing) return existing;
    const promise = this.port.read(relativePath, options).catch(unreachableIfRuntime);
    this.#cache.set(key, promise);
    return promise;
  }

  /** `dir/name`, for the fixed file names the Terraform checks look for. */
  join(dir: string, name: string): string {
    if (dir === '.') return name;
    let end = dir.length;
    while (end > 0 && dir[end - 1] === '/') end--;
    return `${dir.slice(0, end)}/${name}`;
  }

  /**
   * Run one allow-listed inspection command.
   *
   * Deliberately *not* memoised: `script_runs` exists to run a student's own
   * script, and two identical invocations are two observations, not one.
   * The memoised readers below are the ones where a single consistent snapshot
   * matters.
   */
  async inspect(
    command: string,
    args: readonly string[],
    options?: { asRoot?: boolean; timeoutMs?: number },
  ): Promise<SandboxInspectResult> {
    if (!this.port.inspect) {
      throw new SandboxUnreachableError('this lab environment cannot be inspected');
    }
    return this.port.inspect(command, args, options);
  }

  /**
   * Run a student's own script, once. Never memoised — see `inspect`.
   */
  async script(
    path: string,
    args: readonly string[],
    options?: { timeoutMs?: number },
  ): Promise<SandboxInspectResult> {
    if (!this.port.runScript) {
      throw new SandboxUnreachableError('this lab environment cannot run scripts');
    }
    return this.port.runScript(path, args, options);
  }

  /**
   * The sandbox's process table, read once per verification run.
   *
   * Read once for the same reason each path is: a lab asking "the stale job is
   * gone" and "the new job is running" must be answering from one snapshot, or
   * it could report a self-contradictory pair of results.
   *
   * `ps -eo pid=,user=,args=` rather than `pgrep`: matching happens here, over
   * a table the verifier read itself, so a lab's pattern is never handed to a
   * pattern-matching binary and never reaches a regular-expression engine.
   */
  processes(): Promise<ProcessEntry[]> {
    this.#processes ??= this.inspect('ps', ['-eo', 'pid=,user=,args=']).then((result) => {
      if (result.exitCode !== 0) {
        throw new SandboxUnreachableError(
          result.stderr.trim() || 'could not read the process table in your lab environment',
        );
      }
      return parseProcessTable(result.stdout);
    });
    return this.#processes;
  }

  /** The sandbox's listening sockets, read once per verification run. */
  sockets(): Promise<ListeningSocket[]> {
    this.#sockets ??= this.inspect('ss', ['-H', '-lntu']).then((result) => {
      if (result.exitCode !== 0) {
        throw new SandboxUnreachableError(
          result.stderr.trim() || 'could not read listening sockets in your lab environment',
        );
      }
      return parseListeningSockets(result.stdout);
    });
    return this.#sockets;
  }

  /** Whether this sandbox has a peer that can make requests on its behalf. */
  get canRequestFromPeer(): boolean {
    return typeof this.port.httpFromPeer === 'function';
  }

  /**
   * One request from the session's peer. Never memoised: a lab may check the
   * same endpoint before and after a repair, and a cached answer would report
   * the state of the world as it was.
   */
  async httpFromPeer(request: {
    port: number;
    path: string;
    timeoutSeconds?: number;
  }): Promise<{ reached: boolean; status?: number; detail?: string }> {
    if (!this.port.httpFromPeer) {
      throw new SandboxUnreachableError('this lab environment has no peer host to ask');
    }
    return this.port.httpFromPeer(request);
  }

  /**
   * The sandbox's neighbour table, read once per verification run.
   *
   * `ip -json neigh show` rather than `/proc/net/arp` on purpose. The legacy
   * file carries only a flags column — `0x2` for a complete entry, `0x0` for an
   * incomplete one — and cannot express the difference between a neighbour the
   * kernel has recently confirmed and one whose entry has merely aged. The
   * netlink-backed JSON reports the real NUD state, which is the thing a
   * networking lab needs to grade.
   *
   * The argv is fixed here, in verifier code. A lab supplies an address and at
   * most an interface name, and the handler compares them against the parsed
   * result — no lab operand ever reaches this command line.
   */
  neighbours(): Promise<NeighbourEntry[]> {
    this.#neighbours ??= this.inspect('ip', ['-json', 'neigh', 'show']).then((result) => {
      if (result.exitCode !== 0) {
        throw new SandboxUnreachableError(
          result.stderr.trim() || 'could not read the neighbour table in your lab environment',
        );
      }
      return parseNeighbours(result.stdout);
    });
    return this.#neighbours;
  }

  /**
   * The values of *named* environment variables of one running process.
   *
   * Deliberately not "read the environment". The caller must name every
   * variable it wants, and only those come back — so there is no code path,
   * and no lab definition, that can obtain a process's environment wholesale.
   * A secret the lab never names is never read into the verifier at all.
   *
   * Read from `/proc/<pid>/environ`, which is NUL-separated and owned by the
   * process. `asRoot` is required because a supervised service normally runs as
   * its own account; the boundary that makes this safe is the *container* —
   * fixed at this reader's construction, belonging to exactly one session — not
   * the account inside it. A reader cannot be pointed at another student's
   * sandbox because it is never given the chance to name one.
   *
   * Returns `null` when the process is gone or its environment cannot be read,
   * which the caller must treat as "not proven", never as "passed".
   */
  async environForPid(
    pid: number,
    names: readonly string[],
  ): Promise<Map<string, string> | null> {
    // The pid comes from this reader's own process table, but it is re-checked
    // here so the path can never be assembled from anything but a plain integer.
    if (!Number.isSafeInteger(pid) || pid <= 0) return null;

    const result = await this.inspect('cat', [`/proc/${pid}/environ`], { asRoot: true });
    if (result.exitCode !== 0) return null;

    const wanted = new Set(names);
    const found = new Map<string, string>();
    for (const entry of result.stdout.split('\0')) {
      if (entry === '') continue;
      const split = entry.indexOf('=');
      if (split <= 0) continue;
      const name = entry.slice(0, split);
      // Only what was asked for is retained. Everything else is dropped here,
      // before it can reach a handler, a result, or a log line.
      if (wanted.has(name)) found.set(name, entry.slice(split + 1));
    }
    return found;
  }

  /**
   * Every `.tf` file in a working directory, scanned as one document.
   *
   * Terraform reads all of them, so a check that looked only at `main.tf`
   * would fail a student who split their configuration the way the style guide
   * suggests. Memoised per run for the same reason each path read is: a lab
   * asking several questions about one configuration must answer them from one
   * snapshot.
   *
   * Reading only. `scanHclFiles` is a structure scanner — it evaluates nothing,
   * calls nothing and reaches nothing outside the text it was handed.
   */
  terraformConfig(dir: string): Promise<HclDocument> {
    const cached = this.#configs.get(dir);
    if (cached) return cached;
    const scan = this.#scanConfig(dir);
    this.#configs.set(dir, scan);
    return scan;
  }

  /**
   * The `.tf` files a configuration check actually looked at.
   *
   * The working directory's own files, and no deeper: Terraform loads the root
   * module from exactly those, and a `.tf` file in a subdirectory is not part
   * of the configuration unless a `module` block calls it. Scanning deeper let
   * a decoy in `terraform/x/decoy.tf` satisfy every configuration check while
   * the `main.tf` Terraform actually applied stayed unchanged.
   */
  async terraformConfigPaths(dir: string): Promise<string[]> {
    if (!this.port.list) throw new SandboxCapabilityMissingError('read Terraform configuration files');
    return this.port
      .list(dir, { suffix: '.tf', maxDepth: 1, maxEntries: MAX_CONFIG_FILES })
      .catch(unreachableIfRuntime);
  }

  async #scanConfig(dir: string): Promise<HclDocument> {
    const names = await this.terraformConfigPaths(dir);
    const files: Array<{ path: string; text: string }> = [];
    for (const name of names) {
      const read = await this.path(this.join(dir, name), { maxBytes: MAX_CONFIG_BYTES });
      if (!read || read.type !== 'file' || read.content === undefined) continue;
      // Only the start of this file was read. Scanned as if it were all of
      // it, a block padded past the cap was never seen: a "must not contain"
      // check passed on a configuration that did contain it.
      if (read.truncated) throw new ConfigTooLargeError(this.join(dir, name));
      files.push({ path: name, text: read.content });
    }
    return scanHclFiles(files);
  }

  /**
   * The `.tftest.hcl` files a student wrote — TF-EXPANSION-004, for TF-024.
   *
   * Deliberately a separate scan from `terraformConfig()`, not a widened
   * suffix filter on it: `.tftest.hcl` files are never part of the root
   * module Terraform actually applies, and merging the two scans would let
   * a `run` block's `assert` text satisfy a check meant to read the real
   * configuration, or vice versa. Same depth and size limits as
   * `terraformConfigPaths()`, for the same reasons.
   */
  async terraformTestPaths(dir: string): Promise<string[]> {
    if (!this.port.list) throw new SandboxCapabilityMissingError('read Terraform test files');
    return this.port
      .list(dir, { suffix: '.tftest.hcl', maxDepth: 1, maxEntries: MAX_CONFIG_FILES })
      .catch(unreachableIfRuntime);
  }

  terraformTestConfig(dir: string): Promise<HclDocument> {
    const cached = this.#testConfigs.get(dir);
    if (cached) return cached;
    const scan = this.#scanTestConfig(dir);
    this.#testConfigs.set(dir, scan);
    return scan;
  }

  async #scanTestConfig(dir: string): Promise<HclDocument> {
    const names = await this.terraformTestPaths(dir);
    const files: Array<{ path: string; text: string }> = [];
    for (const name of names) {
      const read = await this.path(this.join(dir, name), { maxBytes: MAX_CONFIG_BYTES });
      if (!read || read.type !== 'file' || read.content === undefined) continue;
      if (read.truncated) throw new ConfigTooLargeError(this.join(dir, name));
      files.push({ path: name, text: read.content });
    }
    return scanHclFiles(files);
  }

  /**
   * Parse `terraform.tfstate` in a working directory.
   *
   * Returns `null` when there is no state at all — which is the honest answer
   * for "the student has not applied anything yet", and is reported as such
   * rather than as a parse failure.
   */
  async terraformState(dir: string): Promise<TerraformStateSnapshot | null> {
    const read = await this.path(this.join(dir, TERRAFORM_STATE_FILE));
    if (!read || read.type !== 'file' || read.content === undefined) return null;
    return parseTerraformState(read.content);
  }
}

/** Parse a Terraform state document defensively. Returns null on anything odd. */
/**
 * Terraform writes `sensitive_attributes` as an array of paths, each path an
 * array of steps shaped `{ type: "get_attr", value: "<name>" }` (or an
 * index step for a collection element, which this does not need to resolve
 * — only the top-level name matters for the conservative "treat as
 * sensitive" check it feeds). Anything not matching this shape is ignored
 * rather than thrown on, consistent with the rest of this parser.
 */
function parseSensitiveAttributePaths(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const names: string[] = [];
  for (const path of raw) {
    if (!Array.isArray(path) || path.length === 0) continue;
    const firstStep = path[0];
    if (typeof firstStep !== 'object' || firstStep === null) continue;
    const value = (firstStep as Record<string, unknown>).value;
    if (typeof value === 'string') names.push(value);
  }
  return names;
}

export function parseTerraformState(text: string): TerraformStateSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;

  const doc = parsed as Record<string, unknown>;
  const rawResources = Array.isArray(doc.resources) ? doc.resources : [];
  const resources: TerraformStateSnapshot['resources'] = [];

  for (const entry of rawResources) {
    if (typeof entry !== 'object' || entry === null) continue;
    const resource = entry as Record<string, unknown>;
    if (typeof resource.type !== 'string' || typeof resource.name !== 'string') continue;

    const rawInstances = Array.isArray(resource.instances) ? resource.instances : [];
    const instances: TerraformStateSnapshot['resources'][number]['instances'] = rawInstances.map(
      (rawInstance): TerraformStateSnapshot['resources'][number]['instances'][number] => {
        if (typeof rawInstance !== 'object' || rawInstance === null) return { attributes: {} };
        const instance = rawInstance as Record<string, unknown>;
        const attributes =
          typeof instance.attributes === 'object' && instance.attributes !== null
            ? (instance.attributes as Record<string, unknown>)
            : {};
        const indexKey =
          typeof instance.index_key === 'string' || typeof instance.index_key === 'number'
            ? instance.index_key
            : undefined;
        const sensitivePaths = parseSensitiveAttributePaths(instance.sensitive_attributes);
        return {
          attributes,
          ...(indexKey === undefined ? {} : { indexKey }),
          ...(sensitivePaths.length > 0 ? { sensitivePaths } : {}),
        };
      },
    );

    resources.push({
      mode: typeof resource.mode === 'string' ? resource.mode : 'managed',
      type: resource.type,
      name: resource.name,
      // Non-empty only: a resource with no `module` key is at the root, and
      // Terraform never writes an empty string here, so the two cases stay
      // distinguishable.
      ...(typeof resource.module === 'string' && resource.module.length > 0 ? { module: resource.module } : {}),
      ...(typeof resource.provider === 'string' ? { provider: resource.provider } : {}),
      instanceCount: instances.length,
      instances,
    });
  }

  const outputs: TerraformStateSnapshot['outputs'] = {};
  if (typeof doc.outputs === 'object' && doc.outputs !== null) {
    for (const [name, raw] of Object.entries(doc.outputs as Record<string, unknown>)) {
      if (typeof raw !== 'object' || raw === null) continue;
      const output = raw as Record<string, unknown>;
      outputs[name] = {
        value: output.value,
        ...(output.type !== undefined ? { type: output.type } : {}),
        ...(typeof output.sensitive === 'boolean' ? { sensitive: output.sensitive } : {}),
      };
    }
  }

  return {
    version: typeof doc.version === 'number' ? doc.version : 0,
    resources,
    outputs,
  };
}

/** Parse `ps -eo pid=,user=,args=` output. Unparseable lines are ignored. */
export function parseProcessTable(text: string): ProcessEntry[] {
  const entries: ProcessEntry[] = [];
  for (const line of text.split('\n')) {
    // Linear: the command line is the student's, and `(.+?)\s*$` was not.
    const match = matchLineValue(line, /^\s*(\d+)\s+(\S+)\s+/);
    if (!match) continue;
    const [, pid, user] = match.groups;
    entries.push({ pid: Number.parseInt(pid ?? '0', 10), user: user ?? '', command: match.value });
  }
  return entries;
}

/**
 * Parse `ss -H -lntu` output.
 *
 * Columns are `Netid State Recv-Q Send-Q Local:Port Peer:Port`. The local
 * address may be IPv4 (`0.0.0.0:9105`), IPv6 (`[::]:9105`) or a wildcard
 * (`*:9105`), so the port is taken from after the last colon and everything
 * before it is reported as the address.
 */
/** One row of the kernel neighbour table. */
export interface NeighbourEntry {
  /** The neighbour's protocol address. */
  dst: string;
  /** The interface the entry belongs to. */
  dev: string;
  /** The resolved hardware address, absent while unresolved. */
  lladdr?: string;
  /** NUD states, as the kernel reports them. Normally exactly one. */
  state: string[];
}

/**
 * Parse `ip -json neigh show`.
 *
 * Defensive on every field: a row that is not an object, or that carries no
 * destination, is dropped rather than trusted. An unparseable document yields
 * an empty table, which fails a positive check honestly instead of throwing.
 */
export function parseNeighbours(text: string): NeighbourEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const entries: NeighbourEntry[] = [];
  for (const row of parsed) {
    if (typeof row !== 'object' || row === null) continue;
    const record = row as Record<string, unknown>;
    const dst = typeof record.dst === 'string' ? record.dst : undefined;
    if (!dst) continue;
    const dev = typeof record.dev === 'string' ? record.dev : '';
    const lladdr = typeof record.lladdr === 'string' ? record.lladdr : undefined;
    const state = Array.isArray(record.state)
      ? record.state.filter((v): v is string => typeof v === 'string').map((v) => v.toUpperCase())
      : [];
    entries.push({ dst, dev, state, ...(lladdr ? { lladdr } : {}) });
  }
  return entries;
}

/**
 * One local address, in the one spelling everything downstream compares.
 *
 * Both sides of a bind-address check pass through here — the value a lab wrote
 * and the value the kernel reported — so the two cannot drift apart. What it
 * settles, from what `ss` actually prints on Linux:
 *
 *   `[::1]`  → `::1`     brackets are presentation, not identity
 *   `[::]`   → `::`      likewise
 *   `*`      → `::`      how `ss` prints the IPv6 any-address socket
 *   `0.0.0.0`→ `0.0.0.0` the IPv4 wildcard, a *different* binding from `::`
 *
 * The last line is the deliberate one. With `net.ipv6.bindv6only=0` — the Linux
 * default — a socket bound to `::` also serves IPv4, so the two wildcards are
 * often interchangeable in effect. They are not the same binding, and this
 * check grades what a socket is bound to rather than what it can be reached
 * over. A lab that accepts either says so by naming both, which is what the
 * list form of `address` is for.
 */
export function normaliseBindAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed === '*') return '::';
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  return unbracketed.toLowerCase();
}

export function parseListeningSockets(text: string): ListeningSocket[] {
  const sockets: ListeningSocket[] = [];
  for (const line of text.split('\n')) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 5) continue;

    const netid = columns[0];
    if (netid !== 'tcp' && netid !== 'udp') continue;

    const local = columns[4] ?? '';
    const separator = local.lastIndexOf(':');
    if (separator < 0) continue;

    const port = Number.parseInt(local.slice(separator + 1), 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;

    sockets.push({ protocol: netid, port, address: local.slice(0, separator) });
  }
  return sockets;
}
