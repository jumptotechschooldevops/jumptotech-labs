#!/usr/bin/env python3
"""Controlled, resumable release for an existing Compose project."""
import argparse
from datetime import datetime, timezone
import fcntl
import hashlib
import pwd
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ORIGIN = 'https://labs.jump2techdevops.com'
FILES = ('docker-compose.yml', 'docker-compose.runtime.yml',
         'docker-compose.observability.yml', 'docker-compose.production.yml',
         'docker-compose.production-observability.yml')
SERVICES = ('api', 'terminal', 'sandboxd', 'web')
GATES = {'tf037-native-amd64', 'tf037-sbom-scan-signature-licenses',
         'unified-ci-and-track-regression', 'instructor-materials',
         'access-delta-reviewed', 'capacity-and-ports', 'rollback-rehearsal'}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def run(*args, cwd=None, env=None, capture=False):
    if args[0] in ("docker", "curl") and env is None:
        env = clean_env()
    result = subprocess.run(args, cwd=cwd, env=env, check=False, text=True,
                            stdout=subprocess.PIPE if capture else None)
    if result.returncode:
        # Never print a command's arguments or captured configuration.
        raise RuntimeError(f'{Path(args[0]).name} exited {result.returncode}')
    return result.stdout.strip() if capture else None


def migrations(checkout):
    directory = Path(checkout) / 'services/progress/migrations'
    files = sorted(directory.glob('*.sql'))
    require(bool(files), 'empty migration inventory')
    ledger = {}
    for number, file in enumerate(files, 1):
        require(re.fullmatch(rf'{number:03}_[a-z0-9_]+\.sql', file.name),
                f'unexpected migration name/order: {file.name}')
        ledger[file.stem] = digest(file)
    return ledger


def assert_prefix(old, new):
    require(list(old.items()) == list(new.items())[:len(old)],
            'migration history is not a byte-identical prefix')


def checked_file(spec):
    path = Path(spec['path'])
    require(path.is_absolute() and path.is_file(), 'approved file missing')
    require(digest(path) == spec['sha256'], f'approved file changed: {path.name}')
    return str(path)


def checkout(spec):
    path = Path(spec['checkout'])
    require(path.is_absolute(), 'checkout must be absolute')
    require(re.fullmatch(r'[a-f0-9]{40}', spec['sha']), 'full Git SHA required')
    require(run('git', 'rev-parse', 'HEAD', cwd=path, capture=True) == spec['sha'],
            'unexpected checkout SHA')
    require(not run('git', 'status', '--porcelain', '--untracked-files=normal',
                    cwd=path, capture=True), 'checkout is dirty')
    for field in ('environment', 'images'):
        checked_file(spec[field])
    require(Path(spec['environment']['path']).resolve() == (path / '.env').resolve(),
            'effective environment must be the checkout .env')
    return path


def catalog(checkout):
    ids = set()
    for file in (Path(checkout) / 'labs').rglob('lab.yaml'):
        match = re.search(r'^id:\s+([^\s#]+)', file.read_text(), re.MULTILINE)
        require(match and match[1] not in ids, f'missing or duplicated lab ID: {file.name}')
        ids.add(match[1])
    return ids


def verify_access(matrix, old_catalog, new_catalog):
    before, after = matrix['before'], matrix['after']
    cohort = set(matrix['cohort'])
    require(len(cohort) == len(matrix['cohort']), 'duplicate cohort account')
    require(before and set(before) == set(after), 'existing student inventory changed')
    require(cohort and len(cohort) <= 5 and cohort <= set(before), 'invalid existing-student cohort')
    new_ids = new_catalog - old_catalog
    for user, original in before.items():
        previous_access, current_access = set(original), set(after[user])
        require(previous_access <= old_catalog and current_access <= new_catalog,
                'access inventory contains an unknown lab')
        require(current_access & old_catalog == previous_access, 'old student access changed')
        if user in cohort:
            require(new_ids <= current_access, 'cohort cannot open the full new release')
        else:
            require(not current_access & new_ids, 'new access leaked outside the cohort')


