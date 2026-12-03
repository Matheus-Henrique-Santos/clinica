import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';
import { Textarea } from '../ui/Textarea';
import { appointmentsService } from '../../services/appointments.service';
import { patientsService } from '../../services/patients.service';
import { professionalsService } from '../../services/professionals.service';
import { toast } from '../../store/toastStore';
import type { Appointment } from '../../types';

const appointmentSchema = z.object({
  patientId: z.string().optional(),
  professionalId: z.string().min(1, 'Selecione um profissional'),
  date: z.string().min(1, 'Data obrigatória'),
  startTime: z.string().min(1, 'Horário de início obrigatório'),
  durationMinutes: z.string().min(1, 'Duração obrigatória'),
  notes: z.string().optional(),
});

type AppointmentFormData = z.infer<typeof appointmentSchema>;

function toLocalDateParts(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export interface AppointmentFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  appointment?: Appointment | null;
  onSuccess: () => void;
}

export function AppointmentFormModal({ open, onClose, clinicId, appointment, onSuccess }: AppointmentFormModalProps) {
  const isEditing = !!appointment;
  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId && open,
  });

  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId && open,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AppointmentFormData>({
    resolver: zodResolver(appointmentSchema),
  });

  useEffect(() => {
    if (open) {
      if (appointment) {
        const start = new Date(appointment.startTime);
        const durationMinutes = Math.round(
          (new Date(appointment.endTime).getTime() - start.getTime()) / 60000
        );
        const { date, time } = toLocalDateParts(start);
        reset({
          patientId: appointment.patientId || '',
          professionalId: appointment.professionalId,
          date,
          startTime: time,
          durationMinutes: String(durationMinutes),
          notes: appointment.notes || '',
        });
      } else {
        reset({
          patientId: '',
          professionalId: '',
          date: toLocalDateParts(new Date()).date,
          startTime: '09:00',
          durationMinutes: '60',
          notes: '',
        });
      }
    }
  }, [open, appointment, reset]);

  const onSubmit = async (data: AppointmentFormData) => {
    try {
      const startTime = new Date(`${data.date}T${data.startTime}:00`);
      const endTime = new Date(startTime.getTime() + Number(data.durationMinutes) * 60000);

      if (isEditing && appointment) {
        await appointmentsService.update(clinicId, appointment.id, {
          patientId: data.patientId || undefined,
          professionalId: data.professionalId,
          startTime,
          endTime,
          notes: data.notes,
        });
        toast.success('Agendamento atualizado com sucesso');
      } else {
        await appointmentsService.create({
          clinicId,
          patientId: data.patientId || undefined,
          professionalId: data.professionalId,
          startTime,
          endTime,
          notes: data.notes,
        });
        toast.success('Agendamento criado com sucesso');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(
        isEditing ? 'Erro ao atualizar agendamento' : 'Erro ao criar agendamento',
        err.response?.data?.message?.toString() || 'Tente novamente'
      );
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? 'Editar Agendamento' : 'Novo Agendamento'}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="patientId">Paciente (opcional)</Label>
          <select
            id="patientId"
            {...register('patientId')}
            className="w-full h-10 px-3 py-2 border border-slate-200 rounded-md text-sm dark:bg-slate-950 dark:border-slate-800"
          >
            <option value="">Sem paciente definido (ex: contato via WhatsApp)</option>
            {patients?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.firstName} {p.lastName}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="professionalId">Profissional</Label>
          <select
            id="professionalId"
            {...register('professionalId')}
            className="w-full h-10 px-3 py-2 border border-slate-200 rounded-md text-sm dark:bg-slate-950 dark:border-slate-800"
          >
            <option value="">Selecione...</option>
            {professionals?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.firstName} {p.lastName} — {p.specialty}
              </option>
            ))}
          </select>
          {errors.professionalId && <p className="text-sm text-red-600 dark:text-red-400">{errors.professionalId.message}</p>}
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="date">Data</Label>
            <Input id="date" type="date" {...register('date')} />
            {errors.date && <p className="text-sm text-red-600 dark:text-red-400">{errors.date.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="startTime">Horário</Label>
            <Input id="startTime" type="time" {...register('startTime')} />
            {errors.startTime && <p className="text-sm text-red-600 dark:text-red-400">{errors.startTime.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="durationMinutes">Duração (min)</Label>
            <Input id="durationMinutes" type="number" step={15} {...register('durationMinutes')} />
            {errors.durationMinutes && <p className="text-sm text-red-600 dark:text-red-400">{errors.durationMinutes.message}</p>}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Comentários</Label>
          <Textarea
            id="notes"
            rows={2}
            placeholder="Ex: agendado pelo WhatsApp, aguardando confirmação de dados do paciente..."
            {...register('notes')}
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Salvando...' : 'Agendar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
