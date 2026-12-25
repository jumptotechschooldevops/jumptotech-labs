import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Form, Model, Prompt, Question, Review, Unit } from './types.js';

type BankItem = Question & Review & { objective: string; difficulty: string };
type Lesson = Omit<Unit, 'checks'> & { checks: { id: string; question: string; answer: string }[] };
type Interview = Omit<Prompt, 'production' | 'troubleshooting'> & Model;
type Status = {
  version: string;
  independentApproval: string[];
  pendingReview: string[];
  quarantined: string[];
  failedReferences: string[];
};
export interface Edition {
  status: Status;
  units: Lesson[];
  bank: BankItem[];
  prompts: Interview[];
  forms: (Form & { items: Question[] })[];
  rules: {
    beginner: string[];
    weaknessThreshold: number;
    labNotes: Record<string, string>;
    unavailableLabs: string[];
  };
  domains: string[];
}

// An independently reviewed release must be pinned in server code. Neither the
// editorial queue nor environment variables can install an approved revision.
const approvedEditions: Readonly<Record<string, string>> = Object.freeze({});

function read<T>(name: string): T {
  const path = new URL('../../../../content/terraform-certification/' + name + '.json', import.meta.url);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readEdition(): Edition {
  return {
    status: read('review/status'),
    units: read('study'),
    bank: read('bank'),
    prompts: read('interviews'),
    forms: [1, 2, 3, 4, 5].map((i) => read('student/exam' + i)),
    rules: read('rules'),
    // Keep the quarantined historical question archive outside the runtime.
    domains: [
      'Infrastructure as Code (IaC) with Terraform',
      'Terraform fundamentals',
      'Core Terraform workflow',
      'Terraform configuration',
      'Terraform modules',
      'Terraform state management',
      'Maintain infrastructure with Terraform',
      'HCP Terraform',
    ],
  };
}

export function editionDigest(edition: Edition) {
  return createHash('sha256').update(JSON.stringify(edition)).digest('hex');
}

export function verifyEdition(e: Edition, pins: Readonly<Record<string, string>>): boolean {
  const s = e.status;
  if (
    !/^004-release-[1-9]\d*$/.test(s.version) ||
    !Object.hasOwn(pins, s.version) ||
    pins[s.version] !== editionDigest(e)
  )
    return false;
  const lists = [s.pendingReview, s.failedReferences, s.quarantined, s.independentApproval];
  if (!lists.every((list) => Array.isArray(list) && list.every((x) => typeof x === 'string'))) return false;
  if (
    s.pendingReview.length ||
    s.failedReferences.length ||
    s.quarantined.some((x) => x !== 'review/history.json')
  )
    return false;
  if (
    e.units.length !== 37 ||
    e.bank.length !== 300 ||
    e.prompts.length !== 150 ||
    e.forms.length !== 5 ||
    e.domains.length !== 8 ||
    e.units.some((u) => u.checks.length !== 5)
  )
    return false;
  const ids = [...e.units, ...e.bank, ...e.prompts, ...e.forms].map((x) => x.id);
  const approved = new Set(s.independentApproval);
  if (
    ids.some((id) => typeof id !== 'string' || !id || !approved.has(id)) ||
    new Set(ids).size !== ids.length ||
    approved.size !== ids.length ||
    approved.size !== s.independentApproval.length
  )
    return false;
  const objectives = new Set(e.units.map((u) => u.objective));
  if (objectives.size !== 37 || [...e.bank, ...e.prompts].some((q) => !objectives.has(q.objective)))
    return false;
  const checks = e.units.flatMap((unit) => unit.checks.map((c) => c.id));
  if (checks.some((id) => !id) || new Set([...ids, ...checks]).size !== ids.length + 185) return false;
  for (const q of e.bank) {
    if (
      q.options.length < 2 ||
      q.correct.length < 1 ||
      (q.type !== 'multiple' && q.correct.length !== 1) ||
      q.correct.some(
        (v, i) => !Number.isInteger(v) || v < 0 || v >= q.options.length || (i > 0 && q.correct[i - 1]! >= v),
      ) ||
      q.options.some((_, i) => q.correct.includes(i) === Object.hasOwn(q.incorrect, String(i))) ||
      Object.keys(q.incorrect).length + q.correct.length !== q.options.length
    )
      return false;
  }
  const bank = new Map(e.bank.map((q) => [q.id, q]));
  const used = new Set<string>();
  for (const form of e.forms) {
    if (form.minutes !== 60 || form.passingPercent !== 80 || form.items.length !== 60) return false;
    const covered = new Set<string>();
    for (const item of form.items) {
      const q = bank.get(item.id);
      if (
        Object.keys(item).sort().join(',') !== 'id,options,question,type' ||
        !q ||
        used.has(item.id) ||
        q.question !== item.question ||
        q.type !== item.type ||
        JSON.stringify(q.options) !== JSON.stringify(item.options)
      )
        return false;
      covered.add(q.objective);
      used.add(item.id);
    }
    if (covered.size !== objectives.size) return false;
  }
  return used.size === bank.size;
}

// Check the exact in-memory object that will serve requests. No second disk read.
export function approvedEdition(): Edition | undefined {
  if (!Object.keys(approvedEditions).length) return undefined;
  const edition = readEdition();
  if (!verifyEdition(edition, approvedEditions)) throw new Error('Invalid certification release');
  return edition;
}