def access_stamp(matrix):
    normalized = {side: {user: sorted(set(labs)) for user, labs in matrix[side].items()}
                  for side in ('before', 'after')}
    normalized['cohort'] = sorted(matrix['cohort'])
    return hashlib.sha256(json.dumps(normalized, sort_keys=True).encode()).hexdigest()


def clean_env():
    return {key: os.environ[key] for key in ('PATH', 'HOME', 'LANG') if key in os.environ}


class Release:
    def __init__(self, manifest):
        self.authorized_action = None
        self.path = str(Path(manifest).resolve())
        raw = Path(self.path).read_bytes()
        self.approval = hashlib.sha256(raw).hexdigest()
        self.data = json.loads(raw)
        d = self.data
        require(d['schema'] == 1 and d['origin'] == ORIGIN, 'unexpected release target')
        require(re.fullmatch(r'[a-z0-9][a-z0-9_-]+', d['project']), 'invalid Compose project')
        require(re.fullmatch(r'[a-f0-9]{40}', d['tf037_sha']), 'missing TF-037 source SHA')
        require(d['candidate']['sha'] != d['previous']['sha'], 'candidate equals baseline')
        require(d['candidate']['sha'] != '0e77bd14cbb0df140b6dffd90bdc5b1183bd5122',
                'RELEASE-010 rehearsal is not a production candidate')
        require(re.fullmatch(r'jtt_r011_[a-z0-9_]{1,40}', d['restore_db']), 'invalid restore database name')
        require(re.fullmatch(r'[a-f0-9]{64}', d['restore_container']), 'full restore container ID required')
        require(d['restore_container'] != d['production_db'], 'restore must use an isolated server')
        require(re.fullmatch(r'[a-f0-9]{64}', d['production_db']), 'full production container ID required')
        require(set(d['gates']) == GATES, 'missing or unexpected approval receipts')
        for name, spec in d['gates'].items():
            evidence = json.loads(Path(checked_file(spec)).read_text())
            require(evidence.get('gate') == name and evidence.get('result') == 'PASS'
                    and evidence.get('release_sha') == d['candidate']['sha']
                    and evidence.get('tf037_sha') == d['tf037_sha'],
                    f'receipt does not cover exact release: {name}')
        checked_file(d['operator'])
        checked_file(d['backup_copy_hook'])
        require(len(d['terraform_image_ids']) == 2 and len(set(d['terraform_image_ids'])) == 2
                and all(re.fullmatch(r'sha256:[a-f0-9]{64}', image) for image in d['terraform_image_ids']),
                'TF-037 must contain two distinct full image IDs')
        self.old = checkout(d['previous'])
        self.new = checkout(d['candidate'])
        self.old_ledger = migrations(self.old)
        self.new_ledger = migrations(self.new)
        assert_prefix(self.old_ledger, self.new_ledger)
        self.old_catalog = catalog(self.old)
        self.new_catalog = catalog(self.new)
        require(self.old_catalog <= self.new_catalog, 'candidate dropped existing lab IDs')
        for prefix, count in (('TF', 50), ('CYB', 60)):
            require({lab for lab in self.new_catalog if lab.startswith(prefix + '-')}
                    == {f'{prefix}-{index:03}' for index in range(1, count + 1)},
                    f'unexpected {prefix} scope')
        if 'rollback_restore' in d:
            checked_file(d['rollback_restore']['environment'])
            checked_file(d['rollback_restore']['images'])

    def compose(self, role, *args, capture=False, basic=False):
        spec = self.data[role]
        working = self.new if role == 'candidate' else self.old
        files = FILES if basic else (*FILES, checked_file(spec['images']))
        options = [part for name in files for part in ('-f', name)]
        # Prevent shell environment values from overriding the approved .env.
        return run('docker', 'compose', '--project-name', self.data['project'],
                   '--env-file', checked_file(spec['environment']), *options,
                   '--profile', 'observability', *args, cwd=working, env=clean_env(), capture=capture)

    def installed_services(self):
        ids = self.compose('previous', 'ps', '-q', 'postgres', capture=True)
        require(ids == self.data['production_db'], 'unexpected production PostgreSQL container')
        image_ids = {}
        for service in SERVICES:
            container = self.compose('previous', 'ps', '-q', service, capture=True)
            require(re.fullmatch(r'[a-f0-9]{64}', container), f'expected one running {service}')
            image_ids[service] = run('docker', 'inspect', '--format', '{{.Image}}',
                                     container, capture=True)
        return image_ids

    def postgres_read(self, container, query, database=None):
        return run('docker', 'exec', '-u', 'postgres', '-e',
                   'PGOPTIONS=-c default_transaction_read_only=on -c TimeZone=UTC', container, 'sh', '-c',
                   'exec psql -XqAt -F "|" -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" '
                   '-d "${1:-$POSTGRES_DB}" -c "$2"', 'sh', database or '', query, capture=True)

    def ledger(self, container, database=None):
        rows = self.postgres_read(container,
                                  'SELECT version, checksum FROM schema_migrations ORDER BY version',
                                  database)
        records = dict(row.split('|') for row in rows.splitlines() if '|' in row)
        require(bool(records), 'empty or unreadable database ledger')
        return records

    def verify_quiesced(self, allow_api_down=False):
        self.operator('verify-quiesced')
        if allow_api_down and not self.compose('previous', 'ps', '-q', 'api', capture=True):
            # Recovery only: the adapter must also verify the ingress fence and other writers.
            count = self.postgres_read(self.data['production_db'],
                                       "SELECT count(*) FROM lab_sessions WHERE status NOT IN "
                                       "('EXPIRED','ENDED','FAILED')")
            require(count == '0', 'database still has occupying or unknown session states')
            return
        require_drain(read_operator_status(lambda *args: self.compose('previous', *args, capture=True)))

    def operator(self, phase, *extra, capture=False):
        # Site-specific boundary. The reviewed adapter receives the manifest, never credentials.
        env = clean_env()
        if self.authorized_action:
            env['JTT_RELEASE_ACTION'] = self.authorized_action
            env['JTT_RELEASE_MANIFEST_SHA256'] = self.approval
        return run(checked_file(self.data['operator']), phase, self.path, *extra,
                   cwd=self.new, env=env, capture=capture)

    def read_only_config(self, role):
        resolved = json.loads(self.compose(role, 'config', '--format', 'json', capture=True))
        services = resolved['services']
        api = services['api']['environment']
        expected_sha = self.data['candidate' if role == 'candidate' else 'previous']['sha']
        for service in ('api', 'terminal', 'sandboxd'):
            require(services[service]['environment'].get('JTT_COMMIT') == expected_sha,
                    f'{role}: {service} reports an unapproved release SHA')
        for name, expected in {'NODE_ENV': 'production', 'AUTH_MODE': 'oidc',
                               'PUBLIC_ORIGIN': ORIGIN, 'ACCESS_POLICY': 'entitlement'}.items():
            require(api.get(name) == expected, f'{role}: {name} is not {expected}')
        require(api.get('ADMISSION_MODE', 'allowlist') in ('', 'allowlist', None),
                f'{role}: open admission')
        for name in ('DEV_STUDENT_HEADER_ENABLED', 'DATABASE_ALLOW_NEWER_SCHEMA'):
            require(api.get(name) in ('', 'false', None), f'{role}: {name} enabled')
        if role == 'candidate':
            require(api.get('LAB_LAUNCHES_PAUSED') == 'true', 'candidate must start paused')
            require(not api.get('CERT_LOCAL') and not api.get('CERT_RELEASE'), 'exam feature enabled')
            for key, expected in zip(('TERRAFORM_SANDBOX_IMAGE', 'TERRAFORM_TF014_SANDBOX_IMAGE'),
                                     self.data['terraform_image_ids'], strict=True):
                image = api.get(key, '')
                require(re.fullmatch(r'.+@sha256:[a-f0-9]{64}', image), f'unpinned {key}')
                actual = run('docker', 'image', 'inspect', '--format', '{{.Id}}', image, capture=True)
                require(actual == expected, f'{key} does not match TF-037 attestation')
        images = {}
        for service in SERVICES:
            image = services[service].get('image', '')
            require(re.fullmatch(r'.+@sha256:[a-f0-9]{64}', image), f'{role}: unpinned {service}')
            image_info = json.loads(run('docker', 'image', 'inspect', image, capture=True))[0]
            require((image_info['Os'], image_info['Architecture']) == ('linux', 'amd64'),
                    f'{role}: incompatible image architecture for {service}')
            images[service] = image_info['Id']
        return images

    def topology(self):
        configurations = [json.loads(self.compose(role, 'config', '--format', 'json', capture=True))
                          for role in ('previous', 'candidate')]
        old, new = configurations
        require(set(old['services']) <= set(new['services']), 'candidate removed existing services')
        for kind in ('networks', 'volumes'):
            for key, definition in old.get(kind, {}).items():
                require(new.get(kind, {}).get(key) == definition,
                        f'candidate changed the existing Compose {kind}: {key}')
        require(old['services']['postgres'] == new['services']['postgres'],
                'candidate changed the PostgreSQL service definition')
        for service in SERVICES:
            for kind in ('ports', 'networks'):
                require(old['services'][service].get(kind) == new['services'][service].get(kind),
                        f'candidate changed {service} {kind}')

    def verify_host(self):
        require(sys.platform == 'linux' and os.uname().machine == 'x86_64',
                'production command requires native Linux x86_64')
        require(digest('/etc/machine-id') == self.data['machine_id_sha256'], 'unexpected host')
        context = json.loads(run('docker', 'context', 'inspect', env=clean_env(), capture=True))
        require(len(context) == 1
                and context[0]['Endpoints']['docker']['Host'] == 'unix:///var/run/docker.sock',
                'production Compose requires the approved local Docker socket')

    def live_catalog(self, expected):
        auth = json.loads(run('curl', '-q', '-fsS', '--max-time', '10',
                              ORIGIN + '/auth/config', capture=True))
        require(auth.get('mode') == 'oidc' and auth.get('signInAvailable') is True,
                'production OIDC sign-in is unavailable')
        cookie = Path(self.data['smoke_cookie'])
        require(cookie.is_absolute() and cookie.is_file() and not cookie.is_symlink()
                and cookie.stat().st_uid == os.getuid() and cookie.stat().st_mode & 0o077 == 0,
                'read-only OIDC cookie must be an operator-owned private file')
        payload = json.loads(run('curl', '-q', '-fsS', '--max-time', '15',
                                 '--cookie', str(cookie), ORIGIN + '/api/labs', capture=True))
        rows = payload['data']['labs']
        require(len(rows) == len(expected) and {lab['id'] for lab in rows} == expected,
                'authenticated production catalog differs from the approved catalog')

    def preflight(self, new_release=True):
        old_images = self.read_only_config('previous')
        if new_release:
            self.read_only_config('candidate')
            self.topology()
            d = self.data
            require((self.new / 'node_modules/.bin/tsx').is_file(),
                    'install locked dependencies away from the release window')
            run('python3', '-I', str(self.new / 'release-tf005/attest.py'),
                'production', d['candidate']['sha'], *d['terraform_image_ids'], cwd=self.new)
            run('bash', 'scripts/production-preflight.sh', '--env-file',
                checked_file(d['candidate']['environment']), '--backup-dir', d['backup_dir'], cwd=self.new, env=clean_env())
        self.operator('check')
        verify_access(json.loads(self.operator('access-projection', capture=True)),
                      self.old_catalog, self.new_catalog)
        return old_images

    def static_plan(self):
        print('PASS pinned manifests, exact-release receipts, checkout identity and migration prefix')
        print('Pending against previous source:', ', '.join(set_order(self.new_ledger, self.old_ledger)) or 'none')
        print('Dry-run requires a read-only connection on the approved host')

    def dry_run(self):
        self.static_plan()
        self.verify_host()
        self.live_catalog(self.old_catalog)
        expected = self.preflight()
        require(self.installed_services() == expected, 'baseline images differ from rollback pins')
        require(self.ledger(self.data['production_db']) == self.old_ledger,
                'production ledger differs from approved baseline')
        print('PASS non-mutating target dry-run')

    def access_snapshot(self, phase):
        matrix = json.loads(self.operator(phase, capture=True))
        verify_access(matrix, self.old_catalog, self.new_catalog)
        return matrix

    def backup(self):
        d = self.data
        env = dict(clean_env(), JTT_DB_CONTAINER=d['production_db'], BACKUP_DIR=d['backup_dir'],
                   BACKUP_STATUS_DIR=d['backup_status_dir'], BACKUP_RETENTION_DAYS='0')
        env['BACKUP_COPY_HOOK'] = checked_file(d['backup_copy_hook'])
        value = run('bash', 'scripts/db-backup.sh', '--label', 'unified-r011',
                    cwd=self.old, env=env, capture=True)
        archive = Path(value)
        require(archive.is_file() and archive.resolve().parent == Path(d['backup_dir']).resolve(),
                'unexpected backup archive')
        run('bash', 'scripts/db-restore.sh', '--verify-only', str(archive), cwd=self.old, env=env)
        return str(archive.resolve()), digest(archive)

    def verify_archive(self, state):
        archive = Path(state['archive'])
        require(archive.is_file() and digest(archive) == state['archive_sha'], 'verified archive changed')

    def restore_drill(self, state):
        self.verify_archive(state)
        d = self.data
        self.operator('check-restore-target', d['restore_container'], d['restore_db'])
        env = dict(clean_env(), JTT_DB_CONTAINER=d['restore_container'],
                   BACKUP_STATUS_DIR=d['backup_status_dir'])
        run('bash', 'scripts/db-restore.sh', '--into', d['restore_db'], state['archive'],
            cwd=self.old, env=env)
        require(self.ledger(d['restore_container'], d['restore_db']) == self.old_ledger,
                'restored migration ledger differs from backup baseline')
        self.operator('verify-restore', state['archive'], d['restore_db'])

    def smoke(self, role):
        spec = self.data[role]
        working = self.new if role == 'candidate' else self.old
        run('bash', 'scripts/private-beta-smoke.sh', '--origin', ORIGIN, '--env-file',
            checked_file(spec['environment']), '--report-dir', self.data['evidence_dir'], cwd=working)
        self.live_catalog(self.new_catalog if role == 'candidate' else self.old_catalog)
        self.operator('smoke-' + role)

    def start(self, role):
        self.compose(role, 'up', '-d', '--pull', 'never', '--no-build', '--no-deps',
                     '--wait', '--wait-timeout', '900', *SERVICES)

    def deploy(self, state, save):
        if state['phase'] == 'complete':
            print('Already completed; use dry-run or a separate approved release for changes')
            return
        require(state['phase'] != 'rolled-back', 'release was rolled back; fresh approval required')
        if state['phase'] == 'prepared':
            self.dry_run()
            projection = self.access_snapshot('access-projection')
            save('quiescing', access_sha=access_stamp(projection))
        if state['phase'] == 'quiescing':
            self.operator('quiesce')
            self.verify_quiesced()
            archive, checksum = self.backup()
            save('backup', archive=archive, archive_sha=checksum)
        if state['phase'] == 'backup':
            self.verify_quiesced()
            self.restore_drill(state)
            save('restored')
        if state['phase'] == 'restored':
            self.verify_archive(state)
            self.verify_quiesced()
            save('applying')
        if state['phase'] == 'applying':
            self.verify_archive(state)
            self.verify_quiesced(allow_api_down=True)
            self.preflight()
            ledger = self.ledger(self.data['production_db'])
            assert_prefix(self.old_ledger, ledger)
            assert_prefix(ledger, self.new_ledger)
            self.start('candidate')
            require(self.ledger(self.data['production_db']) == self.new_ledger,
                    'candidate ledger mismatch')
            save('smoke')
        if state['phase'] == 'smoke':
            self.smoke('candidate')
            save('validated')
        if state['phase'] == 'validated':
            require(access_stamp(self.access_snapshot('access-projection')) == state['access_sha'],
                    'approved cohort or previous access snapshot changed')
            self.operator('publish-cohort')
            require(access_stamp(self.access_snapshot('access-effective')) == state['access_sha'],
                    'effective access does not match the initial approved snapshot')
            self.operator('open-cohort')
            save('complete')

    def rollback(self, state, save):
        if state['phase'] == 'rolled-back':
            print('Already rolled back')
            return
        require(state['phase'] != 'prepared', 'no release state to roll back')
        self.operator('quiesce')
        self.verify_quiesced(allow_api_down=True)
        ledger = self.ledger(self.data['production_db'])
        role = 'previous'
        if ledger != self.old_ledger:
            self.verify_archive(state)
            require('rollback_restore' in self.data,
                    'schema changed: verified separate database and explicit rollback configuration required')
            self.operator('verify-rollback-database', state['archive'], self.data['restore_db'])
            require(self.ledger(self.data['restore_container'], self.data['restore_db']) == self.old_ledger,
                    'rollback database must have exactly the previous ledger')
            role = 'rollback_restore'
        self.read_only_config(role)
        self.start(role)
        self.smoke(role)
        self.operator('restore-previous-access')
        save('rolled-back')


