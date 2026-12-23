export interface Driver {
  /** Rufname. Frei erfunden, keine echten Personen. */
  name: string;
  /** Startnummer. */
  number: number;
  /** 0 bis 1, wie schnell er ist. */
  pace: number;
}

/** Das Feld in Startreihenfolge. Die Lackierung folgt aus dem Platz in dieser Liste. */
export const DRIVERS: readonly Driver[] = [
  { name: 'Vesper', number: 7, pace: 1 },
  { name: 'Quill', number: 31, pace: 0.96 },
  { name: 'Onyx', number: 88, pace: 0.9 },
  { name: 'Kestrel', number: 12, pace: 0.94 },
  { name: 'Marlow', number: 54, pace: 0.82 },
  { name: 'Tamsin', number: 19, pace: 0.86 },
  { name: 'Rook', number: 66, pace: 0.78 },
  { name: 'Halma', number: 3, pace: 0.7 },
  { name: 'Ilex', number: 41, pace: 0.74 },
  { name: 'Sable', number: 95, pace: 0.62 },
  { name: 'Juno', number: 28, pace: 0.66 },
  { name: 'Bracken', number: 77, pace: 0.55 },
  { name: 'Oriel', number: 16, pace: 0.5 },
  { name: 'Pike', number: 62, pace: 0.42 },
  { name: 'Wren', number: 9, pace: 0.46 },
  { name: 'Umber', number: 83, pace: 0.34 },
  { name: 'Tern', number: 37, pace: 0.26 },
  { name: 'Nimbus', number: 50, pace: 0.16 },
  { name: 'Bodo', number: 99, pace: 0 },
];
