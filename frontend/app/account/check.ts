export type Part = 'shop_name' | 'name' | 'email' | 'password';
export type Values = Partial<Record<Part, string>>;

/** What is not right yet. The server has the last word: these are the same rules, said sooner. */
export function wrongParts(parts: Part[], values: Values, isNew: boolean): Part[] {
  return parts.filter((part) => {
    const v = (values[part] ?? '').trim();
    if (part === 'email') return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    return part === 'password' && isNew ? v.length < 8 : !v;
  });
}

/** The parts that the server did not accept, from its answer [{ loc: ['body', 'email'] }]. */
export const refusedParts = (details: unknown): Part[] => (Array.isArray(details) ? details.map((d) => d?.loc?.[1]).filter((p): p is Part => ['shop_name', 'name', 'email', 'password'].includes(p)) : []);
