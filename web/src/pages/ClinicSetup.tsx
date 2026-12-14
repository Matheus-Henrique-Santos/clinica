import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { clinicsService } from '../services/clinics.service';
import { useAuth } from '../hooks/useAuth';
import { toast } from '../store/toastStore';

const clinicSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  email: z.union([z.string().email('Email inválido'), z.literal('')]).optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
});

type ClinicFormData = z.infer<typeof clinicSchema>;

export function ClinicSetupPage() {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClinicFormData>({
    resolver: zodResolver(clinicSchema),
  });

  const onSubmit = async (data: ClinicFormData) => {
    try {
      setError(null);
      await clinicsService.create(data);
      await refreshUser();
      toast.success('Clínica criada com sucesso!');
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.message?.toString() || 'Erro ao criar clínica');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-100),transparent)] px-4 py-10 dark:bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-950),transparent)]">
      <Card className="w-full max-w-md rounded-panel shadow-overlay">
        <CardHeader>
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300">
            <Building2 className="size-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-center">Crie sua clínica</CardTitle>
          <p className="text-center text-sm text-fg-subtle mt-2">
            Só o nome é obrigatório — o restante você pode completar depois.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div className="rounded-control border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-950 dark:border-danger-800 dark:text-danger-200">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">Nome da clínica</Label>
              <Input id="name" placeholder="Clínica controlador_agendas" {...register('name')} />
              {errors.name && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" {...register('email')} />
              {errors.email && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input id="phone" {...register('phone')} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Endereço</Label>
              <Input id="address" {...register('address')} />
            </div>

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              {isSubmitting ? 'Criando...' : 'Criar clínica'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
