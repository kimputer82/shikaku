/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { LevelData } from "../types";
import { generateShikakuMap } from "../utils/shikaku";

export const PUZZLES: LevelData[] = [
  { level: 1, gridSize: 5, stages: [] },
  { level: 2, gridSize: 6, stages: [] },
  { level: 3, gridSize: 8, stages: [] },
  { level: 4, gridSize: 10, stages: [] },
  { level: 5, gridSize: 12, stages: [] }
].map((lvl) => {
  return {
    level: lvl.level,
    gridSize: lvl.gridSize,
    stages: Array.from({ length: 5 }, (_, idx) => {
      return {
        stageId: idx + 1,
        map: generateShikakuMap(lvl.gridSize, lvl.gridSize)
      };
    })
  };
});
