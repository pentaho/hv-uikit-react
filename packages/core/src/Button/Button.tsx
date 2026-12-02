import { useMemo } from "react";
import {
  mergeStyles,
  useDefaultProps,
  type ExtractNames,
} from "@pentaho/uikit-react-utils";
import {
  getColor,
  theme,
  type HvColorAny,
  type HvRadius,
  type HvSize,
} from "@pentaho/uikit-styles";

import {
  fixedForwardRef,
  type PolymorphicComponentRef,
  type PolymorphicRef,
} from "../types/generic";
import {
  getIconSizeStyles,
  getSizeStyles,
  staticClasses,
  useClasses,
} from "./Button.styles";

type Variant = "contained" | "subtle" | "ghost";

type ColorVariant =
  | "primary"
  | "secondary"
  | "positive"
  | "negative"
  | "warning";

// the filled style (primary) has no suffix
type TypeSuffix = "" | "Subtle" | "Ghost";

export type HvButtonVariant =
  | Variant
  | `${ColorVariant}${TypeSuffix}`
  | "semantic";

export { staticClasses as buttonClasses };

export type HvButtonClasses = ExtractNames<typeof useClasses>;

export type HvButtonProps<C extends React.ElementType = "button"> =
  PolymorphicComponentRef<
    C,
    {
      /** Use the variant prop to change the visual style of the button. */
      variant?: HvButtonVariant;
      /** Whether the button is an icon-only button. */
      icon?: boolean;
      /** Whether the button is disabled or not. */
      disabled?: boolean;
      /** Class names to be applied. */
      className?: string;
      /** Element placed before the children. */
      startIcon?: React.ReactNode;
      /** Element placed after the children. */
      endIcon?: React.ReactNode;
      /** Color of the button. */
      color?: HvColorAny;
      /** Button size. */
      size?: HvSize;
      /** Button border radius. */
      radius?: HvRadius;
      /** A Jss Object used to override or extend the styles applied. */
      classes?: HvButtonClasses;
      /** Whether the button is selected or not. */
      selected?: boolean;
      /**
       * Whether the button is focusable when disabled.
       * Without this property, the accessibility of the button decreases when disabled since it's not read by screen readers.
       * Set this property to `true` when you need the button to still be focusable when disabled for accessibility purposes.
       */
      focusableWhenDisabled?: boolean;
    }
  >;

