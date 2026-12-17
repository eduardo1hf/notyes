import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import { FLAG_BOT, FLAG_SELF, agentRadius, unpackSkin, type NegotiationView } from '@pacto/core';
import { store, type Entity } from '../store';
import { play } from './sound';

/** Paleta cosmética (skins). Puramente visual: monetização futura sem efeito econômico. */
// Paleta do Manim. Verde e vermelho ficam reservados para cooperação e traição.
export const SKINS = [0x58c4dd, 0x5cd0b3, 0x9a72ac, 0xc55f73, 0x236b8e, 0xe1a158, 0x9cdceb, 0xa6cf8c];
const SELF = 0x58c4dd, OTHER = 0x9a9a9a;
/** Cooperações seguidas para nascer uma linha de confiança. */
const TRUST_MIN = 2;
const COOP = 0x83c167, DEFECT = 0xfc6255, MIXED = 0xf0ac5f, REFUSE = 0x888888;
const FONT = "'CMU Serif', 'Latin Modern Roman', Georgia, serif";

/** Raio logarítmico: diferenças grandes de riqueza viram diferenças moderadas de tamanho. */
export const radiusFor = agentRadius; // o mesmo raio do motor: o que se vê é o que colide

interface Sprite2 {
  root: Container;
  body: Sprite;
  ring: Sprite;
  selfRing: Sprite;
  label: Text | null;
  r: number;
  flash: number;
  flashColor: number;
}

interface Effect {
  update(dt: number): boolean; // false = remover
  node: Container;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
  follow: boolean;
}

export class WorldRenderer {
  app = new Application();
  private worldLayer = new Container();
  private bg = new Graphics();
  private agentsLayer = new Container();
  private fxLayer = new Container();
  /** Rede de confiança: linhas permanentes até quem cooperou com você várias vezes seguidas. */
  private netLayer = new Graphics();
  private trust = new Map<number, { streak: number; pulse: number }>();
  private sprites = new Map<number, Sprite2>();
  private effects: Effect[] = [];
  private circleTex!: Texture;
  private ringTex!: Texture;
  private borderTex!: Texture;
  cam: Camera = { x: 1000, y: 1000, zoom: 1, follow: true };
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private pinchStart: { dist: number; zoom: number } | null = null;
  private destroyed = false;
  onViewChange: (v: { x: number; y: number; w: number; h: number }) => void = () => {};
  onSelect: (id: string | null) => void = () => {};
  onCameraChange: (c: Camera) => void = () => {};
  private lastView = '';
  private lastViewAt = 0;
  private bgSize = '';
  private hoverSid: number | null = null;
  /** Botão direito pressionado: o personagem segue o cursor. */
  private mouseSteer: { x: number; y: number } | null = null;
  private touchSteer = false;
  private holdTimer: number | undefined;
  /** Quem negociou comigo há pouco: o nome aparece por alguns segundos. */
  private met = new Map<number, number>();

  async init(host: HTMLElement) {
    await this.app.init({ resizeTo: host, background: '#0c0c0c', antialias: true, resolution: Math.min(1.5, window.devicePixelRatio || 1), autoDensity: true });
    try { await document.fonts.load(`20px ${FONT}`); await document.fonts.load(`italic 20px ${FONT}`); } catch {}
    if (this.destroyed) return;
    host.appendChild(this.app.canvas);
    // Círculo do Manim: preenchimento translúcido + contorno nítido.
    // Disco sólido e, por cima, a borda: duas texturas brancas tingidas com as cores de cada um.
    this.circleTex = this.app.renderer.generateTexture(new Graphics().circle(0, 0, 64).fill({ color: 0xffffff }));
    this.borderTex = this.app.renderer.generateTexture(new Graphics().circle(0, 0, 64).fill({ color: 0xffffff, alpha: 0 }).circle(0, 0, 58).stroke({ width: 12, color: 0xffffff }));
    this.ringTex = this.app.renderer.generateTexture(new Graphics().circle(0, 0, 64).stroke({ width: 4, color: 0xffffff }));
    this.worldLayer.addChild(this.bg, this.netLayer, this.agentsLayer, this.fxLayer);
    this.app.stage.addChild(this.worldLayer);
    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on('pointerdown', this.onDown);
    this.app.stage.on('pointermove', this.onMove);
    this.app.stage.on('pointerup', this.onUp);
    this.app.stage.on('pointerupoutside', this.onUp);
    this.app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
  }

