import { useTranslation } from 'react-i18next';
import { useTheme, type ThemeStyle } from '../../../Contexts/ThemeContext';

const STYLES: ThemeStyle[] = ['business', 'jarvis'];

const Settings_Appearance = () => {
  const { t } = useTranslation('settings');
  const { mode, style, handleDarkMode, handleLightMode, handleAutoMode, handleStyle } = useTheme();
  const modes = [
    { key: 'light', on: handleLightMode },
    { key: 'dark', on: handleDarkMode },
    { key: 'auto', on: handleAutoMode },
  ] as const;

  return (
    <div className='Settings_section'>
      <div className='Settings_section_title'>{t('appearance.title')}</div>
      <p className='Settings_section_description'>{t('appearance.description')}</p>

      <div className='Settings_appearance_group'>
        <div className='Settings_appearance_label'>{t('appearance.styleLabel')}</div>
        <div className='Settings_themes Settings_appearance_grid'>
          {STYLES.map((item) => (
            <button key={item} type='button' className={`Settings_theme${style === item ? ' active' : ''}`} aria-pressed={style === item} onClick={() => handleStyle(item)}>
              <span className={`Settings_style_swatch ${item}`} aria-hidden='true'>
                <span />
                <span />
                <span />
              </span>
              <span className='Settings_theme_text'>
                <span className='Settings_theme_name'>{t(`appearance.styles.${item}.name`)}</span>
                <span className='Settings_theme_hint'>{t(`appearance.styles.${item}.hint`)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className='Settings_appearance_group'>
        <div className='Settings_appearance_label'>{t('appearance.modeLabel')}</div>
        <div className='Settings_themes Settings_appearance_grid'>
          {modes.map((item) => (
            <button key={item.key} type='button' className={`Settings_theme${mode === item.key ? ' active' : ''}`} aria-pressed={mode === item.key} onClick={item.on}>
              <span className='Settings_theme_text'>
                <span className='Settings_theme_name'>{t(`appearance.modes.${item.key}.name`)}</span>
                <span className='Settings_theme_hint'>{t(`appearance.modes.${item.key}.hint`)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Settings_Appearance;
