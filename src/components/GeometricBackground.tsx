import React from 'react';

interface GeometricBackgroundProps {
  isDark?: boolean;
  style?: React.CSSProperties;
  className?: string;
  variant?: 'full' | 'card' | 'compact';
}

/**
 * Editorial Studio subtle ambient surface wash.
 * Intentionally restrained (no graph-paper grids or busy polygons) to keep reading and writing calm.
 */
export const GeometricBackground: React.FC<GeometricBackgroundProps> = ({
  isDark = false,
  style,
  className = '',
  variant = 'full',
}) => {
  const accent = isDark ? 'rgba(30, 91, 214, 0.16)' : 'rgba(30, 91, 214, 0.045)';
  const secondary = isDark ? 'rgba(33, 199, 245, 0.09)' : 'rgba(33, 199, 245, 0.04)';

  return (
    <div
      className={`geometric-bg-${variant} ${className}`}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 0,
        borderRadius: variant === 'card' ? 'inherit' : undefined,
        background:
          variant === 'card'
            ? `radial-gradient(circle at 100% 0%, ${accent} 0%, transparent 60%)`
            : `radial-gradient(ellipse 65% 45% at 15% 0%, ${accent} 0%, transparent 70%), radial-gradient(ellipse 50% 40% at 95% 100%, ${secondary} 0%, transparent 70%)`,
        ...style,
      }}
      aria-hidden="true"
    />
  );
};
