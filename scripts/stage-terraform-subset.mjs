// Produce a separate catalog for LABS_DIR. Never modify a live catalog or
// student records. Validate both the complete source and the staged copy.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'labs');
if (process.argv.length !== 3) throw new Error('Expected a new catalog directory outside the repository');
const dest = resolve(process.argv[2]);
if ((dest + sep).startsWith(root)) throw new Error('Stage outside the repository');
const excluded = join(source, 'terraform/tf-014-dynamic-blocks');
const read = (file) => parse(readFileSync(file, 'utf8'));
const validate = (dir) => execFileSync('npm', ['run', 'validate:labs', '--', '--strict', '--labs-dir', dir],
  { cwd: root, stdio: 'inherit' });

validate(source);
if (read(join(excluded, 'lab.yaml')).id !== 'TF-014') throw new Error('Unexpected lab ID');
mkdirSync(dest);
cpSync(source, dest, { recursive: true, filter: (file) => file !== excluded });
const file = join(dest, 'learning-paths/devops-engineer.yaml');
const path = read(file);
let removed = 0;
for (const stage of path.stages) {
  stage.labs = stage.labs.filter((entry) => {
    if (entry.lab !== 'TF-014') return true;
    if (entry.optional !== true) throw new Error('TF-014 is no longer optional');
    removed++;
    return false;
  });
}
if (removed !== 1) throw new Error('Expected one optional TF-014 placement');
writeFileSync(file, stringify(path));
validate(dest);
