import { useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { toast } from '../../store/toastStore';

export interface Credentials {
  name: string;
  email: string;
  tempPassword: string;
}

/**
 * The API tells a temporary password only once, so it stays on screen until
 * someone closes it: a toast would disappear before being written down.
 */
export function TempPasswordModal({ credentials, onClose }: { credentials: Credentials | null; onClose: () => void }) {
  const copyButton = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async () => {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(credentials.tempPassword);
      setCopied(credentials.tempPassword);
    } catch {
      toast.error('Não foi possível copiar', 'Selecione a senha e copie manualmente.');
    }
  };

  const isCopied = copied !== null && copied === credentials?.tempPassword;

  return (
    <Modal
      open={!!credentials}
      onClose={onClose}
      title="Senha de acesso"
      description={`Anote e entregue a ${credentials?.name}. Ela não aparece de novo e serve só para o primeiro acesso, quando a pessoa cria a própria senha.`}
      className="max-w-md"
      persistent
      initialFocus={copyButton}
      footer={<Button onClick={onClose}>Já anotei</Button>}
    >
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-fg-subtle">E-mail</dt>
          <dd className="break-all font-medium text-fg">{credentials?.email}</dd>
        </div>
        <div>
          <dt className="text-fg-subtle">Senha</dt>
          <dd className="mt-1 flex items-center gap-2">
            <code className="flex-1 select-all rounded-control border border-line bg-surface-muted px-3 py-2 font-mono text-base text-fg">
              {credentials?.tempPassword}
            </code>
            <Button ref={copyButton} variant="outline" onClick={copy}>
              {isCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span aria-live="polite">{isCopied ? 'Copiada' : 'Copiar'}</span>
            </Button>
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
