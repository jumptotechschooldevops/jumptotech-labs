'Build offline JSON from the pinned snapshot and ordered editorial rows.'
import json
from inspect_history import h, old, objs, C, D
import random, collections, sys


def save(name, value):
    (C / (name + '.json')).write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')



def rows(name):
    p = C / (name + '.txt')
    return p.read_text().splitlines() if p.exists() else []

links = json.loads((C / 'review/links.json').read_text())
base_url = 'https://developer.hashicorp.com/terraform/'
details = {}
for entry in (C / 'details.txt').read_text().splitlines():
    path, *ids = entry.split()
    for n in ids:
        details[n] = base_url + path



def ref(code):
    return next((i['url'] for i in objs[code]['references'] if links.get(i['url']) == '200'))

topics = {c: (words.split(','), body) for c, words, body in (line.split('|') for line in rows('concepts'))}
units = {}
for line in rows('lessons'):
    code, labs, intro, why, case, hcl, cmd, error, fix, talk, *checks = line.split('|')
    assert len(checks) == 5
    unit = dict(id='U' + code, objective=code, title=objs[code]['title'],
            explanation=intro + '\n\n' + topics[code][1], concepts=topics[code][0],
            production=why, example=case, configuration=hcl.replace('\\n', '\n') if hcl != '—' else None,
            command=cmd if cmd.startswith('TF_') else 'terraform ' + cmd, mistake=error,
            troubleshooting=fix, interview=talk, minutes=15 if code[0] in '18' else 25,
            labs=['TF-' + n.zfill(3) for n in labs.split()], references=[r['url'] for r in objs[code]['references'] if links.get(r['url']) == '200'],
            checks=[dict(id=f'K{code}-{i}', question=q + '?', answer=a) for i,
            (q, a) in enumerate([c.split('?') for c in checks], 1)])
    units[code] = unit

for c, paths in {'4h': ['language/manage-sensitive-data'], '6b': ['language/backend/s3'],
        '6d': ['language/block/removed'], '4e': ['language/expressions/dynamic-blocks',
        'language/meta-arguments/for_each'], '4g': ['language/tests', 'language/tests/mocking'],
        '4d': ['language/expressions/type-constraints'], '7c': ['cli/config/environment-variables']}.items():
    units[c]['references'].extend((base_url + p for p in paths))

save('study', list(units.values()))
notes = {l[:3]: l[4:].split('|') for l in rows('feedback')}
bank = []


def add(id, c, t, d, q, pairs, why, url):
    assert len(pairs) >= 2 and len(dict(pairs)) == len(pairs) and why.strip()
    if t != 'true_false':
        random.Random(id).shuffle(pairs)
    url = details.get(id, url)
    bank.append(dict(id=id, objective=c, domain=int(c[0]), type=t,
            difficulty=d, question=q.strip(), options=[a for a, b in pairs],
            correct=[i for i, (a, b) in enumerate(pairs) if not b], incorrect={str(i): b for i,
            (a, b) in enumerate(pairs) if b}, explanation=why.strip(), concepts=topics[c][0],
            labs=units[c]['labs'], reference=url))



def progress(phase):
    n = len(bank)
    m = len(interviews)
    assert len(set((x['id'] for x in bank + interviews))) == n + m
    if '--checkpoint' in sys.argv:
        save('bank', bank)
        save('interviews', interviews)
    p = D / 'PROGRESS.md'
    if not p.exists():
        p.write_text('# Build checkpoints\n')
    line = f'- {phase} — {n} practice, {m} interviews. Remaining {300 - n} practice and {150 - m} interviews.\n'
    if line not in p.read_text():
        with p.open('a') as f:
            f.write(line)

interviews = []

# Preserve historical answer positions when correcting option labels.
edits = json.loads((C / 'review/edits.json').read_text())
assert edits.keys() == {x['id'] for x in old}
for x in old:
    key = x['id']
    patch = edits[key]
    source = x.get('choices', ['True', 'False'])
    labels = patch.get('choices', source)
    assert len(labels) == len(source)
    why = patch.get('explanation', x['explanation'])
    feedback = notes.get(key[4:], [why.strip()])
    assert len(feedback) + len(x['correct_answer']) == len(source), key
    wrong = iter(feedback)
    pairs = [(label, None if answer in x['correct_answer'] else next(wrong)) for label,
            answer in zip(labels, source)]
    url = x['official_reference']
    c = x['objective']
    add(key, c, patch['type'], patch['difficulty'], patch.get('question',
            x['question']), pairs, why, url if links[url] == '200' else ref(c))
    if len(bank) % 25 == 0:
        progress('Recovery')


# The source rows put the correct response first. Shuffle pairs as one unit.
distractors = {int(l.split()[0]): tuple(l.split(' ', 1)[1].split('|')) for l in rows('distractors')}
for i, l in enumerate(rows('practice'), 1):
    key, q, a, b, why, no = l.split('|')
    c = key[:2]
    t = dict(s='scenario', c='configuration', t='troubleshooting', b='single', f='true_false')[key[2]]
    d = dict(B='Beginner', I='Intermediate', A='Advanced')[key[3]]
    pairs = [(a, None), (b, no)]
    if i in distractors:
        pairs.append(distractors[i])
    if t == 'true_false':
        pairs.sort(reverse=True)
    add(f'JQ{i:03}', c, t, d, q, pairs, why, ref(c))
    if len(bank) % 25 == 0:
        progress('Certification')

