import { approvedEdition, readEdition, type Edition } from './release.js';
import { randomInt, randomUUID } from 'node:crypto';
import type { Attempt, Catalog, Count, Progress, Question, Review, Snapshot } from './types.js';

export class Problem extends Error {
  constructor(
    readonly status = 400,
    message = 'Check your selection and try again.',
  ) {
    super(message);
  }
}
function ensure(value: unknown, status?: number, message?: string): asserts value {
  if (!value) throw new Problem(status, message);
}
type BankItem = Edition['bank'][number];
type Input = Record<string, unknown>;
export function empty(): Progress {
  return {
    revision: 0,
    completed: [],
    bookmarks: [],
    checks: [],
    interviews: {},
    attempts: [],
    wrong: [],
    practice: {},
    activity: [],
  };
}
function toggle(list: string[], key: string, on: boolean) {
  const next = list.filter((x) => x !== key);
  return on ? [...next, key] : next;
}
function count(data: Record<string, Count>, key: string, hit: boolean) {
  const entry = (data[key] ??= { right: 0, total: 0 });
  entry.total++;
  if (hit) entry.right++;
}
function answerText(text: unknown) {
  ensure(typeof text === 'string' && text.length <= 2400 && !text.includes('\0'));
  return text;
}
function choice(item: Question, values: unknown) {
  ensure(
    Array.isArray(values) && values.every((v) => Number.isInteger(v) && v >= 0 && v < item.options.length),
  );
  ensure(new Set(values).size === values.length && (item.type === 'multiple' || values.length <= 1));
  return [...values].sort((a, b) => a - b) as number[];
}
function hit(item: BankItem, values: number[] = []) {
  return values.length === item.correct.length && values.every((v, i) => v === item.correct[i]);
}
function questions({ id, type, question, options }: Question): Question {
  return { id, type, question, options };
}
function review({ correct, incorrect, explanation, reference }: BankItem): Review {
  return { correct, incorrect, explanation, reference };
}

const fields: Record<string, string[]> = {
  open: [],
  complete: [],
  check: ['text'],
  bookmark: ['on'],
  interview: ['text', 'again', 'score'],
  reveal: ['text', 'again'],
  start: ['mode', 'domain', 'objective', 'difficulty', 'size'],
  save: ['index', 'values', 'flag'],
  finish: [],
  review: ['index'],
};

export class Course {
  private constructor(
    private readonly edition: Edition,
    readonly mode: 'preview' | 'approved',
  ) {}
  static preview() {
    return new Course(readEdition(), 'preview');
  }
  static approved() {
    const edition = approvedEdition();
    return edition && new Course(edition, 'approved');
  }
  get version() {
    return this.edition.status.version;
  }
  private get units() {
    return this.edition.units;
  }
  private get bank() {
    return this.edition.bank;
  }
  private get prompts() {
    return this.edition.prompts;
  }
  private get rules() {
    return this.edition.rules;
  }
  private get domains() {
    return this.edition.domains;
  }
  private get forms() {
    return this.edition.forms;
  }
  private get byId() {
    return (this.index ??= new Map(this.bank.map((x) => [x.id, x])));
  }
  private index?: Map<string, BankItem>;

  catalog(available: string[]): Catalog {
    return {
      domains: this.domains,
      threshold: this.rules.weaknessThreshold,
      beginner: this.rules.beginner,
      labNotes: this.rules.labNotes,
      available: available.filter((id) => !this.rules.unavailableLabs.includes(id)),
      units: this.units.map(
        ({
          id,
          objective,
          title,
          explanation,
          concepts,
          production,
          example,
          configuration,
          command,
          mistake,
          troubleshooting,
          interview,
          minutes,
          labs,
          references,
          checks,
        }) => ({
          id,
          objective,
          title,
          explanation,
          concepts,
          production,
          example,
          configuration,
          command,
          mistake,
          troubleshooting,
          interview,
          minutes,
          labs,
          references,
          checks: checks.map(({ id, question }) => ({ id, question })),
        }),
      ),
      prompts: this.prompts.map(({ id, objective, difficulty, question, labs }) => ({
        id,
        objective,
        difficulty,
        question,
        labs,
        production:
          /production|design|deploy|rollout|fleet|architecture|incident|multi-account|regulat|pipeline|recovery|cut over/i.test(
            question,
          ),
        troubleshooting:
          /troubleshoot|debug|why|fail|investigat|drift|diagnos|stale|timeout|unexpect|interrupt|conflict|lost|recover|outage|crash/i.test(
            question,
          ),
      })),
      pool: this.bank.map(({ id, objective, difficulty }) => ({ id, objective, difficulty })),
      forms: this.forms.map(({ id, minutes, passingPercent, instructions }) => ({
        id,
        minutes,
        passingPercent,
        instructions,
      })),
    };
  }

