import english from './locales/en.json';
import chinese from './locales/zh-CN.json';

export const editorLanguages = {
  'zh-CN': { name: '简体中文', short: '中文', messages: chinese },
  en: { name: 'English', short: 'EN', messages: english },
} as const;

export type EditorLanguage = keyof typeof editorLanguages;
export const defaultEditorLanguage: EditorLanguage = 'zh-CN';

export function isEditorLanguage(value: unknown): value is EditorLanguage {
  return typeof value === 'string' && Object.hasOwn(editorLanguages, value);
}

export function translate(language: EditorLanguage, source: string, ...values: unknown[]): string {
  const key = source.trim();
  const pack = editorLanguages[language];
  const messages: Readonly<Record<string, string>> | undefined = 'messages' in pack ? pack.messages : undefined;
  const translated = messages && Object.hasOwn(messages, key) ? messages[key] : undefined;
  const text = translated === undefined ? source : source.replace(key, () => translated);
  return values.length ? text.replace(/\{(\d+)\}/g, (match, index) => Number(index) < values.length ? String(values[Number(index)]) : match) : text;
}

const han = /\p{Script=Han}/u;
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
type MessagePattern = { key: string; pattern: RegExp; indexes: number[] };
const patterns = new Map<EditorLanguage, Map<string, MessagePattern[]>>();

function messagePatterns(language: EditorLanguage) {
  const previous = patterns.get(language);
  if (previous) return previous;
  const result = new Map<string, MessagePattern[]>();
  const pack = editorLanguages[language];
  if ('messages' in pack) for (const key of Object.keys(pack.messages)) {
    const parts = key.split(/\{(\d+)\}/g);
    const prefix = parts[0];
    if (parts.length === 1 || prefix.length < 2 || !han.test(prefix)) continue;
    const indexes = parts.filter((_, i) => i % 2 === 1).map(Number);
    const escaped = parts.map((part, i) => i % 2 ? '(.+?)' : escapePattern(part)).join('');
    const bucket = prefix.slice(0, 2);
    if (!result.has(bucket)) result.set(bucket, []);
    result.get(bucket)!.push({key, pattern:new RegExp('^'+escaped+'$', 'su'), indexes});
  }
  patterns.set(language, result);
  return result;
}

/** Translate diagnostics produced by the native backend. Keep interpolated paths and IDs intact. */
export function translateMessage(language: EditorLanguage, source: string): string {
  if (language === defaultEditorLanguage || !han.test(source)) return source;
  const clean = source.replace(/^Error: Error invoking remote method '[^']+': (?:Error: )?/, '').replace(/^Error: /, '');
  const exact = translate(language, clean);
  if (exact !== clean) return exact;
  for (const {key, pattern, indexes} of messagePatterns(language).get(clean.slice(0, 2)) ?? []) {
    const match = pattern.exec(clean);
    if (!match) continue;
    const args: string[] = [];
    indexes.forEach((index, i) => { args[index] = match[i + 1]; });
    return translate(language, key, ...args);
  }
  return source;
}

export interface EditorLanguageApi {
  get(): Promise<EditorLanguage>;
  set(language: EditorLanguage): Promise<EditorLanguage>;
  onChange(listener: (language: EditorLanguage) => void): () => void;
}

declare global {
  interface Window { editorLanguage?: EditorLanguageApi }
}
