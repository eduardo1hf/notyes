/**
 * Alianças: apenas um vínculo social. NÃO garantem cooperação — cada membro
 * continua seguindo sua própria estratégia, que pode usar "é da minha aliança"
 * como condição.
 */
export interface Alliance {
  id: string;
  name: string;
  color: number;
  founderId: string;
  open: boolean;
  members: Set<string>;
  requests: Set<string>;
  createdAt: number;
}

export class AllianceError extends Error {}

const NAME_RE = /^[\p{L}\p{N} _\-.]{3,24}$/u;

export class AllianceStore {
  readonly alliances = new Map<string, Alliance>();
  private memberOf = new Map<string, string>();

  constructor(public maxSize: number) {}

  of(playerId: string): string | null {
    return this.memberOf.get(playerId) ?? null;
  }

  get(id: string): Alliance | undefined {
    return this.alliances.get(id);
  }

  sameAlliance(a: string, b: string): boolean {
    const x = this.memberOf.get(a);
    return x !== undefined && x === this.memberOf.get(b);
  }

  /** Restaura do banco (sem validações de negócio). */
  restore(a: Omit<Alliance, 'members' | 'requests'> & { members: string[]; requests: string[] }) {
    const al: Alliance = { ...a, members: new Set(a.members), requests: new Set(a.requests) };
    this.alliances.set(al.id, al);
    for (const m of al.members) this.memberOf.set(m, al.id);
  }

  create(id: string, founderId: string, name: string, open: boolean, color: number, t: number): Alliance {
    name = name.trim();
    if (!NAME_RE.test(name)) throw new AllianceError('Nome inválido (3 a 24 letras, números, espaço, _ - .)');
    if (this.memberOf.has(founderId)) throw new AllianceError('Você já está em uma aliança');
    for (const a of this.alliances.values()) {
      if (a.name.toLowerCase() === name.toLowerCase()) throw new AllianceError('Já existe uma aliança com esse nome');
    }
    const al: Alliance = { id, name, color, founderId, open, members: new Set([founderId]), requests: new Set(), createdAt: t };
    this.alliances.set(id, al);
    this.memberOf.set(founderId, id);
    this.clearRequestsOf(founderId);
    return al;
  }

  /** Entra direto em aliança aberta, ou registra pedido em aliança fechada. */
  join(allianceId: string, playerId: string): 'joined' | 'requested' {
    const al = this.alliances.get(allianceId);
    if (!al) throw new AllianceError('Aliança não encontrada');
    if (this.memberOf.has(playerId)) throw new AllianceError('Você já está em uma aliança');
    if (al.members.size >= this.maxSize) throw new AllianceError('Aliança cheia');
    if (al.open) {
      this.addMember(al, playerId);
      return 'joined';
    }
    al.requests.add(playerId);
    return 'requested';
  }

  approve(allianceId: string, approverId: string, playerId: string) {
    const al = this.alliances.get(allianceId);
    if (!al) throw new AllianceError('Aliança não encontrada');
    if (al.founderId !== approverId) throw new AllianceError('Só o fundador pode aprovar');
    if (!al.requests.has(playerId)) throw new AllianceError('Pedido não encontrado');
    if (this.memberOf.has(playerId)) {
      al.requests.delete(playerId);
      throw new AllianceError('Jogador já está em outra aliança');
    }
    if (al.members.size >= this.maxSize) throw new AllianceError('Aliança cheia');
    this.addMember(al, playerId);
  }

  reject(allianceId: string, approverId: string, playerId: string) {
    const al = this.alliances.get(allianceId);
    if (!al) throw new AllianceError('Aliança não encontrada');
    if (al.founderId !== approverId) throw new AllianceError('Só o fundador pode recusar');
    al.requests.delete(playerId);
  }

  kick(allianceId: string, founderId: string, playerId: string) {
    const al = this.alliances.get(allianceId);
    if (!al) throw new AllianceError('Aliança não encontrada');
    if (al.founderId !== founderId) throw new AllianceError('Só o fundador pode expulsar');
    if (playerId === founderId) throw new AllianceError('Use "sair" para deixar a aliança');
    if (!al.members.has(playerId)) throw new AllianceError('Não é membro');
    al.members.delete(playerId);
    this.memberOf.delete(playerId);
  }

  /** Sai da aliança. Retorna o id da aliança dissolvida, se ficou vazia. */
  leave(playerId: string): { allianceId: string; dissolved: boolean } {
    const id = this.memberOf.get(playerId);
    if (!id) throw new AllianceError('Você não está em uma aliança');
    const al = this.alliances.get(id)!;
    al.members.delete(playerId);
    this.memberOf.delete(playerId);
    if (al.members.size === 0) {
      this.alliances.delete(id);
      return { allianceId: id, dissolved: true };
    }
    if (al.founderId === playerId) al.founderId = [...al.members][0];
    return { allianceId: id, dissolved: false };
  }

  private addMember(al: Alliance, playerId: string) {
    al.members.add(playerId);
    al.requests.delete(playerId);
    this.memberOf.set(playerId, al.id);
    this.clearRequestsOf(playerId);
  }

  private clearRequestsOf(playerId: string) {
    for (const a of this.alliances.values()) a.requests.delete(playerId);
  }
}