  private finish(state: Progress, a: Attempt, now: number) {
    const domains: Record<string, Count> = {},
      objectives: Record<string, Count> = {};
    let points = 0;
    for (const key of a.ids) {
      const item = this.byId.get(key)!;
      const ok = hit(item, a.answers[key]);
      if (ok) points++;
      count(domains, item.objective[0]!, ok);
      count(objectives, item.objective, ok);
    }
    const form = this.forms.find((f) => f.id === a.form);
    a.ended = Math.min(now, a.deadline ?? now);
    a.result = {
      points,
      passed: !!form && points * 100 >= form.passingPercent * a.ids.length,
      domains,
      objectives,
    };
    this.log(
      state,
      a.ended,
      form
        ? 'Exam ' + form.id + ' · ' + points + '/' + a.ids.length
        : 'Practice complete · ' + points + '/' + a.ids.length,
    );
  }

  private log(s: Progress, at: number, label: string) {
    s.activity = [{ at, label }, ...s.activity].slice(0, 12);
  }

  expire(s: Progress, now: number) {
    const a = s.attempts[0];
    if (a?.deadline && !a.ended && now >= a.deadline) {
      this.finish(s, a, now);
      s.revision++;
      return true;
    }
    return false;
  }

  private sample(s: Progress, b: Input) {
    const { mode, domain, objective, difficulty, size } = b;
    ensure(typeof mode === 'string' && ['all', 'wrong', 'bookmarks', 'random'].includes(mode));
    ensure(typeof domain === 'string' && (!domain || /^[1-8]$/.test(domain)));
    ensure(
      typeof objective === 'string' && (!objective || this.units.some((u) => u.objective === objective)),
    );
    ensure(
      typeof difficulty === 'string' && ['', 'Beginner', 'Intermediate', 'Advanced'].includes(difficulty),
    );
    ensure(typeof size === 'number' && [5, 10, 20, 30, 50].includes(size));
    const pool = this.bank
      .filter(
        (x) =>
          (!domain || x.objective[0] === domain) &&
          (!objective || x.objective === objective) &&
          (!difficulty || x.difficulty === difficulty) &&
          (mode !== 'wrong' || s.wrong.includes(x.id)) &&
          (mode !== 'bookmarks' || s.bookmarks.includes(x.id)),
      )
      .map((x) => x.id);
    ensure(pool.length, 400, 'No matching questions. Try a wider filter.');
    if (mode === 'random')
      for (let i = pool.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [pool[i], pool[j]] = [pool[j]!, pool[i]!];
      }
    return pool.slice(0, size);
  }

