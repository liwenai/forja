import * as clack from "@clack/prompts";

export class CancelledError extends Error {
  constructor() {
    super("cancelado por la persona: no se escribió nada");
    this.name = "CancelledError";
  }
}

export interface Option<T> {
  value: T;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export interface Prompter {
  intro(title: string): void;
  outro(message: string): void;
  note(body: string, title?: string): void;
  info(message: string): void;
  warn(message: string): void;
  select<T>(q: {
    id: string;
    message: string;
    options: Option<T>[];
    initial?: T;
  }): Promise<T>;
  multiselect<T>(q: {
    id: string;
    message: string;
    options: Option<T>[];
    initial?: T[];
  }): Promise<T[]>;
  text(q: {
    id: string;
    message: string;
    initial?: string;
    placeholder?: string;
    validate?: (v: string) => string | undefined;
  }): Promise<string>;
  confirm(q: {
    id: string;
    message: string;
    initial?: boolean;
  }): Promise<boolean>;
}

function unwrap<T>(v: T): Exclude<T, symbol> {
  if (clack.isCancel(v)) throw new CancelledError();
  return v as Exclude<T, symbol>;
}

/** Prompter de terminal con @clack/prompts. Ctrl+C en cualquier pregunta → CancelledError. */
export class ClackPrompter implements Prompter {
  intro(title: string) {
    clack.intro(title);
  }
  outro(message: string) {
    clack.outro(message);
  }
  note(body: string, title?: string) {
    clack.note(body, title);
  }
  info(message: string) {
    clack.log.info(message);
  }
  warn(message: string) {
    clack.log.warn(message);
  }
  async select<T>(q: {
    message: string;
    options: Option<T>[];
    initial?: T;
  }): Promise<T> {
    return unwrap(
      await clack.select<T>({
        message: q.message,
        // biome-ignore lint/suspicious/noExplicitAny: tipos de opción de clack dependen de T
        options: q.options as any,
        ...(q.initial !== undefined ? { initialValue: q.initial } : {}),
      }),
    );
  }
  async multiselect<T>(q: {
    message: string;
    options: Option<T>[];
    initial?: T[];
  }): Promise<T[]> {
    return unwrap(
      await clack.multiselect<T>({
        message: q.message,
        // biome-ignore lint/suspicious/noExplicitAny: tipos de opción de clack dependen de T
        options: q.options as any,
        initialValues: q.initial ?? [],
        required: false,
      }),
    );
  }
  async text(q: {
    message: string;
    initial?: string;
    placeholder?: string;
    validate?: (v: string) => string | undefined;
  }): Promise<string> {
    const v = unwrap(
      await clack.text({
        message: q.message,
        ...(q.initial !== undefined ? { initialValue: q.initial } : {}),
        ...(q.placeholder !== undefined ? { placeholder: q.placeholder } : {}),
        ...(q.validate
          ? { validate: (x: string | undefined) => q.validate?.(x ?? "") }
          : {}),
      }),
    );
    return (v ?? "").trim();
  }
  async confirm(q: { message: string; initial?: boolean }): Promise<boolean> {
    return unwrap(
      await clack.confirm({
        message: q.message,
        initialValue: q.initial ?? true,
      }),
    );
  }
}

/**
 * Prompter para tests y modo guionizado: responde por id; sin respuesta usa el valor inicial.
 * Registra qué se preguntó (para medir RNF-14) y lo que se mostró.
 */
export class ScriptedPrompter implements Prompter {
  readonly asked: string[] = [];
  readonly shown: string[] = [];
  private readonly queues = new Map<string, unknown[]>();

  constructor(
    answers: Record<string, unknown | unknown[]> = {},
    opts: { sequences?: string[]; cancelAt?: string } = {},
  ) {
    for (const [id, v] of Object.entries(answers)) {
      this.queues.set(
        id,
        opts.sequences?.includes(id) && Array.isArray(v) ? [...v] : [v],
      );
    }
    this.cancelAt = opts.cancelAt;
  }
  private readonly cancelAt: string | undefined;

  private take<T>(id: string, fallback: T | undefined): T {
    this.asked.push(id);
    if (id === this.cancelAt) throw new CancelledError();
    const q = this.queues.get(id);
    if (q?.length) {
      const v = q.length > 1 ? q.shift() : q[0];
      return v as T;
    }
    if (fallback === undefined)
      throw new Error(`ScriptedPrompter: sin respuesta para "${id}"`);
    return fallback;
  }

  intro(t: string) {
    this.shown.push(t);
  }
  outro(t: string) {
    this.shown.push(t);
  }
  note(body: string, title?: string) {
    this.shown.push(title ? `${title}\n${body}` : body);
  }
  info(t: string) {
    this.shown.push(t);
  }
  warn(t: string) {
    this.shown.push(t);
  }
  async select<T>(q: {
    id: string;
    options: Option<T>[];
    initial?: T;
  }): Promise<T> {
    return this.take(
      q.id,
      q.initial ?? q.options.find((o) => !o.disabled)?.value,
    );
  }
  async multiselect<T>(q: { id: string; initial?: T[] }): Promise<T[]> {
    return this.take(q.id, q.initial ?? []);
  }
  async text(q: {
    id: string;
    initial?: string;
    validate?: (v: string) => string | undefined;
  }): Promise<string> {
    const v = this.take<string>(q.id, q.initial ?? "");
    const err = q.validate?.(v);
    if (err) throw new Error(`respuesta inválida para ${q.id}: ${err}`);
    return v.trim();
  }
  async confirm(q: { id: string; initial?: boolean }): Promise<boolean> {
    return this.take(q.id, q.initial ?? true);
  }
}
