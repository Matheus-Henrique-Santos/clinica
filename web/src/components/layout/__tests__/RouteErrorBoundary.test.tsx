import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RouteErrorBoundary } from '../RouteErrorBoundary';
import { isChunkLoadError } from '../chunkError';

function Broken({ error }: { error: Error }): never {
  throw error;
}

describe('RouteErrorBoundary', () => {
  it('recognises stale chunks after a deploy', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/Dashboard-x.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('offers a reload instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <RouteErrorBoundary resetKey="/dashboard">
        <Broken error={new TypeError('Failed to fetch dynamically imported module: /assets/Dashboard-x.js')} />
      </RouteErrorBoundary>,
    );

    expect(screen.getByText('Uma nova versão do controlador_agendas está disponível')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeInTheDocument();
  });

  it('recovers when the route changes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(
      <RouteErrorBoundary resetKey="/a">
        <Broken error={new Error('boom')} />
      </RouteErrorBoundary>,
    );
    expect(screen.getByText('Algo deu errado ao abrir esta página')).toBeInTheDocument();

    rerender(
      <RouteErrorBoundary resetKey="/b">
        <p>Outra página</p>
      </RouteErrorBoundary>,
    );
    expect(screen.getByText('Outra página')).toBeInTheDocument();
  });
});
