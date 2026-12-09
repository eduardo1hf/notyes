/** Grade espacial uniforme para consultas de vizinhança O(1) amortizado. */
export class SpatialGrid<T extends { x: number; y: number }> {
  private cells = new Map<number, T[]>();
  constructor(public cellSize: number) {}

  private key(cx: number, cy: number) {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  clear() {
    this.cells.clear();
  }

  insert(item: T) {
    const k = this.key(Math.floor(item.x / this.cellSize), Math.floor(item.y / this.cellSize));
    let c = this.cells.get(k);
    if (!c) {
      c = [];
      this.cells.set(k, c);
    }
    c.push(item);
  }

  /** Itera itens nas células que cobrem o círculo (x,y,r). O chamador filtra pela distância exata. */
  forEachNear(x: number, y: number, r: number, fn: (item: T) => void) {
    const x0 = Math.floor((x - r) / this.cellSize), x1 = Math.floor((x + r) / this.cellSize);
    const y0 = Math.floor((y - r) / this.cellSize), y1 = Math.floor((y + r) / this.cellSize);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const c = this.cells.get(this.key(cx, cy));
        if (c) for (const it of c) fn(it);
      }
  }
}
