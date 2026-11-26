import {useEffect, useState, useSyncExternalStore} from 'react';
import {defaultEditorLanguage, editorLanguages, isEditorLanguage, translate, translateMessage, type EditorLanguage} from '../language';

let language: EditorLanguage = defaultEditorLanguage;
const webLanguageKey='sstar-community-language';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function applyLanguage(next: EditorLanguage) {
  if (!isEditorLanguage(next) || next === language) return;
  language = next;
  document.documentElement.lang = next;
  document.title = uiText('沉星之序 · 关卡工作台');
  listeners.forEach(listener => listener());
}

export function getEditorLanguage() { return language; }
export function useEditorLanguage() { return useSyncExternalStore(subscribe, getEditorLanguage); }
export function uiText(source: string, ...values: unknown[]) { return translate(language, source, ...values); }
export function uiMessage<T>(value: T): T;
export function uiMessage(value: unknown) { return typeof value === 'string' ? translateMessage(language, value) : value; }

/** Editor-generated asset labels may contain model names and several translated terms. */
export function uiLabel(source: string) {
  const exact = uiText(source);
  if (exact !== source || language === defaultEditorLanguage) return exact;
  return source.split(/( · |\r?\n)/).map(part=>uiMessage(part)).join('');
}

export async function initializeEditorLanguage() {
  const api = window.editorLanguage;
  if (!api) {
    try {const saved=localStorage.getItem(webLanguageKey);if(isEditorLanguage(saved))applyLanguage(saved);} catch { /* Storage may be disabled. */ }
    return;
  }
  let receivedChange = false;
  const stop = api.onChange(next => { receivedChange = true; applyLanguage(next); });
  window.addEventListener('pagehide', stop, {once:true});
  try {
    const initial = await api.get();
    if (!receivedChange) applyLanguage(initial);
  } catch { /* The editor can still open with its default language. */ }
}

export function LanguageSelector() {
  const selected = useEditorLanguage();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => setError(false), [selected]);

  async function change(next: string) {
    if (!isEditorLanguage(next)) return;
    setPending(true);
    setError(false);
    try {
      if(window.editorLanguage)applyLanguage(await window.editorLanguage.set(next));
      else {try {localStorage.setItem(webLanguageKey,next);} catch { /* The preference applies for this visit. */ } applyLanguage(next);}
    } catch { setError(true); }
    finally { setPending(false); }
  }

  return <div className="project-language">
    <select aria-label={uiText('界面语言')} title={uiText('界面语言')} value={selected} disabled={pending} onChange={event=>void change(event.target.value)}>
      {Object.entries(editorLanguages).map(([id, option])=><option key={id} value={id} lang={id}>{option.name}</option>)}
    </select>
    {error&&<span className="project-tab-error" role="alert">{uiText('无法切换界面语言')}</span>}
  </div>;
}
