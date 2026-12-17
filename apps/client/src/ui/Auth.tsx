import { useState } from 'react';
import { api, setToken } from '../api';
import { Matrix } from './Glyph';

export function Auth({ onAuthed }: { onAuthed: (fresh: boolean) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = mode === 'login' ? await api.login(username, password) : await api.register(username, password);
      setToken(r.token);
      onAuthed(mode === 'register');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scene">
      <div className="mark">Notyes</div>
      <div className="scene-inner">
        <Matrix />
        <p className="line wr" style={{ '--d': '2.1s' } as React.CSSProperties}>Você não joga. Você ensina alguém a jogar.</p>
        <form className="ask wr" style={{ '--d': '2.5s' } as React.CSSProperties} onSubmit={submit}>
          <label htmlFor="nm">{mode === 'register' ? 'Como você se chama?' : 'Seu nome'}</label>
          <input id="nm" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" minLength={3} maxLength={16} required autoFocus spellCheck={false} />
          <label htmlFor="pw">{mode === 'register' ? 'Crie uma senha (8 ou mais caracteres)' : 'Senha'}</label>
          <input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 8 : 1} maxLength={128} required />
          {error && <p className="err">{error}</p>}
          <div className="row">
            <button className="go on" disabled={busy}>{busy ? '…' : mode === 'login' ? 'entrar' : 'começar'}</button>
            <button type="button" className="go alt" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'criar conta' : 'já tenho conta'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
