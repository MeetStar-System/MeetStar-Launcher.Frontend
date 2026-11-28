import type { GlobalThemeOverrides } from 'naive-ui'

/**
 * naive-ui 主题桥。
 *
 * naive 在 JS 里用 seemly 解析颜色并派生 hover/pressed 变体，
 * 不认 var() 和 color-mix()——传 CSS 变量会直接抛
 * "[seemly/rgba]: Invalid color value" 并让部分组件渲染失败。
 * 所以这里按明暗两档给具体色值，数值与 tokens.css 保持一致。
 */

export type ThemeMode = 'light' | 'dark'

interface Palette {
  ink: string
  ink2: string
  ink3: string
  line: string
  lineStrong: string
  faceSunken: string
  faceHover: string
  popFill: string
  accent: string
  accentHover: string
  accentPressed: string
  accentText: string
  accentSoft: string
  accentBorderHover: string
  accentInk: string
  danger: string
  dangerHover: string
  dangerPressed: string
  success: string
  warning: string
  info: string
}

const LIGHT: Palette = {
  ink: '#121821',
  ink2: '#4d5764',
  ink3: '#78828f',
  line: 'rgba(16, 24, 34, 0.1)',
  lineStrong: 'rgba(16, 24, 34, 0.19)',
  faceSunken: 'rgba(16, 24, 34, 0.045)',
  faceHover: 'rgba(255, 255, 255, 0.82)',
  popFill: 'rgba(251, 252, 254, 0.9)',
  accent: '#8e8cd8',
  accentHover: '#9e9ce2',
  accentPressed: '#6f6cc0',
  accentText: '#514db3',
  accentSoft: 'rgba(142, 140, 216, 0.14)',
  accentBorderHover: 'rgba(142, 140, 216, 0.55)',
  accentInk: '#14113d',
  danger: '#c33a2c',
  dangerHover: '#ca5245',
  dangerPressed: '#a43125',
  success: '#1f8f55',
  warning: '#b97a12',
  info: '#3c7fa8',
}

const DARK: Palette = {
  ink: '#e9edf4',
  ink2: '#9aa4b3',
  ink3: '#6c7684',
  line: 'rgba(255, 255, 255, 0.075)',
  lineStrong: 'rgba(255, 255, 255, 0.16)',
  faceSunken: 'rgba(0, 0, 0, 0.22)',
  faceHover: 'rgba(255, 255, 255, 0.095)',
  popFill: 'rgba(26, 32, 41, 0.9)',
  accent: '#a5a3e8',
  accentHover: '#b3b1f0',
  accentPressed: '#8a87d4',
  accentText: '#b9b7f2',
  accentSoft: 'rgba(165, 163, 232, 0.16)',
  accentBorderHover: 'rgba(165, 163, 232, 0.55)',
  accentInk: '#14113d',
  danger: '#e0574a',
  dangerHover: '#e46b60',
  dangerPressed: '#bc493e',
  success: '#4ec98a',
  warning: '#d19a4a',
  info: '#6aa3c8',
}

export function createThemeOverrides(mode: ThemeMode): GlobalThemeOverrides {
  const p = mode === 'dark' ? DARK : LIGHT

  return {
    common: {
      fontFamily: 'var(--font-ui)',
      fontSize: '13px',
      fontSizeMedium: '13px',
      fontSizeSmall: '12px',
      borderRadius: '8px',
      borderRadiusSmall: '6px',

      primaryColor: p.accent,
      primaryColorHover: p.accentHover,
      primaryColorPressed: p.accentPressed,
      primaryColorSuppl: p.accent,
      errorColor: p.danger,
      errorColorHover: p.dangerHover,
      errorColorPressed: p.dangerPressed,
      errorColorSuppl: p.danger,
      warningColor: p.warning,
      warningColorHover: p.warning,
      warningColorPressed: p.warning,
      warningColorSuppl: p.warning,
      successColor: p.success,
      successColorHover: p.success,
      successColorPressed: p.success,
      successColorSuppl: p.success,
      infoColor: p.info,
      infoColorHover: p.info,
      infoColorPressed: p.info,
      infoColorSuppl: p.info,

      textColorBase: p.ink,
      textColor1: p.ink,
      textColor2: p.ink2,
      textColor3: p.ink3,
      placeholderColor: p.ink3,
      placeholderColorDisabled: p.ink3,
      iconColor: p.ink2,
      iconColorHover: p.ink,
      iconColorPressed: p.ink,
      closeIconColor: p.ink2,
      closeIconColorHover: p.ink,
      closeIconColorPressed: p.ink,

      dividerColor: p.line,
      borderColor: p.lineStrong,
      bodyColor: 'transparent',
      cardColor: 'transparent',
      modalColor: p.popFill,
      popoverColor: p.popFill,
      tableColor: 'transparent',
      inputColor: p.faceSunken,
      inputColorDisabled: p.faceSunken,
      actionColor: 'transparent',
      hoverColor: p.faceHover,
      clearColor: 'transparent',
      scrollbarColor: p.lineStrong,
      scrollbarColorHover: p.ink3,
    },
    Button: {
      // 主按钮沿用「金底深字」，naive 默认的白字对比度不够
      textColorPrimary: p.accentInk,
      textColorPrimaryHover: p.accentInk,
      textColorPrimaryPressed: p.accentInk,
      textColorPrimaryFocus: p.accentInk,
      textColorDisabled: p.ink3,
      borderDisabled: `1px solid ${p.line}`,
      colorDisabled: p.faceSunken,
      weight: '600',
    },
    Input: {
      color: p.faceSunken,
      colorFocus: p.faceSunken,
      colorDisabled: p.faceSunken,
      border: `1px solid ${p.lineStrong}`,
      borderHover: `1px solid ${p.accentBorderHover}`,
      borderFocus: `1px solid ${p.accent}`,
      boxShadowFocus: p.accentSoft,
      caretColor: p.accentText,
    },
    Switch: {
      railColor: p.lineStrong,
      railColorActive: p.accent,
      loadingColor: p.accent,
      boxShadowFocus: p.accentSoft,
    },
    Tabs: {
      tabFontWeightActive: '600',
      tabTextColorActiveColor: p.accentText,
      tabTextColorHoverColor: p.ink,
      barColor: p.accent,
    },
    Tag: {
      colorPrimary: p.accentSoft,
      textColorPrimary: p.accentText,
      borderPrimary: `1px solid ${p.accent}`,
    },
    Form: {
      labelTextColor: p.ink2,
      labelFontSizeTop: '12px',
      blankHeight: '0px',
    },
    Modal: {
      color: p.popFill,
      textColor: p.ink,
    },
    Spin: {
      color: p.accentText,
    },
  }
}
