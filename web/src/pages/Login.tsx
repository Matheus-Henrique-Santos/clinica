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

const loginSchema = z.object({
  login: z.string().trim().min(1, 'Informe o usuário ou e-mail'),
  password: z.string().min(1, 'Informe a senha'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((state) => state.setUser);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormData) => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await authService.login(data);
      localStorage.setItem('access_token', response.access_token);
      setUser(response.user);
      navigate('/dashboard');
    } catch (err: any) {
      const message = err.response?.data?.message;
      setError((Array.isArray(message) ? message.join(' ') : message) || 'Erro ao fazer login');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-100),transparent)] px-4 py-10 dark:bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-950),transparent)]">
      <Card className="w-full max-w-md rounded-panel shadow-overlay">
        <CardHeader>
          <Logo className="justify-center text-xl" />
          <p className="text-center text-sm text-fg-subtle mt-2">Faça login na sua conta</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div role="alert" className="rounded-control border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-950 dark:border-danger-800 dark:text-danger-200">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="login">Usuário ou e-mail</Label>
              <Input
                id="login"
                placeholder="usuário ou e-mail"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={errors.login ? true : undefined}
                aria-describedby={errors.login ? 'login-error' : undefined}
                {...register('login')}
              />
              {errors.login && <p id="login-error" className="text-sm text-danger-600 dark:text-danger-400">{errors.login.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                placeholder="••••••••"
                type="password"
                autoComplete="current-password"
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              {errors.password && <p id="password-error" className="text-sm text-danger-600 dark:text-danger-400">{errors.password.message}</p>}
            </div>

            <Button type="submit" size="lg" className="w-full" loading={isLoading}>
              {isLoading ? 'Entrando...' : 'Entrar'}
            </Button>
          </form>

          <div className="mt-4 text-center text-sm text-fg-muted">
            Não tem uma conta?{' '}
            <Link to="/register" className="font-semibold text-primary-700 hover:underline dark:text-primary-400">
              Cadastre-se
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
