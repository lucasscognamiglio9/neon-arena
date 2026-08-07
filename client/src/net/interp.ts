// Suavizado de posiciones: el server manda estado a 20Hz pero el render va a
// 60fps. Sin interpolacion las entidades se ven "a saltos". Smoother mantiene,
// por cada id, una posicion OBJETIVO (la ultima del server) y una posicion
// RENDERIZADA (la que efectivamente se dibuja), y acerca la segunda a la
// primera cada frame por un factor de lerp.

// Estado interno por entidad: pos objetivo (server) + pos renderizada (actual).
interface Entry {
  tx: number; // objetivo x
  ty: number; // objetivo y
  rx: number; // renderizada x
  ry: number; // renderizada y
}

export class Smoother {
  private readonly entries = new Map<string, Entry>();

  // Fija la posicion OBJETIVO de una entidad (la ultima recibida del server).
  // La pos renderizada no se toca aca: se mueve en value().
  track(id: string, x: number, y: number): void {
    const e = this.entries.get(id);
    if (e === undefined) {
      // Primera vez para este id: render = objetivo (sin lerp, aparece ya).
      this.entries.set(id, { tx: x, ty: y, rx: x, ry: y });
      return;
    }
    e.tx = x;
    e.ty = y;
  }

  // Acerca la pos renderizada hacia la objetivo por factor k (0..1) y devuelve
  // la nueva pos renderizada. Si el id no fue trackeado, devuelve {0,0}.
  value(id: string, k: number): { x: number; y: number } {
    const e = this.entries.get(id);
    if (e === undefined) return { x: 0, y: 0 };
    e.rx += (e.tx - e.rx) * k;
    e.ry += (e.ty - e.ry) * k;
    return { x: e.rx, y: e.ry };
  }

  // Olvida un id (entidad que dejo de existir).
  drop(id: string): void {
    this.entries.delete(id);
  }

  // Olvida todo (ej. al cambiar de sala).
  clear(): void {
    this.entries.clear();
  }
}
