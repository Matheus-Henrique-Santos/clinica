import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';
import { Textarea } from '../ui/Textarea';
import { patientsService } from '../../services/patients.service';
import { toast } from '../../store/toastStore';
import type { Patient } from '../../types';

const patientSchema = z.object({
  firstName: z.string().min(1, 'Nome obrigatório'),
  lastName: z.string().optional(),
  email: z.union([z.string().email('Email inválido'), z.literal('')]).optional(),
  cpf: z.string().optional(),
  dateOfBirth: z.string().optional(),
  phone: z.string().optional(),
  healthInsurance: z.string().optional(),
  emergencyContact: z.string().optional(),
  diagnosis: z.string().optional(),
});

type PatientFormData = z.infer<typeof patientSchema>;

export interface PatientFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  patient?: Patient | null;
  onSuccess: () => void;
}

export function PatientFormModal({ open, onClose, clinicId, patient, onSuccess }: PatientFormModalProps) {
  const isEditing = !!patient;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PatientFormData>({
    resolver: zodResolver(patientSchema),
  });

  useEffect(() => {
    if (open) {
      reset(
        patient
          ? {
              firstName: patient.firstName,
              lastName: patient.lastName || '',
              email: patient.email || '',
              cpf: patient.cpf || '',
              dateOfBirth: patient.dateOfBirth?.slice(0, 10) || '',
              phone: patient.phone || '',
              healthInsurance: patient.healthInsurance || '',
              emergencyContact: patient.emergencyContact || '',
              diagnosis: patient.diagnosis || '',
            }
          : {
              firstName: '',
              lastName: '',
              email: '',
              cpf: '',
              dateOfBirth: '',
              phone: '',
              healthInsurance: '',
              emergencyContact: '',
              diagnosis: '',
            }
      );
    }
  }, [open, patient, reset]);

  const onSubmit = async (form: PatientFormData) => {
    // The API validates "" as a (malformed) email or date. New patients
    // simply omit blank fields; on edit a blank field is sent as null so
    // that clearing a wrong phone or email actually removes it.
    const data = withoutBlanks(form);
    try {
      if (isEditing && patient) {
        await patientsService.update(clinicId, patient.id, blanksAsNull(form));
        toast.success('Paciente atualizado com sucesso');
      } else {
        const result = await patientsService.create(clinicId, data);
        toast.success(
          'Paciente criado com sucesso',
          result.tempPassword
            ? `Senha temporária de acesso: ${result.tempPassword}`
            : data.email
              ? 'Conta já existente foi vinculada como paciente.'
              : 'Cadastro parcial — complete os dados quando possível.'
        );
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(
        isEditing ? 'Erro ao atualizar paciente' : 'Erro ao criar paciente',
        err.response?.data?.message?.toString() || 'Tente novamente'
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar Paciente' : 'Novo Paciente'}
      description={
        isEditing
          ? undefined
          : 'Só o nome é obrigatório — complete o restante depois. Se informar email, criamos um acesso automaticamente.'
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">Nome</Label>
            <Input id="firstName" {...register('firstName')} />
            {errors.firstName && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.firstName.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">Sobrenome</Label>
            <Input id="lastName" {...register('lastName')} />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email (opcional)</Label>
          <Input id="email" type="email" placeholder="Deixe em branco se ainda não tiver" {...register('email')} />
          {errors.email && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.email.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="cpf">CPF</Label>
            <Input id="cpf" placeholder="00000000000" {...register('cpf')} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dateOfBirth">Data de Nascimento</Label>
            <Input id="dateOfBirth" type="date" {...register('dateOfBirth')} />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="phone">Telefone</Label>
          <Input id="phone" {...register('phone')} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="healthInsurance">Convênio</Label>
            <Input id="healthInsurance" {...register('healthInsurance')} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="emergencyContact">Contato de Emergência</Label>
            <Input id="emergencyContact" {...register('emergencyContact')} />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="diagnosis">Diagnóstico / Observações Clínicas</Label>
          <Textarea id="diagnosis" rows={3} placeholder="Pode preencher depois, a qualquer momento" {...register('diagnosis')} />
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

function withoutBlanks<T extends Record<string, unknown>>(values: T): T {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => !(typeof value === 'string' && value.trim() === '')),
  ) as T;
}

function blanksAsNull<T extends Record<string, unknown>>(values: T): { [K in keyof T]: T[K] | null } {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, typeof value === 'string' && value.trim() === '' ? null : value]),
  ) as { [K in keyof T]: T[K] | null };
}
