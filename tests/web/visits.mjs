import { visitor, check, signInPage, shot, overflow, done } from './_browser.mjs';
const { context, page } = await visitor({ width: 390 });
try {
  await signInPage(page, 'admin@dev.skh.local', '/visits');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const field = (name) => page.getByLabel(name, { exact: true });
  const quick = page.locator('.visit-quick-row .btn');
  await quick.first().waitFor();
  check('six purpose buttons', (await quick.count()) === 6 && (await quick.evaluateAll((b) => b.every((x) => !x.disabled))));
  await page.locator('.visit-quick-row').nth(1).getByRole('button', { name: 'Departure', exact: true }).click();
  check(
    'departure button picks practical',
    (await page.locator('.visit-fields select').first().locator('option:checked').textContent()) === 'Practical session' &&
      (await page.locator('.visit-quick-row').nth(1).locator('[aria-pressed="true"]').count()) === 1,
  );
  await page.locator('.visit-fields select').first().selectOption({ label: 'Practical session' });
  await field('Location').fill('Practice room');
  await field('Student name, ID or QR').fill('SKH-2026-000001');
  await button('Find student').click();
  await page.getByRole('button', { name: /Sample Student One/ }).click();
  await field('Reason (at least 3 characters)').fill('Test card unavailable');
  await button('Confirm arrival').click();
  await page
    .getByText(/Arrival recorded/)
    .first()
    .waitFor();
  check('manual practical arrival', true);
  await button('Live presence').click();
  await page
    .locator('tbody')
    .getByText(/Sample Student One/)
    .waitFor();
  check('live view shows arrival', true);
  for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const wide = await overflow(page);
    check('presence fits ' + width, !wide.length, wide.join(' '));
    if ([390, 1440].includes(width)) await shot(page, 'presence-' + width);
  }
  await button('Visit history').click();
  await page
    .locator('tbody')
    .getByText(/Sample Student One/)
    .waitFor();
  const download = page.waitForEvent('download');
  await button('Download CSV').click();
  check('downloads CSV', (await download).suggestedFilename().endsWith('.csv'));
  await button('Visit settings').click();
  await field('Closing time').waitFor();
  check('templates editable', (await page.locator('textarea').count()) === 6);
  check('no application errors', !page.problems.length);
  const family = await visitor({ width: 390 });
  try {
    await signInPage(family.page, 'parent@dev.skh.local', '/parent/attendance');
    await family.page
      .getByText(/Inside · Practical session/)
      .first()
      .waitFor();
    check('parent sees current practical visit', true);
    await shot(family.page, 'parent-visit');
  } finally {
    await family.context.close();
  }
} catch (e) {
  console.log(
    'route',
    new URL(page.url()).pathname,
    await page
      .locator('main')
      .innerText()
      .then((t) => t.slice(0, 170)),
  );
  check('visits flow', false, e.message.split('\n').slice(0, 4).join(' '));
} finally {
  await context.close();
  await done();
}
