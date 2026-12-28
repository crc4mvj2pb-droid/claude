import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { otpCode, type Otp } from '../../core/crypto/otp';
import { session } from '../session';
import { IconButton, useNow } from './kit';

const spaced = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c);

export function OtpValue({ otp }: { otp: Otp }) {
  const now = useNow(1000);
  const [v, setV] = useState<{ code: string; expiresIn: number } | null>(null);
  useEffect(() => { let on = true; void otpCode(otp, now).then(x => { if (on) setV(x); }); return () => { on = false; }; }, [otp, now]);
  if (!v) return null;
  return (
    <div className="secret otp">
      <code className="mono">{spaced(v.code)}</code>
      <span className="otp-left" aria-hidden="true" style={{ ['--left' as string]: v.expiresIn / otp.period }}>{v.expiresIn}</span>
      <IconButton label="Copier le code 2FA" onClick={() => void session.copy(v.code, 'Code 2FA')}><Copy size={17} /></IconButton>
    </div>
  );
}