  destroy() {
    this.destroyed = true;
    try {
      this.app.canvas?.removeEventListener('wheel', this.onWheel);
      this.app.destroy(true, { children: true, texture: true });
    } catch {}
  }

  private drawBackground() {
    const { width, height } = store.state.world;
    const key = `${width}x${height}`;
    if (key === this.bgSize) return;
    this.bgSize = key;
    // Fundo vazio. Só os dois eixos, quase invisíveis, para dar orientação.
    const g = this.bg.clear();
    g.rect(0, 0, width, height).fill(0x0c0c0c);
    g.moveTo(width / 2, 0).lineTo(width / 2, height).moveTo(0, height / 2).lineTo(width, height / 2).stroke({ width: 1, color: 0xece6e2, alpha: 0.12 });
  }

  zoomBy(f: number, sx?: number, sy?: number) {
    const s = this.app.screen;
    sx ??= s.width / 2;
    sy ??= s.height / 2;
    const before = this.screenToWorld(sx, sy);
    this.cam.zoom = Math.min(3, Math.max(0.25, this.cam.zoom * f));
    const after = this.screenToWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.onCameraChange(this.cam);
  }

  followSelf() {
    this.cam.follow = true;
    this.onCameraChange(this.cam);
  }

  private screenToWorld(sx: number, sy: number) {
    const s = this.app.screen;
    return { x: this.cam.x + (sx - s.width / 2) / this.cam.zoom, y: this.cam.y + (sy - s.height / 2) / this.cam.zoom };
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = this.app.canvas.getBoundingClientRect();
    this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
  };

  /** Direção (no mundo) do meu personagem até o cursor, enquanto o botão direito estiver pressionado. */
  steerVector(): { dx: number; dy: number } | null {
    if (!this.mouseSteer) return null;
    const selfSid = store.state.self?.sid;
    const me = selfSid !== undefined ? store.entities.get(selfSid) : undefined;
    if (!me) return null;
    const p = this.screenToWorld(this.mouseSteer.x, this.mouseSteer.y);
    const dx = p.x - me.dx, dy = p.y - me.dy;
    const d = Math.hypot(dx, dy);
    return d < radiusFor(me.wealth) ? { dx: 0, dy: 0 } : { dx: dx / d, dy: dy / d };
  }

