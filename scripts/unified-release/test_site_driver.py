"""Exercise the verified platform contracts using only synthetic operator responses."""
from copy import deepcopy
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from site_driver import Site, allowed_labs, eligible_grant

TF = 'TF-001'
NEW_TF = 'TF-007'
CYB = 'CYB-001'
EXISTING = 'LIN-001'
COHORT = '01000000-0000-4000-8000-000000000001'
OTHER = '01000000-0000-4000-8000-000000000002'
TEACHER = '01000000-0000-4000-8000-000000000003'


def account(user, plan, role='STUDENT'):
    grant = {'planId': plan, 'status': 'ACTIVE', 'kind': 'STANDARD',
             'startsAt': '2026-12-01T00:00:00.000Z', 'expiresAt': None, 'grantedVia': 'operator'}
    return {'userId': user, 'role': role, 'state': 'ACTIVE', 'canUseLabs': True,
            'grants': [grant], 'entitlement': grant}


class SimulatedSite(Site):
    def __init__(self):
        self.old_labs = {TF: 'terraform', EXISTING: 'linux'}
        self.new_labs = dict(self.old_labs, **{CYB: 'cybersecurity', NEW_TF: 'terraform'})
        self.rollout = ({TF}, 'cohort', {COHORT})
        self.old_plans = {'existing': {'id': 'existing', 'tracks': ['terraform', 'linux']}}
        self.new_plans = dict(self.old_plans, pilot={'id': 'pilot', 'tracks': ['terraform', 'linux', 'cybersecurity']})
        self.old_accounts = {COHORT: account(COHORT, 'existing'), OTHER: account(OTHER, 'existing'),
                             TEACHER: account(TEACHER, 'existing', 'INSTRUCTOR')}
        self.scope = {'operator': 'fixture'}
        self.changes = {COHORT: 'pilot'}
        self.live = deepcopy(self.old_accounts)
        self.plans = self.new_plans
        self.calls = []
        self.release = SimpleNamespace(data={'production_db': 'original', 'restore_container': 'drill',
                                             'restore_db': 'jtt_r011_synthetic'})

    def snapshot(self):
        return self.live, self.plans

    def ops(self, *args):
        self.calls.append(args)
        self.live[args[2]] = account(args[2], args[args.index('--plan') + 1])
        return {}

    def hook(self, action, *args):
        self.calls.append((action, *args))
        return {'encryptedOffHostCopyVerified': True}


class SiteTests(unittest.TestCase):
    def setUp(self):
        self.site = SimulatedSite()

    def test_projection_has_terraform_and_cyber_for_cohort_preserves_instructor(self):
        plan = self.site.matrix()
        self.assertEqual(plan['before'][COHORT], [EXISTING, TF])
        self.assertEqual(plan['after'][COHORT], [CYB, EXISTING, TF, NEW_TF])
        self.assertEqual(plan['before'][TEACHER], plan['after'][TEACHER])
        self.assertEqual(plan['before'][OTHER], plan['after'][OTHER])

    def test_broad_plan_exposure_blocks_before_any_grants(self):
        self.site.old_accounts[OTHER] = account(OTHER, None)
        self.site.live = deepcopy(self.site.old_accounts)
        with self.assertRaisesRegex(RuntimeError, 'leaked'):
            self.site.change_cohort(restore=False)
        self.assertFalse(self.site.calls)

    def test_manual_grant_same_window_then_rollback_is_idempotent(self):
        self.site.change_cohort(restore=False)
        self.site.change_cohort(restore=False)
        self.assertEqual(len(self.site.calls), 1)
        self.assertEqual(self.site.calls[0][:3], ('access', 'grant', COHORT))
        self.assertIn('2026-12-01T00:00:00.000Z', self.site.calls[0])
        self.assertEqual(self.site.matrix(effective=True), self.site.matrix())
        self.site.plans = self.site.old_plans
        self.site.change_cohort(restore=True)
        self.assertTrue(self.site.verify_previous()['previousAccessVerified'])
        self.assertEqual(len(self.site.calls), 2)

    def test_instructor_billing_and_undefined_plans(self):
        with self.assertRaisesRegex(RuntimeError, 'student grant'):
            eligible_grant(self.site.old_accounts[TEACHER])
        paid = self.site.old_accounts[COHORT]
        paid['grants'][0]['grantedVia'] = 'billing'
        with self.assertRaisesRegex(RuntimeError, 'billing'):
            eligible_grant(paid)
        self.assertEqual(allowed_labs(account(OTHER, 'missing'), {}, self.site.old_labs), [])

    def test_writer_cannot_invoke_driver_without_approval(self):
        with patch.dict('site_driver.os.environ', {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'requires launcher authorization'):
                self.site.dispatch('apply-reviewed-cohort', [])
        self.assertEqual(self.site.calls, [])

    def test_restore_blocks_unreconciled_changes_without_issuing_writes(self):
        with patch.object(self.site, 'fingerprints', side_effect=[{'progress': 'before'}, {'progress': 'after'}]):
            with self.assertRaisesRegex(RuntimeError, 'differ from fenced database'):
                self.site.dispatch('prove-rollback', ['/unread-synthetic.dump', 'jtt_r011_synthetic'])
        self.assertFalse(self.site.calls)

    def test_future_broad_grant_cannot_silently_open_new_track(self):
        user = account(OTHER, None)
        user.update(state='SCHEDULED', canUseLabs=False, entitlement=None)
        user['grants'][0]['startsAt'] = '2999-01-01T00:00:00Z'
        self.site.old_accounts[OTHER] = user
        with self.assertRaisesRegex(RuntimeError, 'future non-cohort'):
            self.site.matrix()

    def test_edge_probe_rejects_cross_role_access(self):
        self.site.site = {'student_cookie': 'synthetic-student', 'instructor_cookie': 'synthetic-instructor'}
        responses = [(200, '{"mode":"oidc","signInAvailable":true}'), (401, ''),
                     (200, '{"data":{"labs":[{"id":"TF-001","track":"terraform"},'
                           '{"id":"LIN-001","track":"linux"}]}}'), (403, ''), (200, '')]
        with patch.object(self.site, 'edge_get', side_effect=responses) as probe:
            result = self.site.edge_readonly()
        self.assertEqual(result['instructorBoundary'], 'PASS')
        self.assertEqual(probe.call_args_list[-1].args, ('/api/admin/classroom', 'synthetic-instructor'))
        responses[3] = (200, '')
        with patch.object(self.site, 'edge_get', side_effect=responses):
            with self.assertRaisesRegex(RuntimeError, 'excluded'):
                self.site.edge_readonly()

    def test_existing_labs_readonly_safety_check_blocks_plan_drift(self):
        self.site.plans = dict(self.site.new_plans,
                               pilot={'id': 'pilot', 'tracks': ['cybersecurity']})
        with self.assertRaisesRegex(RuntimeError, 'live access plans'):
            self.site.change_cohort(restore=False)
        self.assertFalse(self.site.calls)


if __name__ == '__main__':
    unittest.main()
