/** Canonical FontAwesome 6 names the app uses. */
export type IconName =
	| 'arrow-left'
	| 'arrow-right'
	| 'arrow-right-arrow-left'
	| 'arrow-right-from-bracket'
	| 'arrow-rotate-left'
	| 'arrow-up'
	| 'arrow-up-right-from-square'
	| 'arrows-rotate'
	| 'ban'
	| 'bars'
	| 'battle-net'
	| 'book'
	| 'bookmark'
	| 'bug'
	| 'bullseye'
	| 'calculator'
	| 'caret-down'
	| 'caret-right'
	| 'cart-plus'
	| 'check'
	| 'check-circle'
	| 'chess-pawn'
	| 'chevron-down'
	| 'chevron-left'
	| 'chevron-right'
	| 'chevron-up'
	| 'circle-check'
	| 'circle-exclamation'
	| 'circle-info'
	| 'circle-question'
	| 'clipboard'
	| 'cog'
	| 'copy'
	| 'discord'
	| 'download'
	| 'ellipsis'
	| 'expand'
	| 'eye'
	| 'eye-slash'
	| 'file-arrow-up'
	| 'file-code'
	| 'file-lines'
	| 'filter'
	| 'gauge-high'
	| 'gear'
	| 'github'
	| 'globe'
	| 'grip-lines'
	| 'info-circle'
	| 'link'
	| 'list-check'
	| 'lock'
	| 'magnifying-glass'
	| 'magnifying-glass-minus'
	| 'magnifying-glass-plus'
	| 'map-pin'
	| 'minus'
	| 'paste'
	| 'patreon'
	| 'pause'
	| 'paw'
	| 'pencil'
	| 'pencil-alt'
	| 'play'
	| 'plus'
	| 'plus-minus'
	| 'right-from-bracket'
	| 'rotate-left'
	| 'scale-balanced'
	| 'screwdriver-wrench'
	| 'shirt'
	| 'spinner'
	| 'stairs'
	| 'star'
	| 'table-cells'
	| 'terminal'
	| 'times'
	| 'triangle-exclamation'
	| 'user'
	| 'wow'
	| 'xmark';

/** FA5 spellings mapped to FA6. rotate-left and arrow-right-from-bracket are deliberately absent: different glyphs, not aliases. */
export const ICON_ALIASES = {
	'exclamation-triangle': 'triangle-exclamation',
	'exclamation-circle': 'circle-exclamation',
	'question-circle': 'circle-question',
} as const satisfies Record<string, IconName>;

export type IconAlias = keyof typeof ICON_ALIASES;

/** base is the bare fa prefix, which FontAwesome resolves to the default style. */
export type IconStyle = 'solid' | 'regular' | 'brands' | 'base';

/** Sizes FontAwesome defines. `fa-1xl`, used by the toast close button, is not one of them. */
export type IconSize = '2xs' | 'xs' | 'sm' | 'lg' | 'xl' | '2xl' | '1x' | '2x' | '3x' | '4x' | '5x';

export const ICON_STYLE_CLASS: Record<IconStyle, string> = {
	solid: 'fas',
	regular: 'far',
	brands: 'fab',
	base: 'fa',
};
