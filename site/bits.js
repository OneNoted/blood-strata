const SIDE = 0.84;
const COMMIT_GAP = 0.5;

const square = (column, row) => {
  const x = column + (column === 15 ? COMMIT_GAP : 0);
  return `M${x} ${row}h${SIDE}v${SIDE}h-${SIDE}z`;
};

const cells = (included) => {
  let path = "";
  for (let column = 0; column < 16; column++) {
    for (let bit = 0; bit < 8; bit++) {
      if (included(column, bit)) path += square(column, 7 - bit);
    }
  }
  return path;
};

export const EVERY_CELL = cells(() => true);

export const programmed = (bytes) => cells((column, bit) => !((bytes[column] >> bit) & 1));

export const byteColumn = (at) => cells((column) => column === at);
