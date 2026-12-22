import { Button as BaseButton } from '@base-ui/react/button';
import { externalRel } from '@sim/utils/links';
// From their own modules: the Field index imports this Button.
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import type { ControlSize } from '@ui-kit/Field/types';
import { Spinner } from '@ui-kit/Spinner';
import clsx from 'clsx';
import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type Ref, useContext } from 'react';

/** `inline` and `none` drop the vertical or all padding. */
export type ButtonSize = ControlSize | 'inline' | 'none';

const SIZE_CLASS = {
	default: 'ui-button-md',
	xs: 'ui-button-xs',
	md: 'ui-button-md',
	sm: 'ui-button-sm',
	inline: 'ui-button-inline',
	none: undefined,
} as const;

export type ButtonVariant =
	| 'primary'
	| 'secondary'
	| 'danger'
	| 'cancel'
	| 'link'
	| 'link-danger'
	| 'outline-primary'
	| 'outline-secondary'
	| 'outline-light'
	| 'outline-cancel'
	| 'warning'
	| 'field'
	| 'outline-field'
	| 'unstyled';

interface ButtonBaseProps {
	/** `null` emits the bare base bundle — no colour of its own. */
	variant?: ButtonVariant | null;
	/** Without one, the nearest Field's size, else the default padding. */
	size?: ButtonSize;
	/** A small spinner before the children, or over them for `iconOnly`, and `aria-busy`. It does not disable the button. */
	loading?: boolean;
	/** Chromeless: no padding, border or background of its own — an icon-sized hit target. */
	iconOnly?: boolean;
	className?: string;
	children?: ReactNode;
}

export type ButtonAsButton = ButtonBaseProps &
	Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & {
		as?: 'button';
		href?: never;
		ref?: Ref<HTMLButtonElement>;
		/** While disabled, sets `aria-disabled` instead of `disabled`, so the button still takes focus and hover and a tooltip on it can say why. */
		focusableWhenDisabled?: boolean;
	};

type ButtonAsAnchor = ButtonBaseProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'> & { as: 'a'; href: string };

/** `href` alone renders an anchor too. `onClick` is typed as the button's, so that a handler without `href` still infers its event. */
type ButtonWithHref = ButtonBaseProps &
	Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children' | 'onClick'> & {
		as?: never;
		href: string;
		onClick?: ButtonHTMLAttributes<HTMLButtonElement>['onClick'];
	};

type ButtonAsLabel = ButtonBaseProps & Omit<LabelHTMLAttributes<HTMLLabelElement>, 'className' | 'children'> & { as: 'label'; htmlFor: string };

export type ButtonProps = ButtonAsButton | ButtonAsAnchor | ButtonWithHref | ButtonAsLabel;

export const Button = (props: ButtonProps) => {
	const fieldSize = useContext(FieldContext)?.size;
	const variant = props.variant === undefined ? (props.iconOnly ? null : 'primary') : props.variant;
	const isLink = variant === 'link' || variant === 'link-danger' || variant === 'warning';
	const base = props.iconOnly ? 'ui-button-icon' : isLink ? 'ui-button-link' : 'ui-button';
	const classes =
		variant === 'unstyled'
			? props.className
			: clsx(
					base,
					variant && variant !== 'link' && `ui-button-${variant}`,
					!isLink && !props.iconOnly && SIZE_CLASS[props.size ?? fieldSize ?? 'default'],
					props.className,
				);
	const busy = props.loading || undefined;
	// Only a button sized as a control says so: an unsized one outside a Field keeps the default padding.
	const size = props.iconOnly || isLink || props.size === 'none' || props.size === 'inline' ? undefined : (props.size ?? fieldSize);
	const content = !props.loading ? (
		props.children
	) : (
		<>
			<span className="invisible contents" data-hidden="">
				{props.children}
			</span>
			<Spinner size="xs" className="ui-button-spinner" />
		</>
	);

	if (props.as === 'label') {
		const {
			as: _as,
			variant: _variant,
			size: _size,
			iconOnly: _iconOnly,
			loading: _loading,
			className: _className,
			children: _children,
			...labelProps
		} = props;
		return (
			<label className={classes} data-size={size} aria-busy={busy} {...labelProps}>
				{content}
			</label>
		);
	}

	// A plain anchor, deliberately not `Base.Button`.
	if (props.href !== undefined) {
		const {
			as: _as,
			variant: _variant,
			size: _size,
			iconOnly: _iconOnly,
			loading: _loading,
			className: _className,
			children: _children,
			...anchorProps
		} = props as ButtonAsAnchor;
		return (
			<a className={classes} data-size={size} aria-busy={busy} {...anchorProps} rel={externalRel(anchorProps.href, anchorProps.rel)}>
				{content}
			</a>
		);
	}

	// `type` is defaulted here rather than by Base UI, which does not do it: a <button> inside a form submits it otherwise, and several in this tree are inside forms.
	const {
		as: _as,
		variant: _variant,
		size: _size,
		iconOnly: _iconOnly,
		loading: _loading,
		className: _className,
		children: _children,
		type = 'button',
		...buttonProps
	} = props;
	return (
		<BaseButton className={classes} type={type} data-size={size} aria-busy={busy} {...buttonProps}>
			{content}
		</BaseButton>
	);
};