  run(s: Progress, now: number, b?: Input): Snapshot {
    let a = s.attempts[0];
    const out: Snapshot = { state: s, now, items: [] };
    if (b) {
      ensure(typeof b === 'object' && !Array.isArray(b) && typeof b.action === 'string');
      ensure(b.revision === s.revision, 409, 'Progress changed. Reload to continue from the latest save.');
      const { action, key } = b;
      ensure(typeof key === 'string' && Object.hasOwn(fields, action));
      const extra = action === 'start' && key !== 'practice' ? [] : fields[action]!;
      ensure(Object.keys(b).every((field) => ['action', 'key', 'revision', ...extra].includes(field)));
      const exam = a?.deadline && !a.ended;
      if (exam) ensure(['save', 'finish'].includes(action), 409, 'Finish the active exam first.');
      switch (action) {
        case 'open':
        case 'complete': {
          const u = this.units.find((x) => x.id === key);
          ensure(u);
          s.last = key;
          if (action === 'complete') s.completed = toggle(s.completed, key, true);
          this.log(s, now, (action === 'open' ? 'Studying · ' : 'Completed · ') + u.title);
          break;
        }
        case 'check': {
          const u = this.units.find((x) => x.checks.some((c) => c.id === key));
          ensure(u);
          const text = answerText(b.text);
          ensure(text.trim());
          const c = u.checks.find((x) => x.id === key)!;
          s.checks.push({ key, text, at: now });
          out.check = { answer: c.answer, explanation: u.explanation };
          this.log(s, now, 'Knowledge check · ' + u.objective);
          break;
        }
        case 'bookmark':
          ensure(typeof b.on === 'boolean' && (this.byId.has(key) || this.prompts.some((x) => x.id === key)));
          s.bookmarks = toggle(s.bookmarks, key, b.on);
          break;
        case 'interview':
        case 'reveal': {
          const p = this.prompts.find((x) => x.id === key);
          ensure(p);
          const record = (s.interviews[key] ??= { text: '', again: false });
          record.text = answerText(b.text);
          ensure(typeof b.again === 'boolean');
          record.again = b.again;
          if (b.score !== undefined) {
            ensure(
              record.revealed &&
                typeof b.score === 'number' &&
                Number.isInteger(b.score) &&
                b.score >= 0 &&
                b.score <= 5,
            );
            record.score = b.score;
          }
          if (action === 'reveal') {
            const { answer, simple, technical, example, followUp, misconception, rubric, concepts } = p;
            out.model = { answer, simple, technical, example, followUp, misconception, rubric, concepts };
            record.revealed = true;
          }
          this.log(s, now, 'Interview · ' + p.question);
          break;
        }
        case 'start': {
          ensure(!a || a.ended, 409, 'Resume or finish the current session first.');
          const form = this.forms.find((f) => f.id === key);
          ensure(form || key === 'practice');
          a = {
            id: randomUUID(),
            form: key,
            started: now,
            answers: {},
            flags: [],
            index: 0,
            ids: form ? form.items.map((x) => x.id) : this.sample(s, b),
            ...(form ? { deadline: now + form.minutes * 60000 } : {}),
          };
          s.attempts.unshift(a);
          this.log(s, now, form ? 'Started exam ' + key : 'Started practice');
          break;
        }
        case 'save':
        case 'finish':
        case 'review': {
          a = s.attempts.find((x) => x.id === key);
          ensure(a, 404, 'Attempt not found.');
          if (action === 'finish') {
            ensure(!a.ended, 409, 'Already submitted.');
            if (!a.deadline)
              ensure(
                a.ids.every((k) => a!.answers[k]),
                400,
                'Answer all practice questions first.',
              );
            this.finish(s, a, now);
            break;
          }
          const index = b.index;
          ensure(typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < a.ids.length);
          const id = a.ids[index]!,
            item = this.byId.get(id)!;
          if (action === 'review') {
            ensure(a.ended || (!a.deadline && a.answers[id]), 403, 'Review is not available.');
            out.feedback = review(item);
            break;
          }
          ensure(!a.ended, 409, 'This session has ended.');
          if (b.values !== undefined) {
            const values = choice(item, b.values);
            if (!a.deadline) {
              ensure(values.length && !a.answers[id], 409, 'Select an answer once per question.');
              const ok = hit(item, values);
              s.wrong = toggle(s.wrong, id, !ok);
              count(s.practice, item.objective, ok);
              out.feedback = review(item);
              this.log(s, now, 'Practice · ' + item.objective + ' · ' + (ok ? 'Correct' : 'Incorrect'));
            }
            a.answers[id] = values;
          }
          if (b.flag !== undefined) {
            ensure(!!a.deadline && typeof b.flag === 'boolean');
            a.flags = toggle(a.flags, id, b.flag);
          }
          a.index = index;
          break;
        }
        default:
          throw new Problem();
      }
      if (action !== 'review') s.revision++;
    }
    if (a && (!a.ended || b?.action === 'review'))
      out.items = a.ids.map((id) => questions(this.byId.get(id)!));
    return out;
  }
}
