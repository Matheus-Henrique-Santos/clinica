import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, LogOut } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Logo } from '../components/layout/Logo';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { Field } from '../components/ui/Field';
import { FormError } from '../components/ui/FormError';
import { Input } from '../components/ui/Input';
import { apiErrorMessage } from '../components/agenda/agendaModel';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/auth.service';
import { useAuthStore } from '../store/authStore';
import { toast } from '../store/toastStore';
import { newPassword } from '../utils/password';

/** `kind` names the password being replaced: the user's own, or the temporary one handed out by the owner. */
function passwordSchema(kind: 'atual' | 'provisória') {
  return z
    .object({
      current: z.string().min(1, `Informe a senha ${kind}`),
      next: newPassword,
      repeated: z.string(),
    })
    .refine((data) => data.next === data.repeated, { path: ['repeated'], message: 'As senhas não conferem' })
    .refine((data) => data.next !== data.current, { path: ['next'], message: `Escolha uma senha diferente da ${kind}` });
}

type FormData = z.infer<ReturnType<typeof passwordSchema>>;

/**
 * Changes one's own password. Whoever signs in with the one the clinic owner
 * handed out lands here and gets nowhere else until it is done.
 */
export function ChangePasswordPage() {
  const { user, logout } = useAuth();
  const first = !!user?.mustChangePassword;

  if (!first) {
    return (
      <div>
        <PageHeader title="Trocar senha" icon={KeyRound} />
        <Card className="max-w-md">
          <CardContent className="pt-6">
            <p className="mb-4 text-sm text-fg-muted">As sessões abertas em outros aparelhos são encerradas.</p>
            <PasswordForm kind="atual" submitLabel="Trocar senha" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-100),transparent)] px-4 py-10 dark:bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-950),transparent)]">
      <Card className="w-full max-w-md rounded-panel shadow-overlay">
        <CardHeader>
          <Logo className="justify-center text-xl" />
          <h1 className="mt-2 text-center text-lg font-semibold text-fg">Crie a sua senha</h1>
          <p className="text-center text-sm text-fg-subtle">
            Olá, {user.firstName}. A senha que você recebeu é provisória e outra pessoa a conhece. Escolha uma só sua
            para continuar.
          </p>
        </CardHeader>
        <CardContent>
          <PasswordForm kind="provisória" submitLabel="Salvar e entrar" />
          <Button variant="ghost" className="mt-2 w-full" onClick={logout}>
            <LogOut aria-hidden="true" />
            Sair
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

function PasswordForm({ kind, submitLabel }: { kind: 'atual' | 'provisória'; submitLabel: string }) {
  const currentLabel = kind === 'atual' ? 'Senha atual' : 'Senha provisória';
  const email = useAuthStore((state) => state.user?.email ?? '');
  const navigate = useNavigate();
  const setUser = useAuthStore((state) => state.setUser);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(passwordSchema(kind)), defaultValues: { current: '', next: '', repeated: '' } });

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    try {
      const { access_token, user } = await authService.changePassword(data.current, data.next);
      localStorage.setItem('access_token', access_token);
      setUser(user);
      toast.success('Senha trocada');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <FormError message={submitError} />
      {/* For the password manager to update the right account. */}
      <input type="text" autoComplete="username" value={email} readOnly hidden />
      <Field label={currentLabel} error={errors.current?.message} required>
        <Input type="password" autoComplete="current-password" {...register('current', { deps: ['next'] })} />
      </Field>
      <Field label="Nova senha" hint="No mínimo 8 caracteres." error={errors.next?.message} required>
        <Input type="password" autoComplete="new-password" {...register('next', { deps: ['repeated'] })} />
      </Field>
      <Field label="Repita a nova senha" error={errors.repeated?.message} required>
        <Input type="password" autoComplete="new-password" {...register('repeated')} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
