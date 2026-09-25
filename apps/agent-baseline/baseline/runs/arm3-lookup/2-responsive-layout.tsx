import { HvGrid } from "@pentaho/uikit-react-core";

/**
 * Gutter between columns/rows, as a multiple of the theme's 8px spacing base.
 * `3 × 8px = 24px`, applied both horizontally and vertically.
 */
const GUTTER = 3;

export interface ThreeColumnLayoutProps {
  /** Content of the first column. */
  left: React.ReactNode;
  /** Content of the second column. */
  center: React.ReactNode;
  /** Content of the third column. */
  right: React.ReactNode;
  /** Class name applied to the grid container. */
  className?: string;
}

/**
 * Three equal columns on medium screens and up (≥960px), stacking into a
 * single column below that breakpoint, with 24px gutters throughout.
 */
export function ThreeColumnLayout(props: ThreeColumnLayoutProps) {
  const { left, center, right, className } = props;

  return (
    <HvGrid container spacing={GUTTER} className={className}>
      <HvGrid size={{ xs: 12, md: 4 }}>{left}</HvGrid>
      <HvGrid size={{ xs: 12, md: 4 }}>{center}</HvGrid>
      <HvGrid size={{ xs: 12, md: 4 }}>{right}</HvGrid>
    </HvGrid>
  );
}

export default ThreeColumnLayout;
