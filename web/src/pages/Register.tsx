import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardContent } from '../components/ui/Card';
import { Logo } from '../components/layout/Logo';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { authService } from '../services/auth.service';
import { useAuthStore } from '../store/authStore';

const registerSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
  confirmPassword: z.string(),
  firstName: z.string().min(2, 'Nome deve ter no mínimo 2 caracteres'),
  lastName: z.string().min(2, 'Sobrenome deve ter no mínimo 2 caracteres'),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Senhas não conferem",
  path: ["confirmPassword"],
});

type RegisterFormData = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((state) => state.setUser);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (data: RegisterFormData) => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await authService.register({
        email: data.email,
        password: data.password,
        firstName: data.firstName,
        lastName: data.lastName,
      });
      localStorage.setItem('access_token', response.access_token);
      setUser(response.user);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erro ao cadastrar');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-100),transparent)] px-4 py-10 dark:bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-950),transparent)]">
      <Card className="w-full max-w-md rounded-panel shadow-overlay">
        <CardHeader>
          <Logo className="justify-center text-xl" />
          <p className="text-center text-sm text-fg-subtle mt-2">Crie sua conta</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div className="rounded-control border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-950 dark:border-danger-800 dark:text-danger-200">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="firstName">Nome</Label>
                <Input
                  id="firstName"
                  placeholder="João"
                  {...register('firstName')}
                />
                {errors.firstName && <p className="text-xs text-danger-600 dark:text-danger-400">{errors.firstName.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Sobrenome</Label>
                <Input
                  id="lastName"
                  placeholder="Silva"
                  {...register('lastName')}
                />
                {errors.lastName && <p className="text-xs text-danger-600 dark:text-danger-400">{errors.lastName.message}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                placeholder="seu.email@exemplo.com"
                type="email"
                {...register('email')}
              />
              {errors.email && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                placeholder="••••••••"
                type="password"
                {...register('password')}
              />
              {errors.password && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.password.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirmar Senha</Label>
              <Input
                id="confirmPassword"
                placeholder="••••••••"
                type="password"
                {...register('confirmPassword')}
              />
              {errors.confirmPassword && <p className="text-sm text-danger-600 dark:text-danger-400">{errors.confirmPassword.message}</p>}
            </div>

            <Button type="submit" size="lg" className="w-full" loading={isLoading}>
              {isLoading ? 'Cadastrando...' : 'Cadastrar'}
            </Button>
          </form>

          <div className="mt-4 text-center text-sm text-fg-muted">
            Já tem uma conta?{' '}
            <Link to="/login" className="font-semibold text-primary-700 hover:underline dark:text-primary-400">
              Faça login
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
