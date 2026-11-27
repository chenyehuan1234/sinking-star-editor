import {useLayoutEffect,useSyncExternalStore} from 'react';
import {readPref} from './local-preferences';
import './ui-theme.css';

type Theme='dark'|'light';
const themeKey='sstar-ui-theme';
const changeEvent='sstar:theme-preference';
let inMemoryTheme:Theme|undefined;

function getTheme():Theme{
  try{
    const stored=inMemoryTheme??localStorage.getItem(themeKey)??localStorage.getItem('sstar-hub-theme');
    return (stored??readPref('theme0713','dark'))==='light'?'light':'dark';
  }catch{return inMemoryTheme??'dark';}
}

function subscribe(update:()=>void){
  const storage=(event:StorageEvent)=>{if(event.key===themeKey||event.key===null)update();};
  window.addEventListener('storage',storage);
  window.addEventListener(changeEvent,update);
  return ()=>{
    window.removeEventListener('storage',storage);
    window.removeEventListener(changeEvent,update);
  };
}

function setTheme(theme:Theme){
  try{localStorage.setItem(themeKey,theme);inMemoryTheme=undefined;}
  catch{inMemoryTheme=theme;}
  window.dispatchEvent(new Event(changeEvent));
}

export function useTheme(){
  const theme=useSyncExternalStore(subscribe,getTheme);
  useLayoutEffect(()=>{
    if(document.documentElement.dataset.theme===theme)return;
    document.documentElement.dataset.theme=theme;
    window.dispatchEvent(new Event('sstar:theme'));
  },[theme]);
  return [theme,setTheme] as const;
}