  private onDown = (e: FederatedPointerEvent) => {
    if (e.button === 2) {
      this.mouseSteer = { x: e.global.x, y: e.global.y };
      this.followSelf();
      return;
    }
    this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
    if (e.pointerType === 'touch' && this.pointers.size === 1) {
      // Dedo parado por 350 ms: o personagem passa a seguir o dedo.
      const id = e.pointerId, sx = e.global.x, sy = e.global.y;
      window.clearTimeout(this.holdTimer);
      this.holdTimer = window.setTimeout(() => {
        const p = this.pointers.get(id);
        if (p && this.pointers.size === 1 && Math.hypot(p.x - sx, p.y - sy) < 12) {
          this.mouseSteer = { x: p.x, y: p.y };
          this.touchSteer = true;
          this.dragStart = null;
          this.followSelf();
        }
      }, 350);
    }
    if (this.pointers.size === 1) this.dragStart = { x: e.global.x, y: e.global.y, cx: this.cam.x, cy: this.cam.y, moved: false };
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.cam.zoom };
      this.dragStart = null;
    }
  };

  private onMove = (e: FederatedPointerEvent) => {
    if (this.mouseSteer) this.mouseSteer = { x: e.global.x, y: e.global.y };
    if (!this.pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') this.hoverSid = this.nearest(e.global.x, e.global.y)?.sid ?? null;
      return;
    }
    this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
    if (this.pinchStart && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = Math.min(3, Math.max(0.25, (this.pinchStart.zoom * d) / this.pinchStart.dist));
      this.zoomBy(target / this.cam.zoom, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const d = this.dragStart;
    if (!d) return;
    const dx = e.global.x - d.x, dy = e.global.y - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 6) {
      d.moved = true;
      this.cam.follow = false;
      this.onCameraChange(this.cam);
    }
    if (d.moved) {
      this.cam.x = d.cx - dx / this.cam.zoom;
      this.cam.y = d.cy - dy / this.cam.zoom;
    }
  };

  private onUp = (e: FederatedPointerEvent) => {
    window.clearTimeout(this.holdTimer);
    if (this.touchSteer) {
      this.touchSteer = false;
      this.mouseSteer = null;
      this.pointers.delete(e.pointerId);
      return;
    }
    if (e.button === 2) {
      this.mouseSteer = null;
      return;
    }
    const d = this.dragStart;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = null;
    if (d && !d.moved && this.pointers.size === 0) this.pick(e.global.x, e.global.y);
    this.dragStart = null;
  };

  private pick(sx: number, sy: number) {
    const best = this.nearest(sx, sy);
    const id = best ? store.meta.get(best.sid)?.id ?? null : null;
    this.onSelect(id);
  }

  private nearest(sx: number, sy: number): Entity | null {
    const p = this.screenToWorld(sx, sy);
    let best: Entity | null = null;
    let bestD = Infinity;
    for (const e of store.entities.values()) {
      const r = radiusFor(e.wealth) + 8 / this.cam.zoom;
      const d = Math.hypot(e.dx - p.x, e.dy - p.y);
      if (d < r && d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  private spriteFor(e: Entity): Sprite2 {
    let s = this.sprites.get(e.sid);
    if (s) return s;
    const root = new Container();
    const ring = new Sprite(this.borderTex);
    ring.anchor.set(0.5);
    const body = new Sprite(this.circleTex);
    body.anchor.set(0.5);
    const selfRing = new Sprite(this.ringTex);
    selfRing.anchor.set(0.5);
    selfRing.tint = 0xffffff;
    root.addChild(body, ring, selfRing);
    this.agentsLayer.addChild(root);
    s = { root, body, ring, selfRing, label: null, r: radiusFor(e.wealth), flash: 0, flashColor: 0 };
    this.sprites.set(e.sid, s);
    return s;
  }

  private frame(dt: number) {
    this.drawBackground();
    const s = this.app.screen;
    const selfSid = store.state.self?.sid;
    const k = 1 - Math.exp(-dt * 8);
    const selectedSid = store.state.selectedId ? store.sidById.get(store.state.selectedId) : undefined;

    // Interpolação linear entre snapshots: movimento contínuo, sem o "anda-para" da suavização exponencial.
    const pnow = performance.now();
    const gap = Math.max(16, store.snapGap);
    for (const e of store.entities.values()) {
      const a = Math.min(1, (pnow - e.t0) / gap);
      if (Math.abs(e.x - e.px) + Math.abs(e.y - e.py) > 300) {
        e.px = e.dx = e.x;
        e.py = e.dy = e.y;
        continue;
      }
      e.dx = e.px + (e.x - e.px) * a;
      e.dy = e.py + (e.y - e.py) * a;
    }
    if (this.cam.follow && selfSid !== undefined) {
      const me = store.entities.get(selfSid);
      if (me) {
        this.cam.x += (me.dx - this.cam.x) * Math.min(1, dt * 3);
        this.cam.y += (me.dy - this.cam.y) * Math.min(1, dt * 3);
      }
    }
    this.worldLayer.scale.set(this.cam.zoom);
    this.worldLayer.position.set(s.width / 2 - this.cam.x * this.cam.zoom, s.height / 2 - this.cam.y * this.cam.zoom);

    this.drawNetwork(selfSid, dt);

    // eventos de negociação → efeitos
    for (const n of store.negQueue.splice(0)) this.spawnNegotiation(n, selfSid);

    const t = performance.now() / 1000;
    for (const [sid, sp] of this.sprites) {
      const e = store.entities.get(sid);
      if (!e) {
        sp.root.destroy({ children: true });
        this.sprites.delete(sid);
      }
    }
    for (const e of store.entities.values()) {
      const sp = this.spriteFor(e);
      const isSelf = (e.flags & FLAG_SELF) !== 0 || e.sid === selfSid;
      sp.r += (radiusFor(e.wealth) - sp.r) * k;
      const r = sp.r;
      sp.root.position.set(e.dx, e.dy);
      sp.body.scale.set(r / 64);
      // Cores sólidas: preenchimento e borda de cada um. Ao negociar, a borda pisca na cor da jogada.
      const look = unpackSkin(e.skin);
      let border = look.stroke;
      if (sp.flash > 0) {
        sp.flash = Math.max(0, sp.flash - dt * 1.6);
        border = lerpColor(border, sp.flashColor, Math.min(1, sp.flash * 1.5));
      }
      sp.body.tint = look.fill;
      sp.ring.scale.set(r / 64);
      sp.ring.tint = border;
      const sid = e.sid;
      const selected = sid === selectedSid;
      sp.selfRing.visible = selected || isSelf;
      if (sp.selfRing.visible) {
        sp.selfRing.scale.set((r + (selected ? 8 : 5)) / 64);
        sp.selfRing.tint = 0xece6e2;
        sp.selfRing.alpha = selected ? 0.9 : 0.55;
      }
      // Nomes só quando importam: selecionado, sob o mouse, ou quem acabou de negociar com você.
      const metLeft = (this.met.get(sid) ?? 0) - t;
      const labelAlpha = isSelf ? 0 : selected || sid === this.hoverSid ? 1 : metLeft > 0 ? Math.min(1, metLeft / 1.5) : 0;
      if (labelAlpha > 0) {
        if (!sp.label) {
          const m = store.meta.get(sid);
          sp.label = new Text({ text: m?.name ?? '?', style: { fontFamily: FONT, fontSize: 26, fill: 0xece6e2, fontStyle: 'italic' } });
          sp.label.anchor.set(0.5, 0);
          sp.label.scale.set(0.5);
          sp.root.addChild(sp.label);
        }
        sp.label.visible = true;
        sp.label.y = r + 6;
        sp.label.alpha = labelAlpha * 0.9;
      } else if (sp.label) sp.label.visible = false;
      sp.root.zIndex = isSelf ? 1e9 : r;
    }
    this.agentsLayer.sortableChildren = true;

    // Efeitos podem criar outros efeitos durante a atualização: não perder os novos.
    const running = this.effects;
    this.effects = [];
    const kept: Effect[] = [];
    for (const fx of running) {
      if (fx.update(dt)) kept.push(fx);
      else fx.node.destroy({ children: true });
    }
    this.effects = kept.concat(this.effects);

    // janela de visão para o servidor (área de interesse)
    const view = { x: Math.round(this.cam.x), y: Math.round(this.cam.y), w: Math.round(s.width / this.cam.zoom), h: Math.round(s.height / this.cam.zoom) };
    const key = `${Math.round(view.x / 50)}:${Math.round(view.y / 50)}:${Math.round(view.w / 50)}:${Math.round(view.h / 50)}`;
    const now = performance.now();
    if (key !== this.lastView && now - this.lastViewAt > 250) {
      this.lastView = key;
      this.lastViewAt = now;
      this.onViewChange(view);
    }
  }

  private drawNetwork(selfSid: number | undefined, dt: number) {
    const g = this.netLayer.clear();
    const me = selfSid !== undefined ? store.entities.get(selfSid) : undefined;
    if (!me) return;
    for (const [sid, tr] of this.trust) {
      const o = store.entities.get(sid);
      if (!o || tr.streak < TRUST_MIN) continue;
      tr.pulse = Math.max(0, tr.pulse - dt * 1.5);
      const w = Math.min(4, 0.8 + (tr.streak - TRUST_MIN) * 0.35) + tr.pulse * 2;
      g.moveTo(me.dx, me.dy).lineTo(o.dx, o.dy).stroke({ width: w, color: COOP, alpha: 0.3 + tr.pulse * 0.5 });
    }
  }

  /** A linha de confiança se parte: as duas metades se afastam e somem. */
  private breakLine(a: Entity, b: Entity) {
    const g = new Graphics();
    this.fxLayer.addChild(g);
    let life = 1.2;
    const mx = (a.dx + b.dx) / 2, my = (a.dy + b.dy) / 2;
    const ax = a.dx, ay = a.dy, bx = b.dx, by = b.dy;
    const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1;
    this.effects.push({
      node: g,
      update: (dt) => {
        life -= dt;
        g.clear();
        if (life <= 0) return false;
        const k = 1 - life / 1.2, off = k * 18, sag = k * k * 30;
        g.moveTo(ax, ay).lineTo(mx - (bx - ax) * 0.04 * k + (nx / nl) * off, my + sag).stroke({ width: 2, color: DEFECT, alpha: life / 1.2 });
        g.moveTo(bx, by).lineTo(mx + (bx - ax) * 0.04 * k - (nx / nl) * off, my + sag).stroke({ width: 2, color: DEFECT, alpha: life / 1.2 });
        return true;
      },
    });
  }

  private spawnNegotiation(n: NegotiationView, selfSid?: number) {
    const a = store.entities.get(n.a), b = store.entities.get(n.b);
    if (!a || !b) return;
    const involvesMe = n.a === selfSid || n.b === selfSid;
    const refused = n.ma === 'R' || n.mb === 'R';
    const color = refused ? REFUSE : n.ma === 'C' && n.mb === 'C' ? COOP : n.ma === 'D' && n.mb === 'D' ? DEFECT : MIXED;
    const flash = (sid: number, move: string) => {
      const sp = this.sprites.get(sid);
      if (!sp) return;
      sp.flash = 1;
      sp.flashColor = move === 'C' ? COOP : move === 'D' ? DEFECT : REFUSE;
    };

    if (!involvesMe) {
      // Negociação dos outros: só um traço discreto.
      const line = new Graphics();
      this.fxLayer.addChild(line);
      let life = 0.8;
      this.effects.push({
        node: line,
        update: (dt) => {
          life -= dt;
          line.clear();
          if (life <= 0) return false;
          const grow = Math.min(1, (0.8 - life) * 4);
          line.moveTo(a.dx, a.dy).lineTo(a.dx + (b.dx - a.dx) * grow, a.dy + (b.dy - a.dy) * grow).stroke({ width: 1.25, color, alpha: Math.min(1, life * 2) * 0.45 });
          return true;
        },
      });
      flash(n.a, n.ma);
      flash(n.b, n.mb);
      return;
    }

    // Sua negociação: o traço cresce, os dois "pensam" (?) e as escolhas viram ao mesmo tempo.
    const meIsA = n.a === selfSid;
    const otherSid = meIsA ? n.b : n.a;
    this.met.set(otherSid, performance.now() / 1000 + 6);
    const mine = meIsA ? n.ma : n.mb, theirs = meIsA ? n.mb : n.ma;
    const node = new Container();
    const line = new Graphics();
    const label = (who: Entity) => {
      const t = new Text({ text: '?', style: { fontFamily: FONT, fontSize: 40, fontStyle: 'italic', fill: 0xece6e2, stroke: { color: 0x0c0c0c, width: 6 } } });
      t.anchor.set(0.5);
      t.scale.set(0.5);
      node.addChild(t);
      return { t, who };
    };
    node.addChild(line);
    const la = label(a), lb = label(b);
    this.fxLayer.addChild(node);
    const REVEAL = 0.55, END = 1.5;
    let time = 0;
    let revealed = false;
    const letter = (m: string) => (m === 'C' ? 'C' : m === 'D' ? 'T' : m === 'R' ? 'R' : '·');
    const tint = (m: string) => (m === 'C' ? COOP : m === 'D' ? DEFECT : REFUSE);
    this.effects.push({
      node,
      update: (dt) => {
        time += dt;
        if (time >= END) return false;
        line.clear();
        const grow = Math.min(1, time / 0.25);
        const fade = time > END - 0.5 ? (END - time) / 0.5 : 1;
        line.moveTo(a.dx, a.dy).lineTo(a.dx + (b.dx - a.dx) * grow, a.dy + (b.dy - a.dy) * grow)
          .stroke({ width: 2.5, color: revealed ? color : 0xece6e2, alpha: fade * (revealed ? 0.95 : 0.5) });
        if (revealed && !refused) line.circle((a.dx + b.dx) / 2, (a.dy + b.dy) / 2, 4 + (time - REVEAL) * 30).stroke({ width: 1.5, color, alpha: fade * 0.6 });
        for (const [l, m] of [[la, n.ma], [lb, n.mb]] as const) {
          l.t.position.set(l.who.dx, l.who.dy - radiusFor(l.who.wealth) - 12);
          if (!revealed) {
            l.t.alpha = Math.min(1, time / 0.2) * (0.55 + 0.45 * Math.abs(Math.sin(time * 9)));
          } else {
            // "vira a carta": escala horizontal volta de 0 a 1
            const k = Math.min(1, (time - REVEAL) / 0.15);
            l.t.scale.set(0.5 * k, 0.5);
            l.t.alpha = fade;
            if (l.t.text !== letter(m)) { l.t.text = letter(m); l.t.style.fill = tint(m); }
          }
        }
        if (!revealed && time >= REVEAL) {
          revealed = true;
          flash(n.a, n.ma);
          flash(n.b, n.mb);
          // som e rede de confiança
          if (refused) play('refuse');
          else if (mine === 'C' && theirs === 'C') play('cc');
          else if (mine === 'C') play('betrayed');
          else if (theirs === 'C') play('betrayer');
          else play('dd');
          const tr = this.trust.get(otherSid);
          if (!refused) {
            if (mine === 'C' && theirs === 'C') {
              const nt = tr ?? { streak: 0, pulse: 0 };
              nt.streak++;
              nt.pulse = nt.streak >= TRUST_MIN ? 1 : 0;
              this.trust.set(otherSid, nt);
            } else if (tr) {
              if (tr.streak >= TRUST_MIN) { this.breakLine(a, b); play('break'); }
              this.trust.delete(otherSid);
            }
          }
          if (!refused) {
            this.floatText(a.dx, a.dy - radiusFor(a.wealth) - 26, fmtDelta(n.da), n.da > 0 ? COOP : n.da < 0 ? DEFECT : REFUSE, meIsA);
            this.floatText(b.dx, b.dy - radiusFor(b.wealth) - 26, fmtDelta(n.db), n.db > 0 ? COOP : n.db < 0 ? DEFECT : REFUSE, !meIsA);
          }
        }
        return true;
      },
    });
  }

  private floatText(x: number, y: number, text: string, color: number, big: boolean) {
    if (!text || (!big && this.cam.zoom < 0.4)) return;
    const t = new Text({ text, style: { fontFamily: FONT, fontSize: big ? 44 : 30, fontStyle: 'italic', fill: color, stroke: { color: 0x0c0c0c, width: 6 } } });
    t.anchor.set(0.5);
    t.scale.set(0.5);
    t.position.set(x, y);
    this.fxLayer.addChild(t);
    let life = big ? 1.6 : 1.1;
    const total = life;
    this.effects.push({
      node: t,
      update: (dt) => {
        life -= dt;
        t.y -= dt * 28;
        t.alpha = Math.min(1, (life / total) * 1.5);
        const pop = 1 - life / total;
        t.scale.set(0.5 * (pop < 0.15 ? 0.6 + pop * 2.7 : 1));
        return life > 0;
      },
    });
  }
}

function fmtDelta(d: number) {
  if (Math.abs(d) < 0.005) return '0';
  const v = Math.abs(d) >= 10 || Number.isInteger(d) ? d.toFixed(0) : d.toFixed(1);
  return (d > 0 ? '+' : '') + v;
}

function lerpColor(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