def read_operator_status(compose):
    raw = compose('exec', '-T', 'api', 'node', '/app/node_modules/.bin/tsx',
                  'apps/api/src/operator-cli.ts', 'status', '--json')
    result = json.loads(raw)
    require(result.get('ok') is True, 'operator status is unavailable')
    data = result['data']
    occupancy = data['capacity']['occupying']
    limit = data['capacity']['maxActive']
    require(type(occupancy) is int and occupancy >= 0 and type(limit) is int and limit > 0
            and type(data['launchesPaused']) is bool and type(data['database']['ok']) is bool,
            'unexpected operator status format')
    return {'occupying': occupancy, 'maxActive': limit,
            'launchesPaused': data['launchesPaused'], 'databaseOk': data['database']['ok']}


def require_drain(status):
    require(status['databaseOk'] and status['launchesPaused'] and status['occupying'] == 0,
            'live API did not confirm paused launches, zero occupied slots and healthy database')


def set_order(new, old):
    return [name for name in new if name not in old]


def authorize_action(release, command, approval):
    require(approval == release.approval, 'explicit authorization must match SHA-256 of manifest')
    record = json.loads(Path(checked_file(release.data['approval_record'])).read_text())
    require(record['release_sha'] == release.data['candidate']['sha']
            and record['previous_sha'] == release.data['previous']['sha']
            and record['origin'] == ORIGIN and record['project'] == release.data['project']
            and bool(record['owner']) and record['operator'] == pwd.getpwuid(os.getuid()).pw_name,
            'owner authorization does not cover this release or operator')
    window = record['windows'][command]
    start = datetime.fromisoformat(window['from'])
    end = datetime.fromisoformat(window['until'])
    require(start.tzinfo is not None and end.tzinfo is not None
            and start <= datetime.now(timezone.utc) <= end, 'outside the approved action window')
    release.verify_host()


def execute(release, command, approval):
    authorize_action(release, command, approval)
    release.authorized_action = command
    location = Path(release.data['state_dir'])
    require(location.is_absolute() and location.is_dir(), 'approved state directory required')
    require(location.stat().st_uid == os.getuid() and location.stat().st_mode & 0o077 == 0,
            'state directory must belong to the operator and be mode 0700')
    state_path = location / f'{release.approval}.json'
    with (location / f'{release.data["project"]}.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = json.loads(state_path.read_text()) if state_path.exists() else {'phase': 'prepared'}

        def save(phase, **fields):
            state.update(fields, phase=phase)
            with tempfile.NamedTemporaryFile(mode='w', dir=location, delete=False) as stream:
                json.dump(state, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(stream.name, state_path)

        getattr(release, command)(state, save)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('command', choices=('plan', 'dry-run', 'deploy', 'rollback'))
    cli.add_argument('--manifest', required=True)
    cli.add_argument('--approve')
    args = cli.parse_args()
    release = Release(args.manifest)
    if args.command == 'plan':
        release.static_plan()
    elif args.command == 'dry-run':
        release.dry_run()
    else:
        execute(release, args.command, args.approve)


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        print(f'STOP: {error}', file=sys.stderr)
        sys.exit(1)
