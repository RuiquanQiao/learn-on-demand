// 全站图标与只有图标的按钮。尺寸只在这里定义，按用途取用，不在各处写死。
export const ICON_SIZE = {
  mark: 12, // 标记、箭头等附在文字旁的小图形
  note: 14, // 次要文字旁
  text: 16, // 按钮文字旁
  button: 18, // 只有图标的按钮
  window: 20, // 全屏查看器等窗口级按钮
  brand: 26, // 顶栏的标志（图形按 26 格绘制，见 Brand.jsx）
  toast: 28, // 提示中的对勾
}

function Svg({ size = 'button', children, ...rest }) {
  const n = ICON_SIZE[size]
  return (
    <svg width={n} height={n} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={size === 'mark' ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      {children}
    </svg>
  )
}
const icon = (d) =>
  function Icon({ size, ...rest }) {
    return (
      <Svg size={size} {...rest}>
        <path d={d} />
      </Svg>
    )
  }
const solid = (d) =>
  function Icon({ size }) {
    return (
      <Svg size={size} fill="currentColor" stroke="none">
        <path d={d} />
      </Svg>
    )
  }

export const IconSearch = icon('M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M20 20l-3.9-3.9')
export const IconSun = icon('M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4')
export const IconMoon = icon('M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z')
export const IconMenu = icon('M4 7h16M4 12h16M4 17h10')
export const IconType = icon('M3 18L8 6l5 12M4.8 14h6.4M15 18v-6.5a2.5 2.5 0 0 1 5 0V18M15 14.5h5')
export const IconClose = icon('M6 6l12 12M18 6L6 18')
export const IconCheck = icon('M5 12.5l4.5 4.5L19 7')
export const IconHistory = icon('M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0M12 7.5V12l3 2')
export const IconShare = icon('M12 15V3.5M8 7.2l4-3.9 4 3.9M5 12.5V20h14v-7.5')
export const IconReset = icon('M4.5 4.5v5h5M4.9 9.5a8 8 0 1 1 -0.6 4.5')
export const IconExport = icon('M12 4v11M8 11.2l4 3.9 4-3.9M5 19.5h14')
export const IconImport = icon('M12 15V4M8 7.8l4-3.9 4 3.9M5 19.5h14')
export const IconLock = icon('M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3M5 10.5h14v9.5h-14zM12 14.2v2.2')
export const IconUnlock = icon('M7.5 10.5V7.5a4.5 4.5 0 0 1 8.7 -1.6M5 10.5h14v9.5h-14zM12 14.2v2.2')
export const IconEye = icon('M2.5 12c2.2-4 5.5-6.2 9.5-6.2s7.3 2.2 9.5 6.2c-2.2 4-5.5 6.2-9.5 6.2s-7.3-2.2-9.5-6.2zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0')
export const IconEyeOff = icon('M2.5 12c2.2-4 5.5-6.2 9.5-6.2s7.3 2.2 9.5 6.2c-2.2 4-5.5 6.2-9.5 6.2s-7.3-2.2-9.5-6.2zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M4.5 19.5l15-15')
export const IconNext = icon('M9 5l7 7-7 7')
export const IconPrev = icon('M15 5l-7 7 7 7')
export const IconArrow = icon('M5 12h14M13 6l6 6-6 6')
export const IconActual = icon('M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7')
export const IconFit = icon('M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7')
export const IconPlay = solid('M7 4.5v15l12.5-7.5z')
export const IconPause = solid('M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z')

/** 指向右侧的箭头，展开后指向下方：用于目录、分组标题这类「标题在前、内容在下」的折叠 */
export const IconChevron = ({ open, size = 'mark' }) => (
  <Svg size={size} style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
)
/** 指向下方的箭头，展开后指向上方：用于文字末尾的展开、下拉按钮 */
export const IconCaret = ({ open, size = 'mark' }) => (
  <Svg size={size} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
    <path d="M6 9.5l6 6 6-6" />
  </Svg>
)

/**
 * 只有图标的按钮：label 既是读屏名称，也是悬停时的提示。
 * inline 为跟在一行文字末尾的小按钮（展开、收起）。
 */
export function IconButton({ icon: Icon, label, tip = label, inline = false, className = '', children, ...rest }) {
  return (
    <button type="button" className={`lod-icon-btn${inline ? ' is-inline' : ''}${className ? ' ' + className : ''}`} aria-label={label} data-tip={tip} {...rest}>
      {Icon && <Icon />}
      {children}
    </button>
  )
}
