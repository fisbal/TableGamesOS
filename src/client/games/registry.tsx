import type { ComponentType } from 'react';
import type { RoomSnapshot, ClientMsg } from '../../shared/types';
import { CascadeBoard, CascadeCover } from './cascade/Board';
import { GreedyBoard, GreedyCover } from './greedy/Board';

export interface BoardProps {
  snap: RoomSnapshot;
  send(msg: ClientMsg): void;
  playerName(id: string): string;
  playerColor(id: string): number;
}

export interface ClientGame {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  minutes: string;
  accent: string;
  Board: ComponentType<BoardProps>;
  Cover: ComponentType;
}

/** Every playable game, in catalogue order. Add new games here. */
export const CLIENT_GAMES: ClientGame[] = [
  { id: 'cascade', minPlayers: 2, maxPlayers: 10, minutes: '15–40', accent: '#e8b64a', Board: CascadeBoard, Cover: CascadeCover },
  { id: 'greedy', minPlayers: 1, maxPlayers: 10, minutes: '15–45', accent: '#e86f4a', Board: GreedyBoard, Cover: GreedyCover },
];

export const PLANNED_GAMES = 20;

export const clientGame = (id: string) => CLIENT_GAMES.find((g) => g.id === id);
