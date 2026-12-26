import type { ComponentType } from 'react';
import type { RoomSnapshot, ClientMsg } from '../../shared/types';
import { CascadeBoard, CascadeCover } from './cascade/Board';
import { GreedyBoard, GreedyCover } from './greedy/Board';
import { LettraBoard, LettraCover } from './lettra/Board';
import { ChessBoard, ChessCover } from './chess/Board';
import { CheckersBoard, CheckersCover } from './checkers/Board';
import { SurpassBoard, SurpassCover } from './surpass/Board';
import { JokeroBoard, JokeroCover } from './jokero/Board';
import { FinaloBoard, FinaloCover } from './finalo/Board';
import { TrentoBoard, TrentoCover } from './trento/Board';
import { GribouilleBoard, GribouilleCover } from './gribouille/Board';
import { ChevauxBoard, ChevauxCover } from './chevaux/Board';
import { LotoBoard, LotoCover } from './loto/Board';
import { KlondikeBoard, KlondikeCover } from './klondike/Board';
import { MahjongBoard, MahjongCover } from './mahjong/Board';
import { SpiderBoard, SpiderCover } from './spider/Board';
import { SudokuBoard, SudokuCover } from './sudoku/Board';
import { BlocksBoard, BlocksCover } from './blocks/Board';

export interface BoardProps {
  snap: RoomSnapshot;
  send(msg: ClientMsg): void;
  /** live games: calls back with what happens between two pictures of the table */
  live?(fn: (data: unknown) => void): () => void;
  playerName(id: string): string;
  playerColor(id: string): number;
}

export interface ClientGame {
  id: string;
  /** one-player game: listed apart, starts at once */
  solo?: boolean;
  minPlayers: number;
  maxPlayers: number;
  minutes: string;
  accent: string;
  Board: ComponentType<BoardProps>;
  Cover: ComponentType;
}

/** Every playable game, in catalogue order. Add new games here. */
export const CLIENT_GAMES: ClientGame[] = [
  { id: 'surpass', minPlayers: 2, maxPlayers: 10, minutes: '15–30', accent: '#f0c75e', Board: SurpassBoard, Cover: SurpassCover },
  { id: 'jokero', minPlayers: 2, maxPlayers: 10, minutes: '15–60', accent: '#e0607e', Board: JokeroBoard, Cover: JokeroCover },
  { id: 'finalo', minPlayers: 2, maxPlayers: 10, minutes: '10–25', accent: '#9a7cf5', Board: FinaloBoard, Cover: FinaloCover },
  { id: 'trento', minPlayers: 2, maxPlayers: 10, minutes: '5–20', accent: '#e0482c', Board: TrentoBoard, Cover: TrentoCover },
  { id: 'gribouille', minPlayers: 2, maxPlayers: 10, minutes: '10–30', accent: '#57bdf0', Board: GribouilleBoard, Cover: GribouilleCover },
  { id: 'chevaux', minPlayers: 2, maxPlayers: 10, minutes: '15–45', accent: '#c9772e', Board: ChevauxBoard, Cover: ChevauxCover },
  { id: 'cascade', minPlayers: 2, maxPlayers: 10, minutes: '15–40', accent: '#e8b64a', Board: CascadeBoard, Cover: CascadeCover },
  { id: 'greedy', minPlayers: 1, maxPlayers: 10, minutes: '15–45', accent: '#e86f4a', Board: GreedyBoard, Cover: GreedyCover },
  { id: 'lettra', minPlayers: 1, maxPlayers: 4, minutes: '30–60', accent: '#d8ae3c', Board: LettraBoard, Cover: LettraCover },
  { id: 'chess', minPlayers: 2, maxPlayers: 2, minutes: '10–60', accent: '#d8ae3c', Board: ChessBoard, Cover: ChessCover },
  { id: 'checkers', minPlayers: 2, maxPlayers: 2, minutes: '10–40', accent: '#c96a3a', Board: CheckersBoard, Cover: CheckersCover },
  { id: 'loto', minPlayers: 2, maxPlayers: 10, minutes: '7–10', accent: '#c0394a', Board: LotoBoard, Cover: LotoCover },
  { id: 'klondike', solo: true, minPlayers: 1, maxPlayers: 1, minutes: '5–15', accent: '#c0392f', Board: KlondikeBoard, Cover: KlondikeCover },
  { id: 'mahjong', solo: true, minPlayers: 1, maxPlayers: 1, minutes: '5–20', accent: '#3f9a6a', Board: MahjongBoard, Cover: MahjongCover },
  { id: 'spider', solo: true, minPlayers: 1, maxPlayers: 1, minutes: '10–25', accent: '#8a7bd0', Board: SpiderBoard, Cover: SpiderCover },
  { id: 'sudoku', solo: true, minPlayers: 1, maxPlayers: 1, minutes: '5–40', accent: '#4f8fd0', Board: SudokuBoard, Cover: SudokuCover },
  { id: 'blocks', solo: true, minPlayers: 1, maxPlayers: 1, minutes: '5–20', accent: '#c98a4a', Board: BlocksBoard, Cover: BlocksCover },
];

/** Family games planned; the one-player games come on top. */
export const PLANNED_GAMES = 20;

export const clientGame = (id: string) => CLIENT_GAMES.find((g) => g.id === id);
