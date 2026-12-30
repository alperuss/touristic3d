import type { en } from './en';
/** Texts for a count, by CLDR plural rule of the language. `other` is always there. */
export type Plural = { readonly other: string } & Partial<Readonly<Record<Intl.LDMLPluralRule, string>>>;
type Base = typeof en;
/** Every language must define exactly the keys of en.ts: a missing or unknown key is a type error. */
export type Dict = { readonly [K in keyof Base]: Base[K] extends string ? string : Plural };
export type TextKey = { [K in keyof Base]: Base[K] extends string ? K : never }[keyof Base];
export type PluralKey = Exclude<keyof Base, TextKey>;
