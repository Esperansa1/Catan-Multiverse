import { fail } from './util.js';

/** The unchecked data sent with a module command. */
export type Payload = Record<string, unknown>;
export const str = (v: unknown): string => typeof v === 'string' && v.length > 0 && v.length < 200 ? v : fail('Invalid command');
