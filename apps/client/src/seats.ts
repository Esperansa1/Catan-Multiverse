/** Player pieces come in one file per seat colour, in the seat order of PLAYER_PIECE_ASSETS; unowned ones are grey. */
export const SEAT_COLORS = ['red', 'green', 'orange', 'blue', 'purple', 'teal'] as const;
/** Seat colours as the pieces are painted. Too strong for text on dark wood: mark a name with a dot instead. */
export const SEAT_PAINT = ['#f21c1c', '#19d936', '#ff8a24', '#1c94ff', '#8a2cff', '#17cfe6'] as const;
