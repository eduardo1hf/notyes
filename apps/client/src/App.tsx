import { useEffect, useState } from 'react';
import type { Strategy } from '@pacto/core';
import { api, getToken, setToken, IS_LOCAL, type Me } from './api';
import { LocalStart } from './ui/LocalStart';
import { Auth } from './ui/Auth';
import { Game } from './ui/Game';
import { StrategyPick } from './ui/StrategyPick';
import { StrategyEditor } from './ui/StrategyEditor';

export function App() {
  if (IS_LOCAL) return <LocalStart />;
  return <OnlineApp />;
}

function OnlineApp() {
  const [session, setSession] = useState<{ me: Me; strategy: Strategy; token: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [needPick, setNeedPick] = useState(false);
  const [writing, setWriting] = useState(false);

  const load = async () => {
    const token = getToken();
    if (!token) return setLoading(false);
    try {
      const r = await api.me();
      setSession({ me: r.player, strategy: r.strategy, token });
    } catch {
      setToken(null);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const logout = () => {
    api.logout().catch(() => {});
    setToken(null);
    setSession(null);
  };

  if (loading) return <div className="splash"><span>Notyes</span></div>;
  if (!session) return <Auth onAuthed={(fresh) => { setNeedPick(fresh); load(); }} />;
  if (needPick)
    return (
      <>
        <StrategyPick
          name={session.me.username}
          onCustom={() => setWriting(true)}
          paused={writing}
          onPick={async (s) => {
            try { const r = await api.saveStrategy(s); setSession({ ...session, strategy: r.strategy }); } catch {}
            setNeedPick(false);
          }}
        />
        {writing && (
          <StrategyEditor
            initial={session.strategy}
            onClose={() => setWriting(false)}
            onSaved={(s) => { setWriting(false); setSession({ ...session, strategy: s }); setNeedPick(false); }}
          />
        )}
      </>
    );
  return <Game key={session.token} me={session.me} strategy={session.strategy} token={session.token} onLogout={logout} onMe={(me) => setSession({ ...session, me })} />;
}
