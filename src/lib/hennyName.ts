import type { Fryer } from './types';

/** "4" is Henny 4, a spicy "1" is Spicy Henny 1, and a name stays as it was typed. Same as boil_out_fill() in the database. */
export const hennyName = (f: Pick<Fryer, 'name' | 'spicy'>) => (/^\d+$/.test(f.name.trim()) ? `${f.spicy ? 'Spicy Henny' : 'Henny'} ${f.name.trim()}` : f.name);
