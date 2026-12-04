import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { buttonVariants } from '../components/ui/buttonVariants';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <span className="mb-6 flex size-16 items-center justify-center rounded-3xl bg-accent-50 text-accent-600 dark:bg-accent-950 dark:text-accent-300">
        <Compass className="size-8" aria-hidden="true" />
      </span>
      <h1 className="text-5xl font-bold tracking-tight text-fg">404</h1>
      <p className="mt-2 text-fg-muted">Não encontramos esta página.</p>
      <Link to="/dashboard" className={buttonVariants({ className: 'mt-6' })}>
        Voltar ao painel
      </Link>
    </div>
  );
}
