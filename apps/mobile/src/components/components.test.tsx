import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { Card } from '@street/engine';
import type { GameEvent, GameStatePayload, RoomState } from '../protocol';
import { playUiSound } from '../lib/uiSound';
import { GameTable } from './GameTable';
import { GameOverModal } from './GameOverModal';
import { HomeScreen, ProfileScreen, RoomLobbyScreen, SignInScreen } from './FlowScreens';

jest.mock('../lib/uiSound', () => {
  let enabled = true;
  return {
    areUiSoundsEnabled: () => enabled,
    playUiSound: jest.fn(),
    setUiSoundsEnabled: jest.fn((value: boolean) => { enabled = value; }),
  };
});

const hand: Card[] = [{ id: '4H', rank: '4', suit: 'H', color: 'R' }];
function fixture(playerCount: number): { room: RoomState; game: GameStatePayload } {
  const room: RoomState = {
    code: 'ABC234', hostId: 'user-0', config: { maxPlayers: playerCount, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 },
    members: Array.from({ length: playerCount }, (_, seat) => ({ userId: `user-${seat}`, displayName: `Player ${seat + 1}`, seat, connected: true, points: 0 })),
    phase: 'PLAYING',
  };
  const game: GameStatePayload = {
    players: Array.from({ length: playerCount }, (_, seat) => ({ seat, hand: seat === 0 ? hand : [], handCount: seat === 0 ? 1 : 3, status: 'ACTIVE', timeouts: 0 })),
    drawPileCount: 24, discardCount: 4,
    topCard: { id: '5H', rank: '5', suit: 'H', color: 'R' }, requirement: { kind: 'MATCH_TOP' }, pending: null,
    direction: 1, current: 0, deadline: Date.now() + 12_000, phase: 'PLAYING', winnerSeat: null, legalCardIds: ['4H'],
  };
  return { room, game };
}
const noop = async (): Promise<boolean> => true;
const renderTable = (playerCount: number, connected = true, status: 'ACTIVE' | 'ELIMINATED' | 'REMOVED' = 'ACTIVE', events: GameEvent[] = []) => {
  const data = fixture(playerCount);
  if (status !== 'ACTIVE') data.game.players[0] = { ...data.game.players[0]!, status, hand: [], handCount: 0 };
  return render(<GameTable game={data.game} room={data.room} userId="user-0" events={events} connected={connected} busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
};

describe('GameTable', () => {
  it.each([2, 7])('renders a %i-player table', (count) => {
    renderTable(count);
    for (let seat = 0; seat < count; seat += 1) expect(screen.getByTestId(`seat-${seat}`)).toBeTruthy();
  });

  it('renders the reference table state and confirms before leaving a live game', () => {
    const data = fixture(2);
    const onLeave = jest.fn();
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} onLeave={onLeave} />);
    expect(screen.getByText('ROOM ABC234')).toBeTruthy();
    expect(screen.getByText('Your turn  ·  12s')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Home'));
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Stay at table' }));
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Home'));
    fireEvent.press(screen.getByRole('button', { name: 'Leave game' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('shows a spectator banner and hides the eliminated viewer hand and actions', () => {
    renderTable(2, true, 'ELIMINATED');
    expect(screen.getByText(/You’re out · your hand went over the draw cap of 5/)).toBeTruthy();
    expect(screen.queryByLabelText('Four of hearts')).toBeNull();
    expect(screen.queryByText(/Play \(/)).toBeNull();
  });

  it('shows the draw pile count beside the discard pile', () => {
    renderTable(2);
    expect(screen.getByText('DRAW · 24')).toBeTruthy();
    expect(screen.getByText('DISCARD · 4')).toBeTruthy();
    expect(screen.getByLabelText('Discard pile, 4 cards, top 5 of hearts')).toBeTruthy();
    expect(screen.getAllByText('5')).toHaveLength(2);
  });

  it('keeps the current and one previously observed face-up card in the discard stack', () => {
    const data = fixture(2);
    const view = render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(React.Children.toArray(screen.getByTestId('discard-card-stack').props.children)).toHaveLength(1);
    view.rerender(<GameTable game={{ ...data.game, discardCount: 5, topCard: { id: '6D', rank: '6', suit: 'D', color: 'R' } }} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(React.Children.toArray(screen.getByTestId('discard-card-stack').props.children)).toHaveLength(2);
  });

  it('keeps top-up as a non-mutating placeholder and hides coins when balance is unknown', () => {
    const data = fixture(2);
    const view = render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} balance={777} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(screen.getByLabelText('777 Coins')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Top up coins' }));
    expect(screen.getByText(/No payment will be taken and your balance will not change/)).toBeTruthy();
    expect(screen.getByLabelText('777 Coins')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Close top-up placeholder' }));
    view.rerender(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} balance={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(screen.queryByRole('button', { name: 'Top up coins' })).toBeNull();
  });

  it('opens game settings without pausing or changing table state', () => {
    renderTable(2);
    fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    expect(screen.getByText('Your turn  ·  12s')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Close settings' }));
    expect(screen.queryByText('Settings')).toBeNull();
  });

  it('shows each seat hand count and the opponents cards face down', () => {
    renderTable(2);
    expect(screen.getByLabelText('Your seat hand count, 1 card')).toBeTruthy();
    expect(screen.getByLabelText('Player 2 seat hand count, 3 cards')).toBeTruthy();
    const concealedHand = screen.getByLabelText('Player 2 hand, 3 cards face down');
    expect(concealedHand.props.children).toHaveLength(3);
  });

  it('keeps Draw available when a legal play is in hand', () => {
    renderTable(2);
    const draw = screen.getByRole('button', { name: 'Draw 1' });
    expect(draw.props.accessibilityState.disabled).toBe(false);
    expect(draw.props.accessibilityHint).toMatch(/Draw cards instead of playing/);
    expect(screen.getByText(/press Play, or choose Draw 1 instead/)).toBeTruthy();
  });

  it('requires confirmation before a draw that exceeds the chosen cap', async () => {
    const data = fixture(2);
    data.room.config.drawCap = 4;
    data.game.players[0]!.hand = [
      { id: '4H', rank: '4', suit: 'H', color: 'R' },
      { id: '5C', rank: '5', suit: 'C', color: 'B' },
      { id: '6D', rank: '6', suit: 'D', color: 'R' },
      { id: '7S', rank: '7', suit: 'S', color: 'B' },
    ];
    data.game.players[0]!.handCount = 4;
    data.game.legalCardIds = [];
    const onDraw = jest.fn(noop);
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={onDraw} onKadi={noop} />);
    fireEvent.press(screen.getByRole('button', { name: 'Draw 1' }));
    expect(screen.getByText('Drawing will eliminate you')).toBeTruthy();
    expect(screen.getByText(/from 4 to 5, above this table’s chosen limit of 4/)).toBeTruthy();
    expect(onDraw).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onDraw).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Draw 1' }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Draw anyway' }));
      await Promise.resolve();
    });
    expect(onDraw).toHaveBeenCalledTimes(1);
  });

  it('keeps Draw available after game state changes from a legal play to no legal plays', () => {
    const data = fixture(2);
    const onDraw = jest.fn(noop);
    const view = render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={onDraw} onKadi={noop} />);
    expect(screen.getByRole('button', { name: 'Draw 1' }).props.accessibilityState.disabled).toBe(false);
    view.rerender(<GameTable game={{ ...data.game, legalCardIds: [] }} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={onDraw} onKadi={noop} />);
    expect(screen.getByRole('button', { name: 'Draw 1' }).props.accessibilityState.disabled).toBe(false);
    fireEvent.press(screen.getByRole('button', { name: 'Draw 1' }));
    expect(onDraw).toHaveBeenCalledTimes(1);
  });

  it('clearly offers answer/play and Draw 1 during an active question', () => {
    const data = fixture(2);
    data.game.pending = { kind: 'ANSWER', suit: 'H' };
    data.game.legalCardIds = ['4H'];
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(screen.getByText('Answer the question with a matching card, or draw 1 instead.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Draw 1' }).props.accessibilityState.disabled).toBe(false);
    expect(screen.getByLabelText('Four of hearts').props.accessibilityState.disabled).toBe(false);
    fireEvent.press(screen.getByLabelText('Four of hearts'));
    expect(screen.getByRole('button', { name: 'Answer (1)' })).toBeTruthy();
  });

  it('keeps every card reachable in a horizontally scrollable hand and announces the hand size', () => {
    const data = fixture(2);
    const cards: Card[] = [
      ...hand,
      { id: '2H', rank: '2', suit: 'H', color: 'R' },
      { id: '3H', rank: '3', suit: 'H', color: 'R' },
      { id: '6H', rank: '6', suit: 'H', color: 'R' },
      { id: '8H', rank: '8', suit: 'H', color: 'R' },
      { id: '9H', rank: '9', suit: 'H', color: 'R' },
      { id: '10H', rank: '10', suit: 'H', color: 'R' },
    ];
    data.game.players[0]!.hand = cards;
    data.game.players[0]!.handCount = cards.length;
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);

    expect(screen.getByText('Your hand · 7 cards')).toBeTruthy();
    expect(screen.getByTestId('player-hand-scroll').props.horizontal).toBe(true);
    expect(screen.getByLabelText('Your hand, 7 cards').props.accessibilityHint).toMatch(/Scroll horizontally/);
    for (const label of ['Four of hearts', 'Two of hearts', 'Three of hearts', 'Six of hearts', 'Eight of hearts', 'Nine of hearts', 'Ten of hearts']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it('shows a Kadi event toast with the caller name', () => {
    renderTable(2, true, 'ACTIVE', [{ type: 'KADI_CALLED', seat: 1 }]);
    expect(screen.getByText('Player 2 called Niko Kadi')).toBeTruthy();
  });

  it('explains when a player was eliminated because the full penalty could not be drawn', () => {
    renderTable(2, true, 'ACTIVE', [{ type: 'ELIMINATED', seat: 1, reason: 'INSUFFICIENT_PENALTY' }]);
    expect(screen.getByText('Player 2 could not draw the full penalty and was eliminated')).toBeTruthy();
  });

  it('explains when a player with no legal penalty counter was eliminated', () => {
    renderTable(2, true, 'ACTIVE', [{ type: 'ELIMINATED', seat: 1, reason: 'NO_PENALTY_COUNTER' }]);
    expect(screen.getByText('Player 2 had no valid penalty counter and was eliminated')).toBeTruthy();
  });

  it('shows the reconnect overlay and disables game actions', () => {
    const data = fixture(2);
    const view = render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    fireEvent.press(screen.getByLabelText('Four of hearts'));
    view.rerender(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected={false} busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(screen.getByText('Reconnecting')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play (1)' }).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Clear selection' }).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText('Four of hearts').props.accessibilityState.disabled).toBe(true);
  });

  it('allows an active player to select the legal first card but dims an illegal card', () => {
    const data = fixture(2);
    data.game.players[0]!.hand = [...hand, { id: '7D', rank: '7', suit: 'D', color: 'R' }];
    data.game.players[0]!.handCount = 2;
    const view = render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={noop} onDraw={noop} onKadi={noop} />);
    expect(screen.getByLabelText('Four of hearts').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByLabelText('Seven of diamonds').props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByLabelText('Four of hearts'));
    expect(screen.getByLabelText('Four of hearts').props.accessibilityState.selected).toBe(true);
    view.unmount();
  });

  it('waits for explicit Play confirmation after the player chooses a card', async () => {
    const data = fixture(2);
    const onPlay = jest.fn(noop);
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={onPlay} onDraw={noop} onKadi={noop} />);
    fireEvent.press(screen.getByLabelText('Four of hearts'));
    expect(onPlay).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Play (1)' })).toBeTruthy();
    expect(screen.getByText(/Nothing is played until you press Play/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Play (1)' }));
      await Promise.resolve();
    });
    expect(playUiSound).toHaveBeenCalledWith('action');
    expect(onPlay).toHaveBeenCalledWith([{ cardId: '4H' }]);
  });

  it('limits Ace of Spades request choices to held Normal cards', async () => {
    const data = fixture(2);
    const ace: Card = { id: 'AS', rank: 'A', suit: 'S', color: 'B' };
    const heldNormal: Card = { id: '4D', rank: '4', suit: 'D', color: 'R' };
    const power: Card = { id: 'KH', rank: 'K', suit: 'H', color: 'R' };
    data.game.players[0]!.hand = [ace, heldNormal, power];
    data.game.players[0]!.handCount = 3;
    data.game.legalCardIds = ['AS'];
    const onPlay = jest.fn(noop);
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={onPlay} onDraw={noop} onKadi={noop} />);

    fireEvent.press(screen.getByLabelText('Ace of spades'));
    fireEvent.press(screen.getByRole('button', { name: 'Play (1)' }));
    expect(screen.getByRole('button', { name: 'diamonds ♦' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'hearts ♥' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'diamonds ♦' }));
    const sheet = screen.getByTestId('parameter-sheet');
    const allowedRank = within(sheet).getByRole('button', { name: '4' });
    expect(allowedRank).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'K' })).toBeNull();
    await act(async () => {
      fireEvent.press(allowedRank!);
      await Promise.resolve();
    });
    expect(onPlay).toHaveBeenCalledWith([{ cardId: 'AS', request: { suit: 'D', rank: '4' } }]);
  });

  it('requires selecting and confirming a suit before playing an Ace', async () => {
    const data = fixture(2);
    const ace: Card = { id: 'AH', rank: 'A', suit: 'H', color: 'R' };
    data.game.players[0]!.hand = [ace];
    data.game.players[0]!.handCount = 1;
    data.game.legalCardIds = ['AH'];
    const onPlay = jest.fn(noop);
    render(<GameTable game={data.game} room={data.room} userId="user-0" events={[]} connected busy={false} error={null} onPlay={onPlay} onDraw={noop} onKadi={noop} />);
    fireEvent.press(screen.getByLabelText('Ace of hearts'));
    fireEvent.press(screen.getByRole('button', { name: 'Play (1)' }));
    fireEvent.press(screen.getByRole('button', { name: 'hearts ♥' }));
    expect(playUiSound).toHaveBeenCalledWith('select');
    expect(screen.getByRole('button', { name: 'Confirm suit' })).toBeTruthy();
    expect(onPlay).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Confirm suit' }));
      await Promise.resolve();
    });
    expect(playUiSound).toHaveBeenCalledWith('confirm');
    expect(onPlay).toHaveBeenCalledWith([{ cardId: 'AH', chosenSuit: 'H' }]);
  });
});

