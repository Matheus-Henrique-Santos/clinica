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
import { evolutionsService } from '../../services/evolutions.service';
import { appointmentsService } from '../../services/appointments.service';
import { patientsService } from '../../services/patients.service';
import { toast } from '../../store/toastStore';
import type { Evolution } from '../../types';

const evolutionSchema = z.object({
  appointmentId: z.string().min(1, 'Selecione uma consulta'),
  evolutionDate: z.string().min(1, 'Data obrigatória'),
  findings: z.string().optional(),
  diagnosis: z.string().optional(),
  treatment: z.string().optional(),
  notes: z.string().optional(),
});

type EvolutionFormData = z.infer<typeof evolutionSchema>;

export interface EvolutionFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  evolution?: Evolution | null;
  onSuccess: () => void;
}

export function EvolutionFormModal({ open, onClose, clinicId, evolution, onSuccess }: EvolutionFormModalProps) {
  const isEditing = !!evolution;

  const { data: appointments } = useQuery({
    queryKey: ['appointments-for-evolution', clinicId],
    queryFn: () => appointmentsService.list(clinicId),
    enabled: !!clinicId && open && !isEditing,
  });

  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId && open && !isEditing,
  });

  const patientNameById = new Map(patients?.map((p) => [p.id, `${p.firstName} ${p.lastName || ''}`.trim()]));
  const appointmentsWithPatient = appointments?.filter((a) => a.patientId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EvolutionFormData>({
    resolver: zodResolver(evolutionSchema),
  });

  useEffect(() => {
    if (open) {
      reset(
        evolution
          ? {
              appointmentId: evolution.appointmentId,
              evolutionDate: evolution.evolutionDate.toString().slice(0, 10),
              findings: evolution.findings || '',
              diagnosis: evolution.diagnosis || '',
              treatment: evolution.treatment || '',
              notes: evolution.notes || '',
            }
          : {
              appointmentId: '',
              evolutionDate: new Date().toISOString().split('T')[0],
              findings: '',
              diagnosis: '',
              treatment: '',
              notes: '',
            }
      );
    }
  }, [open, evolution, reset]);

  const onSubmit = async (data: EvolutionFormData) => {
    try {
      if (isEditing && evolution) {
        await evolutionsService.update(clinicId, evolution.id, {
          evolutionDate: new Date(data.evolutionDate),
          findings: data.findings,
          diagnosis: data.diagnosis,
          treatment: data.treatment,
          notes: data.notes,
        });
        toast.success('Prontuário atualizado com sucesso');
      } else {
        const appointment = appointmentsWithPatient?.find((a) => a.id === data.appointmentId);
        if (!appointment || !appointment.patientId) {
          toast.error('Consulta inválida', 'Selecione uma consulta com paciente definido');
          return;
        }

        await evolutionsService.create(clinicId, {
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          professionalId: appointment.professionalId,
          evolutionDate: new Date(data.evolutionDate),
          findings: data.findings,
          diagnosis: data.diagnosis,
          treatment: data.treatment,
          notes: data.notes,
        });
        toast.success('Prontuário criado com sucesso');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(
        isEditing ? 'Erro ao atualizar prontuário' : 'Erro ao criar prontuário',
        err.response?.data?.message?.toString() || 'Tente novamente'
      );
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={isEditing ? 'Editar Prontuário' : 'Novo Prontuário'} className="max-w-2xl">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {!isEditing && (
          <div className="space-y-2">
            <Label htmlFor="appointmentId">Consulta</Label>
            <select
              id="appointmentId"
              {...register('appointmentId')}
              className="w-full h-10 px-3 py-2 border border-slate-200 rounded-md text-sm dark:bg-slate-950 dark:border-slate-800"
            >
              <option value="">Selecione...</option>
              {appointmentsWithPatient?.map((a) => (
                <option key={a.id} value={a.id}>
                  {new Date(a.startTime).toLocaleString('pt-BR')} — {patientNameById.get(a.patientId!) || 'Paciente'}
                </option>
              ))}
            </select>
            {errors.appointmentId && <p className="text-sm text-red-600 dark:text-red-400">{errors.appointmentId.message}</p>}
            {appointmentsWithPatient?.length === 0 && (
              <p className="text-sm text-amber-600 dark:text-amber-400">
                Nenhuma consulta com paciente definido encontrada. Vincule um paciente ao agendamento primeiro.
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="evolutionDate">Data da Evolução</Label>
          <Input id="evolutionDate" type="date" {...register('evolutionDate')} />
          {errors.evolutionDate && <p className="text-sm text-red-600 dark:text-red-400">{errors.evolutionDate.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="findings">Achados</Label>
          <Textarea id="findings" rows={2} {...register('findings')} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="diagnosis">Diagnóstico</Label>
          <Textarea id="diagnosis" rows={2} {...register('diagnosis')} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="treatment">Tratamento</Label>
          <Textarea id="treatment" rows={2} {...register('treatment')} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Observações</Label>
          <Textarea id="notes" rows={2} {...register('notes')} />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
