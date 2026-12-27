#!/usr/bin/env python3
"""Gated Labs operator actions. An approved site driver supplies ingress and identity operations."""
import json
import os
import sys
from time import monotonic, sleep

from launch import Release, authorize_action, checked_file, clean_env, digest, require, run, verify_access

SMOKE_NEW = {'existing-track', 'terraform-standard', 'terraform-tf014', 'cyber-auto',
             'cyber-hybrid', 'instructor-queue', 'foreign-account-denied', 'terminal-isolation',
             'progress-after-login', 'exams-disabled'}
SMOKE_OLD = {'existing-track', 'instructor-queue', 'foreign-account-denied',
             'terminal-isolation', 'progress-after-login'}
ACTION_WINDOWS = {
    'quiesce': {'deploy', 'rollback'}, 'verify-quiesced': {'deploy', 'rollback'},
    'check-restore-target': {'deploy'}, 'verify-restore': {'deploy'},
    'smoke-candidate': {'deploy'}, 'publish-cohort': {'deploy'}, 'access-effective': {'deploy'},
    'open-cohort': {'deploy'}, 'smoke-previous': {'rollback'}, 'smoke-rollback_restore': {'rollback'},
    'verify-rollback-database': {'rollback'}, 'restore-previous-access': {'rollback'},
}
ARITY = {'check-restore-target': 2, 'verify-restore': 2, 'verify-rollback-database': 2}


def check_fence(result):
    require(result.get('fenced') is True and result.get('launchesPaused') is True,
            'maintenance fence or launch pause is ineffective')


def check_drained(result):
    check_fence(result)
    require(type(result.get('occupying')) is int and result['occupying'] == 0
            and result.get('writersQuiesced') is True, 'student sessions or writers remain active')


def check_smoke(result, sha, required):
    require(result.get('sha') == sha and result.get('synthetic') is True, 'smoke identity is incorrect')
    cases = result.get('cases', {})
    require(required <= set(cases) and all(cases[name] == 'PASS' for name in required),
            'required smoke case missing or not PASS')


class Adapter:
    def __init__(self, release):
        self.release = release
        self.control = release.data['adapter_control']
        checked_file(self.control['driver'])
        self.timeout = self.control['drain_timeout_seconds']
        require(type(self.timeout) is int and 1 <= self.timeout <= 3600, 'invalid drain timeout')

    def driver(self, verb, *args):
        executable = checked_file(self.control['driver'])
        env = clean_env()
        for name in ('JTT_RELEASE_ACTION', 'JTT_RELEASE_MANIFEST_SHA256'):
            if name in os.environ:
                env[name] = os.environ[name]
        result = run(executable, verb, self.release.path, *args,
                     cwd=self.release.new, env=env, capture=True)
        data = json.loads(result)
        require(isinstance(data, dict), 'driver did not return a JSON object')
        return data

    def projected(self, verb):
        matrix = self.driver(verb)
        verify_access(matrix, self.release.old_catalog, self.release.new_catalog)
        return matrix

    def maintenance(self):
        check_fence(self.driver('fence-and-pause'))
        deadline = monotonic() + self.timeout
        while True:
            status = self.driver('session-and-writer-status')
            check_fence(status)
            require(type(status.get('occupying')) is int and status['occupying'] >= 0
                    and type(status.get('writersQuiesced')) is bool, 'unreadable drain status')
            if status['occupying'] == 0 and status['writersQuiesced']:
                return
            remaining = deadline - monotonic()
            require(remaining > 0, 'drain timed out; fence remains closed')
            sleep(min(2, remaining))

    def audit_restore(self, verb, archive, database):
        require(database == self.release.data['restore_db'], 'unexpected recovery database')
        result = self.driver(verb, archive, database)
        require(result.get('container') == self.release.data['restore_container']
                and result.get('database') == database
                and result.get('archiveSha256') == digest(archive)
                and result.get('databaseDataVerified') is True,
                'restore proof is not bound to exact archive and database')
        if verb == 'prove-rollback':
            require(result.get('noUnreconciledWrites') is True, 'newer student writes remain unresolved')
        else:
            require(result.get('encryptedOffHostCopyVerified') is True, 'off-host encryption was not verified')

    def dispatch(self, phase, args):
        require(len(args) == ARITY.get(phase, 0), 'wrong number of adapter arguments')
        if phase in ACTION_WINDOWS:
            action = os.environ.get('JTT_RELEASE_ACTION')
            require(action in ACTION_WINDOWS[phase], 'adapter action is outside the approved launcher phase')
            authorize_action(self.release, action, os.environ.get('JTT_RELEASE_MANIFEST_SHA256'))
        if phase == 'check':
            report = self.driver('readiness')
            for key in ('capacity', 'ports', 'oidc', 'deploymentPermission', 'existingTrackBaseline'):
                require(report.get(key) == 'PASS', f'operational readiness missing: {key}')
        elif phase in ('access-projection', 'access-effective'):
            print(json.dumps(self.projected(phase), sort_keys=True))
        elif phase == 'quiesce':
            self.maintenance()
        elif phase == 'verify-quiesced':
            check_drained(self.driver('session-and-writer-status'))
        elif phase == 'check-restore-target':
            require(args == [self.release.data['restore_container'], self.release.data['restore_db']],
                    'unexpected restore target')
            result = self.driver('restore-target', *args)
            require(result.get('isolated') is True and result.get('databaseAbsent') is True
                    and result.get('capacity') == 'PASS', 'restore target not ready')
        elif phase in ('verify-restore', 'verify-rollback-database'):
            verb = 'prove-restore' if phase == 'verify-restore' else 'prove-rollback'
            self.audit_restore(verb, *args)
        elif phase.startswith('smoke-') and phase in ACTION_WINDOWS:
            check_fence(self.driver('session-and-writer-status'))
            candidate = phase == 'smoke-candidate'
            role = 'candidate' if candidate else 'previous'
            try:
                check_smoke(self.driver('synthetic-smoke', role), self.release.data[role]['sha'],
                            SMOKE_NEW if candidate else SMOKE_OLD)
            finally:
                check_fence(self.driver('session-and-writer-status'))
        elif phase == 'publish-cohort':
            check_drained(self.driver('session-and-writer-status'))
            expected = self.projected('access-projection')
            require(self.driver('apply-reviewed-cohort').get('applied') is True, 'cohort application failed')
            require(self.projected('access-effective') == expected, 'cohort access differs from projection')
            check_fence(self.driver('session-and-writer-status'))
        elif phase == 'open-cohort':
            require(self.projected('access-effective') == self.projected('access-projection'),
                    'opening would expose a different cohort')
            require(self.driver('open-approved-access').get('opened') is True, 'cohort did not open')
        elif phase == 'restore-previous-access':
            check_fence(self.driver('session-and-writer-status'))
            require(self.driver('restore-reviewed-access').get('restored') is True,
                    'previous access could not be restored')
            require(self.driver('verify-previous-access').get('previousAccessVerified') is True,
                    'previous access was not verified')
            check_fence(self.driver('session-and-writer-status'))
            require(self.driver('open-previous-access').get('opened') is True,
                    'previous ingress did not open')
        else:
            raise RuntimeError('unknown adapter phase')


if __name__ == '__main__':
    try:
        require(len(sys.argv) >= 3, 'usage: operator_adapter.py PHASE MANIFEST [ARG ...]')
        adapter = Adapter(Release(sys.argv[2]))
        adapter.dispatch(sys.argv[1], sys.argv[3:])
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        print(f'STOP: {error}', file=sys.stderr)
        sys.exit(1)