describe('New table flow', () => {
  it('uses prototype segments and buy-in stepper while submitting the existing room config', () => {
    const onCreate = jest.fn();
    render(<HomeScreen profile={{ userId: 'user-0', displayName: 'Casino', balance: 1000, activeRoomCode: null }} balance={1000} error={null} busy={false} onOpenProfile={jest.fn()} onCreate={onCreate} onJoin={jest.fn()} />);
    fireEvent.press(screen.getByRole('button', { name: '＋ New table' }));

    expect(screen.getByRole('radio', { name: '3 cards' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('radio', { name: 'Draw cap 6' }).props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByRole('radio', { name: '4 cards' }));
    fireEvent.press(screen.getByRole('radio', { name: 'Draw cap 8' }));
    fireEvent.press(screen.getByRole('button', { name: '+' }));
    fireEvent.press(screen.getAllByRole('button', { name: 'Horse stables' }).at(-1)!);
    expect(screen.getByText('2,800')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Create and wait' }));
    expect(onCreate).toHaveBeenCalledWith({ maxPlayers: 7, cardsPerPlayer: 4, drawCap: 8, buyIn: 400 }, 'ranch');
  });
});

describe('RoomLobbyScreen', () => {
  it('shows every open seat and explains that rules are visible before joining', () => {
    const { room } = fixture(2);
    room.config.maxPlayers = 4;
    room.phase = 'LOBBY';
    render(<RoomLobbyScreen room={room} userId="user-0" error={null} busy={false} onStart={jest.fn()} onLeave={jest.fn()} />);
    expect(screen.getByText('Players see these rules before joining.')).toBeTruthy();
    expect(screen.getAllByText('Open seat')).toHaveLength(2);
    expect(screen.getByLabelText('Open seat 3')).toBeTruthy();
    expect(screen.getByLabelText('Open seat 4')).toBeTruthy();
  });
});

describe('ProfileScreen', () => {
  it('returns to home from profile editing when Back to home is pressed', () => {
    const onBack = jest.fn();
    render(<ProfileScreen initialName="Casino" error={null} busy={false} onSave={jest.fn()} onBack={onBack} />);

    fireEvent.press(screen.getByRole('button', { name: 'Back to home' }));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('sound settings', () => {
  it('keeps the sounds switch synchronized with shared playback state across remounts', () => {
    const props = {
      profile: { userId: 'user-0', displayName: 'Casino', balance: 1000, activeRoomCode: null },
      balance: 1000, error: null, busy: false, onOpenProfile: jest.fn(), onCreate: jest.fn(), onJoin: jest.fn(),
    };
    const first = render(<HomeScreen {...props} />);
    fireEvent.press(screen.getByRole('button', { name: /Settings/ }));
    let switches = screen.getAllByRole('switch');
    expect(switches[1]?.props.value).toBe(true);
    fireEvent(switches[1]!, 'valueChange', false);
    expect(switches[1]?.props.value).toBe(false);
    first.unmount();

    render(<HomeScreen {...props} />);
    fireEvent.press(screen.getByRole('button', { name: /Settings/ }));
    switches = screen.getAllByRole('switch');
    expect(switches[1]?.props.value).toBe(false);
  });
});

describe('GameOverModal', () => {
  it.each([{ settlement: 'DONE' as const, text: 'Payout complete' }, { settlement: 'PENDING' as const, text: 'Payout pending' }])('renders $text settlement', ({ settlement, text }) => {
    render(<GameOverModal visible winnerName="Player 1" pot={600} settlement={settlement} balance={800} isHost onPlayAgain={jest.fn()} onLeave={jest.fn()} />);
    expect(screen.getByText('Player 1 wins')).toBeTruthy();
    expect(screen.getByText('POT')).toBeTruthy();
    expect(screen.getByText('600')).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText(/Your balance · 800 coins/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play again' })).toBeTruthy();
  });

  it('lets the previous winner start a rematch when they are not the host', () => {
    const onPlayAgain = jest.fn();
    render(<GameOverModal visible winnerName="Player 1" pot={600} settlement="DONE" balance={800} isWinner isHost={false} onPlayAgain={onPlayAgain} onLeave={jest.fn()} />);
    fireEvent.press(screen.getByRole('button', { name: 'Play again' }));
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Waiting for host')).toBeNull();
  });
});

describe('preview email account flow', () => {
  it('opens the sample app directly without account details', () => {
    const onSubmit = jest.fn();
    render(<SignInScreen onSubmit={onSubmit} error={null} />);
    fireEvent.press(screen.getByRole('button', { name: 'Explore demo · no account needed' }));
    expect(onSubmit).toHaveBeenCalledWith('preview');
  });

  it('creates an account through the demo verification code', () => {
    const onSubmit = jest.fn();
    render(<SignInScreen onSubmit={onSubmit} error={null} />);
    fireEvent.press(screen.getByText('Join the table'));
    fireEvent.changeText(screen.getByLabelText('Username'), 'Amina');
    fireEvent.changeText(screen.getByLabelText('Email'), 'amina@example.com');
    fireEvent.changeText(screen.getByLabelText('Password'), 'longpass123');
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.changeText(screen.getByLabelText('Verification code'), '123456');
    fireEvent.press(screen.getByRole('button', { name: 'Verify email' }));
    expect(onSubmit).toHaveBeenCalledWith('preview');
  });

  it('shows a password-reset confirmation without claiming to send email', () => {
    render(<SignInScreen onSubmit={jest.fn()} error={null} />);
    fireEvent.press(screen.getByText('Sign in'));
    fireEvent.changeText(screen.getByLabelText('Email'), 'player@example.com');
    fireEvent.press(screen.getByText('Forgot password?'));
    fireEvent.press(screen.getByRole('button', { name: 'Preview reset flow' }));
    expect(screen.getByText(/This preview does not send email/)).toBeTruthy();
  });
});
