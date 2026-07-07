/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Rectangle {
  id: string; // unique ID for drawn rect
  r1: number; // start row
  c1: number; // start col
  r2: number; // end row
  c2: number; // end col
  num: number | null; // the number contained in this rectangle, if any
  color: string; // color used to paint the fixed rectangle
}

export interface Stage {
  stageId: number; // 1 to 5
  map: number[][]; // grid size x grid size
  solution?: Rectangle[]; // optional solution representation
}

export interface LevelData {
  level: number; // 1 to 5
  gridSize: number; // e.g. 5, 6, 8, 10, 12
  stages: Stage[];
}

export interface StudentProgress {
  nickname: string;
  roomCode: string;
  level: number; // 1 to 5
  stage: number; // 1 to 5 (or 25-stage continuous sequence)
  score: number;
  solvedCount: number; // count of solved puzzles (max 25)
  isOnline: boolean;
  socketId?: string;
}

export interface RoomState {
  roomCode: string;
  status: 'WAITING' | 'PLAYING';
  students: { [nickname: string]: StudentProgress };
}

export interface LeaderboardItem {
  nickname: string;
  score: number;
  level: number;
  stage: number;
  solvedCount: number;
}

