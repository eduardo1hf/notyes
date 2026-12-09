import { useState } from 'react';
import { api, setToken } from '../api';
import { Hero } from './Glyph';

export function Auth({ onAuthed }: { onAuthed: () => void }) {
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
      onAuthed();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="logo">Pacto</div>
        <p className="tagline">um dilema do prisioneiro iterado, com memória</p>
        <Hero />
        <ul className="pitch">
          <li>Você não controla o personagem: você <em>ensina</em> como ele decide.</li>
          <li>Cooperar rende para os dois. Trair rende só para você, até lembrarem.</li>
          <li>Cada um lembra do que você fez com <em>ele</em>. Não existe reputação global.</li>
          <li>O mundo continua girando quando você sai.</li>
        </ul>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <div className="tabs">
          <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Criar conta</button>
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Entrar</button>
        </div>
        <label>
          Nome
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="ex.: Capivara_Sábia" maxLength={16} required />
        </label>
        <label>
          Senha
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? '…' : mode === 'login' ? 'Entrar' : 'Começar com 10 pontos'}</button>
        <p className="fine">Sem compras de vantagem. Nunca.</p>
      </form>
    </div>
  );
}
