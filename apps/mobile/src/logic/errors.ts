const ERROR_MESSAGES: Record<string, string> = {
  NOT_YOUR_TURN: "It's not your turn.",
  CARD_NOT_IN_HAND: 'That card is no longer in your hand.',
  ILLEGAL_PLAY: 'That card cannot be played here.',
  MISSING_PARAM: 'Choose the required card option to continue.',
  FINISH_NOT_ALLOWED: 'You cannot finish with that play.',
  KADI_WINDOW_CLOSED: 'The Kadi call window has closed.',
  TIMEOUT_NOT_DUE: 'Your turn has not timed out yet.',
  GAME_FINISHED: 'This game has already finished.',
  UNSPECIFIED_RULE: 'That action is not allowed by the game rules.',
  UNAUTHENTICATED: 'Your session expired. Sign in again.',
  INVALID_PAYLOAD: 'Check the information and try again.',
  ROOM_NOT_FOUND: 'That room could not be found.',
  ROOM_FULL: 'That room is full.',
  ALREADY_IN_ROOM: 'You are already in a room.',
  NOT_IN_ROOM: 'You are not in a room.',
  NOT_HOST: 'Only the host can do that.',
  NOT_ENOUGH_PLAYERS: 'At least two players are needed to start.',
  GAME_ALREADY_STARTED: 'This game has already started.',
  INSUFFICIENT_FUNDS: 'Some players do not have enough coins for the buy-in.',
  PROFILE_INCOMPLETE: 'Complete your profile before joining a room.',
  RATE_LIMITED: 'Please wait a moment before trying again.',
  INVALID_AMOUNT: 'Enter a valid coin amount.',
  CONFLICT: 'This action conflicts with a recent change. Try again.',
};

export function errorMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? 'Something went wrong. Try again.';
}
