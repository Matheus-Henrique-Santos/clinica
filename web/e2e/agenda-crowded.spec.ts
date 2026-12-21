import { expect, test } from '@playwright/test';
import { DEMO, login, shot, upcomingAppointment, video } from './support.ts';

interface Listed {
  id: string;
  patientName: string;
}

// Five appointments at the same hour: three cards and a "+2" for the rest.
test('the "+N" of a crowded hour does not cover the appointments', video('horario-lotado-na-agenda'), async ({ page }) => {
  const { patientName, day, cancel } = await upcomingAppointment();
  // The answer of the API with the booking repeated, instead of hiring five professionals.
  await page.route(/\/clinics\/[^/]+\/appointments\?/, async (route) => {
    const response = await route.fetch();
    const list = (await response.json()) as Listed[];
    const copies = list
      .filter((item) => item.patientName === patientName)
      .flatMap((item) => [1, 2, 3, 4].map((n) => ({ ...item, id: `${item.id}-${n}` })));
    await route.fulfill({ response, json: [...list, ...copies] });
  });

  await login(page, DEMO.reception);
  await page.goto('/appointments');
  const column = page.locator(`.fc-timegrid-col[data-date="${day}"]`);
  for (const view of ['Semana', 'Dia']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    for (let step = 0; step < 21 && !(await column.isVisible()); step++) {
      await page.getByRole('button', { name: 'Próximo período' }).click();
    }
    const more = column.locator('.fc-timegrid-more-link');
    await expect(more).toHaveText('+2');

    const link = (await more.boundingBox())!;
    const cards = column.locator('.ca-event', { hasText: patientName });
    await expect(cards).toHaveCount(3);
    for (const card of await cards.all()) {
      const box = (await card.boundingBox())!;
      expect(box.x + box.width, `${view}: o cartão termina antes do "+2"`).toBeLessThanOrEqual(link.x);
    }
    const edge = (await column.boundingBox())!;
    expect(link.x + link.width, `${view}: o "+2" fica dentro do dia`).toBeLessThanOrEqual(edge.x + edge.width);
    await shot(page, `agenda-cheia-${view.toLowerCase()}`);
  }

  await page.locator('.fc-timegrid-more-link').click();
  await expect(page.locator('.fc-popover').getByText(patientName)).toHaveCount(2);
  await cancel();
});
