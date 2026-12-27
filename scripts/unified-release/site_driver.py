#!/usr/bin/env python3
"""Labs site driver using the existing operator socket and read-only PostgreSQL."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys

from launch import ORIGIN, Release, authorize_action, checked_file, clean_env, digest, require, run, verify_access

HOOK_ACTIONS = {
    'fence-and-pause': {'deploy', 'rollback'},
    'synthetic-smoke': {'deploy', 'rollback'},
    'open-approved-access': {'deploy'},
    'open-previous-access': {'rollback'},
}
STUDENT_CHANGES = {'apply-reviewed-cohort': 'deploy', 'restore-reviewed-access': 'rollback'}
ROLE_NAMES = {'STUDENT', 'INSTRUCTOR', 'ADMIN'}
DATA_TABLES = ('users', 'students', 'lab_progress', 'lab_attempts', 'hint_usage',
               'assignment_books', 'assignment_audit', 'assignment_evidence',
               'assignment_exams', 'certification_progress', 'access_entitlements',
               'access_events', 'billing_customers', 'billing_checkouts',
               'billing_subscriptions', 'billing_events')
GRANT_FIELDS = ('status', 'startsAt', 'expiresAt', 'grantedVia', 'kind', 'planId')
LEGACY_TF = {'TF-001', 'TF-002', 'TF-003', 'TF-004', 'TF-005', 'TF-006', 'TF-011',
             'TF-012', 'TF-016', 'TF-017', 'TF-018', 'TF-025', 'TF-026'}


def rollout_catalog(catalog, existing, mode, cohort, user):
    return {lab: track for lab, track in catalog.items()
            if track != 'terraform' or lab in existing or mode == 'open'
            or (mode == 'cohort' and user in cohort)}



def indexed(rows, field):
    result = {row[field]: row for row in rows}
    require(len(result) == len(rows), f'duplicate {field} in operator response')
    return result


def track_catalog(checkout):
    catalog = {}
    for file in (Path(checkout) / 'labs').rglob('lab.yaml'):
        body = file.read_text()
        lab = re.search(r'^id:[ \t]+([A-Z0-9-]+)[ \t]*$', body, re.M)
        track = re.search(r'^track:[ \t]+([a-z0-9-]+)[ \t]*$', body, re.M)
        require(lab and track and lab[1] not in catalog, 'ambiguous catalog manifest')
        catalog[lab[1]] = track[1]
    return catalog


def grants_equal(left, right):
    return all(left[k] == right[k] for k in GRANT_FIELDS)


def allowed_labs(account, plans, catalog):
    require(type(account['canUseLabs']) is bool, 'unexpected entitlement decision')
    if not account['canUseLabs']:
        return []
    row = account['entitlement']
    require(account['state'] == 'ACTIVE' and isinstance(row, dict), 'active entitlement missing')
    plan_id = row['planId']
    # Matches AccessControl: an undefined plan fails closed.
    tracks = 'all' if plan_id is None else plans.get(plan_id, {}).get('tracks', [])
    require(tracks == 'all' or (isinstance(tracks, list)
            and all(isinstance(track, str) for track in tracks)), 'invalid plan tracks')
    return sorted(lab for lab, track in catalog.items() if tracks == 'all' or track in tracks)


def verify_future_access(accounts, cohort, previous_plans, candidate_plans, old_catalog, catalog_for):
    now = datetime.now(timezone.utc)
    for user_id, account in accounts.items():
        if user_id in cohort:
            continue
        for grant in account['grants']:
            expires = grant['expiresAt']
            if grant['status'] != 'ACTIVE' or (expires and datetime.fromisoformat(expires) <= now):
                continue
            projected = {'canUseLabs': True, 'state': 'ACTIVE', 'entitlement': grant}
            require(allowed_labs(projected, previous_plans, old_catalog)
                    == allowed_labs(projected, candidate_plans, catalog_for(user_id)),
                    'current or future non-cohort grant would change lab access')


def eligible_grant(account):
    require(account['role'] == 'STUDENT' and account['state'] == 'ACTIVE'
            and len(account['grants']) == 1, 'cohort grant must be an existing single active student grant')
    grant = account['grants'][0]
    require(grant['grantedVia'] == 'operator' and grant['status'] == 'ACTIVE'
            and grant['kind'] in ('STANDARD', 'BETA')
            and grants_equal(grant, account['entitlement']),
            'trial, billing, suspended or ambiguous grant requires operator review')
    return grant


def private_file(path):
    file = Path(path)
    require(file.is_absolute() and file.is_file() and not file.is_symlink()
            and file.stat().st_uid == os.getuid() and file.stat().st_mode & 0o077 == 0,
            'site evidence and cookies must be operator-owned private files')
    return file


class Site:
    def __init__(self, release):
        self.release = release
        self.site = release.data['site_driver']
        scope = json.loads(private_file(checked_file(self.site['review'])).read_text())
        require(scope['candidate_sha'] == release.data['candidate']['sha']
                and scope['previous_sha'] == release.data['previous']['sha'], 'review refers to another release')
        self.scope = scope
        self.old_labs = track_catalog(release.old)
        self.new_labs = track_catalog(release.new)
        require(all(self.new_labs.get(lab) == track for lab, track in self.old_labs.items()),
                'existing lab track assignment changed')
        self.old_accounts = indexed(scope['accounts'], 'userId')
        self.old_plans = indexed(scope['previous_plans'], 'id')
        self.new_plans = indexed(scope['candidate_plans'], 'id')
        self.changes = scope['cohort_plans']
        require(self.changes and len(self.changes) <= 5, 'cohort outside approved size')
        env = json.loads(release.compose('candidate', 'config', '--format', 'json', capture=True)
                         )['services']['api']['environment']
        mode = env.get('TERRAFORM_NEW_LABS_MODE') or 'closed'
        extra = {value.strip() for value in (env.get('TERRAFORM_EXISTING_LAB_IDS') or '').split(',') if value.strip()}
        cohort = {value.strip() for value in (env.get('TERRAFORM_NEW_LABS_COHORT_IDS') or '').split(',') if value.strip()}
        require(mode == 'cohort' and cohort == set(self.changes), 'runtime Terraform cohort differs from approved cohort')
        existing = LEGACY_TF | extra
        require(existing == {lab for lab, track in self.old_labs.items() if track == 'terraform'},
                'runtime Terraform baseline differs from previously available lab IDs')
        self.rollout = (existing, mode, cohort)
        for user_id, plan in self.changes.items():
            require(re.fullmatch(r'[a-f0-9-]{36}', user_id) and user_id in self.old_accounts
                    and plan in self.new_plans, 'unapproved identity or candidate plan')
            eligible_grant(self.old_accounts[user_id])

    def ops(self, *words):
        reply = json.loads(self.release.compose('previous', 'exec', '-T', 'api', 'node',
                                                '/app/node_modules/.bin/tsx', 'apps/api/src/operator-cli.ts',
                                                *words, '--json', capture=True))
        require(reply.get('ok') is True, 'operator API rejected the request')
        return reply['data']

    def snapshot(self):
        data = self.ops('access', 'list')
        accounts = indexed(data['accounts'], 'userId')
        total = self.release.postgres_read(self.release.data['production_db'], 'SELECT count(*) FROM users')
        require(data['policy'] == 'entitlement' and int(total) == len(accounts) == data['count'],
                'operator access list is incomplete or entitlement is inactive')
        require(set(accounts) == set(self.old_accounts), 'student or staff inventory drifted')
        require(all(account['role'] in ROLE_NAMES and account['role'] == self.old_accounts[user_id]['role']
                    for user_id, account in accounts.items()), 'student or instructor role drifted')
        return accounts, indexed(self.ops('access', 'plans')['plans'], 'id')

    def matrix(self, effective=False):
        before = {user: allowed_labs(account, self.old_plans, self.old_labs)
                  for user, account in self.old_accounts.items()}
        require(before, 'no approved previous population')
        if effective:
            accounts, plans = self.snapshot()
            require(plans == self.new_plans, 'effective plan configuration differs from review')
        else:
            accounts, plans = dict(self.old_accounts), self.new_plans
            for user, plan_id in self.changes.items():
                original = accounts[user]
                accounts[user] = {**original, 'entitlement': {**eligible_grant(original), 'planId': plan_id}}
        def catalog_for(user):
            return rollout_catalog(self.new_labs, *self.rollout, user)

        matrix = {'before': before, 'after': {user: allowed_labs(account, plans, catalog_for(user))
                                             for user, account in accounts.items()},
                  'cohort': sorted(self.changes)}
        verify_access(matrix, set(self.old_labs), set(self.new_labs))
        verify_future_access(accounts, self.changes, self.old_plans, plans, self.old_labs, catalog_for)
        return matrix

    def change_cohort(self, restore):
        self.matrix()
        accounts, current_plans = self.snapshot()
        require(current_plans == (self.old_plans if restore else self.new_plans),
                'live access plans no longer match the approved grant operation')
        wanted_by_user = {}
        # Validate the complete cohort before issuing the first write.
        for user, candidate_plan in self.changes.items():
            original = eligible_grant(self.old_accounts[user])
            current = eligible_grant(accounts[user])
            desired = {**original, 'planId': original['planId'] if restore else candidate_plan}
            require(grants_equal(current, original) or grants_equal(current, {**original, 'planId': candidate_plan}),
                    'grant changed since review')
            require(desired['planId'] is None or desired['planId'] in current_plans, 'target plan unavailable')
            if not grants_equal(current, desired):
                wanted_by_user[user] = desired
        for user, wanted in wanted_by_user.items():
            plan = ('--no-plan',) if wanted['planId'] is None else ('--plan', wanted['planId'])
            end = ('--until', wanted['expiresAt']) if wanted['expiresAt'] else ('--no-expiry',)
            self.ops('access', 'grant', user, '--from', wanted['startsAt'], *end, *plan,
                     '--kind', wanted['kind'].lower(), '--by', self.scope['operator'],
                     '--reason', 'Unified release 014 rollback' if restore else 'Unified release 014 cohort')
        actual, _ = self.snapshot()
        for user, candidate_plan in self.changes.items():
            original = eligible_grant(self.old_accounts[user])
            expected = {**original, 'planId': original['planId'] if restore else candidate_plan}
            require(grants_equal(eligible_grant(actual[user]), expected), 'grant did not take effect as reviewed')

    def verify_previous(self):
        actual, plans = self.snapshot()
        require(plans == self.old_plans, 'old access plans were not restored')
        for user, original in self.old_accounts.items():
            require(allowed_labs(original, self.old_plans, self.old_labs)
                    == allowed_labs(actual[user], plans, self.old_labs), 'previous effective access differs')
        return {'previousAccessVerified': True}

    def fingerprints(self, container, database=None):
        found = {}
        for table in DATA_TABLES:
            present = self.release.postgres_read(container, f"SELECT to_regclass('public.{table}') IS NOT NULL", database)
            require(present in ('t', 'f'), 'unexpected database schema check')
            projection = "jsonb_build_array(user_id,issuer,subject,role)" if table == 'users' else 'to_jsonb(record)'
            rows = self.release.postgres_read(container,
                        f"SELECT encode(sha256(convert_to(({projection})::text,'UTF8')),'hex') "
                        f"FROM public.{table} AS record ORDER BY 1", database) if present == 't' else ''
            found[table] = hashlib.sha256(rows.encode()).hexdigest()
        return found

    def edge_get(self, path, cookie=None):
        options = ()
        if cookie:
            options = ('--cookie', str(private_file(cookie)))
        response = run('curl', '-q', '-sS', '--max-time', '12', '--write-out', '\n%{http_code}',
                       *options, ORIGIN + path, capture=True)
        body, code = response.rsplit('\n', 1)
        return int(code), body

    def edge_readonly(self):
        status, body = self.edge_get('/auth/config')
        require(status == 200, 'OIDC sign-in is unavailable')
        auth = json.loads(body)
        require(auth.get('mode') == 'oidc' and auth.get('signInAvailable') is True,
                'OIDC sign-in is unavailable')
        require(self.edge_get('/api/labs')[0] == 401, 'anonymous catalog access is not denied')
        student = self.site['student_cookie']
        staff = self.site['instructor_cookie']
        status, body = self.edge_get('/api/labs', student)
        require(status == 200, 'synthetic student could not load catalog')
        labs = {lab['id']: lab['track'] for lab in json.loads(body)['data']['labs']}
        require(labs in (self.old_labs, self.new_labs), 'live catalog does not match a known track set')
        require(self.edge_get('/api/admin/classroom', student)[0] == 403,
                'student cannot be verified as excluded from instructor classroom')
        require(self.edge_get('/api/admin/classroom', staff)[0] == 200,
                'synthetic instructor could not open classroom')
        return {'oidc': 'PASS', 'anonymousDenial': 'PASS', 'instructorBoundary': 'PASS', 'labs': len(labs)}

    def hook(self, action, *args):
        # No installed generic nginx maintenance or IdP writer API was found.
        program = checked_file(self.site['hook'])
        response = json.loads(run(program, action, self.release.path, *args, cwd=self.release.new,
                                  env=clean_env(), capture=True))
        require(isinstance(response, dict), 'site hook returned invalid proof')
        return response

    def dispatch(self, verb, args):
        windows = HOOK_ACTIONS.get(verb)
        if verb in STUDENT_CHANGES:
            windows = {STUDENT_CHANGES[verb]}
        if windows is not None:
            command = os.environ.get('JTT_RELEASE_ACTION')
            require(command in windows, 'site driver requires launcher authorization')
            authorize_action(self.release, command, os.environ.get('JTT_RELEASE_MANIFEST_SHA256'))
        if verb in ('readiness', 'edge-readonly'):
            edge = self.edge_readonly()
            if verb == 'edge-readonly':
                return edge
            self.snapshot()
            self.matrix()
            return {**self.hook(verb), **edge}
        if verb == 'access-projection':
            return self.matrix()
        if verb == 'access-effective':
            return self.matrix(effective=True)
        if verb == 'apply-reviewed-cohort':
            self.change_cohort(restore=False)
            return {'applied': True}
        if verb == 'restore-reviewed-access':
            self.change_cohort(restore=True)
            return {'restored': True}
        if verb == 'verify-previous-access':
            return self.verify_previous()
        if verb in ('prove-restore', 'prove-rollback'):
            archive, database = args
            require(database == self.release.data['restore_db'], 'unapproved recovery database')
            is_backup = verb == 'prove-restore'
            restored = self.fingerprints(self.release.data['restore_container'], database)
            live = self.fingerprints(self.release.data['production_db'])
            require(restored == live, 'restored progress, grades, identities or access differ from fenced database')
            checksum = digest(archive)
            if is_backup:
                proof = self.hook('verify-offhost-copy', archive)
                require(proof.get('encryptedOffHostCopyVerified') is True and proof.get('archiveSha256') == checksum,
                        'encrypted off-host copy of this exact archive has not been verified')
            return {'container': self.release.data['restore_container'], 'database': database,
                    'archiveSha256': checksum, 'databaseDataVerified': True,
                    'encryptedOffHostCopyVerified': verb == 'prove-restore',
                    'noUnreconciledWrites': verb == 'prove-rollback'}
        if verb in (*HOOK_ACTIONS, 'session-and-writer-status', 'restore-target'):
            return self.hook(verb, *args)
        raise RuntimeError('unsupported site-driver action')


if __name__ == '__main__':
    try:
        require(len(sys.argv) >= 3, 'usage: site_driver.py VERB MANIFEST [ARG ...]')
        print(json.dumps(Site(Release(sys.argv[2])).dispatch(sys.argv[1], sys.argv[3:]), sort_keys=True))
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        print(f'STOP: {error}', file=sys.stderr)
        sys.exit(1)
