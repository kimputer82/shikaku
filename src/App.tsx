/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { RoomState, LevelData, LeaderboardItem, StudentProgress } from "./types";
import { PUZZLES } from "./data/puzzles";
import { playTone } from "./utils/audio";
import StudentBoard from "./components/StudentBoard";
import TeacherDashboard from "./components/TeacherDashboard";
import { motion, AnimatePresence } from "motion/react";
import { Compass, Sparkles, User, Key, ArrowRight, ShieldCheck, Gamepad2, Info, Users, AlertCircle, RefreshCw } from "lucide-react";
import kimputerLogo from "./assets/images/kimputer_logo_1781587303919.jpg";

export default function App() {
  const [screen, setScreen] = useState<'LOGIN' | 'STUDENT_PLAY' | 'TEACHER_DASH'>('LOGIN');
  const [activeTab, setActiveTab] = useState<'student' | 'teacher'>('student');

  // Login inputs
  const [roomCodeInput, setRoomCodeInput] = useState('123456');
  const [nicknameInput, setNicknameInput] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  
  // App error states
  const [errorText, setErrorText] = useState<string | null>(null);

  // Active Session details
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState('');
  
  // Real-time synchronization
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [lobbyStatus, setLobbyStatus] = useState<'WAITING' | 'PLAYING'>('WAITING');

  // Student gameplay states (persisted locally but synced to server)
  const [currentLevelIdx, setCurrentLevelIdx] = useState(0); // 0 to 4
  const [currentStageIdx, setCurrentStageIdx] = useState(0); // 0 to 4
  const [score, setScore] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);

  // Refs to avoid stale closures in socket event handlers
  const nicknameRef = useRef(nickname);
  const scoreRef = useRef(score);
  const solvedCountRef = useRef(solvedCount);

  useEffect(() => {
    nicknameRef.current = nickname;
  }, [nickname]);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    solvedCountRef.current = solvedCount;
  }, [solvedCount]);

  // Socket reference
  const socketRef = useRef<Socket | null>(null);

  // Clean socket listener setup
  useEffect(() => {
    // Connect to the same origin seamlessly
    const socket = io({
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setErrorText(null);
    });

    socket.on("room-state", (roomData: RoomState) => {
      setRoomState(roomData);
      setLobbyStatus(roomData.status);

      // Reconnection sync: If the server has a further progressed state for us, restore it!
      const currentNickname = nicknameRef.current;
      if (currentNickname && roomData.students && roomData.students[currentNickname]) {
        const sProg = roomData.students[currentNickname];
        const currentScore = scoreRef.current;
        const currentSolved = solvedCountRef.current;
        if (sProg.score > currentScore || sProg.solvedCount > currentSolved) {
          setScore(sProg.score);
          setSolvedCount(sProg.solvedCount);
          setCurrentLevelIdx(sProg.level - 1);
          setCurrentStageIdx(sProg.stage - 1);
        }
      }
    });

    socket.on("game-started", () => {
      setLobbyStatus('PLAYING');
    });

    socket.on("game-reset", () => {
      setLobbyStatus('WAITING');
      // Reset student local progression since server has wiped them
      setCurrentLevelIdx(0);
      setCurrentStageIdx(0);
      setScore(0);
      setSolvedCount(0);
    });

    socket.on("room-destroyed", () => {
      const wasTeacher = nicknameRef.current === "선생님";
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      setRoomState(null);
      setLobbyStatus('WAITING');
      setScreen('LOGIN');
      setNickname('');
      setRoomCode('');
      setCurrentLevelIdx(0);
      setCurrentStageIdx(0);
      setScore(0);
      setSolvedCount(0);
      if (wasTeacher) {
        setErrorText("탐험방이 성공적으로 종료되었습니다.");
      } else {
        setErrorText("선생님이 탐험방을 종료하였습니다. 대기소로 퇴장됩니다.");
      }
    });

    socket.on("connect_error", () => {
      setErrorText("실시간 서버 연결 상태 마비. 재시도 중입니다...");
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Update backend about student progress changes
  const updateProgressToServer = (lvl: number, stg: number, totalScore: number, solved: number) => {
    setScore(totalScore);
    setSolvedCount(solved);
    setCurrentLevelIdx(lvl - 1);
    setCurrentStageIdx(stg - 1);

    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("update-progress", {
        roomCode,
        nickname,
        level: lvl,
        stage: stg,
        score: totalScore,
        solvedCount: solved
      });
    }
  };

  // Switch student from WAITING room to ACTIVE game once lobby state triggers 'PLAYING'
  useEffect(() => {
    if (screen === 'STUDENT_PLAY' && lobbyStatus === 'PLAYING') {
      // Just keep playing, StudentBoard handles displaying elements!
    }
  }, [lobbyStatus, screen]);

  // Login handler
  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    playTone("click");

    const trimmedCode = roomCodeInput.trim();
    if (!trimmedCode || trimmedCode.length !== 6) {
      setErrorText("방 코드는 숫자 6자리여야 합니다.");
      return;
    }

    if (activeTab === 'student') {
      const trimmedNick = nicknameInput.trim().slice(0, 10);
      if (!trimmedNick) {
        setErrorText("사용할 닉네임을 입력해 주세요.");
        return;
      }

      setNickname(trimmedNick);
      setRoomCode(trimmedCode);

      // Connect socket and join
      const socket = socketRef.current;
      if (socket) {
        socket.connect();
        socket.emit("join-room", {
          roomCode: trimmedCode,
          nickname: trimmedNick,
          role: 'student'
        });
      }

      setScreen('STUDENT_PLAY');

    } else {
      // Teacher mode
      if (teacherPassword !== "1234") {
        setErrorText("교사용 보안 패스워드가 올바르지 않습니다.");
        playTone("fail");
        return;
      }

      setNickname("선생님");
      setRoomCode(trimmedCode);

      // Connect socket and join as teacher
      const socket = socketRef.current;
      if (socket) {
        socket.connect();
        socket.emit("join-room", {
          roomCode: trimmedCode,
          nickname: "선생님",
          role: 'teacher'
        });
        const savedKey = sessionStorage.getItem("gemini_api_key");
        if (savedKey) {
          socket.emit("set-api-key", { roomCode: trimmedCode, apiKey: savedKey });
        }
      }

      setScreen('TEACHER_DASH');
    }
  };

  // Trigger game start (for Teacher)
  const handleStartGame = () => {
    if (socketRef.current) {
      socketRef.current.emit("start-game", { roomCode });
    }
  };

  // Trigger game reset (for Teacher)
  const handleResetGame = () => {
    if (socketRef.current) {
      socketRef.current.emit("reset-game", { roomCode });
    }
  };

  // Trigger close room (for Teacher)
  const handleCloseRoom = () => {
    if (socketRef.current) {
      socketRef.current.emit("close-room", { roomCode });
    }
    // Fallback: in case of server or connection lag, exit manually after 1 second
    setTimeout(() => {
      setScreen(prev => {
        if (prev === 'TEACHER_DASH') {
          handleExit();
        }
        return prev;
      });
    }, 1000);
  };

  // Exit from current room/session
  const handleExit = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }
    setRoomState(null);
    setLobbyStatus('WAITING');
    setScreen('LOGIN');
    setNickname('');
    setRoomCode('');
    setCurrentLevelIdx(0);
    setCurrentStageIdx(0);
    setScore(0);
    setSolvedCount(0);
  };

  // Send the teacher's custom API key to the server
  const handleSetApiKey = (apiKey: string) => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("set-api-key", { roomCode, apiKey });
    }
  };

  // Student requests AI hint
  const handleRequestAiHint = (
    levelIdx: number,
    stageIdx: number,
    fixedRectangles: any[],
    map: number[][],
    gridSize: number,
    callback: (res: { text?: string; error?: string }) => void
  ) => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit("request-ai-hint", { roomCode, levelIdx, stageIdx, fixedRectangles, map, gridSize });
      socketRef.current.once("ai-hint-response", (res: { text?: string; error?: string }) => {
        callback(res);
      });
    } else {
      callback({ error: "서버 연결이 원활하지 않습니다." });
    }
  };

  // Derive Top 5 Leaderboard from RoomState
  const leaderboard: LeaderboardItem[] = [];
  if (roomState && roomState.students) {
    const list = Object.values(roomState.students) as StudentProgress[];
    const sorted = list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.solvedCount - a.solvedCount;
    });
    sorted.forEach((student) => {
      leaderboard.push({
        nickname: student.nickname,
        score: student.score,
        level: student.level,
        stage: student.stage,
        solvedCount: student.solvedCount
      });
    });
  }

  return (
    <div className="min-h-screen bg-white text-zinc-950 flex flex-col justify-between animate-fade-in" id="app_scaffold">
      
      {/* HEADER SECTION */}
      <header className="py-5 px-6 border-b border-zinc-200 bg-white/90 backdrop-blur-md flex items-center justify-between" id="app_header_bar">
        <div className="flex items-center gap-2.5 cursor-pointer animate-fade-in" onClick={handleExit} id="brand_title_container">
          <img 
            src={kimputerLogo} 
            alt="Kimputer" 
            className="h-10 md:h-12 w-auto object-contain" 
            referrerPolicy="no-referrer"
          />
        </div>

        {/* Global connection error warning if server is unavailable */}
        {errorText && (
          <div className="hidden sm:flex items-center gap-2 bg-red-50 border border-red-200 px-3.5 py-1.5 rounded-xl text-red-650 text-xs shadow-sm" id="global_error_badge">
            <AlertCircle size={14} />
            <span>{errorText}</span>
          </div>
        )}

        <div className="text-xs text-zinc-500 bg-zinc-100 py-1.5 px-3.5 rounded-xl pointer-events-none border border-zinc-200 font-mono font-bold">
          개별 모드 전용 (Solo Race)
        </div>
      </header>

      {/* CORE PORTAL SCREEN */}
      <main className="flex-1 flex items-center justify-center p-4 bg-zinc-50/50" id="app_main_content">
        
        <AnimatePresence mode="wait">
          
          {screen === 'LOGIN' && (
            <motion.div 
              key="login_view"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="w-full max-w-md bg-white p-8 rounded-3xl border-2 border-zinc-950 shadow-sm relative overflow-hidden"
              id="login_portal_box"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-zinc-50 rounded-full pointer-events-none blur-xl" />
              
              <div className="text-center mb-8 pointer-events-none flex flex-col items-center">
                <span className="bg-zinc-100 text-zinc-800 border border-zinc-200 text-[10px] font-black py-1 px-3 rounded-full uppercase tracking-wider inline-block mb-4">
                  🏫 수리 논리 퍼즐 교실
                </span>
                <h2 className="text-2xl font-display font-black text-zinc-950 tracking-tight">
                  네모네모 시카쿠 탐험대
                </h2>
                <p className="text-xs text-zinc-500 mt-2 font-medium tracking-wide">
                  마우스 드래그로 사각형을 그려 영역을 완성하는 퍼즐에 들어오세요!
                </p>
              </div>

              {/* DUAL MODE CAROUSEL SELECTION */}
              <div className="flex bg-zinc-100 p-1.5 rounded-2xl border border-zinc-205 mb-6" id="dual_mode_tabs">
                <button
                  type="button"
                  onClick={() => { playTone("click"); setActiveTab('student'); setErrorText(null); }}
                  className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display font-black text-xs transition-all ${
                    activeTab === 'student' 
                      ? 'bg-zinc-950 text-white shadow-sm' 
                      : 'text-zinc-500 hover:text-zinc-950'
                  }`}
                >
                  <Gamepad2 size={16} />
                  <span>탐험대원 (학생)</span>
                </button>
                
                <button
                  type="button"
                  onClick={() => { playTone("click"); setActiveTab('teacher'); setErrorText(null); }}
                  className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-display font-black text-xs transition-all ${
                    activeTab === 'teacher' 
                      ? 'bg-zinc-950 text-white shadow-sm' 
                      : 'text-zinc-500 hover:text-zinc-950'
                  }`}
                >
                  <Users size={16} />
                  <span>탐험통제 (교사)</span>
                </button>
              </div>

              {/* INPUT FORM CONTAINER */}
              <form onSubmit={handleJoin} className="space-y-4" id="login_input_fields">
                
                <div>
                  <label className="text-[10px] text-zinc-500 font-bold block mb-1.5 px-1 uppercase tracking-wider">
                    참가 방 번호 코드 (6자리)
                  </label>
                  <input
                    type="text"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    className="w-full bg-zinc-50 border-2 border-zinc-200 focus:border-zinc-950 rounded-xl py-3 px-4 text-zinc-950 font-mono font-black tracking-widest text-center focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all placeholder-zinc-300"
                    placeholder="123456"
                    maxLength={6}
                    required
                  />
                </div>

                {activeTab === 'student' ? (
                  <div>
                    <label className="text-[10px] text-zinc-500 font-bold block mb-1.5 px-1 uppercase tracking-wider">
                      닉네임 / 대원 이름
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-450">
                        <User size={16} />
                      </div>
                      <input
                        type="text"
                        value={nicknameInput}
                        onChange={(e) => setNicknameInput(e.target.value.slice(0, 10))}
                        className="w-full bg-zinc-50 border-2 border-zinc-200 focus:border-zinc-950 rounded-xl py-3 pl-10 pr-4 text-zinc-950 font-bold focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all placeholder-zinc-350"
                        placeholder="탐험에 사용할 닉네임"
                        maxLength={10}
                        required
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="text-[10px] text-zinc-500 font-bold block mb-1.5 px-1 uppercase tracking-wider">
                      교사 전용 패스워드
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-450">
                        <Key size={16} />
                      </div>
                      <input
                        type="password"
                        value={teacherPassword}
                        onChange={(e) => setTeacherPassword(e.target.value)}
                        className="w-full bg-zinc-50 border-2 border-zinc-200 focus:border-zinc-950 rounded-xl py-3 pl-10 pr-4 text-zinc-950 font-mono tracking-widest focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all placeholder-••••"
                        placeholder="보안 패스워드 입력"
                        required
                      />
                    </div>
                  </div>
                )}

                {/* ERROR PANEL */}
                {errorText && (
                  <div className="bg-red-50 border border-red-200 text-red-650 text-xs p-3 rounded-xl flex items-start gap-2.5" id="form_error_panel">
                    <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                    <span className="word-break:keep-all font-bold">{errorText}</span>
                  </div>
                )}

                {/* SUMMON TRIGGER */}
                <button
                  type="submit"
                  className="w-full bg-zinc-950 hover:bg-zinc-850 text-white font-display font-black py-3.5 px-6 rounded-2xl shadow-sm transition-all hover:scale-[1.01] active:scale-95 flex items-center justify-center gap-2 mt-2 cursor-pointer"
                  id="portal_submit_button"
                >
                  {activeTab === 'student' ? (
                    <>
                      <span>🎮 탐험대원 합류하기</span>
                      <ArrowRight size={18} />
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={18} />
                      <span>🔑 관리자 관제 시작</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-zinc-150 flex items-center gap-2 text-[10.5px] text-zinc-450 pointer-events-none word-break:keep-all;" id="rule_brief">
                <Info size={12} className="flex-shrink-0 text-zinc-500" />
                <span>네모네모 시카쿠는 한 칸에 하나의 숫자만 오고 사각형 크기가 숫자와 일치하게 채워가는 정통 퍼즐 탐사대입니다.</span>
              </div>
            </motion.div>
          )}

          {screen === 'STUDENT_PLAY' && (
            <motion.div 
              key="student_screen_view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full"
            >
              {lobbyStatus === 'WAITING' ? (
                /* STUDENT LOBBY WAITING SERVER START TRIGGER */
                <div className="max-w-md mx-auto bg-white p-8 border-2 border-zinc-950 rounded-3xl text-center shadow-sm relative overflow-hidden animate-pulse" id="student_lobby_waiting_view">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-zinc-50 rounded-full pointer-events-none blur-lg" />
                  
                  <div className="w-16 h-16 bg-zinc-50 border-2 border-dashed border-zinc-300 rounded-2xl mx-auto flex items-center justify-center shadow-sm relative mb-5">
                    <RefreshCw className="text-zinc-800 animate-spin" size={28} />
                  </div>

                  <h2 className="font-display font-black text-xl text-zinc-950">대기실에서 출발 대기 중...</h2>
                  <p className="text-xs text-zinc-500 mt-2 max-w-xs mx-auto word-break:keep-all; font-medium">
                    선생님이 <span className="font-bold text-zinc-950 underline underline-offset-2">🚀 탐험 시작하기</span> 버튼을 누르면 탐사 보드가 활성화되고 탐험이 즉시 시작됩니다!
                  </p>

                  <div className="mt-8 bg-zinc-50 rounded-2xl p-4 border border-zinc-200 text-left space-y-2.5 shadow-inner" id="waiting_presence_roster shadow-inner">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-zinc-400 font-bold">대원 닉네임:</span>
                      <span className="text-zinc-900 font-black">{nickname} 대원</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-zinc-400 font-bold">연결 보안 번호:</span>
                      <span className="text-zinc-950 font-mono font-black">{roomCode}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-zinc-400 font-bold">모드 상태:</span>
                      <span className="text-emerald-700 font-black bg-emerald-50 px-2.5 py-0.5 rounded text-[10px] border border-emerald-200">로그인 완료</span>
                    </div>
                  </div>

                  <button
                    onClick={handleExit}
                    className="mt-6 text-xs text-zinc-500 hover:text-zinc-950 font-bold transition-colors underline underline-offset-4"
                  >
                    대기소 나가기
                  </button>
                </div>
              ) : (
                /* MAIN INTERACTIVE BOARD */
                <StudentBoard
                  nickname={nickname}
                  roomCode={roomCode}
                  levels={PUZZLES}
                  currentLevelIdx={currentLevelIdx}
                  currentStageIdx={currentStageIdx}
                  score={score}
                  solvedCount={solvedCount}
                  leaderboard={leaderboard}
                  onProgressUpdate={updateProgressToServer}
                  onExit={handleExit}
                  onRequestAiHint={handleRequestAiHint}
                />
              )}
            </motion.div>
          )}

          {screen === 'TEACHER_DASH' && (
            <motion.div 
              key="teacher_screen_view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full"
            >
              <TeacherDashboard
                roomCode={roomCode}
                roomState={roomState}
                onStartGame={handleStartGame}
                onResetGame={handleResetGame}
                onCloseRoom={handleCloseRoom}
                onExit={handleExit}
                onSetApiKey={handleSetApiKey}
              />
            </motion.div>
          )}

        </AnimatePresence>

      </main>

      {/* FOOTER BAR */}
      <footer className="py-4 text-center text-xs text-zinc-400 border-t border-zinc-200 font-sans font-bold tracking-wide" id="global_application_footer">
        &copy; 2026 네모네모 시카쿠 탐험대 (Solo Race Edition). All Rights Reserved.
      </footer>

    </div>
  );
}
