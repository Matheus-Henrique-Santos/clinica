import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { isChunkLoadError } from './chunkError';

interface Props {
  children: ReactNode;
  /** Changing it (e.g. the path) clears the error for a fresh attempt. */
  resetKey?: string;
}

interface State {
  error: Error | null;
  resetKey?: string;
}

/**
 * Keeps a failing page (most often a stale chunk after a deploy) from
 * blanking the whole app, and offers a reload instead.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falha ao exibir a página', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const stale = isChunkLoadError(error);
    return (
      <EmptyState
        icon={TriangleAlert}
        title={stale ? 'Uma nova versão do controlador_agendas está disponível' : 'Algo deu errado ao abrir esta página'}
        description={stale ? 'Recarregue para continuar de onde parou.' : 'Tente recarregar. Se continuar, avise o suporte.'}
        action={
          <Button onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden="true" />
            Recarregar
          </Button>
        }
      />
    );
  }
}
