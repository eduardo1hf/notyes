import { useState } from 'react';
import { api, setToken } from '../api';
import { Matrix } from './Glyph';

type Mode = 'start' | 'login' | 'register';

export function Auth({ onAuthed }: { onAuthed: (fresh: boolean) => void }) {
  const [mode, setMode] = useState<Mode>('start');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<{ token: string }>, fresh: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      setToken(r.token);
      onAuthed(fresh);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => (mode === 'login' ? api.login(username, password) : api.register(username, password)), mode === 'register');
  };
  const go = (m: Mode) => { setError(null); setMode(m); };

  return (
    <div className="scene">
      <div className="mark">Notyes</div>
      <div className="scene-inner">
        <Matrix />
        <p className="line wr" style={{ '--d': '2.1s' } as React.CSSProperties}>Você não joga. Você ensina alguém a jogar.</p>
        {mode === 'start' ? (
          <div className="ask wr" style={{ '--d': '2.5s' } as React.CSSProperties}>
            {error && <p className="err">{error}</p>}
            <div className="row">
              <button className="go on big" disabled={busy} onClick={() => run(() => api.guest(), true)} autoFocus>{busy ? '…' : 'jogar agora'}</button>
            </div>
            <div className="row">
              <button className="go alt" onClick={() => go('login')}>já tenho conta</button>
              <button className="go alt" onClick={() => go('register')}>criar conta</button>
            </div>
            <p className="fine">Sem cadastro você já entra. Dá para criar a conta depois, sem perder nada.</p>
          </div>
        ) : (
          <form className="ask" onSubmit={submit}>
            <label htmlFor="nm">{mode === 'register' ? 'Como você se chama?' : 'Seu nome'}</label>
            <input id="nm" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" minLength={3} maxLength={16} required autoFocus spellCheck={false} />
            <label htmlFor="pw">{mode === 'register' ? 'Crie uma senha (8 ou mais caracteres)' : 'Senha'}</label>
            <input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 8 : 1} maxLength={128} required />
            {error && <p className="err">{error}</p>}
            <div className="row">
              <button className="go on" disabled={busy}>{busy ? '…' : mode === 'login' ? 'entrar' : 'começar'}</button>
              <button type="button" className="go alt" onClick={() => go('start')}>voltar</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
