export const colLettersToIndex = (letters: string): number => {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
};

export const colIndexToLetters = (col: number): string => {
  let letter = '';
  let temp = col;
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
};

export const shiftA1Formula = (formula: string, rowDelta: number, colDelta: number): string => {
  if (!formula) return formula;

  return formula.replace(/(\$?)([A-Z]+)(\$?)(\d+)/gi, (match, colAbs, colLettersRaw, rowAbs, rowNumStr) => {
    const colLetters = String(colLettersRaw).toUpperCase();
    const originalRow = parseInt(rowNumStr, 10);
    const originalCol = colLettersToIndex(colLetters);

    const nextCol = colAbs ? originalCol : originalCol + colDelta;
    const nextRow = rowAbs ? originalRow : originalRow + rowDelta;

    if (nextCol < 0 || nextRow < 1) return match;

    return `${colAbs}${colIndexToLetters(nextCol)}${rowAbs}${nextRow}`;
  });
};