function parseVariant(variant: HvButtonVariant): [HvColorAny, Variant] {
  const deprecatedVariantMap: Record<string, HvButtonVariant> = {
    secondary: "secondarySubtle",
  };

  const mappedVariant = deprecatedVariantMap[variant];

  if (import.meta.env.DEV && mappedVariant) {
    // eslint-disable-next-line no-console
    console.warn(
      `HvButton variant '${variant}' is deprecated. Please use '${mappedVariant}'.`,
    );
  }

  if (variant === "semantic") return ["inherit", "ghost"];
  if (variant === "secondary") return ["text", "subtle"];
  if (variant === "ghost") return ["primary", "ghost"];
  if (variant === "contained" || variant === "subtle") {
    return ["text", variant];
  }

  const result = variant.split(/(?=[A-Z])/);
  if (!result[1]) return [result[0], "contained"];

  return result.map((x) => x.toLowerCase()) as [HvColorAny, Variant];
}
/**
 * Button component is used to trigger an action or event.
 *
 * @variantSemantics
 * - "primary": the default; filled, for the main action of a view, form or dialog; one per context
 * - "secondarySubtle": outlined, for secondary actions outside forms and dialogs
 * - "secondaryGhost": no fill, for Cancel and minor actions in toolbars, cards and rows; the default when icon is set
 * - "negative": filled, for the destructive action in a confirming dialog
 * - "negativeSubtle": soft fill with an outline, for destructive actions in lists and rows
 * - "negativeGhost": unfilled destructive action, in lists and rows
 * - "primarySubtle": soft primary fill with an outline, a lower-emphasis primary action
 * - "primaryGhost": unfilled, primary-colored, the lowest-emphasis primary action ("ghost" is the same)
 * - "positive…": positive, positiveSubtle and positiveGhost: avoid them, the text is below AA contrast; use primary or secondarySubtle and say the outcome in words
 * - "warning…": warning, warningSubtle and warningGhost: avoid them, for the same contrast reason
 * - "secondary": deprecated, logs a warning; use secondarySubtle
 * - "subtle": the old outlined style on a bgPage fill; use secondarySubtle
 * - "contained": filled in the color prop's color (text by default); prefer the named variants
 * - "semantic": inherits its color from the context, only for custom colored surfaces
 *
 * @stateRules
 * - "disabled": click and mouse-down handlers do not fire and aria-disabled is true; the button leaves the tab order unless focusableWhenDisabled is set
 * - "focusableWhenDisabled": keeps a disabled button focusable, so keyboard and screen-reader users still find it
 * - "selected": sets aria-pressed to its value whenever it is defined; only for real toggles, not momentary actions
 * - "icon": a square icon-only button that defaults to secondaryGhost; it needs an aria-label (prefer HvIconButton, which takes a title)
 *
 * @a11y
 * role: button (a native button with type="button"; another element through component)
 * - name: from children, or aria-label for an icon-only button
 * - disabled state: aria-disabled=true; without focusableWhenDisabled the button is also natively disabled and out of the tab order
 * - selected state: aria-pressed reflects selected, for toggle buttons
 * - discoverable: set focusableWhenDisabled when a disabled button must stay discoverable by assistive technology
 *
 * @knownIssues
 * - "color-contrast" on ".HvButton-root[data-color='warning'], .HvButton-root[data-color='positive']": the positive and warning variants (contained, subtle, ghost) write white or status-colored text below WCAG AA 4.5:1; use primary or secondarySubtle
 */
export const HvButton = fixedForwardRef(function HvButton<
  C extends React.ElementType = "button",
>(props: HvButtonProps<C>, ref: PolymorphicRef<C>) {
  const {
    classes: classesProp,
    children,
    icon = false,
    variant: variantProp = icon ? "secondaryGhost" : "primary",
    color: colorProp,
    disabled = false,
    className,
    startIcon,
    endIcon,
    size,
    radius,
    component: Component = "button",
    focusableWhenDisabled,
    onClick: onClickProp,
    onMouseDown: onMouseDownProp,
    selected,
    style,
    ...others
  } = useDefaultProps("HvButton", props);
  const { classes, css, cx } = useClasses(classesProp);
  const [parsedColor, variant] = parseVariant(variantProp);
  const color = colorProp ?? parsedColor;

  const handleClick: HvButtonProps["onClick"] = (e) => {
    if (disabled) return;
    onClickProp?.(e);
  };

  const handleMouseDown: HvButtonProps["onMouseDown"] = (e) => {
    if (disabled) return;
    onMouseDownProp?.(e);
  };

  const sizeStyles = useMemo(
    () => size && (icon ? getIconSizeStyles(size) : getSizeStyles(size)),
    [size, icon],
  );

  return (
    <Component
      ref={ref}
      style={mergeStyles(style, {
        "--color": color && getColor(color),
        "--radius": radius && theme.radii[radius],
        "--HvButton-height": sizeStyles?.height ?? "32px",
      })}
      className={cx(
        classes.root,
        classes[variant],
        classes[variantProp as keyof HvButtonClasses], // Placed after type and color CSS for DS3 override
        {
          [classes.icon]: icon,
          [classes.disabled]: disabled,
        },
        sizeStyles && css(sizeStyles),
        className,
      )}
      data-color={color}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      {...(Component === "button" && { type: "button" })}
      {...(disabled && {
        disabled: !focusableWhenDisabled,
        tabIndex: focusableWhenDisabled ? 0 : -1,
        "aria-disabled": true,
      })}
      {...(selected != null && { "aria-pressed": selected })}
      {...others}
    >
      {startIcon && <span className={classes.startIcon}>{startIcon}</span>}
      {children}
      {endIcon && <span className={classes.endIcon}>{endIcon}</span>}
    </Component>
  );
});
