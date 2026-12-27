import { describe, expect, it } from 'vitest';
import { AppointmentStatus } from '../../../types';
import type { Appointment, Patient, Professional } from '../../../types';
import {
  agendaLink,
  apiErrorMessage,
  businessHoursOf,
  closedDays,
  freeSlotWindow,
  matchesPatient,
  PROFESSIONAL_COLORS,
  professionalColorMap,
  readAgendaFocus,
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
  patientName: 'João Araújo',
  startTime: new Date('2027-03-01T12:00:00Z'),
  endTime: new Date('2027-03-01T13:00:00Z'),
  status,
  isActive: true,
  createdAt: new Date(),
  ...extra,
});

const lookups = {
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
      classNames: ['ca-event', 'ca-event--confirmed'],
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
      ['Carnaval', 'background', ['ca-holiday', 'ca-holiday--open']],
      ['Tiradentes', 'background', ['ca-holiday', 'ca-holiday--closed']],
    ]);
    expect([...closedDays(holidays)]).toEqual(['2027-04-21']);
  });

  it('detects ranges that touch a closed day, including ones crossing midnight', () => {
    const closed = new Set(['2027-04-21']);
    const sp = (wall: string) => new Date(`${wall}-03:00`);
    expect(touchesClosedDay(sp('2027-04-21T09:00'), sp('2027-04-21T10:00'), closed)).toBe(true);
    expect(touchesClosedDay(sp('2027-04-20T23:00'), sp('2027-04-21T01:00'), closed)).toBe(true);
    expect(touchesClosedDay(sp('2027-04-20T09:00'), sp('2027-04-21T00:00'), closed)).toBe(false);
  });

  it('reads closed days on the clinic clock, whatever the browser zone', () => {
    const closed = new Set(['2027-04-21']);
    const original = process.env.TZ;
    try {
      // 22:00 on the 20th in São Paulo is already the 21st in Tokyo and in UTC.
      for (const tz of ['UTC', 'Asia/Tokyo', 'America/Manaus']) {
        process.env.TZ = tz;
        expect(touchesClosedDay(new Date('2027-04-21T01:00:00Z'), new Date('2027-04-21T02:00:00Z'), closed)).toBe(false);
        expect(touchesClosedDay(new Date('2027-04-21T03:00:00Z'), new Date('2027-04-21T04:00:00Z'), closed)).toBe(true);
      }
    } finally {
      process.env.TZ = original;
    }
  });
});

describe('freeSlotWindow', () => {
  // FullCalendar reports the visible range as the clinic's midnights.
  const midnight = (date: string) => new Date(`${date}T00:00:00-03:00`);
  const today = new Date('2027-03-10T15:30:00-03:00');

  it('never searches the past', () => {
    expect(freeSlotWindow({ start: midnight('2027-03-07'), end: midnight('2027-03-14') }, today)).toEqual({
      from: '2027-03-10',
      days: 4,
    });
  });

  it('covers a future month up to the 60-day search limit', () => {
    expect(freeSlotWindow({ start: midnight('2027-04-01'), end: midnight('2027-06-15') }, today)).toEqual({
      from: '2027-04-01',
      days: 60,
    });
  });

  it('returns nothing for a window entirely in the past', () => {
    expect(freeSlotWindow({ start: midnight('2027-02-01'), end: midnight('2027-02-08') }, today)).toBeNull();
  });

  it('starts at the clinic\'s today even when the browser is already on tomorrow', () => {
    // 23:30 on the 10th in São Paulo is the 11th in UTC.
    const lateEvening = new Date('2027-03-11T02:30:00Z');
    expect(freeSlotWindow({ start: midnight('2027-03-07'), end: midnight('2027-03-14') }, lateEvening)).toEqual({
      from: '2027-03-10',
      days: 4,
    });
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

describe('apiErrorMessage', () => {
  it('shows the reason the API gives, and never the English text of an unexpected failure', () => {
    const failure = (status: number, message: unknown) => ({ response: { status, data: { message } } });
    expect(apiErrorMessage(failure(409, 'Horário indisponível'))).toBe('Horário indisponível');
    expect(apiErrorMessage(failure(400, ['Nome', 'E-mail']))).toBe('Nome · E-mail');
    expect(apiErrorMessage(failure(503, 'Serviço de agenda indisponível'))).toBe('Serviço de agenda indisponível');
    expect(apiErrorMessage(failure(500, 'Internal server error'))).toBe('Tente novamente');
  });
});

describe('links into the agenda', () => {
  const pro = '6f1c1d3e-2b4a-4c5d-8e9f-0a1b2c3d4e5f';
  const booked = '0d9e8f7a-6b5c-4d3e-9f2a-1b0c9d8e7f6a';

  it('round-trips a day, a professional and a session', () => {
    const href = agendaLink({ date: '2090-01-12', professionalId: pro, appointmentId: booked });
    expect(href).toBe(`/appointments?date=2090-01-12&professional=${pro}&appointment=${booked}`);
    expect(readAgendaFocus(new URL(href, 'http://x').searchParams)).toEqual({
      date: '2090-01-12',
      professionalId: pro,
      appointmentId: booked,
    });
    expect(agendaLink({})).toBe('/appointments');
  });

  it('drops what is not a real day or an id', () => {
    expect(readAgendaFocus(new URLSearchParams('date=2090-02-30&professional=../x&appointment=1'))).toEqual({
      date: undefined,
      professionalId: undefined,
      appointmentId: undefined,
    });
    expect(readAgendaFocus(new URLSearchParams('date=12/01/2090')).date).toBeUndefined();
    expect(readAgendaFocus(new URLSearchParams('date=2088-02-29')).date).toBe('2088-02-29');
  });
});
