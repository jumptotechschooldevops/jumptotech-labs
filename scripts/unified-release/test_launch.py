"""Synthetic state-machine tests. No subprocess, network, containers or database."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from launch import Release, assert_prefix, migrations, verify_access


class Simulation(Release):
    def __init__(self):
        self.old_ledger = {'001_progress': 'old'}
        self.new_ledger = {**self.old_ledger, '002_sessions': 'new'}
        self.current_ledger = self.old_ledger
        self.old_catalog = {'old'}
        self.new_catalog = {'old', 'new'}
        self.data = {'production_db': 'prod', 'restore_container': 'drill', 'restore_db': 'disposable'}
        self.calls = []
        self.failures = set()
        self.state = {'phase': 'prepared'}

    def event(self, name):
        self.calls.append(name)
        if name in self.failures:
            raise RuntimeError(name)

    def dry_run(self):
        self.event('read-only')

    def backup(self):
        self.event('backup')
        return 'synthetic.dump', 'synthetic-checksum'

    def restore_drill(self, state):
        self.event('restore')

    def verify_archive(self, state):
        self.event('archive-intact')

    def preflight(self):
        self.event('preflight')

    def ledger(self, container, database=None):
        return self.old_ledger if container == 'drill' else self.current_ledger

    def start(self, role):
        self.event('start-' + role)
        if role == 'candidate':
            self.current_ledger = self.new_ledger

    def smoke(self, role):
        self.event('smoke-' + role)

    def read_only_config(self, role):
        self.event('config-' + role)

    def operator(self, phase, *extra, capture=False):
        self.event(phase)
        if capture:
            return '{"before":{"s":["old"]},"after":{"s":["old","new"]},"cohort":["s"]}'

    def save(self, phase, **fields):
        self.state.update(fields, phase=phase)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.release = Simulation()

    def deploy(self):
        self.release.deploy(self.release.state, self.release.save)

    def rollback(self):
        self.release.rollback(self.release.state, self.release.save)

    def test_success_and_idempotent_reentry(self):
        self.deploy()
        self.assertEqual(self.release.state['phase'], 'complete')
        self.assertLess(self.release.calls.index('restore'), self.release.calls.index('start-candidate'))
        self.assertLess(self.release.calls.index('smoke-candidate'), self.release.calls.index('publish-cohort'))
        self.assertLess(self.release.calls.index('access-effective'), self.release.calls.index('open-cohort'))
        old_calls = self.release.calls[:]
        self.deploy()
        self.assertEqual(old_calls, self.release.calls)

    def test_backup_failure_blocks_start_and_allows_baseline_recovery(self):
        self.release.failures.add('backup')
        with self.assertRaisesRegex(RuntimeError, 'backup'):
            self.deploy()
        self.assertNotIn('start-candidate', self.release.calls)
        self.rollback()
        self.assertEqual(self.release.state['phase'], 'rolled-back')
        self.assertIn('start-previous', self.release.calls)

    def test_restore_failure_keeps_archive_and_prevents_start(self):
        self.release.failures.add('restore')
        with self.assertRaisesRegex(RuntimeError, 'restore'):
            self.deploy()
        self.assertEqual(self.release.state['phase'], 'backup')
        self.assertNotIn('start-candidate', self.release.calls)
        self.release.failures.clear()
        self.deploy()
        self.assertEqual(self.release.calls.count('backup'), 1)

    def test_failed_start_resumes_without_repeating_restore(self):
        self.release.failures.add('start-candidate')
        with self.assertRaisesRegex(RuntimeError, 'start-candidate'):
            self.deploy()
        self.assertEqual(self.release.state['phase'], 'applying')
        self.release.failures.clear()
        self.deploy()
        self.assertEqual(self.release.calls.count('restore'), 1)

    def test_smoke_failure_never_publishes_and_blocks_naive_rollback(self):
        self.release.failures.add('smoke-candidate')
        with self.assertRaisesRegex(RuntimeError, 'smoke-candidate'):
            self.deploy()
        self.assertNotIn('publish-cohort', self.release.calls)
        with self.assertRaisesRegex(RuntimeError, 'schema changed'):
            self.rollback()
        self.assertNotIn('start-previous', self.release.calls)
        self.release.data['rollback_restore'] = {}
        self.rollback()
        self.assertIn('verify-rollback-database', self.release.calls)
        self.assertIn('start-rollback_restore', self.release.calls)

    def test_existing_access_preserved_and_new_access_restricted(self):
        matrix = {'before': {'a': ['old'], 'b': ['old']},
                  'after': {'a': ['old', 'new'], 'b': ['old']}, 'cohort': ['a']}
        verify_access(matrix, {'old'}, {'old', 'new'})
        matrix['after']['a'] = ['new']
        with self.assertRaisesRegex(RuntimeError, 'old student access changed'):
            verify_access(matrix, {'old'}, {'old', 'new'})
        matrix['after']['a'] = ['old', 'new']
        matrix['after']['b'] = ['old', 'new']
        with self.assertRaisesRegex(RuntimeError, 'leaked'):
            verify_access(matrix, {'old'}, {'old', 'new'})

    def test_full_dry_run_uses_only_read_only_phases(self):
        release = self.release
        with patch.object(release, 'static_plan') as static, \
                patch.object(release, 'verify_host') as host, \
                patch.object(release, 'live_catalog') as catalog, \
                patch.object(release, 'preflight', return_value={'api': 'baseline'}) as preflight, \
                patch.object(release, 'installed_services', return_value={'api': 'baseline'}) as images, \
                patch('builtins.print'):
            Release.dry_run(release)
        for fixture in (static, host, preflight, images):
            fixture.assert_called_once()
        catalog.assert_called_once_with({'old'})
        self.assertEqual(release.state, {'phase': 'prepared'})
        self.assertFalse(release.calls)

    def test_migration_inventory_and_checksum_mismatch(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'services/progress/migrations'
            path.mkdir(parents=True)
            first = path / '001_progress.sql'
            first.write_text('SELECT 1;')
            before = migrations(folder)
            (path / '002_sessions.sql').write_text('SELECT 2;')
            assert_prefix(before, migrations(folder))
            first.write_text('SELECT 3;')
            with self.assertRaisesRegex(RuntimeError, 'byte-identical'):
                assert_prefix(before, migrations(folder))
            (path / '004_gap.sql').write_text('SELECT 4;')
            with self.assertRaisesRegex(RuntimeError, 'unexpected migration'):
                migrations(folder)


if __name__ == '__main__':
    unittest.main()
