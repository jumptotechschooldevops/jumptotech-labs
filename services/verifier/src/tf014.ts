import type { HclBlock } from '@jumptotech/lab-orchestrator';
import { ConfigTooLargeError, type SandboxReader } from './sandbox-reader.js';

function only<T>(items: T[] | undefined) {
  return Array.isArray(items) && items.length === 1 ? items[0] : undefined;
}
function child(blocks: HclBlock[] | undefined, type: string, ...labels: string[]) {
  return only(blocks?.filter(b => b.type === type && b.labels.length === labels.length &&
    labels.every((label, i) => b.labels[i] === label)));
}
function arg(block: HclBlock | undefined, name: string) {
  return only(block?.arguments.filter(a => a.name === name))?.value.replace(/\s*\.\s*/g, '.');
}

function planMatches(text: string): boolean {
  try {
    type Container = {name:string; image:string; env: {name:string; value:string}[];
      volume_mount: {name:string; mount_path:string}[]};
    type Pod = {address:string; values:{metadata:{name:string}[]; spec:{container: Container[]}[]}};
    type Change = {address:string; change:{actions:string[]}};
    const plan: {format_version:string; planned_values:{root_module:{resources:Pod[]}};
      resource_changes: Change[]} = JSON.parse(text);
    const address = 'kubernetes_pod_v1.app';
    const pod = only(plan.planned_values.root_module.resources.filter((r: {address:string}) => r.address === address));
    const change = only(plan.resource_changes.filter((r: {address:string}) => r.address === address));
    if (!pod || !change) return false;
    const container = only(only(pod.values.spec)?.container);
    if (!container) return false;
    const env = container.env;
    const mounts = container.volume_mount;
    return plan.format_version?.startsWith('1.') && only(change.change.actions) === 'create'
      && only(pod.values.metadata)?.name === 'app-pod' && container.name === 'app' && container.image === 'nginx'
      && Array.isArray(env) && env.length === 3
      && Object.entries({ SERVICE_NAME:'ledger-api', REGION:'local', LOG_LEVEL:'info' })
        .every(([key,value]) => env.some(e => e.name === key && e.value === value))
      && Array.isArray(mounts) && mounts.length === 2
      && Object.entries({'app-config':'/etc/app/config','tls-certs':'/etc/app/tls'})
        .every(([key,value]) => mounts.some(m => m.name === key && m.mount_path === value));
  } catch {
    return false;
  }
}

// Never execute a student's HCL. Require both source structure and expanded plan.
export async function matchesPod(reader: SandboxReader): Promise<boolean> {
  const plan = await reader.path('terraform/plan.json');
  if (!plan || plan.type !== 'file' || plan.truncated || !plan.content || !planMatches(plan.content)) return false;
  try {
    const doc = await reader.terraformConfig('terraform');
    const pod = child(doc.blocks, 'resource', 'kubernetes_pod_v1', 'app');
    const container = child(child(pod?.blocks,'spec')?.blocks,'container');
    const env = child(container?.blocks,'dynamic','env');
    const mount = child(container?.blocks,'dynamic','volume_mount');
    const e = child(env?.blocks,'content');
    const m = child(mount?.blocks,'content');
    return !!container && !container.blocks.some(b => ['env','volume_mount'].includes(b.type))
      && arg(env,'for_each') === 'var.service_env' && !env?.arguments.some(a => a.name === 'iterator')
      && arg(e,'name') === 'env.key' && arg(e,'value') === 'env.value'
      && arg(mount,'for_each') === 'var.config_volumes' && arg(mount,'iterator') === 'vol'
      && arg(m,'name') === 'vol.value.name' && arg(m,'mount_path') === 'vol.value.mount_path';
  } catch (err) {
    if (err instanceof ConfigTooLargeError) return false;
    throw err;
  }
}
