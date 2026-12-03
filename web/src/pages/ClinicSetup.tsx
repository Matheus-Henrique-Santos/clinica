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
    <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-900 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-3 justify-center mb-2">
            <Building2 className="h-8 w-8 text-blue-600 dark:text-blue-400" />
          </div>
          <CardTitle className="text-center">Crie sua clínica</CardTitle>
          <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-2">
            Só o nome é obrigatório — o restante você pode completar depois.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700 dark:bg-red-950 dark:border-red-800 dark:text-red-200">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">Nome da clínica</Label>
              <Input id="name" placeholder="Clínica ZenFisio" {...register('name')} />
              {errors.name && <p className="text-sm text-red-600 dark:text-red-400">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" {...register('email')} />
              {errors.email && <p className="text-sm text-red-600 dark:text-red-400">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input id="phone" {...register('phone')} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Endereço</Label>
              <Input id="address" {...register('address')} />
            </div>

            <Button className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Criando...' : 'Criar clínica'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
