import { WEB, PW, visitor, check, shot, overflow, done } from './_browser.mjs';

for (const role of ['parent', 'teacher', 'student', 'admin']) {
  const { context, page } = await visitor({ width: 390, locale: role === 'parent' ? 'si' : 'en' });
  try {
    await page.goto(WEB + '/login');
    await page.locator('input[autocomplete="username"]').fill(role === 'student' ? 'SKH-2026-000001' : role + '@dev.skh.local');
    await page.locator('input[type=password]').fill(PW);
    await page.locator('input[type=password]').press('Enter');
    await page.waitForURL(WEB + '/' + role);
    await page.locator('main h1').first().waitFor();
    await page.waitForLoadState('networkidle');
    check(role + ' dashboard loads', !(await page.locator('main .alert-bad').count()) && !page.problems.length);
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // Charts measure their container after the resize, so wait for the layout to settle before judging it.
      await page.waitForTimeout(400);
      const wide = await overflow(page);
      check(role + ' fits ' + width, !wide.length, wide.join(' '));
      if (width === 390 || width === 1440) await shot(page, role + '-' + width);
    }
  } catch (err) {
    check(role + ' sign-in and dashboard', false, err.name + ' at ' + new URL(page.url()).pathname);
  } finally {
    await context.close();
  }
}
await done();
