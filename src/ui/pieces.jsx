import React from 'react';

/**
 * The board's king (react-chessboard's default cburnett king), drawn without the cross on top.
 * A small ball takes the cross's place so the top doesn't look cut off. Everything else is the original artwork, so it sits with the other default pieces unchanged.
 */
export function KingSvg({ color = 'w', size = 45, className, style }) {
  const white = color === 'w';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width={size} height={size} className={className} style={style} aria-hidden="true">
      <g fill="none" fillRule="evenodd" stroke="#000000" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="22.5" cy="9.4" r="2" fill={white ? '#ffffff' : '#000000'} />
        <path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25" fill={white ? '#ffffff' : '#000000'} strokeLinecap="butt" strokeLinejoin="miter" />
        <path d="M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37" fill={white ? '#ffffff' : '#000000'} />
        {white ? (
          <>
            <path d="M 12.5,30 C 18,27 27,27 32.5,30" />
            <path d="M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5" />
            <path d="M 12.5,37 C 18,34 27,34 32.5,37" />
          </>
        ) : (
          <>
            <path d="M 32,29.5 C 32,29.5 40.5,25.5 38.03,19.85 C 34.15,14 25,18 22.5,24.5 L 22.5,26.6 L 22.5,24.5 C 20,18 10.85,14 6.97,19.85 C 4.5,25.5 13,29.5 13,29.5" stroke="#ffffff" />
            <path d="M 12.5,30 C 18,27 27,27 32.5,30 M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5 M 12.5,37 C 18,34 27,34 32.5,37" stroke="#ffffff" />
          </>
        )}
      </g>
    </svg>
  );
}

const DETAIL = 'M 32,29.5 C 32,29.5 40.5,25.5 38.03,19.85 C 34.15,14 25,18 22.5,24.5 L 22.5,26.6 L 22.5,24.5 C 20,18 10.85,14 6.97,19.85 C 4.5,25.5 13,29.5 13,29.5 M 12.5,30 C 18,27 27,27 32.5,30 M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5 M 12.5,37 C 18,34 27,34 32.5,37';

/** The same cross-less king in one colour (currentColor), with its detail lines cut out: a stand-in for the ♚ glyph. */
export function KingGlyph({ size = '1em' }) {
  const id = `king-cut-${React.useId().replace(/:/g, '')}`;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width={size} height={size} aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-0.125em' }}>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="45" height="45">
        <rect width="45" height="45" fill="#fff" />
        <path d={DETAIL} fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </mask>
      <g fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" mask={`url(#${id})`}>
        <circle cx="22.5" cy="9.4" r="2" />
        <path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25" strokeLinecap="butt" strokeLinejoin="miter" />
        <path d="M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37" />
      </g>
    </svg>
  );
}

/** react-chessboard `customPieces`: only the kings are replaced. */
export const customPieces = {
  wK: ({ squareWidth }) => <KingSvg color="w" size={squareWidth} />,
  bK: ({ squareWidth }) => <KingSvg color="b" size={squareWidth} />,
};
