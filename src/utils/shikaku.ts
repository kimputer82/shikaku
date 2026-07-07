/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Generates a Shikaku puzzle grid dynamically using top-down random partition logic.
 */
export function generateShikakuMap(W: number, H: number): number[][] {
  const grid = Array.from({ length: H }, () => Array(W).fill(0));
  const resultMap = Array.from({ length: H }, () => Array(W).fill(0));

  // 1. Calculate MAX configuration automatically based on puzzle size (short-side proportional side limit and max-area mappings)
  const short_side = Math.min(W, H);
  const max_side = Math.max(3, Math.min(6, Math.floor(short_side / 5) + 2));

  let max_area = 24;
  if (max_side === 3) {
    max_area = 6;
  } else if (max_side === 4) {
    max_area = 12;
  } else if (max_side === 5) {
    max_area = 16;
  }

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (grid[r][c] !== 0) {
        continue;
      }

      // Calculate max width and height starting from c
      let max_w = 1;
      while (c + max_w < W && grid[r][c + max_w] === 0) {
        max_w++;
      }
      let max_h = 1;
      while (r + max_h < H && grid[r + max_h][c] === 0) {
        max_h++;
      }

      // Collect all valid rect configurations that fit max side, max area, and don't overlap existing cells
      const possible_shapes: { w: number; h: number }[] = [];
      const limit_w = Math.min(max_w, max_side);
      const limit_h = Math.min(max_h, max_side);

      for (let w = 1; w <= limit_w; w++) {
        for (let h = 1; h <= limit_h; h++) {
          const area = w * h;
          if (area <= max_area) {
            let free = true;
            for (let dr = 0; dr < h; dr++) {
              for (let dc = 0; dc < w; dc++) {
                if (grid[r + dr]?.[c + dc] !== 0) {
                  free = false;
                  break;
                }
              }
              if (!free) break;
            }
            if (free) {
              possible_shapes.push({ w, h });
            }
          }
        }
      }

      // Safely default to 1x1 if somehow no options are found
      let choice = { w: 1, h: 1 };
      if (possible_shapes.length > 0) {
        choice = possible_shapes[Math.floor(Math.random() * possible_shapes.length)];
      }
      const { w: rect_w, h: rect_h } = choice;

      // Fill in grid
      const cells: { r: number; c: number }[] = [];
      for (let dr = 0; dr < rect_h; dr++) {
        for (let dc = 0; dc < rect_w; dc++) {
          grid[r + dr][c + dc] = 1;
          cells.push({ r: r + dr, c: c + dc });
        }
      }

      // Place hint at random cell inside the rectangle
      const randomCell = cells[Math.floor(Math.random() * cells.length)];
      resultMap[randomCell.r][randomCell.c] = rect_w * rect_h;
    }
  }

  return resultMap;
}

/**
 * Verifies player solution with the custom python rules translated to TS.
 * W, H : grid width and height
 * original_hints: Record/Map matching key "${r},${c}" tohint number value
 * player_rectangles: Array of rectangles player on screen
 */
export function verifyPlayerSolution(
  W: number,
  H: number,
  original_hints: Record<string, number>,
  player_rectangles: { r1: number; c1: number; r2: number; c2: number }[]
): { success: boolean; message: string } {
  let total_area = 0;
  const visited_cells = new Set<string>();

  for (const rect of player_rectangles) {
    const { r1, c1, r2, c2 } = rect;
    const rect_w = (c2 - c1) + 1;
    const rect_h = (r2 - r1) + 1;
    const rect_area = rect_w * rect_h;
    total_area += rect_area;

    // Collect all hints inside this rectangle
    const hints_in_rect: number[] = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const key = `${r},${c}`;
        visited_cells.add(key);
        if (original_hints[key] !== undefined) {
          hints_in_rect.push(original_hints[key]);
        }
      }
    }

    // Rule 2 verification
    if (hints_in_rect.length !== 1) {
      return { success: false, message: "사각형 하나에 숫자가 없거나 2개 이상 포함되었습니다." };
    }

    // Rule 3 verification
    if (rect_area !== hints_in_rect[0]) {
      return { success: false, message: "사각형의 크기가 숫자와 맞지 않습니다." };
    }
  }

  // Rule 1 verification
  if (total_area !== (W * H) || visited_cells.size !== (W * H)) {
    return { success: false, message: "채워지지 않은 칸이 있거나 사각형이 겹쳤습니다." };
  }

  return { success: true, message: "정답입니다! (훌륭한 복수해 발견!)" };
}
