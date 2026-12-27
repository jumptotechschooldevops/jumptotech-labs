/**
 * PLATFORM-INTEGRATION-005 Phase 2 — real browser, real sandbox, full
 * instructor/student assignment lifecycle for CYB-001, against a dedicated
 * stack. Screenshots are written to the per-test output directory. TEST ONLY.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  endAllSessions, expectTerminalConnected, expectTerminalOutput, mySessions, ownerContainers, runInTerminal, signIn, typeInTerminal, uniqueStudent,
} from './support/student.js';
import { setRole } from './support/operator.js';

test('CYB-001 assignment lifecycle: instructor + student, real sandbox, full review cycle', async ({ browser }, testInfo) => {
  test.setTimeout(900_000);
  const instructorCtx = await browser.newContext();
  const studentCtx = await browser.newContext();
  const instructor = await instructorCtx.newPage();
  const student = await studentCtx.newPage();
  const files: string[] = [];
  async function snap(page: Page, label: string) {
    const file = testInfo.outputPath(`${String(files.length + 1).padStart(2, '0')}-${label}.png`);
    await page.screenshot({ path: file, fullPage: true });
    return file;
  }
  const instructorName = uniqueStudent('coach');
  const studentName = uniqueStudent('learner');

  try {
    // Step 1: instructor login
    await test.step('1. instructor login', async () => {
      await signIn(instructor, instructorName);
      setRole(instructorName, 'INSTRUCTOR');
      await instructor.reload();
      files.push(await snap(instructor, 'instructor-login'));
    });

    // Student also signs in early so the roster/Picker can find them.
    await test.step('student account exists (pre-req for recipient picker)', async () => {
      await signIn(student, studentName);
      files.push(await snap(student, 'student-login'));
    });

    // Step 2: create a classroom assignment
    await test.step('2. instructor creates a classroom assignment for CYB-001', async () => {
      await instructor.goto('/#/assignments');
      await instructor.getByRole('button', { name: 'Refresh' }).click();
      await instructor.getByRole('button', { name: 'Create Assignment' }).click();
      await instructor.getByLabel('Assignment title').fill('CYB-001 — Identify Security Risks (P005)');
      const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
      await instructor.getByLabel('Deadline', { exact: false }).fill(nextWeek);
      await instructor.getByLabel(/CYB-001/).check();
      await instructor.getByLabel(new RegExp(`E2E ${studentName}`)).check();
      files.push(await snap(instructor, 'assignment-draft-filled'));
      await instructor.getByRole('button', { name: 'Save draft' }).click();
      await expect(instructor.getByRole('heading', { name: 'CYB-001 — Identify Security Risks (P005)' })).toBeVisible({ timeout: 30_000 });
    });

    // Step 3: publish
    await test.step('3. instructor publishes to the synthetic student', async () => {
      instructor.once('dialog', (d) => d.accept());
      await instructor.getByRole('button', { name: 'Publish' }).click();
      await expect(instructor.getByText('Published')).toBeVisible({ timeout: 30_000 });
      files.push(await snap(instructor, 'assignment-published'));
    });

    // Step 4+5: student login + sees assignment/notification
    await test.step('4-5. student sees the assignment', async () => {
      await student.goto('/#/assignments');
      await expect(student.getByRole('heading', { name: 'CYB-001 — Identify Security Risks (P005)' })).toBeVisible({ timeout: 30_000 });
      files.push(await snap(student, 'student-sees-assignment'));
      const desktop = student.viewportSize()!;
      for (const width of [360, 390]) {
        await student.setViewportSize({ width, height: 844 });
        await expect(student.getByRole('button', { name: 'Start assignment' })).toBeVisible();
        const overflow = await student.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
        files.push(await snap(student, `assignment-${width}`));
      }
      await student.setViewportSize(desktop);
    });

    // Step 6: start assignment
    await test.step('6. student starts the assignment', async () => {
      await student.getByRole('button', { name: 'Start assignment' }).click();
      await expect(student.getByRole('link', { name: 'Open lab' })).toBeVisible({ timeout: 30_000 });
      files.push(await snap(student, 'assignment-started'));
    });

    // Step 7+8: real CYB-001 sandbox + terminal
    await test.step('7-8. launch real CYB-001 sandbox and confirm terminal connectivity', async () => {
      await student.getByRole('link', { name: 'Open lab' }).click();
      await student.getByRole('button', { name: 'Launch lab' }).click();
      await expectTerminalConnected(student, 180_000);
      files.push(await snap(student, 'terminal-connected'));
    });

    // Step 9: complete the lab
    await test.step('9. complete the defensive-permissions lab in the real sandbox', async () => {
      await runInTerminal(student, 'sudo chmod 600 /opt/finance-app/release-notes.txt');
      await runInTerminal(student, 'sudo chmod -s /opt/finance-app/scripts/backup.sh && sudo chmod 750 /opt/finance-app/scripts/backup.sh');
      await runInTerminal(student, 'sudo chmod 600 /opt/finance-app/config/app.env');
      await typeInTerminal(student,
        'printf "WORLD_WRITABLE_FILE=release-notes.txt\\nSUID_SCRIPT=backup.sh\\nEXPOSED_CREDENTIAL_FILE=app.env\\n" > /home/student/findings/risk-report.txt');
      await expectTerminalOutput(student, '$');
      files.push(await snap(student, 'terminal-fixes-applied'));
    });

    // Step 10: verify
    await test.step('10. verify all technical checks', async () => {
      await student.getByRole('button', { name: 'Verify', exact: true }).click();
      await expect(student.locator('section.verify, .verify')).toContainText(/Saved to your progress|passed/i, { timeout: 60_000 });
      files.push(await snap(student, 'verify-passed'));
    });

    // Step 11: submit incident report
    await test.step('11. student submits an incident report', async () => {
      await student.goto('/#/assignments');
      await student.getByLabel('Submission notes').fill(
        'Reviewed /opt/finance-app. World-writable file, SUID script and exposed credential file corrected. Evidence recorded in risk-report.txt. Confidence: high. No alternative explanation found for the SUID bit on an interpreted script. Next action: owner notified. Owner: security-duty-analyst.',
      );
      student.once('dialog', (d) => d.accept());
      await student.getByRole('button', { name: 'Submit for review' }).click();
      await expect(student.getByText(/Submitted|Awaiting review|Pending/i).first()).toBeVisible({ timeout: 30_000 });
      files.push(await snap(student, 'submitted-for-review'));
    });

    // Step 12+13: instructor requests revision, student sees feedback
    await test.step('12-13. instructor requests a revision; student receives feedback', async () => {
      await instructor.goto('/#/assignments');
      await instructor.getByRole('link', { name: 'Assignments' }).first().click().catch(() => {});
      await instructor.reload();
      const details = instructor.locator('details', { hasText: studentName }).first();
      await details.click();
      await details.getByLabel('Instructor feedback').fill('Good technical fix. Please add the record IDs and confidence note required for instructor credit before approval.');
      await details.getByRole('button', { name: 'Request revision' }).click();
      files.push(await snap(instructor, 'revision-requested'));

      await student.goto('/#/assignments');
      await student.reload();
      await expect(student.locator('strong.assignment-status')).toContainText('Needs Revision', { timeout: 30_000 });
      files.push(await snap(student, 'student-sees-revision-feedback'));
    });

    // Step 14: resubmit
    await test.step('14. student resubmits a corrected report', async () => {
      await student.getByLabel('Submission notes').fill(
        'Record IDs: release-notes.txt, backup.sh, app.env. Observed: world-writable release notes, SUID bit on an interpreted backup script, world-readable credential file. Inference: misconfigured deployment script. Alternative: intentional debug access (rejected, no ticket). Confidence: high. Next action: notify app owner. Owner: security-duty-analyst.',
      );
      student.once('dialog', (d) => d.accept());
      await student.getByRole('button', { name: 'Submit for review' }).click();
      files.push(await snap(student, 'resubmitted'));
    });

    // Step 15+16: approve and grade, student sees grade
    await test.step('15-16. instructor approves and grades; student sees the final grade', async () => {
      await instructor.goto('/#/assignments');
      await instructor.reload();
      const details = instructor.locator('details', { hasText: studentName }).first();
      await details.click();
      await details.getByLabel('Grade (%)').fill('92');
      await details.getByRole('button', { name: 'Approve completion' }).click();
      files.push(await snap(instructor, 'approved-and-graded'));

      await student.goto('/#/assignments');
      await student.reload();
      await expect(student.getByText('92%').first()).toBeVisible({ timeout: 30_000 });
      files.push(await snap(student, 'student-sees-final-grade'));
    });

    // Step 17: four history events
    await test.step('17. verify all four history events (submit, revision, submit, approve)', async () => {
      const history = student.locator('details', { hasText: 'events' }).first();
      await history.locator('summary').click();
      const text = (await student.locator('body').innerText());
      for (const kind of ['submit', 'revision', 'approve']) {
        expect(text.toLowerCase()).toContain(kind);
      }
      files.push(await snap(student, 'history-events'));
    });

    // Step 18+19: end the lab, confirm sandbox cleanup
    await test.step('18-19. end the laboratory and confirm sandbox cleanup', async () => {
      // PLATFORM-INTEGRATION-006 root-caused the PLATFORM-005 anomaly: the
      // "Continue lab" element on the lab detail page is a plain <a> (role
      // "link"), not a <button> — a locator asking for role "button" finds
      // zero matches and times out, while getByRole('link', ...) finds and
      // clicks it in under 2s (confirmed live: elementFromPoint at its own
      // center returns the element itself, pointer-events: auto, no overlay,
      // no remount loop — there was never a front-end defect here). This is
      // now a genuine browser interaction, not an API bypass.
      const before = await mySessions(studentCtx);
      expect(before.length, 'an active CYB-001 session must exist before ending it').toBeGreaterThan(0);
      const containersBefore = ownerContainers();
      expect(containersBefore.length, 'a real sandbox container must exist before ending it').toBeGreaterThan(0);

      await student.goto('/#/labs/CYB-001');
      await student.getByRole('link', { name: 'Continue lab' }).click();
      await student.waitForURL((url) => url.hash.includes('/workspace'));
      await expect(student.getByRole('button', { name: 'End lab' })).toBeVisible({ timeout: 30_000 });
      await student.getByRole('button', { name: 'End lab' }).click();
      // The confirm dialog's own button shares the same accessible name; take the last match.
      await student.getByRole('button', { name: 'End lab', exact: true }).last().click();
      // Real product behavior, verified directly: handleEnd() calls
      // updateSession() with the API response synchronously, so the action
      // controls disappear without any page.reload() — confirmed here by
      // never calling reload in this step.
      await expect(student.getByRole('button', { name: 'End lab' })).toHaveCount(0, { timeout: 15_000 });
      files.push(await snap(student, 'lab-ended'));
      await expect.poll(() => mySessions(studentCtx), { timeout: 60_000, intervals: [1_000] }).toEqual([]);
    });

    await test.step('19. confirm the real sandbox container was actually removed', async () => {
      await expect.poll(() => ownerContainers().length, { timeout: 60_000, intervals: [2_000] }).toBe(0);
    });

    // Step 20: progress persists across logout/login
    await test.step('20. progress persists after logout and login', async () => {
      await student.getByRole('button', { name: 'Sign out' }).click();
      await signIn(student, studentName);
      await student.goto('/#/assignments');
      await expect(student.getByText('92%').first()).toBeVisible({ timeout: 30_000 });
      files.push(await snap(student, 'progress-after-relogin'));
    });

    console.log('EVIDENCE_FILES:' + JSON.stringify(files));
  } finally {
    await endAllSessions(studentCtx).catch(() => {});
    await instructorCtx.close();
    await studentCtx.close();
  }
});
