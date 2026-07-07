/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Rectangle, Stage, LevelData, LeaderboardItem } from "../types";
import { playTone } from "../utils/audio";
import { verifyPlayerSolution } from "../utils/shikaku";
import { ArrowRight, ArrowLeft, RotateCcw, Award, Zap, Trophy, Timer, CheckCircle, Flame, Star, LogOut, Gift, Sparkles, HelpCircle, Check } from "lucide-react";
import confetti from "canvas-confetti";

interface StudentBoardProps {
  nickname: string;
  roomCode: string;
  levels: LevelData[];
  currentLevelIdx: number; // 0-based
  currentStageIdx: number; // 0-based
  score: number;
  solvedCount: number;
  leaderboard: LeaderboardItem[];
  onProgressUpdate: (level: number, stage: number, score: number, solvedCount: number) => void;
  onExit: () => void;
  onRequestAiHint: (
    levelIdx: number,
    stageIdx: number,
    fixedRectangles: Rectangle[],
    map: number[][],
    gridSize: number,
    callback: (res: { text?: string; error?: string }) => void
  ) => void;
}

const RECT_COLORS = [
  "rgba(239,68,68,0.15) #EF4444",   // Red
  "rgba(249,115,22,0.15) #F97316",  // Orange
  "rgba(234,179,8,0.15) #EAB308",   // Yellow
  "rgba(16,185,129,0.15) #10B981",  // Green
  "rgba(59,130,246,0.15) #3B82F6",   // Blue
  "rgba(99,102,241,0.15) #6366F1",   // Indigo
  "rgba(139,92,246,0.15) #8B5CF6",  // Violet
];

