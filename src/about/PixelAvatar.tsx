import React from 'react';

interface PixelAvatarProps {
  skin: string;
  hair: string;
  top: string;
  className?: string;
}

// 12x16 pixel avatar sprite
const AVATAR_ROWS = [
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..hhsssshh..',
  '..hssssssh..',
  '..hsissish..',
  '..hssssssh..',
  '...ssssss...',
  '..tttttttt..',
  '.tttttttttt.',
  '.stttttttts.',
  '.stttttttts.',
  '..tttttttt..',
  '..bbbbbbbb..',
  '..bbb..bbb..',
  '..bbb..bbb..',
  '..iii..iii..',
];

export const PixelAvatar: React.FC<PixelAvatarProps> = ({
  skin,
  hair,
  top,
  className = '',
}) => {
  const colorFor = (ch: string): string | null => {
    switch (ch) {
      case 'h':
        return hair;
      case 's':
        return skin;
      case 't':
        return top;
      case 'b':
        return 'var(--rf-sage)';
      case 'i':
        return 'var(--rf-ink)';
      default:
        return null;
    }
  };

  return (
    <svg
      viewBox="0 0 12 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {AVATAR_ROWS.map((row, r) =>
        row.split('').map((ch, c) => {
          const fill = colorFor(ch);
          if (!fill) return null;
          return <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill={fill} />;
        })
      )}
    </svg>
  );
};
