import type { ComponentDef } from "./component";

/** The set of components a SayShape instance understands. */
export class Registry {
  private defs = new Map<string, ComponentDef>();
  /** The engine's own elements (the what-if line): found by get, never by has or all, so no spec can write them and no guide lists them. */
  private own = new Map<string, ComponentDef>();

  constructor(defs: ComponentDef[] = []) {
    this.register(...defs);
  }

  register(...defs: ComponentDef[]): this {
    for (const d of defs) this.defs.set(d.type, d);
    return this;
  }

  /** Register one of the engine's own elements, which specs can't write. */
  internal(def: ComponentDef): this {
    this.own.set(def.type, def);
    return this;
  }

  get(type: string): ComponentDef | undefined {
    return this.defs.get(type) ?? this.own.get(type);
  }

  has(type: string): boolean {
    return this.defs.has(type);
  }

  all(): ComponentDef[] {
    return [...this.defs.values()];
  }
}
