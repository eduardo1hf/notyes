import { Application, Container, Graphics, Sprite, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import { FLAG_BOT, FLAG_SELF, type NegotiationView } from '@pacto/core';
import { store, type Entity } from '../store';

/** Paleta cosmética (skins). Puramente visual: monetização futura sem efeito econômico. */
export const SKINS = [0x8ecae6, 0xffb703, 0x90be6d, 0xf28482, 0xcdb4db, 0x84a59d, 0xf6bd60, 0x7bdff2];
const COOP = 0x3ddc97, DEFECT = 0xff5d73, MIXED = 0xffa94d, REFUSE = 0x8b95a7;

/** Raio logarítmico: diferenças grandes de riqueza viram diferenças moderadas de tamanho. */
export function radiusFor(wealth: number) {
  return 9 + 5.5 * Math.log10(1 + Math.max(0, wealth));
}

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
  private sprites = new Map<number, Sprite2>();
  private effects: Effect[] = [];
  private circleTex!: Texture;
  private ringTex!: Texture;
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

  async init(host: HTMLElement) {
    await this.app.init({ resizeTo: host, background: '#0d1117', antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true });
    if (this.destroyed) return;
    host.appendChild(this.app.canvas);
    this.circleTex = this.app.renderer.generateTexture(new Graphics().circle(0, 0, 64).fill(0xffffff));
    this.ringTex = this.app.renderer.generateTexture(new Graphics().circle(0, 0, 64).stroke({ width: 10, color: 0xffffff }));
    this.worldLayer.addChild(this.bg, this.agentsLayer, this.fxLayer);
    this.app.stage.addChild(this.worldLayer);
    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on('pointerdown', this.onDown);
    this.app.stage.on('pointermove', this.onMove);
    this.app.stage.on('pointerup', this.onUp);
    this.app.stage.on('pointerupoutside', this.onUp);
    this.app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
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
    const g = this.bg.clear();
    g.rect(0, 0, width, height).fill(0x111823);
    const step = 100;
    for (let x = 0; x <= width; x += step) g.moveTo(x, 0).lineTo(x, height);
    for (let y = 0; y <= height; y += step) g.moveTo(0, y).lineTo(width, y);
    g.stroke({ width: 1, color: 0x1c2533 });
    g.rect(0, 0, width, height).stroke({ width: 4, color: 0x2d3a4f });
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

  private onDown = (e: FederatedPointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
    if (this.pointers.size === 1) this.dragStart = { x: e.global.x, y: e.global.y, cx: this.cam.x, cy: this.cam.y, moved: false };
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.cam.zoom };
      this.dragStart = null;
    }
  };

  private onMove = (e: FederatedPointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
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
    const d = this.dragStart;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = null;
    if (d && !d.moved && this.pointers.size === 0) this.pick(e.global.x, e.global.y);
    this.dragStart = null;
  };

  private pick(sx: number, sy: number) {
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
    const id = best ? store.meta.get(best.sid)?.id ?? null : null;
    this.onSelect(id);
  }

  private spriteFor(e: Entity): Sprite2 {
    let s = this.sprites.get(e.sid);
    if (s) return s;
    const root = new Container();
    const ring = new Sprite(this.ringTex);
    ring.anchor.set(0.5);
    const body = new Sprite(this.circleTex);
    body.anchor.set(0.5);
    const selfRing = new Sprite(this.ringTex);
    selfRing.anchor.set(0.5);
    selfRing.tint = 0xffffff;
    root.addChild(ring, body, selfRing);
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
    const allianceColors = store.state.alliances;
    const selectedSid = store.state.selectedId ? store.sidById.get(store.state.selectedId) : undefined;

    for (const e of store.entities.values()) {
      e.dx += (e.x - e.dx) * k;
      e.dy += (e.y - e.dy) * k;
      if (Math.hypot(e.x - e.dx, e.y - e.dy) > 300) {
        e.dx = e.x;
        e.dy = e.y;
      }
    }
    if (this.cam.follow && selfSid !== undefined) {
      const me = store.entities.get(selfSid);
      if (me) {
        this.cam.x += (me.dx - this.cam.x) * Math.min(1, dt * 4);
        this.cam.y += (me.dy - this.cam.y) * Math.min(1, dt * 4);
      }
    }
    this.worldLayer.scale.set(this.cam.zoom);
    this.worldLayer.position.set(s.width / 2 - this.cam.x * this.cam.zoom, s.height / 2 - this.cam.y * this.cam.zoom);

    // eventos de negociação → efeitos
    for (const n of store.negQueue.splice(0)) this.spawnNegotiation(n, selfSid);

    const showLabels = this.cam.zoom > 0.55;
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
      let tint = SKINS[e.skin % SKINS.length];
      if (sp.flash > 0) {
        sp.flash = Math.max(0, sp.flash - dt * 2.2);
        tint = lerpColor(tint, sp.flashColor, sp.flash);
      }
      sp.body.tint = tint;
      const al = e.alliance >= 0 ? allianceColors.find((a) => a.idx === e.alliance) : undefined;
      sp.ring.visible = !!al;
      if (al) {
        sp.ring.tint = al.color;
        sp.ring.scale.set((r + 5) / 64);
      }
      const sid = e.sid;
      const selected = sid === selectedSid;
      sp.selfRing.visible = isSelf || selected;
      if (sp.selfRing.visible) {
        const pulse = isSelf ? 1 + Math.sin(t * 4) * 0.06 : 1;
        sp.selfRing.scale.set(((r + 10) / 64) * pulse);
        sp.selfRing.tint = isSelf ? 0xffffff : 0xffd166;
        sp.selfRing.alpha = isSelf ? 0.9 : 0.8;
      }
      const wantLabel = showLabels || isSelf || selected;
      if (wantLabel) {
        if (!sp.label) {
          const m = store.meta.get(sid);
          sp.label = new Text({
            text: (m?.name ?? '?') + ((e.flags & FLAG_BOT) ? ' ·bot' : ''),
            style: { fontFamily: 'system-ui, sans-serif', fontSize: 22, fill: 0xe6edf3, fontWeight: isSelf ? '700' : '500' },
          });
          sp.label.anchor.set(0.5, 0);
          sp.label.scale.set(0.5);
          sp.root.addChild(sp.label);
        }
        sp.label.visible = true;
        sp.label.y = r + 6;
        sp.label.alpha = isSelf || selected ? 1 : 0.75;
      } else if (sp.label) sp.label.visible = false;
      sp.root.zIndex = isSelf ? 1e9 : r;
    }
    this.agentsLayer.sortableChildren = true;

    this.effects = this.effects.filter((fx) => {
      const keep = fx.update(dt);
      if (!keep) fx.node.destroy({ children: true });
      return keep;
    });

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

  private spawnNegotiation(n: NegotiationView, selfSid?: number) {
    const a = store.entities.get(n.a), b = store.entities.get(n.b);
    if (!a || !b) return;
    const involvesMe = n.a === selfSid || n.b === selfSid;
    const refused = n.ma === 'R' || n.mb === 'R';
    const color = refused ? REFUSE : n.ma === 'C' && n.mb === 'C' ? COOP : n.ma === 'D' && n.mb === 'D' ? DEFECT : MIXED;
    // linha entre os dois
    const line = new Graphics();
    const node = new Container();
    node.addChild(line);
    this.fxLayer.addChild(node);
    let life = refused ? 0.6 : 0.9;
    const total = life;
    this.effects.push({
      node,
      update: (dt) => {
        life -= dt;
        line.clear();
        if (life <= 0) return false;
        const al = life / total;
        line.moveTo(a.dx, a.dy).lineTo(b.dx, b.dy).stroke({ width: involvesMe ? 4 : 2.5, color, alpha: al * 0.9 });
        if (!refused) line.circle((a.dx + b.dx) / 2, (a.dy + b.dy) / 2, 6 + (1 - al) * 26).stroke({ width: 2, color, alpha: al * 0.7 });
        return true;
      },
    });
    // brilho dos corpos
    const flash = (sid: number, move: string) => {
      const sp = this.sprites.get(sid);
      if (!sp) return;
      sp.flash = 1;
      sp.flashColor = move === 'C' ? COOP : move === 'D' ? DEFECT : REFUSE;
    };
    flash(n.a, n.ma);
    flash(n.b, n.mb);
    if (refused) {
      this.floatText(a.dx, a.dy - radiusFor(a.wealth), n.ma === 'R' ? '✋' : '', REFUSE, involvesMe);
      this.floatText(b.dx, b.dy - radiusFor(b.wealth), n.mb === 'R' ? '✋' : '', REFUSE, involvesMe);
      return;
    }
    this.floatText(a.dx, a.dy - radiusFor(a.wealth), fmtDelta(n.da), n.da > 0 ? COOP : n.da < 0 ? DEFECT : REFUSE, n.a === selfSid);
    this.floatText(b.dx, b.dy - radiusFor(b.wealth), fmtDelta(n.db), n.db > 0 ? COOP : n.db < 0 ? DEFECT : REFUSE, n.b === selfSid);
  }

  private floatText(x: number, y: number, text: string, color: number, big: boolean) {
    if (!text || (!big && this.cam.zoom < 0.4)) return;
    const t = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontSize: big ? 40 : 28, fontWeight: '800', fill: color, stroke: { color: 0x0d1117, width: 6 } } });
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
