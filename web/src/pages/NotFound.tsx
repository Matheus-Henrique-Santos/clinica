import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-4 text-center">
      <h1 className="text-6xl font-bold text-slate-900 dark:text-white">404</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-400">Página não encontrada</p>
      <Link to="/dashboard" className="mt-6">
        <Button>Voltar ao início</Button>
      </Link>
    </div>
  );
}
