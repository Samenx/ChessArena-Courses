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

/** The board's bishop, with the usual slanted cut in the hat in place of the small cross of the original artwork. */
export function BishopSvg({ color = 'w', size = 45, className, style }) {
  const white = color === 'w';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width={size} height={size} className={className} style={style} aria-hidden="true">
      <g fill={white ? '#ffffff' : '#000000'} fillRule="evenodd" stroke="#000000" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z" />
        <path d="M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z" />
        <path d="M 25 8 A 2.5 2.5 0 1 1  20,8 A 2.5 2.5 0 1 1  25 8 z" />
        <path d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 27,14.8 L 22.6,20.4" fill="none" stroke={white ? '#000000' : '#ffffff'} strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** react-chessboard `customPieces`: the kings and the bishops, drawn without a cross. */
export const customPieces = {
  wK: ({ squareWidth }) => <KingSvg color="w" size={squareWidth} />,
  bK: ({ squareWidth }) => <KingSvg color="b" size={squareWidth} />,
  wB: ({ squareWidth }) => <BishopSvg color="w" size={squareWidth} />,
  bB: ({ squareWidth }) => <BishopSvg color="b" size={squareWidth} />,
};