export default function StudentBoard({
  nickname,
  roomCode,
  levels,
  currentLevelIdx,
  currentStageIdx,
  score,
  solvedCount,
  leaderboard,
  onProgressUpdate,
  onExit,
  onRequestAiHint
}: StudentBoardProps) {
  const currentLevel = levels[currentLevelIdx];
  const currentStage = currentLevel.stages[currentStageIdx];
  const { gridSize } = currentLevel;
  const { map } = currentStage;

  // Active rectangles on board
  const [fixedRectangles, setFixedRectangles] = useState<Rectangle[]>([]);
  
  // Dragging states
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ r: number; c: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ r: number; c: number } | null>(null);
  const [invalidFlash, setInvalidFlash] = useState(false);

  // Time tracker for bonus score
  const [stageStartTime, setStageStartTime] = useState<number>(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Completed stage overview pop-up state
  const [stageCleared, setStageCleared] = useState(false);
  const [gainedBase, setGainedBase] = useState(100);
  const [gainedBonus, setGainedBonus] = useState(0);

  // Random Bonus Box Selection States
  const [showBonusModal, setShowBonusModal] = useState(false);
  const [bonusRewards, setBonusRewards] = useState<{ type: 'plus' | 'minus' | 'multiply'; value?: number; factor?: number; display: string }[]>([]);
  const [selectedBoxIdx, setSelectedBoxIdx] = useState<number | null>(null);
  const [isRewardsRevealed, setIsRewardsRevealed] = useState(false);
  const [bonusCalculatedScore, setBonusCalculatedScore] = useState<number>(0);

  // AI Hint States
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiHintText, setAiHintText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const isExplorationEnded = currentLevelIdx === 4 && currentStageIdx === 4 && solvedCount >= 25 && !showBonusModal;

  // Reset fixed rectangles and stopwatch when puzzle level/stage changes
  useEffect(() => {
    setFixedRectangles([]);
    setStageStartTime(Date.now());
    setElapsedSeconds(0);
    setStageCleared(false);
    setShowBonusModal(false);
    setSelectedBoxIdx(null);
    setIsRewardsRevealed(false);
    
    // Reset AI hint states
    setShowAiModal(false);
    setAiHintText("");
    setAiLoading(false);
    setAiError("");

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentLevelIdx, currentStageIdx]);

  // Track the bonus reward countdown
  const currentBonus = Math.max(0, 100 - elapsedSeconds);

  // Coordinate normalizer
  const getRectCoords = () => {
    if (!dragStart || !dragCurrent) return null;
    return {
      r1: Math.min(dragStart.r, dragCurrent.r),
      c1: Math.min(dragStart.c, dragCurrent.c),
      r2: Math.max(dragStart.r, dragCurrent.r),
      c2: Math.max(dragStart.c, dragCurrent.c),
    };
  };

  // Helper: check if cell is within drawn rectangle
  const isCellInRect = (r: number, c: number, rect: { r1: number; c1: number; r2: number; c2: number }) => {
    return r >= rect.r1 && r <= rect.r2 && c >= rect.c1 && c <= rect.c2;
  };

  // Helper: check if a cell is inside any fixed rectangles
  const getCellFixedRect = (r: number, c: number) => {
    return fixedRectangles.find((rect) => r >= rect.r1 && r <= rect.r2 && c >= rect.c1 && c <= rect.c2);
  };

  // Undo floating button handler (Removes last drawn rectangle)
  const handleUndo = () => {
    if (fixedRectangles.length === 0) return;
    playTone("click");
    setFixedRectangles((prev) => prev.slice(0, -1));
  };

  // Handle ungrouping of a fixed rectangle when clicked/tapped
  const handleUngroup = (rect: Rectangle) => {
    setFixedRectangles((prev) => prev.filter((r) => r.id !== rect.id));
    playTone("click");
  };

  // Drag handlers
  const handleDragStart = (r: number, c: number) => {
    // If cell is already covered by a fixed rect, do not allow drawing over it, but allow ungrouping on click
    const fixedRect = getCellFixedRect(r, c);
    if (fixedRect) {
      handleUngroup(fixedRect);
      return;
    }
    setIsDragging(true);
    setDragStart({ r, c });
    setDragCurrent({ r, c });
    playTone("click");
  };

  const handleDragEnter = (r: number, c: number) => {
    if (!isDragging) return;
    setDragCurrent({ r, c });
  };

  // Touch handlers to support iPad seamlessly
  const handleTouchStart = (e: React.TouchEvent, r: number, c: number) => {
    const fixedRect = getCellFixedRect(r, c);
    if (fixedRect) {
      e.preventDefault();
      handleUngroup(fixedRect);
      return;
    }
    e.preventDefault(); // Prevents rubber-banding and scroll interference on tablets
    setIsDragging(true);
    setDragStart({ r, c });
    setDragCurrent({ r, c });
    playTone("click");
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || !dragStart) return;
    const touch = e.touches[0];
    const target = document.elementFromPoint(touch.clientX, touch.clientY);
    if (target) {
      const rowVal = target.getAttribute("data-row");
      const colVal = target.getAttribute("data-col");
      if (rowVal !== null && colVal !== null) {
        const r = parseInt(rowVal, 10);
        const c = parseInt(colVal, 10);
        setDragCurrent({ r, c });
      }
    }
  };

  const handleDragEnd = () => {
    if (!isDragging || !dragStart || !dragCurrent) {
      setIsDragging(false);
      return;
    }

    setIsDragging(false);
    const coords = getRectCoords();
    if (!coords) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    const { r1, c1, r2, c2 } = coords;
    const drawnArea = (r2 - r1 + 1) * (c2 - c1 + 1);

    // Validate Shikaku criteria
    // 1. Must not overlap with any fixed rectangles
    let overlaps = false;
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (getCellFixedRect(r, c)) {
          overlaps = true;
          break;
        }
      }
    }

    if (overlaps) {
      triggerFail();
      return;
    }

    // 2. Identify all numeric cells inside this rectangle
    const numbersInRect: { r: number; c: number; value: number }[] = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const val = map[r]?.[c] || 0;
        if (val > 0) {
          numbersInRect.push({ r, c, value: val });
        }
      }
    }

    // Must contain EXACTLY ONE number
    if (numbersInRect.length !== 1) {
      triggerFail();
      return;
    }

    const targetNum = numbersInRect[0].value;

    // 3. Rectangle area must be EXACTLY equal to that number
    if (drawnArea !== targetNum) {
      triggerFail();
      return;
    }

    // Validation Successful! Add to fixed rectangles list
    const newRect: Rectangle = {
      id: `${Date.now()}-${Math.random()}`,
      r1,
      c1,
      r2,
      c2,
      num: targetNum,
      color: RECT_COLORS[fixedRectangles.length % RECT_COLORS.length]
    };

    const nextFixed = [...fixedRectangles, newRect];
    setFixedRectangles(nextFixed);
    playTone("success");

    // Clean up drawing states
    setDragStart(null);
    setDragCurrent(null);

    // Check if the puzzle is completed
    checkStageFulfillment(nextFixed);
  };

  const triggerFail = () => {
    setInvalidFlash(true);
    playTone("fail");
    setTimeout(() => setInvalidFlash(false), 500);
    setDragStart(null);
    setDragCurrent(null);
  };

  // Confirm solution coverage satisfies completion
  const checkStageFulfillment = (currentRects: Rectangle[]) => {
    // Build hints dictionary for the verifier logic: { "${r},${c}": value }
    const original_hints: Record<string, number> = {};
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const val = map[r]?.[c] || 0;
        if (val > 0) {
          original_hints[`${r},${c}`] = val;
        }
      }
    }

    // Call the custom verifier
    const { success } = verifyPlayerSolution(gridSize, gridSize, original_hints, currentRects);

    if (success) {
      // Calculate final score rewards
      const timeSpent = elapsedSeconds;
      const bonusGained = Math.max(0, 100 - timeSpent);
      
      const baseReward = 100;
      setGainedBase(baseReward);
      setGainedBonus(bonusGained);
      playTone("complete");

      if (timerRef.current) clearInterval(timerRef.current);

      // Instantly notify the server about the solved stage, updated score, and completed count!
      const finalEarned = baseReward + bonusGained;
      onProgressUpdate(currentLevelIdx + 1, currentStageIdx + 1, score + finalEarned, solvedCount + 1);

      setStageCleared(true);
    }
  };

  const handleNextStage = () => {
    playTone("click");
    
    // 40% probability of trigger on solving the puzzle transition
    const isLucky = Math.random() < 0.4;
    if (isLucky) {
      // Generate rewards
      // Limit for plus/minus is 100 points
      const plusVal = (Math.floor(Math.random() * 19) + 2) * 5; // e.g., +10 to +100
      const minusVal = -((Math.floor(Math.random() * 19) + 2) * 5); // e.g., -10 to -100

      // Multiplier: natural number > 1.5 (2, 3), mild decimals (1.1 ~ 1.4), or low decimals (0.6 ~ 0.9)
      let factor = 1;
      let factorDisplay = "";
      const rand = Math.random();
      if (rand < 0.45) {
        factor = Math.floor(Math.random() * 2) + 2; // 2 or 3
        factorDisplay = `x ${factor}배`;
      } else if (rand < 0.85) {
        const mildDecimals = [1.1, 1.2, 1.3, 1.4];
        factor = mildDecimals[Math.floor(Math.random() * mildDecimals.length)];
        factorDisplay = `x ${factor}배`;
      } else {
        const lowDecimals = [0.6, 0.7, 0.8, 0.9];
        factor = lowDecimals[Math.floor(Math.random() * lowDecimals.length)];
        factorDisplay = `x ${factor}배`;
      }

      const rawRewards: { type: 'plus' | 'minus' | 'multiply'; value?: number; factor?: number; display: string }[] = [
        { type: 'plus', value: plusVal, display: `+${plusVal}점` },
        { type: 'minus', value: minusVal, display: `${minusVal}점` },
        { type: 'multiply', factor, display: factorDisplay }
      ];

      // Shuffle rewards
      const shuffled = [...rawRewards];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      setBonusRewards(shuffled);
      setSelectedBoxIdx(null);
      setIsRewardsRevealed(false);
      setBonusCalculatedScore(0);
      
      // Close standard stage cleared popup and open the lucky bonus modal
      setStageCleared(false);
      setShowBonusModal(true);
    } else {
      // Immediately progress stage. score and solvedCount have been updated in checkStageFulfillment.
      // Just step to next indices on the server/parent.
      let nextStageIdx = currentStageIdx;
      let nextLevelIdx = currentLevelIdx;

      if (currentStageIdx < 4) {
        nextStageIdx = currentStageIdx + 1;
      } else {
        if (currentLevelIdx < 4) {
          nextLevelIdx = currentLevelIdx + 1;
          nextStageIdx = 0;
        } else {
          // Complete final game! Keep at Level 5 Stage 5 but update score
          nextLevelIdx = 4;
          nextStageIdx = 4;
        }
      }

      onProgressUpdate(nextLevelIdx + 1, nextStageIdx + 1, score, solvedCount);
      setStageCleared(false);
    }
  };

  const handleSelectBox = (idx: number) => {
    if (isRewardsRevealed || selectedBoxIdx !== null) return;
    
    setSelectedBoxIdx(idx);
    setIsRewardsRevealed(true);
    
    // Play celebratory complete sound
    playTone("complete");

    // Burst real, beautiful confetti!
    confetti({
      particleCount: 150,
      spread: 80,
      origin: { y: 0.55 },
      colors: ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6"]
    });

    const reward = bonusRewards[idx];
    const baseNewScore = score; // score already contains gainedBase + gainedBonus here!
    
    let calculated = baseNewScore;
    if (reward.type === 'plus' && reward.value !== undefined) {
      calculated = baseNewScore + reward.value;
    } else if (reward.type === 'minus' && reward.value !== undefined) {
      calculated = Math.max(0, baseNewScore + reward.value);
    } else if (reward.type === 'multiply' && reward.factor !== undefined) {
      calculated = Math.round(baseNewScore * reward.factor);
    }
    
    setBonusCalculatedScore(calculated);
  };

  const handleConfirmBonusResult = () => {
    const nextSolvedCount = solvedCount; // Already updated of the solve in checkStageFulfillment!
    const nextScore = bonusCalculatedScore; // Calculate with the newly adjusted lucky box score

    let nextStageIdx = currentStageIdx;
    let nextLevelIdx = currentLevelIdx;

    if (currentStageIdx < 4) {
      nextStageIdx = currentStageIdx + 1;
    } else {
      if (currentLevelIdx < 4) {
        nextLevelIdx = currentLevelIdx + 1;
        nextStageIdx = 0;
      } else {
        nextLevelIdx = 4;
        nextStageIdx = 4;
      }
    }

    onProgressUpdate(nextLevelIdx + 1, nextStageIdx + 1, nextScore, nextSolvedCount);
    setShowBonusModal(false);
    setSelectedBoxIdx(null);
    setIsRewardsRevealed(false);
  };

  const handleSkipBonusBox = () => {
    playTone("click");
    const nextSolvedCount = solvedCount; // Already updated of the solve in checkStageFulfillment!
    const nextScore = score; // Already updated in checkStageFulfillment!

    let nextStageIdx = currentStageIdx;
    let nextLevelIdx = currentLevelIdx;

    if (currentStageIdx < 4) {
      nextStageIdx = currentStageIdx + 1;
    } else {
      if (currentLevelIdx < 4) {
        nextLevelIdx = currentLevelIdx + 1;
        nextStageIdx = 0;
      } else {
        nextLevelIdx = 4;
        nextStageIdx = 4;
      }
    }

    onProgressUpdate(nextLevelIdx + 1, nextStageIdx + 1, nextScore, nextSolvedCount);
    setShowBonusModal(false);
    setSelectedBoxIdx(null);
    setIsRewardsRevealed(false);
  };

  const handleSkipStage = () => {
    playTone("click");
    
    let nextStageIdx = currentStageIdx;
    let nextLevelIdx = currentLevelIdx;

    if (currentStageIdx < 4) {
      nextStageIdx = currentStageIdx + 1;
    } else {
      if (currentLevelIdx < 4) {
        nextLevelIdx = currentLevelIdx + 1;
        nextStageIdx = 0;
      } else {
        return;
      }
    }

    onProgressUpdate(nextLevelIdx + 1, nextStageIdx + 1, score, solvedCount);
    setStageCleared(false);
  };

  // Handle AI hint request
  const handleRequestHint = () => {
    playTone("click");
    setShowAiModal(true);
    setAiLoading(true);
    setAiHintText("");
    setAiError("");
    onRequestAiHint(
      currentLevelIdx,
      currentStageIdx,
      fixedRectangles,
      map,
      gridSize,
      (res) => {
        setAiLoading(false);
        if (res.error) {
          setAiError(res.error);
        } else {
          setAiHintText(res.text || "힌트를 생성하지 못했습니다.");
        }
      }
    );
  };

  const handlePrevStage = () => {
    if (currentLevelIdx === 0 && currentStageIdx === 0) return;
    playTone("click");
    
    let nextStageIdx = currentStageIdx;
    let nextLevelIdx = currentLevelIdx;

    if (currentStageIdx > 0) {
      nextStageIdx = currentStageIdx - 1;
    } else {
      if (currentLevelIdx > 0) {
        nextLevelIdx = currentLevelIdx - 1;
        nextStageIdx = 4;
      }
    }

    onProgressUpdate(nextLevelIdx + 1, nextStageIdx + 1, score, solvedCount);
    setStageCleared(false);
  };

  const handleJumpToStage = (stageIdx: number) => {
    if (stageIdx < 0 || stageIdx > 4) return;
    playTone("click");
    onProgressUpdate(currentLevelIdx + 1, stageIdx + 1, score, solvedCount);
    setStageCleared(false);
  };

  const activeRectCoords = getRectCoords();

  return (
    <div className="w-full max-w-7xl mx-auto px-4 md:px-8 py-6 flex flex-col md:flex-row gap-6 items-stretch" id="student_board_root">
      {/* LEFT SIDEBAR: PROFILE & CONTROLS */}
      <div className="w-full md:w-80 flex flex-col gap-6" id="student_left_sidebar">
        
        {/* PROFILE CARD */}
        <div className="bg-white p-5 rounded-3xl border-2 border-zinc-950 text-center relative overflow-hidden shadow-sm" id="student_profile_card">
          <div className="absolute top-2 right-2 flex gap-2">
            <button
              onClick={() => { playTone("click"); onExit(); }}
              className="p-2 rounded-full hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 transition-colors"
              title="게임 나가기"
            >
              <LogOut size={18} />
            </button>
          </div>
          <div className="w-16 h-16 bg-zinc-950 text-white rounded-2xl mx-auto flex items-center justify-center font-display font-black text-2xl shadow-sm glow-active" id="student_avatar">
            {nickname.charAt(0).toUpperCase()}
          </div>
          <h2 className="mt-4 font-display font-black text-xl text-zinc-900 tracking-tight" id="student_nickname_label">
            {nickname} 대원
          </h2>
          <div className="mt-2 text-xs text-zinc-700 bg-zinc-100 border border-zinc-200 py-1 px-3.5 rounded-full inline-block font-mono" id="student_room_code_badge">
            방 번호 Code: {roomCode}
          </div>

          <div className="grid grid-cols-2 gap-3 mt-6 border-t border-zinc-200 pt-4" id="student_stats_grid">
            <div className="text-center">
              <div className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">현재 탐험 레벨</div>
              <div className="text-lg font-black text-zinc-900 font-display" id="student_level_label">
                Level {currentLevelIdx + 1}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">해결한 퍼즐</div>
              <div className="text-lg font-black text-zinc-900 font-display" id="student_solved_label">
                {solvedCount} / 25
              </div>
            </div>
          </div>
        </div>

        {/* CURRENT STATS & PROGRESS TRACKER */}
        <div className="bg-white p-5 rounded-3xl border border-zinc-200 shadow-sm flex-1 flex flex-col justify-between" id="student_progress_panel">
          <div>
            <div className="flex items-center justify-between pointer-events-none mb-4">
              <span className="font-display font-black text-xs uppercase tracking-wider text-zinc-900">대원 진척도</span>
              <span className="text-xs text-zinc-800 font-mono font-bold">{Math.round((solvedCount / 25) * 100)}%</span>
            </div>
            
            {/* Progress Bar */}
            <div className="w-full bg-zinc-100 h-2.5 rounded-full overflow-hidden mb-6 border border-zinc-250">
              <div 
                className="bg-black h-full transition-all duration-500 rounded-full" 
                style={{ width: `${(solvedCount / 25) * 100}%` }}
              />
            </div>

            {/* Level maps explorer */}
            <div className="space-y-3" id="levels_exploration_list">
              {[0, 1, 2, 3, 4].map((lvlIdx) => {
                const isActive = lvlIdx === currentLevelIdx;
                const isPassed = lvlIdx < currentLevelIdx;
                return (
                  <div 
                    key={lvlIdx} 
                    className={`flex flex-col p-3 rounded-2xl border transition-all ${
                      isActive 
                        ? 'bg-zinc-50 border-2 border-zinc-950 text-zinc-900 shadow-sm' 
                        : isPassed 
                          ? 'bg-zinc-50/50 border border-zinc-200 text-zinc-400' 
                          : 'bg-zinc-50/30 border border-transparent text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center ${
                          isActive ? 'bg-zinc-950 text-white' : 'bg-zinc-200 text-zinc-650'
                        }`}>
                          {lvlIdx + 1}
                        </div>
                        <span className="text-xs font-bold word-break:keep-all;">레벨 {lvlIdx + 1} ({levels[lvlIdx].gridSize}x{levels[lvlIdx].gridSize})</span>
                      </div>
                      <div>
                        {isPassed ? (
                          <CheckCircle size={16} className="text-[#10B981] fill-[#10B981]/10" />
                        ) : isActive ? (
                          <span className="text-[9px] text-zinc-800 font-black bg-zinc-250 px-2 py-0.5 rounded-md uppercase border border-zinc-300">탐사 중</span>
                        ) : (
                          <span className="text-[9px] text-zinc-350">대기</span>
                        )}
                      </div>
                    </div>

                    {/* Show stage sub-progress indicator for the active level */}
                    {isActive && (
                      <div className="mt-3 pt-2.5 border-t border-zinc-200 flex items-center justify-between w-full gap-1" id="sidebar_active_stage_indicator">
                        {Array.from({ length: 5 }).map((_, stgIdx) => {
                          const isStgCurrent = stgIdx === currentStageIdx;
                          const isStgCleared = stgIdx < currentStageIdx;
                          return (
                            <button
                              key={stgIdx}
                              onClick={() => handleJumpToStage(stgIdx)}
                              className={`flex-1 text-[10px] font-mono py-1 rounded-lg border text-center transition-all ${
                                isStgCurrent
                                  ? "bg-zinc-950 text-white border-zinc-950 font-black shadow-sm"
                                  : isStgCleared
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 font-bold hover:bg-emerald-100"
                                    : "bg-white text-zinc-400 border-zinc-200 hover:bg-zinc-100"
                              }`}
                              title={`${stgIdx + 1}단계로 이동`}
                            >
                              {stgIdx + 1}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-200 text-center">
            <span className="text-[10px] text-zinc-400 font-bold block mb-1 uppercase tracking-wider">누적 기여 점수</span>
            <div className="text-3xl font-display font-black text-zinc-950 tracking-tight flex items-center justify-center gap-1.5" id="student_score_label">
              <Trophy className="text-[#EAB308] fill-[#EAB308]/10" size={24} />
              {score.toLocaleString()} <span className="text-sm text-zinc-500 font-semibold font-sans">점</span>
            </div>
          </div>
        </div>

      </div>

      {/* CENTER PLAY AREA: SHIKAKU BOARD */}
      <div className="flex-1 flex flex-col gap-6" id="student_center_play_area">
        
        {/* HEADER BAR FOR PUZZLE STAGE DETAILS */}
        <div className="bg-white p-6 rounded-3xl border-2 border-zinc-950 flex flex-col gap-4 shadow-sm" id="student_board_header">
          {/* First Row: Stage & Main title (Always in a single row without splitting) */}
          <div className="flex items-center gap-3 min-w-0" id="stage_title_row">
            <div className="bg-zinc-950 px-3 py-1.5 rounded-xl text-center pointer-events-none text-white shrink-0">
              <span className="text-sm font-black font-mono whitespace-nowrap">STAGE {currentStageIdx + 1} / 5</span>
            </div>
            <h1 className="text-lg font-display font-black text-zinc-900 tracking-tight flex items-center gap-1.5 whitespace-nowrap overflow-hidden text-ellipsis" id="current_stage_heading">
              네모네모 시카쿠 탐험 <Star size={16} className="text-yellow-500 fill-yellow-500/20 shrink-0" />
            </h1>
          </div>

          {/* Second Row: Puzzle Rules */}
          <div className="text-xs text-zinc-600 font-medium" id="rule_explanation_row">
            <span className="font-bold text-zinc-900">시카쿠 퍼즐 규칙 : </span>
            각 숫자를 크기에 맞는 사각형 영역으로 만드세요. 영역 당 오직 1개의 숫자만 포함됩니다!
          </div>

          {/* Third Row: Clock and Bonus Indicators */}
          <div className="flex flex-wrap items-center gap-3" id="board_header_controls_row">
            <div className="flex items-center gap-4 bg-zinc-50 px-4 py-2.5 rounded-2xl border border-zinc-200 shrink-0" id="student_bonus_estimator_shadow">
              <div className="flex items-center gap-1.5 text-zinc-700">
                <Timer size={16} className="text-zinc-600" />
                <span className="text-xs font-bold">진행 시간:</span>
                <span className="text-sm font-mono font-bold" id="session_timer_duration">
                  {String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:{String(elapsedSeconds % 60).padStart(2, "0")}
                </span>
              </div>
              <div className="h-4 w-px bg-zinc-350" />
              <div className="flex items-center gap-1.5 text-zinc-950">
                <Zap size={16} className="text-zinc-900 fill-zinc-900/10" />
                <span className="text-xs font-bold">보너스 점수:</span>
                <span className="text-sm font-mono font-black" id="live_seconds_bonus">
                  +{currentBonus}
                </span>
              </div>
            </div>

            {/* AI Hint Button */}
            <button
              onClick={handleRequestHint}
              disabled={aiLoading}
              className="flex items-center gap-1.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60 text-white font-display font-black text-xs py-2.5 px-4 rounded-2xl transition-all shadow-md hover:shadow-lg hover:scale-[1.03] active:scale-95 cursor-pointer"
              id="ai_hint_request_btn"
            >
              <Sparkles size={14} className={aiLoading ? "animate-spin" : ""} />
              <span>{aiLoading ? "AI 힌트 생성 중..." : "✨ AI 힌트 받기"}</span>
            </button>
          </div>
        </div>

        {/* BOARD PLATFORM */}
        <div 
          className={`bg-white p-6 rounded-3xl border-2 shadow-sm flex-1 flex items-center justify-center min-h-[400px] relative transition-all duration-300 ${
            invalidFlash ? "border-red-500 bg-red-50/50" : "border-zinc-950"
          }`}
          id="shikaku_board_frame"
        >
          {/* Active play board */}
          <div 
            className="w-full max-w-[500px] aspect-square bg-zinc-50 rounded-2xl p-2 md:p-3 shadow-inner relative select-none touch-none border border-zinc-200"
            id="interactive_shikaku_grid"
            onMouseLeave={handleDragEnd}
            onTouchEnd={handleDragEnd}
            onMouseUp={handleDragEnd}
          >
            {/* Grid layout */}
            <div 
              className="grid gap-1.5 w-full h-full"
              style={{
                gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`
              }}
              id="shikaku_grid_cells_parent"
            >
              {Array.from({ length: gridSize }).map((_, rIdx) => {
                return Array.from({ length: gridSize }).map((__, cIdx) => {
                  const numberCell = map[rIdx]?.[cIdx] || 0;
                  const isNumberSet = numberCell > 0;
                  
                  // Check if cell resides in any already active, validly fixed rectangle
                  const fixedRect = getCellFixedRect(rIdx, cIdx);
                  const isCellFixed = !!fixedRect;

                  // Check if currently pulling/dragging across this cell
                  const draggingRect = activeRectCoords;
                  const isCurrentDragHovered = draggingRect && isCellInRect(rIdx, cIdx, draggingRect);

                  return (
                    <div
                      key={`${rIdx}-${cIdx}`}
                      data-row={rIdx}
                      data-col={cIdx}
                      onMouseDown={() => handleDragStart(rIdx, cIdx)}
                      onMouseEnter={() => handleDragEnter(rIdx, cIdx)}
                      onTouchStart={(e) => handleTouchStart(e, rIdx, cIdx)}
                      onTouchMove={handleTouchMove}
                      className={`relative rounded-lg flex items-center justify-center font-display font-extrabold cursor-pointer transition-all ${
                        isCellFixed 
                          ? "bg-transparent text-zinc-650" 
                          : isCurrentDragHovered
                            ? "bg-zinc-200 shadow-inner scale-[0.98]"
                            : "bg-white hover:bg-zinc-100 border border-zinc-200/90 active:scale-95"
                      }`}
                      style={{
                        zIndex: isCellFixed ? 10 : 1,
                      }}
                    >
                      {/* Cell numbers */}
                      {isNumberSet && (
                        <span 
                          className={`pointer-events-none select-none text-base md:text-xl font-black transition-all ${
                            isCellFixed 
                              ? "text-zinc-950 font-black scale-105 drop-shadow-sm" 
                              : isCurrentDragHovered 
                                ? "text-zinc-950 scale-110 drop-shadow-md"
                                : "text-zinc-500 drop-shadow-sm"
                          }`}
                          id={`stage_cell_number_${rIdx}_${cIdx}`}
                        >
                          {numberCell}
                        </span>
                      )}

                      {/* Optional: subtle cell coordinates just to give extremely clear context layout */}
                      <span className="absolute bottom-0.5 right-1 text-[8px] font-mono opacity-20 text-zinc-400 pointer-events-none select-none">
                        {rIdx},{cIdx}
                      </span>
                    </div>
                  );
                });
              })}
            </div>

            {/* Glowing guide rectangle placeholder for active drag */}
            {isDragging && activeRectCoords && (
              <div 
                className="absolute border-2 border-dashed border-zinc-950 bg-zinc-950/5 rounded-xl pointer-events-none shadow-md"
                style={{
                  top: `calc(${activeRectCoords.r1 / gridSize * 100}% + 4px)`,
                  left: `calc(${activeRectCoords.c1 / gridSize * 100}% + 4px)`,
                  width: `calc(${(activeRectCoords.c2 - activeRectCoords.c1 + 1) / gridSize * 100}% - 8px)`,
                  height: `calc(${(activeRectCoords.r2 - activeRectCoords.r1 + 1) / gridSize * 100}% - 8px)`,
                  transition: 'none',
                  zIndex: 20
                }}
              />
            )}

            {/* Visual grouping of fixed rectangles (Rainbow overlays) */}
            {fixedRectangles.map((rect) => {
              const [bgColor, borderColor] = rect.color.split(" ");
              return (
                <div 
                  key={rect.id}
                  className="absolute rounded-xl pointer-events-none transition-all duration-300"
                  style={{
                    top: `calc(${rect.r1 / gridSize * 100}% + 3px)`,
                    left: `calc(${rect.c1 / gridSize * 100}% + 3px)`,
                    width: `calc(${(rect.c2 - rect.c1 + 1) / gridSize * 100}% - 6px)`,
                    height: `calc(${(rect.r2 - rect.r1 + 1) / gridSize * 100}% - 6px)`,
                    backgroundColor: bgColor,
                    border: `3px solid ${borderColor}`,
                    boxShadow: `0 4px 12px ${borderColor}25`,
                    zIndex: 15
                  }}
                />
              );
            })}
          </div>
        </div>

      </div>

      {/* RIGHT SIDEBAR: REAL-TIME RANKINGS */}
      <div className="w-full md:w-72 flex flex-col gap-6" id="student_ranking_side_panel">
        
        <div className="bg-white p-5 rounded-3xl border border-zinc-200 shadow-sm flex-1 flex flex-col" id="realtime_ranking_leaderboard">
          <div className="flex items-center gap-2 mb-4 pointer-events-none">
            <Trophy className="text-zinc-900 fill-zinc-900/10" size={20} />
            <h3 className="font-display font-black text-xs text-zinc-900 tracking-wider uppercase">실시간 Top 5</h3>
          </div>
          
          <p className="text-[11.5px] text-zinc-500 mb-3 word-break:keep-all;">
            탐험대원 중 현재 실시간 점수가 가장 높은 대원 5명의 현황입니다.
          </p>

          <div className="space-y-2.5 flex-1 overflow-y-auto pr-1" id="top_ranking_list_container">
            {leaderboard.length === 0 ? (
              <div className="h-32 flex flex-col items-center justify-center text-zinc-400 text-xs gap-1">
                <span>함께 참여중인</span>
                <span>대원이 없습니다.</span>
              </div>
            ) : (
              leaderboard.slice(0, 5).map((player, idx) => {
                const isMe = player.nickname === nickname;
                return (
                  <div 
                    key={player.nickname} 
                    className={`flex items-center justify-between p-3 rounded-2xl border transition-all ${
                      isMe 
                        ? 'bg-zinc-50 border-2 border-zinc-950 shadow-inner' 
                        : 'bg-zinc-50/50 border-zinc-200/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center ${
                        idx === 0 
                          ? 'bg-zinc-950 text-white' 
                          : idx === 1 
                            ? 'bg-zinc-200 text-zinc-800' 
                            : idx === 2 
                              ? 'bg-zinc-100 text-zinc-700' 
                              : 'bg-white border border-zinc-200 text-zinc-600'
                      }`}>
                        {idx + 1}
                      </div>
                      <div className="flex flex-col">
                        <span className={`text-xs font-black truncate max-w-[100px] ${isMe ? 'text-zinc-950 font-black' : 'text-zinc-800'}`}>
                          {player.nickname}
                        </span>
                        <span className="text-[9px] text-zinc-400 font-mono">
                          Lv.{player.level} - {player.solvedCount} 완료
                        </span>
                      </div>
                    </div>
                    <div className="text-right flex flex-col">
                      <span className="text-xs font-mono font-black text-zinc-950 tracking-tight">
                        {player.score.toLocaleString()}
                      </span>
                      <span className="text-[8px] text-zinc-400 uppercase font-bold">PTS</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>

      {/* STAGE COMPLETE POP-UP MODAL OVERLAY */}
      <AnimatePresence>
        {stageCleared && !isExplorationEnded && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-md flex items-center justify-center p-4 z-50 text-center"
            id="next_stage_prompt_overlay"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white border-2 border-zinc-950 rounded-3xl p-8 max-w-sm w-full shadow-2xl relative overflow-hidden"
              id="congratulations_cleared_panel"
            >
              {/* Confetti element decoration */}
              <div className="absolute -top-12 -left-12 w-24 h-24 bg-zinc-100 rounded-full blur-xl pointer-events-none" />
              <div className="absolute -bottom-12 -right-12 w-24 h-24 bg-zinc-50 rounded-full blur-xl pointer-events-none" />

              <div className="w-16 h-16 bg-zinc-950 text-white rounded-2xl mx-auto flex items-center justify-center font-display font-black text-3xl shadow-lg mb-4 glow-active">
                <Flame size={32} className="fill-current animate-bounce" />
              </div>

              <h2 className="font-display font-black text-2xl text-zinc-900 tracking-tight word-break:keep-all;">
                탐험 지점 정복 완료!
              </h2>
              <p className="text-zinc-500 text-[10px] mt-1 uppercase font-mono tracking-wider">
                level {currentLevelIdx + 1} - stage {currentStageIdx + 1}
              </p>

              <div className="bg-zinc-50 p-4 rounded-2xl border border-zinc-200 my-6 space-y-2 text-left" id="score_award_breakdown">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-zinc-500 font-bold">기본 완료 점수</span>
                  <span className="text-zinc-900 font-mono font-black">100 점</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-zinc-500 font-bold flex items-center gap-1.5 p-0">
                    <Zap size={14} className="text-zinc-900 fill-zinc-900/10" /> 시간 보너스
                  </span>
                  <span className="text-zinc-900 font-mono font-black">+{gainedBonus} 점</span>
                </div>
                <div className="h-px bg-zinc-200 my-1" />
                <div className="flex justify-between items-center font-display font-black text-sm">
                  <span className="text-zinc-900">합계 획득 점수</span>
                  <span className="text-zinc-950 text-base font-mono font-black">+{100 + gainedBonus} 점</span>
                </div>
              </div>

              <button
                onClick={handleNextStage}
                className="w-full bg-zinc-950 hover:bg-zinc-800 text-white font-display font-black text-sm py-3.5 px-6 rounded-2xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
                id="next_puzzle_action_btn"
              >
                <span>다음 구역으로</span>
                <ArrowRight size={18} />
              </button>
            </motion.div>
          </motion.div>
        )}

        {isExplorationEnded && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/70 backdrop-blur-md flex items-center justify-center p-4 z-50 text-center"
            id="exploration_ended_done_overlay"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white border-2 border-zinc-950 rounded-3xl p-8 max-w-md w-full shadow-2xl relative overflow-hidden"
              id="exploration_ended_done_panel"
            >
              {/* Confetti decoration */}
              <div className="absolute -top-12 -left-12 w-28 h-28 bg-yellow-100 rounded-full blur-xl pointer-events-none opacity-50" />
              <div className="absolute -bottom-12 -right-12 w-28 h-28 bg-emerald-50 rounded-full blur-xl pointer-events-none opacity-50" />

              <div className="w-20 h-20 bg-amber-500 text-white rounded-3xl mx-auto flex items-center justify-center font-display font-black text-4xl shadow-xl mb-4 animate-bounce">
                <Trophy size={40} className="fill-current" />
              </div>

              <h2 className="font-display font-black text-3xl text-zinc-900 tracking-tight flex flex-col gap-1 items-center justify-center">
                <span className="text-amber-500 text-xs font-bold uppercase tracking-wider">🎉 MISSION COMPLETE</span>
                <span>모든 탐험구역 격파!</span>
              </h2>
              
              <p className="text-zinc-500 text-xs mt-3 font-medium max-w-sm mx-auto leading-relaxed">
                축하합니다! 5개의 난이도, 총 25개의 시카쿠 사각형 탐험 지점을 완벽하게 해결하여 지도를 모두 완성하였습니다!
              </p>

              {/* Outstanding Scores Summary card */}
              <div className="bg-zinc-50 p-5 rounded-2xl border border-zinc-200 my-6 space-y-3 text-left">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-zinc-500 font-bold">나의 대원명</span>
                  <span className="text-zinc-950 font-black">{nickname} 대원</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-zinc-500 font-bold">최종 정복 구역</span>
                  <span className="bg-zinc-950 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full font-mono animate-pulse">25 / 25 완수</span>
                </div>
                <div className="h-px bg-zinc-200" />
                <div className="flex justify-between items-center">
                  <span className="text-zinc-900 font-bold text-xs flex items-center gap-1">
                    <Award className="text-yellow-500" size={15} /> 최종 누적 점수
                  </span>
                  <span className="text-xl font-display font-black text-zinc-950 tracking-tight font-mono">
                    {score.toLocaleString()} <span className="text-xs font-semibold text-zinc-500 font-sans">점</span>
                  </span>
                </div>
              </div>

              {/* Waiting status with loading dots */}
              <div className="w-full bg-zinc-50 text-zinc-700 border border-zinc-200 font-display font-bold text-xs py-3 px-6 rounded-2xl flex items-center justify-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                </span>
                <span>선생님의 다음 안내를 기다리고 있습니다...</span>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showBonusModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-md flex items-center justify-center p-4 z-50 text-center"
            id="bonus_lucky_box_overlay"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white border-2 border-zinc-950 rounded-3xl p-8 max-w-lg w-full shadow-2xl relative overflow-hidden"
              id="bonus_lucky_box_panel"
            >
              {/* Decorative elements */}
              <div className="absolute -top-12 -left-12 w-32 h-32 bg-amber-100 rounded-full blur-xl pointer-events-none opacity-60 animate-pulse" />
              <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-yellow-50 rounded-full blur-xl pointer-events-none opacity-60 animate-pulse" />

              <div className="w-16 h-16 bg-amber-500 text-white rounded-2xl mx-auto flex items-center justify-center font-display font-black text-3xl shadow-lg mb-3">
                <Gift size={32} className="fill-current animate-bounce" />
              </div>

              <h2 className="font-display font-black text-2xl text-amber-600 tracking-tight flex items-center justify-center gap-2">
                <Sparkles className="text-amber-500 animate-spin" size={24} style={{ animationDuration: '6s' }} />
                럭키 보너스 상자 찬스!
                <Sparkles className="text-amber-500 animate-spin" size={24} style={{ animationDuration: '6s' }} />
              </h2>
              <p className="text-zinc-500 text-xs mt-1 font-medium max-w-sm mx-auto">
                구역 완수 기념 행운이 찾아왔습니다! 3개의 행운 상자 중 하나를 선택하면 특별 등락 점수가 부여됩니다. (+/- 100점 한도 또는 곱하기 적용!)
              </p>

              {/* Box Cards Container */}
              <div className="grid grid-cols-3 gap-3.5 my-8" id="bonus_boxes_grid">
                {bonusRewards.map((reward, idx) => {
                  const isSelected = selectedBoxIdx === idx;
                  const isNotSelectedButRevealed = isRewardsRevealed && !isSelected;

                  return (
                    <motion.button
                      key={idx}
                      disabled={isRewardsRevealed}
                      onClick={() => handleSelectBox(idx)}
                      whileHover={!isRewardsRevealed ? { scale: 1.05, y: -4 } : {}}
                      whileTap={!isRewardsRevealed ? { scale: 0.95 } : {}}
                      className={`relative aspect-[3/4] rounded-2xl border-2 flex flex-col items-center justify-center p-3 transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-amber-50 border-amber-500 shadow-lg shadow-amber-500/10 ring-2 ring-amber-400' 
                          : isNotSelectedButRevealed
                            ? 'bg-zinc-50/50 border-zinc-200 opacity-60'
                            : 'bg-zinc-50 border-zinc-950 hover:bg-zinc-100 shadow-md'
                      }`}
                      id={`bonus_box_btn_${idx}`}
                    >
                      {/* Box Content Representation */}
                      <AnimatePresence mode="wait">
                        {!isRewardsRevealed ? (
                          <motion.div 
                            key="closed"
                            initial={{ scale: 0.8 }}
                            animate={{ scale: 1 }}
                            exit={{ scale: 0.8 }}
                            className="flex flex-col items-center gap-2"
                          >
                            <Gift className="text-zinc-900 w-12 h-12" />
                            <span className="text-[10px] font-black text-zinc-900 tracking-tight uppercase">상자 {idx + 1}</span>
                          </motion.div>
                        ) : (
                          <motion.div 
                            key="opened"
                            initial={{ scale: 0.5, y: 10, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            className="flex flex-col items-center gap-2 text-center"
                          >
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                              reward.type === 'plus' 
                                ? 'bg-emerald-500 text-white' 
                                : reward.type === 'minus'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-amber-500 text-white'
                            }`}>
                              {reward.type === 'plus' && <Sparkles size={18} />}
                              {reward.type === 'minus' && <span className="text-lg font-black font-mono">-</span>}
                              {reward.type === 'multiply' && <Zap size={18} />}
                            </div>
                            <span className={`text-sm font-black font-display tracking-tight ${
                              reward.type === 'plus' 
                                ? 'text-emerald-600' 
                                : reward.type === 'minus'
                                  ? 'text-rose-600'
                                  : 'text-amber-600'
                            }`}>
                              {reward.display}
                            </span>
                            {isSelected && (
                              <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[8px] font-bold py-0.5 px-1.5 rounded-full uppercase scale-90">
                                내가 선택!
                              </span>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Sparkles background effect if selected */}
                      {isSelected && (
                        <div className="absolute inset-x-0 -bottom-1 pointer-events-none flex justify-center overflow-hidden">
                          <span className="text-[8px] font-bold text-amber-500 animate-ping">●</span>
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>

              {/* Status or Calculations Display upon choices */}
              {isRewardsRevealed && selectedBoxIdx !== null && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-zinc-50 p-4 rounded-2xl border border-zinc-200 mb-6 space-y-2 text-left"
                  id="bonus_calculation_breakdown"
                >
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-zinc-500 font-bold">탐험 지점 획득 점수</span>
                    <span className="text-zinc-900 font-mono font-black">+{100 + gainedBonus} 점</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-zinc-500 font-bold">반영 전 합계 점수</span>
                    <span className="text-zinc-900 font-mono font-black">{score.toLocaleString()} 점</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-zinc-500 font-bold flex items-center gap-1.5 text-amber-600">
                      <Gift size={14} className="fill-current" /> 보너스 상자 결과
                    </span>
                    <span className={`font-mono font-black text-sm ${
                      bonusRewards[selectedBoxIdx].type === 'plus' 
                        ? 'text-emerald-600' 
                        : bonusRewards[selectedBoxIdx].type === 'minus'
                          ? 'text-rose-600'
                          : 'text-amber-600'
                    }`}>
                      {bonusRewards[selectedBoxIdx].display}
                    </span>
                  </div>
                  <div className="h-px bg-zinc-200 my-1" />
                  <div className="flex justify-between items-center font-display font-black text-xs">
                    <span className="text-zinc-900">최종 점수 반영</span>
                    <span className="text-zinc-950 text-sm font-mono font-black">{bonusCalculatedScore.toLocaleString()} 점</span>
                  </div>
                </motion.div>
              )}

              {/* Actions Footer */}
              {isRewardsRevealed ? (
                <button
                  onClick={handleConfirmBonusResult}
                  className="w-full bg-zinc-950 hover:bg-zinc-800 text-white font-display font-black text-sm py-3.5 px-6 rounded-2xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
                  id="confirm_bonus_action_btn"
                >
                  <span>결과 반영하고 다음 단계로</span>
                  <ArrowRight size={18} />
                </button>
              ) : (
                <div className="flex flex-col gap-3 items-center">
                  <div className="text-zinc-400 font-medium text-xs animate-pulse">
                    열고 싶은 상자 하나를 클릭하세요!
                  </div>
                  <button
                    onClick={handleSkipBonusBox}
                    className="bg-zinc-100 hover:bg-zinc-200 text-zinc-700 hover:text-zinc-900 border border-zinc-200 font-display font-bold text-xs py-2 px-5 rounded-full transition-all active:scale-95 shadow-sm inline-flex items-center gap-1"
                    id="skip_bonus_box_action_btn"
                  >
                    <span>선택하지 않고 그냥 넘어가기</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FLOAT UNDO & RESTART ACTIONS BAR (BOTTOM RIGHT) */}
      <div className="fixed bottom-6 right-6 flex items-center gap-3 z-40" id="float_action_bar_bottom">
        <button
          onClick={handlePrevStage}
          disabled={currentLevelIdx === 0 && currentStageIdx === 0}
          className="flex items-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 disabled:text-zinc-400 font-display font-black text-xs py-3 px-5 rounded-full shadow-md transition-all hover:scale-105 active:scale-95 border border-zinc-200 disabled:bg-zinc-50"
          id="prev_current_stage_btn"
        >
          <ArrowLeft size={14} />
          <span>이전 단계</span>
        </button>
        <button
          onClick={handleSkipStage}
          disabled={currentLevelIdx === 4 && currentStageIdx === 4}
          className="flex items-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 disabled:text-zinc-400 font-display font-black text-xs py-3 px-5 rounded-full shadow-md transition-all hover:scale-105 active:scale-95 border border-zinc-200 disabled:bg-zinc-50"
          id="skip_current_stage_btn"
        >
          <ArrowRight size={14} />
          <span>넘어가기</span>
        </button>
        <button
          onClick={handleUndo}
          disabled={fixedRectangles.length === 0}
          className="flex items-center gap-1.5 bg-zinc-950 disabled:bg-zinc-200 hover:bg-zinc-800 text-white disabled:text-zinc-400 font-display font-black text-xs py-3 px-5 rounded-full shadow-md transition-all hover:scale-105 active:scale-95 border border-zinc-200"
          id="undo_last_rectangle_btn"
        >
          <RotateCcw size={14} />
          <span> 되돌리기</span>
        </button>
      </div>

      {/* AI HINT MODAL */}
      <AnimatePresence>
        {showAiModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-zinc-950/70 backdrop-blur-md flex items-center justify-center p-4 z-50"
            id="ai_hint_modal_overlay"
            onClick={(e) => { if (e.target === e.currentTarget) setShowAiModal(false); }}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white border-2 border-zinc-950 rounded-3xl p-8 max-w-lg w-full shadow-2xl relative overflow-hidden"
              id="ai_hint_modal_panel"
            >
              {/* Decorative gradient background */}
              <div className="absolute -top-16 -left-16 w-48 h-48 bg-violet-100 rounded-full blur-2xl pointer-events-none opacity-50 animate-pulse" />
              <div className="absolute -bottom-16 -right-16 w-48 h-48 bg-indigo-100 rounded-full blur-2xl pointer-events-none opacity-50 animate-pulse" />

              {/* Header */}
              <div className="flex items-center justify-between mb-5 relative">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center shadow-md">
                    <Sparkles size={18} className="text-white" />
                  </div>
                  <div>
                    <h3 className="font-display font-black text-zinc-950 text-lg tracking-tight">AI 퍼즐 힌트</h3>
                    <p className="text-[10px] text-zinc-400 font-bold tracking-wide uppercase">Gemini AI 도우미</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowAiModal(false)}
                  className="p-2 rounded-full hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 transition-colors"
                >
                  <span className="text-lg font-black">×</span>
                </button>
              </div>

              {/* Content */}
              <div className="relative min-h-[120px] flex items-center justify-center">
                {aiLoading ? (
                  <div className="flex flex-col items-center gap-4 py-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-100 to-indigo-100 flex items-center justify-center">
                      <Sparkles size={24} className="text-violet-600 animate-spin" style={{ animationDuration: '2s' }} />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-black text-zinc-900">AI가 퍼즐을 분석 중...</p>
                      <p className="text-xs text-zinc-500 mt-1">잠시만 기다려 주세요!</p>
                    </div>
                  </div>
                ) : aiError ? (
                  <div className="bg-red-50 border border-red-200 rounded-2xl p-4 w-full text-center">
                    <p className="text-sm font-bold text-red-700">⚠️ 힌트 생성 실패</p>
                    <p className="text-xs text-red-500 mt-1">{aiError}</p>
                    <button
                      onClick={handleRequestHint}
                      className="mt-3 text-xs font-bold text-violet-600 hover:text-violet-800 underline underline-offset-2"
                    >
                      다시 시도하기
                    </button>
                  </div>
                ) : (
                  <div className="bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-200 rounded-2xl p-5 w-full">
                    <p className="text-sm text-zinc-800 leading-relaxed font-medium whitespace-pre-wrap">{aiHintText}</p>
                  </div>
                )}
              </div>

              {/* Footer */}
              {!aiLoading && (
                <div className="flex items-center justify-between mt-5 pt-4 border-t border-zinc-100">
                  <p className="text-[10px] text-zinc-400 font-bold">💡 힌트는 현재 보드 상태 기준으로 생성됩니다</p>
                  <button
                    onClick={() => setShowAiModal(false)}
                    className="bg-zinc-950 hover:bg-zinc-800 text-white font-display font-black text-xs py-2 px-5 rounded-xl transition-all shadow-sm active:scale-95"
                  >
                    닫기
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
