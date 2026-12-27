"""Site adapter simulations. No production driver, Docker, AWS or network."""
import contextlib
import io
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from launch import digest
from operator_adapter import Adapter, SMOKE_NEW, check_drained, check_smoke

FENCED = {'fenced': True, 'launchesPaused': True, 'occupying': 0, 'writersQuiesced': True}
PROJECTED = {'before': {'cohort': ['old'], 'outside': ['old']},
             'after': {'cohort': ['old', 'new'], 'outside': ['old']}, 'cohort': ['cohort']}


class Simulation(Adapter):
    def __init__(self):
        self.release = SimpleNamespace(old_catalog={'old'}, new_catalog={'old', 'new'},
                                       data={'candidate': {'sha': 'candidate'},
                                             'previous': {'sha': 'previous'},
                                             'restore_db': 'jtt_r011_proof',
                                             'restore_container': 'drill'})
        self.timeout = 1
        self.calls = []
        self.responses = {}

    def driver(self, verb, *args):
        self.calls.append(verb)
        result = self.responses[verb]
        return result.pop(0) if isinstance(result, list) else result


class AdapterTests(unittest.TestCase):
    def test_drain_waits_without_ending_sessions(self):
        adapter = Simulation()
        adapter.responses = {'fence-and-pause': FENCED,
                             'session-and-writer-status': [dict(FENCED, occupying=1), FENCED]}
        with patch('operator_adapter.monotonic', side_effect=[0, 0.4]), patch('operator_adapter.sleep') as wait:
            adapter.maintenance()
        wait.assert_called_once()
        self.assertEqual(adapter.calls, ['fence-and-pause', 'session-and-writer-status',
                                         'session-and-writer-status'])

    def test_timeout_when_active_writers_remain(self):
        adapter = Simulation()
        adapter.responses = {'fence-and-pause': FENCED,
                             'session-and-writer-status': dict(FENCED, writersQuiesced=False)}
        with patch('operator_adapter.monotonic', side_effect=[0, 2]):
            with self.assertRaisesRegex(RuntimeError, 'fence remains closed'):
                adapter.maintenance()
        with self.assertRaisesRegex(RuntimeError, 'maintenance fence'):
            check_drained(dict(FENCED, fenced=False))

    def test_direct_mutation_requires_matching_launcher_action(self):
        adapter = Simulation()
        with patch.dict('operator_adapter.os.environ', {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'approved launcher phase'):
                adapter.dispatch('quiesce', [])
        self.assertFalse(adapter.calls)

    def test_readonly_access_matrix_rejects_cohort_leak(self):
        adapter = Simulation()
        adapter.responses = {'access-projection': PROJECTED}
        with contextlib.redirect_stdout(io.StringIO()) as output:
            adapter.dispatch('access-projection', [])
        self.assertIn('cohort', output.getvalue())
        adapter.responses['access-projection'] = dict(PROJECTED, after={'cohort': ['old', 'new'],
                                                                       'outside': ['old', 'new']})
        with self.assertRaisesRegex(RuntimeError, 'leaked'):
            adapter.dispatch('access-projection', [])

    def test_unexpected_cohort_access_keeps_ingress_closed(self):
        adapter = Simulation()
        adapter.responses = {'access-projection': PROJECTED, 'access-effective': dict(
            PROJECTED, after={'cohort': ['old'], 'outside': ['old']})}
        with patch.dict('operator_adapter.os.environ', {'JTT_RELEASE_ACTION': 'deploy'}), \
                patch('operator_adapter.authorize_action'):
            with self.assertRaisesRegex(RuntimeError, 'cannot open'):
                adapter.dispatch('open-cohort', [])
        self.assertNotIn('open-approved-access', adapter.calls)

    def test_smoke_requires_instructor_and_progress(self):
        result = {'sha': 'candidate', 'synthetic': True, 'cases': dict.fromkeys(SMOKE_NEW, 'PASS')}
        check_smoke(result, 'candidate', SMOKE_NEW)
        result['cases']['instructor-queue'] = 'FAIL'
        with self.assertRaisesRegex(RuntimeError, 'case missing or not PASS'):
            check_smoke(result, 'candidate', SMOKE_NEW)

    def test_rollback_does_not_reopen_when_previous_access_cannot_be_verified(self):
        adapter = Simulation()
        adapter.responses = {'session-and-writer-status': FENCED,
                             'restore-reviewed-access': {'restored': True},
                             'verify-previous-access': {'previousAccessVerified': False}}
        with patch.dict('operator_adapter.os.environ', {'JTT_RELEASE_ACTION': 'rollback'}), \
                patch('operator_adapter.authorize_action'):
            with self.assertRaisesRegex(RuntimeError, 'not verified'):
                adapter.dispatch('restore-previous-access', [])
        self.assertNotIn('open-previous-access', adapter.calls)

    def test_rollback_rejects_wrong_archive_or_late_writes(self):
        adapter = Simulation()
        with tempfile.TemporaryDirectory() as folder:
            archive = Path(folder) / 'synthetic.dump'
            archive.write_bytes(b'synthetic')
            result = {'container': 'drill', 'database': 'jtt_r011_proof',
                      'archiveSha256': digest(archive), 'databaseDataVerified': True,
                      'noUnreconciledWrites': False}
            adapter.responses = {'prove-rollback': result}
            with self.assertRaisesRegex(RuntimeError, 'writes remain unresolved'):
                adapter.audit_restore('prove-rollback', str(archive), 'jtt_r011_proof')
            result['noUnreconciledWrites'] = True
            adapter.audit_restore('prove-rollback', str(archive), 'jtt_r011_proof')
            archive.write_bytes(b'different')
            with self.assertRaisesRegex(RuntimeError, 'exact archive'):
                adapter.audit_restore('prove-rollback', str(archive), 'jtt_r011_proof')


if __name__ == '__main__':
    unittest.main()