print(collections.Counter((x['difficulty'] for x in bank)), len(bank))
rubric = ['No relevant answer or an unsafe action', 'Names the topic but repeats the misconception']
for i, line in enumerate(rows('prompts'), 1):
    key, q, answer, detail, simple, example, follow, wrong = line.split('|')
    c = key[:2]
    labs = units[c]['labs'] if len(key) == 2 else ['TF-' + v.zfill(3) for v in key[2:].split()]
    interviews.append(dict(id=f'INT{i:03}', objective=c, difficulty='Beginner' if i <= 50 else 'Intermediate' if i <= 110 else 'Advanced',
            question=q + '?', answer=answer, technical=detail, simple=simple,
            example=example, followUp=follow + '?', misconception=wrong, concepts=topics[c][0],
            rubric=rubric + ['Describes part of the mechanism but misses the key action.',
            'Explains the mechanism and reaches this conclusion. ' + answer,
            'Also explains the operational effect in this example. ' + example,
            'Also gives a defensible answer and a verification step for this follow-up. ' + follow + '?'],
            labs=labs))
    if i % 25 == 0:
        progress('Interviews')

assert len(bank) == 300 and len(interviews) == 150
assert set(details) <= set((x['id'] for x in bank))
assert set(distractors) == {i for i, r in enumerate(rows('practice'), 1) if r[2] != 'f'}
assert set(notes) == {x['id'][4:] for x in old if x['type'] != 'true_false'}
save('bank', bank)
save('interviews', interviews)
mapping = {}
for c, u in units.items():
    mapping[c] = dict(unit=u['id'], labs=u['labs'], labScope='supplemental' if c in '1a 1b 1c 5d 7c'.split() else 'related',
            practice=[x['id'] for x in bank if x['objective'] == c], interviews=[x['id'] for x in interviews if x['objective'] == c],
            recovery=[x['id'] for x in h[-4:] if c in x['objectives']])

save('mapping', mapping)
# Review status belongs to editors. The validator detects missing or stale IDs.
save('rules', dict(beginner=['1a', '1b', '3a', '3b', '2d', '3d'],
        weaknessThreshold=80, weak=['study', 'practice', 'labs'],
        labNotes={'TF-018': 'Expressions practice only. Dynamic block lab TF-014 is unavailable.',
                  'TF-020': 'Redaction only. The sandbox lacks ephemeral inputs and write-only arguments.',
                  'TF-024': 'Structural grading. A submitted test report cannot prove trusted execution.',
                  'TF-028': 'Local lock exercise. Native S3 lock files require Terraform 1.10 or newer.'}, certification=['study', 'practice', 'exam',
        'review'], interview=['study', 'interviews', 'labs'], practical=['labs',
        'troubleshooting', 'checks'], unavailableLabs=['TF-014']))
import math

# Swap like-difficulty items to balance objective, domain, question type and option count.
rng = random.Random(404)
features = {x['id']: (x['objective'], x['domain'], x['type'], ('options', len(x['options']))) for x in bank}
total = collections.Counter((v for fs in features.values() for v in fs))
groups = [[] for _ in range(5)]
by_level = []
for level in ['Beginner', 'Intermediate', 'Advanced']:
    ids = [x['id'] for x in bank if x['difficulty'] == level]
    rng.shuffle(ids)
    start = len(groups[0])
    for j, g in enumerate(groups):
        g.extend(ids[j::5])
    by_level.append(range(start, len(groups[0])))

counts = [collections.Counter((v for k in g for v in features[k])) for g in groups]

# Anneal the sum of squared counts. A positive delta makes the split less even.
for step in range(120000):
    a, b = rng.sample(range(5), 2)
    pool = rng.choice(by_level)
    i, j = (rng.choice(pool), rng.choice(pool))
    x, y = (groups[a][i], groups[b][j])
    edits = [(u, v) for u, v in zip(features[x], features[y]) if u != v]
    diff = sum((2 * (counts[b][u] - counts[a][u] + counts[a][v] - counts[b][v] + 2) for u, v in edits))
    if diff > 0 and rng.random() >= math.exp(-diff / max(0.01, 3 * (1 - step / 80000))):
        continue
    groups[a][i], groups[b][j] = (y, x)
    for u, v in edits:
        counts[a][u] -= 1
        counts[b][v] -= 1
        counts[a][v] += 1
        counts[b][u] += 1

assert all((max((c[k] for c in counts)) - min((c[k] for c in counts)) <= 1 for k in total)), 'Unbalanced partition'

# Only the explicit display fields may enter the student payload.
index = {x['id']: x for x in bank}
(C / 'student').mkdir(exist_ok=True)
for i, g in enumerate(groups, 1):
    rng.shuffle(g)
    save('student/exam' + str(i), dict(id='E' + str(i), minutes=60,
            passingPercent=80, instructions='Allow 60 minutes. Choose one answer unless marked multiple, then select all correct options. Submit once. Exact matches earn one point. Blank or partial answers earn zero. JumpToTech uses 48/60 for practice only. This is not an official HashiCorp cut score.',
            items=[{k: index[id][k] for k in ('id', 'question', 'type', 'options')} for id in g]))
