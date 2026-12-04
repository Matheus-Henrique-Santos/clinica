import { describe, expect, it } from 'vitest';
import { AppointmentStatus } from '../../../types';
import type { Appointment, Patient, Professional } from '../../../types';
import {
  apiErrorMessage,
  businessHoursOf,
  closedDays,
  freeSlotWindow,
  matchesPatient,
  PROFESSIONAL_COLORS,
  professionalColorMap,
  toAppointmentEvent,
  toHolidayEvents,
  touchesClosedDay,
  visibleHours,
} from '../agendaModel';

const professional = (id: string, extra: Partial<Professional> = {}): Professional => ({
  id,
  clinicId: 'c',
  firstName: 'Ana',
  lastName: 'Souza',
  specialty: 'Fisioterapia',
  isActive: true,
  ...extra,
});

const patient: Patient = { id: 'pat-1', clinicId: 'c', firstName: 'João', lastName: 'Araújo', cpf: '123.456.789-09', phone: '(11) 98888-7777', isActive: true };

const appointment = (status: AppointmentStatus, extra: Partial<Appointment> = {}): Appointment => ({
  id: 'a-1',
  clinicId: 'c',
  professionalId: 'pro-1',
  patientId: 'pat-1',
  startTime: new Date('2027-03-01T12:00:00Z'),
  endTime: new Date('2027-03-01T13:00:00Z'),
  status,
  isActive: true,
  createdAt: new Date(),
  ...extra,
});

const lookups = {
  patients: new Map([[patient.id, patient]]),
  professionals: new Map([['pro-1', professional('pro-1')]]),
  colors: new Map([['pro-1', '#6d28d9']]),
};

describe('toAppointmentEvent', () => {
  it('uses the patient name, the professional color and a status class', () => {
    const event = toAppointmentEvent(appointment(AppointmentStatus.CONFIRMED), lookups);
    expect(event).toMatchObject({
      id: 'a-1',
      title: 'João Araújo',
      color: '#6d28d9',
      editable: true,
      classNames: ['zf-event', 'zf-event--confirmed'],
    });
    expect(event.extendedProps).toMatchObject({ professionalName: 'Ana Souza' });
  });

  it.each([AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW])(
    'locks %s appointments against dragging',
    (status) => {
      expect(toAppointmentEvent(appointment(status), lookups).editable).toBe(false);
    },
  );

  it('labels a booking without patient as a pending contact', () => {
    expect(toAppointmentEvent(appointment(AppointmentStatus.PENDING, { patientId: undefined }), lookups).title).toBe(
      'Contato pendente',
    );
  });
});

describe('holidays', () => {
  const holidays = [
    { date: '2027-02-08', name: 'Carnaval', type: 'optional' as const, closed: false, source: 'national' as const },
    { date: '2027-04-21', name: 'Tiradentes', type: 'national' as const, closed: true, source: 'national' as const },
  ];

  it('shades only closed days and labels every holiday', () => {
    expect(toHolidayEvents(holidays).map((e) => [e.title, e.display, e.classNames])).toEqual([
      ['Carnaval', 'background', ['zf-holiday', 'zf-holiday--open']],
      ['Tiradentes', 'background', ['zf-holiday', 'zf-holiday--closed']],
    ]);
    expect([...closedDays(holidays)]).toEqual(['2027-04-21']);
  });

  it('detects ranges that touch a closed day, including ones crossing midnight', () => {
    const closed = new Set(['2027-04-21']);
    expect(touchesClosedDay(new Date(2027, 3, 21, 9), new Date(2027, 3, 21, 10), closed)).toBe(true);
    expect(touchesClosedDay(new Date(2027, 3, 20, 23), new Date(2027, 3, 21, 1), closed)).toBe(true);
    expect(touchesClosedDay(new Date(2027, 3, 20, 9), new Date(2027, 3, 21, 0), closed)).toBe(false);
  });
});

describe('freeSlotWindow', () => {
  const today = new Date(2027, 2, 10, 15, 30);

  it('never searches the past', () => {
    expect(freeSlotWindow({ start: new Date(2027, 2, 7), end: new Date(2027, 2, 14) }, today)).toEqual({
      from: '2027-03-10',
      days: 4,
    });
  });

  it('covers a future month up to the 60-day search limit', () => {
    expect(freeSlotWindow({ start: new Date(2027, 3, 1), end: new Date(2027, 5, 15) }, today)).toEqual({
      from: '2027-04-01',
      days: 60,
    });
  });

  it('returns nothing for a window entirely in the past', () => {
    expect(freeSlotWindow({ start: new Date(2027, 1, 1), end: new Date(2027, 1, 8) }, today)).toBeNull();
  });
});

describe('working hours', () => {
  it('pads the visible grid around the earliest start and latest end', () => {
    expect(
      visibleHours([
        professional('a', { workStartTime: '08:00', workEndTime: '12:00' }),
        professional('b', { workSchedule: { monday: { start: '13:00', end: '18:30' } } }),
      ]),
    ).toEqual({ slotMinTime: '07:00:00', slotMaxTime: '20:00:00' });
    expect(visibleHours([])).toEqual({ slotMinTime: '07:00:00', slotMaxTime: '20:00:00' });
    expect(visibleHours([professional('a', { workStartTime: '05:00', workEndTime: '23:00' })])).toEqual({
      slotMinTime: '06:00:00',
      slotMaxTime: '22:00:00',
    });
  });

  it('reads business hours like the API: work days with per-day overrides', () => {
    expect(
      businessHoursOf(
        professional('a', {
          workDays: ['monday', 'Friday', 'funday'],
          workStartTime: '08:00',
          workEndTime: '17:00',
          workSchedule: { friday: { start: '08:00', end: '12:00' }, saturday: { start: '08:00', end: '12:00' } },
        }),
      ),
    ).toEqual([
      { daysOfWeek: [1], startTime: '08:00', endTime: '17:00' },
      { daysOfWeek: [5], startTime: '08:00', endTime: '12:00' },
    ]);
    expect(businessHoursOf(professional('a'))).toBeUndefined();
  });
});

describe('helpers', () => {
  it('keeps a professional color when the list order changes', () => {
    const a = professional('a');
    const b = professional('b');
    expect(professionalColorMap([a, b]).get('b')).toBe(professionalColorMap([b, a]).get('b'));
    expect(professionalColorMap([a]).get('a')).toBe(PROFESSIONAL_COLORS[0]);
  });

  it('finds patients by accent-free name, CPF or phone digits', () => {
    expect(matchesPatient(patient, 'joao ara')).toBe(true);
    expect(matchesPatient(patient, '12345678909')).toBe(true);
    expect(matchesPatient(patient, '98888')).toBe(true);
    expect(matchesPatient(patient, 'maria')).toBe(false);
    expect(matchesPatient(patient, '12')).toBe(false);
  });

  it('flattens API validation messages', () => {
    expect(apiErrorMessage({ response: { data: { message: ['a', 'b'] } } })).toBe('a · b');
    expect(apiErrorMessage({ response: { data: { message: 'Sem vaga' } } })).toBe('Sem vaga');
    expect(apiErrorMessage(new Error('x'), 'Falhou')).toBe('Falhou');
  });
});
