import { expect, test } from '@playwright/test';
import { DEMO, login, shot, upcomingAppointment, video } from './support.ts';

// A receptionist whose laptop is set to Manaus (one hour behind São Paulo)
// still sees and edits the clinic's agenda on the clinic's clock.
test.use({ timezoneId: 'America/Manaus' });

test('the agenda and the appointment form follow the clinic clock, not the browser', video('agenda-no-fuso-da-clinica'), async ({ page }) => {
  const { patientName, day, hour, cancel } = await upcomingAppointment();
  await login(page, DEMO.reception);
  await page.goto('/appointments');
  await page.getByRole('button', { name: 'Lista' }).click();

  const row = page.locator('.fc-list-event', { hasText: patientName });
  for (let week = 0; week < 3 && !(await row.isVisible()); week++) {
    await page.getByRole('button', { name: 'Próximo período' }).click();
    await page.waitForLoadState('networkidle');
  }
  await expect(row).toContainText(`${hour}:00`);

  await row.getByText(patientName).click();
  const details = page.getByRole('dialog');
  await expect(details).toContainText(`${hour}:00`);
  await shot(page, 'agenda-detalhes');
  await details.getByRole('button', { name: 'Editar' }).click();

  const form = page.getByRole('dialog', { name: 'Editar agendamento' });
  await expect(form.locator('input#date')).toHaveValue(day);
  await expect(form.locator('input#startTime')).toHaveValue(`${hour}:00`);
  await shot(page, 'agenda-editar');
  await cancel();
});
