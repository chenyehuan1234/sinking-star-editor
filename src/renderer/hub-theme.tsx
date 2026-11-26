import {useState} from 'react';
import {Icon} from './studio-ui';
import {uiText,useEditorLanguage} from './language';

const themeKey='sstar-hub-theme';
function initialTheme(){
  try{return localStorage.getItem(themeKey)==='light';}catch{return false;}
}

export function HubTheme(){
  useEditorLanguage();
  const [light,setLight]=useState(initialTheme);
  document.documentElement.dataset.hubTheme=light?'light':'dark';
  const label=uiText(light?'切换深色主题':'切换浅色主题');
  return <button className="hub-icon hub-theme-button" type="button" title={label} aria-label={label} aria-pressed={light} onClick={()=>{
    setLight(!light);
    try{localStorage.setItem(themeKey,light?'dark':'light');}catch{/* Keep the theme for this window. */}
  }}><Icon name={light?'moon':'sun'}/></button>;
}
