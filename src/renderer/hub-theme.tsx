import {Icon} from './studio-ui';
import {uiText,useEditorLanguage} from './language';
import {useTheme} from './ui-theme';

export function HubTheme(){
  useEditorLanguage();
  const [theme,setTheme]=useTheme();
  const light=theme==='light';
  const label=uiText(light?'切换深色主题':'切换浅色主题');
  return <button className="hub-icon hub-theme-button" type="button" title={label} aria-label={label} aria-pressed={light} onClick={()=>setTheme(light?'dark':'light')}><Icon name={light?'moon':'sun'}/></button>;
}
