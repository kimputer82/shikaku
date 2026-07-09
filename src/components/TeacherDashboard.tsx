/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { RoomState } from "../types";
import { playTone } from "../utils/audio";
import { motion } from "motion/react";
import { Users, Play, RotateCcw, LogOut, Shield, Award, Wifi, WifiOff, Star, Search, Layers, Clipboard, Check } from "lucide-react";

interface TeacherDashboardProps {
  roomCode: string;
  roomState: RoomState | null;
  onStartGame: () => void;
  onResetGame: () => void;
  onCloseRoom: () => void;
  onExit: () => void;
  onSetApiKey: (apiKey: string) => void;
}

export default function TeacherDashboard({
  roomCode,
  roomState,
  onStartGame,
  onResetGame,
  onCloseRoom,
  onExit,
  onSetApiKey
}: TeacherDashboardProps) {
  const students = roomState ? Object.values(roomState.students) : [];
  const status = roomState?.status || "WAITING";
  
  // Rank students by score (descending)
  const rankedStudents = [...students].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.solvedCount - a.solvedCount;
  });

  const onlineCount = students.filter(s => s.isOnline).length;
  const totalCount = students.length;

  const [copied, setCopied] = React.useState(false);
  const [apiKeyInput, setApiKeyInput] = React.useState(sessionStorage.getItem("gemini_api_key") || "");
  const [keySaved, setKeySaved] = React.useState(false);

  const handleSaveApiKey = () => {
    playTone("click");
    sessionStorage.setItem("gemini_api_key", apiKeyInput);
    onSetApiKey(apiKeyInput);
    setKeySaved(true);
    setTimeout(() => setKeySaved(false), 2000);
  };

  const handleCopyCode = () => {
    playTone("click");
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 md:px-8 py-6 flex flex-col gap-8" id="teacher_dashboard_scroller">
      
      {/* MONITOR TOP HEADER BAR */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border-2 border-zinc-950 shadow-sm" id="teacher_top_admin_navbar">
        <div className="flex items-center gap-3">
          <div className="bg-zinc-950 p-3 rounded-2xl text-white shadow-sm">
            <Shield size={24} className="fill-current" />
          </div>
          <div>
            <h1 className="text-xl font-display font-black text-zinc-900 tracking-tight flex items-center gap-2">
              교사 교실 관제 대시보드
            </h1>
            <p className="text-xs text-zinc-500 word-break:keep-all;">
              실시간으로 학생들의 학습 진도와 퍼즐 완주 기록을 한 눈에 피드백하고 제어할 수 있습니다.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              if (window.confirm("정말로 이 탐험방을 종료하시겠습니까? 접속한 모든 학생의 접속이 끊어지고 홈 화면으로 이동합니다.")) {
                playTone("fail");
                onCloseRoom();
              }
            }}
            className="flex items-center gap-1.5 bg-red-500 hover:bg-red-650 text-white font-display font-black text-xs py-2 px-4 rounded-xl transition-all shadow-sm cursor-pointer"
            id="teacher_close_room_btn"
          >
            <LogOut size={14} />
            <span>종료하기</span>
          </button>

          <button
            onClick={() => { playTone("click"); onExit(); }}
            className="flex items-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 hover:text-zinc-950 font-display font-black text-xs py-2 px-4 rounded-xl transition-all border border-zinc-300 shadow-sm cursor-pointer"
          >
            <LogOut size={14} />
            <span>나가기</span>
          </button>
        </div>
      </div>

      {/* DASHBOARD STATS ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6" id="teacher_dash_info_bento">
        
        {/* ROOM CODE DISPLAY (PROJECTION CRITICAL) */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm text-center flex flex-col justify-between" id="room_code_proj_box">
          <div>
            <span className="text-xs text-zinc-400 font-display font-bold tracking-widest uppercase block mb-1">
              학생 접속 참가 안내 코드
            </span>
            <p className="text-xs text-zinc-500 word-break:keep-all; mb-4">
              학생들이 대기실에 입장할 수 있도록 아래 6자리 접속 코드를 안내해 주세요!
            </p>
          </div>

          <div 
            onClick={handleCopyCode}
            className="bg-zinc-50 py-5 px-4 rounded-2xl border-2 border-dashed border-zinc-350 hover:border-zinc-950 cursor-pointer transition-all active:scale-98 group relative overflow-hidden"
            title="접속코드 복사하기"
          >
            <div className="text-3xl sm:text-4xl md:text-5xl font-display font-black text-zinc-950 tracking-widest block font-mono break-all max-w-full">
              {roomCode}
            </div>
            <div className="mt-2 text-[10px] text-zinc-500 flex items-center justify-center gap-1 font-bold">
              {copied ? (
                <>
                  <Check size={12} className="text-emerald-600" />
                  <span className="text-emerald-600 font-bold">복사되었습니다!</span>
                </>
              ) : (
                <>
                  <Clipboard size={12} />
                  <span>누르면 코드가 복사됩니다</span>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 text-xs text-zinc-500 flex flex-col gap-1 items-center min-w-0 w-full">
            <span className="text-zinc-400">접속 링크</span>
            <span className="font-mono bg-zinc-100 px-2 py-1 rounded-md text-zinc-850 text-[11px] break-all border border-zinc-200 w-full max-w-full select-all overflow-hidden text-center">
              {window.location.origin}
            </span>
          </div>
        </div>

        {/* CONNECTION ROSTER COUNTS */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex flex-col justify-between" id="students_connection_gauge_box">
          <div>
            <span className="text-xs text-zinc-400 font-display font-bold tracking-widest uppercase block mb-1">
              탐험 대기실 현황
            </span>
            <p className="text-xs text-zinc-500 word-break:keep-all; mb-5">
              현재 교실 관제방에 진입한 대원 접속 현황 데이터입니다.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pb-2">
            <div className="bg-zinc-50 p-4 rounded-2xl border border-zinc-200 text-center">
              <span className="text-[10px] text-zinc-400 uppercase font-bold block">실시간 온라인</span>
              <span className="text-3xl font-display font-black text-emerald-650 block mt-1">
                {onlineCount} <span className="text-xs text-zinc-500 font-sans font-medium">명</span>
              </span>
            </div>
            <div className="bg-zinc-50 p-4 rounded-2xl border border-zinc-200 text-center">
              <span className="text-[10px] text-zinc-400 uppercase font-bold block">총 누적 대원</span>
              <span className="text-3xl font-display font-black text-zinc-900 block mt-1">
                {totalCount} <span className="text-xs text-zinc-500 font-sans font-medium">명</span>
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-zinc-500 text-xs font-bold">클래스 활동 모니터링 활성화 중</span>
          </div>
        </div>

        {/* CENTRAL TRIGGER ACTIONS */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex flex-col justify-between" id="class_control_trigger_box">
          <div>
            <span className="text-xs text-zinc-400 font-display font-bold tracking-widest uppercase block mb-1">
              탐험 탐사 통제실
            </span>
            <p className="text-xs text-zinc-500 word-break:keep-all; mb-5">
              대기실의 모든 학생을 실시간 플레이로 보내거나, 전체 대원 기록을 초기화할 수 있습니다.
            </p>
          </div>

          {status === "WAITING" ? (
            <button
              onClick={() => { playTone("complete"); onStartGame(); }}
              disabled={totalCount === 0}
              className="w-full bg-zinc-950 disabled:bg-zinc-100 disabled:opacity-40 disabled:text-zinc-400 hover:bg-zinc-800 text-white font-display font-black text-sm py-4 px-6 rounded-2xl shadow-sm transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              id="dashboard_master_play_btn"
            >
              <Play size={20} className="fill-current" />
              <span>🚀 탐험 시작하기</span>
            </button>
          ) : (
            <div className="bg-zinc-50 px-4 py-3 rounded-2xl border border-emerald-500/20 flex items-center justify-center gap-2 mb-2 pointer-events-none">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs text-slate-800 font-bold">학생들 모두가 탐험 레이싱 진행 중입니다</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 mt-2 w-full">
            <button
              onClick={() => { 
                if (window.confirm("정말로 모든 대원의 퍼즐 점수와 레벨 진척도를 포맷하고 초기화하시겠습니까?")) {
                  playTone("complete");
                  onResetGame();
                }
              }}
              className="w-full bg-red-100/50 hover:bg-red-100 text-red-600 font-display font-bold text-xs py-2.5 px-4 rounded-xl border border-red-200 transition-all active:scale-95 flex items-center justify-center gap-2"
              id="dashboard_master_reset_btn"
            >
              <RotateCcw size={14} />
              <span>전체 게임 리셋</span>
            </button>
          </div>
        </div>

        {/* GEMINI API CONFIGURATION */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex flex-col justify-between" id="gemini_api_config_box">
          <div>
            <span className="text-xs text-zinc-400 font-display font-bold tracking-widest uppercase block mb-1">
              Gemini AI 설정 (선택)
            </span>
            <p className="text-xs text-zinc-500 word-break:keep-all; mb-4">
              학생들의 AI 힌트 기능을 위해 개별 Gemini API Key를 사용합니다. 비워둘 경우 서버 기본 키가 적용됩니다.
            </p>
          </div>

          <div className="space-y-3">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              className="w-full bg-zinc-50 border-2 border-zinc-200 focus:border-zinc-950 rounded-xl py-2 px-3 text-xs text-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-mono"
              placeholder="AI Studio API 키 입력"
            />
            <button
              onClick={handleSaveApiKey}
              className="w-full bg-zinc-950 hover:bg-zinc-800 text-white font-display font-black text-xs py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {keySaved ? (
                <>
                  <Check size={14} className="text-emerald-400" />
                  <span>적용 완료!</span>
                </>
              ) : (
                <span>🔑 API 키 적용</span>
              )}
            </button>
          </div>
        </div>

      </div>

      {/* DETAILED STUDENT ROSTER */}
      <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm flex-1 flex flex-col" id="teacher_tracking_roster_board">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-200 mb-6 flex-wrap gap-4">
          <div className="flex items-center gap-2 pointer-events-none">
            <Users size={18} className="text-zinc-900" />
            <h3 className="font-display font-black text-sm text-zinc-900 tracking-wide uppercase">
              실시간 대원 플레이어 추적 리스트
            </h3>
          </div>
          
          <div className="text-xs text-zinc-500 font-bold" id="sorting_indicator">
            (정렬 기준: 실시간 개인 스코어링 총합 높은 순)
          </div>
        </div>

        {/* IF EMPTY */}
        {rankedStudents.length === 0 ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-3 text-zinc-400" id="empty_roster_fallback">
            <div className="w-16 h-16 bg-zinc-50 rounded-2xl flex items-center justify-center border border-zinc-200">
              <Users size={32} className="text-zinc-400" />
            </div>
            <div>
              <p className="font-bold text-sm text-zinc-700">입장한 학생 대원이 한 명도 없습니다.</p>
              <p className="text-xs text-zinc-450 whitespace-pre-line mt-1">
                상단의 6자리 접속코드 혹은 코드를 전달하여 학생 참여를 기다려주세요!
              </p>
            </div>
          </div>
        ) : (
          /* MONITORING LIST */
          <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2" id="teacher_students_monitoring_scroller">
            {rankedStudents.map((student, idx) => {
              const currentPercent = Math.round((student.solvedCount / 25) * 100);
              
              return (
                <div 
                  key={student.nickname}
                  className={`p-4 md:p-5 rounded-2xl border transition-all flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 ${
                    student.isOnline 
                      ? 'bg-zinc-50/50 border-zinc-200 hover:border-zinc-400' 
                      : 'bg-zinc-100/50 border-dashed border-zinc-200 opacity-60'
                  }`}
                >
                  {/* Left elements: Badge & Nickname */}
                  <div className="flex items-center gap-4.5 min-w-[200px]">
                    <div className="relative">
                      <div className="w-12 h-12 bg-white text-zinc-900 border-2 border-zinc-950 rounded-2xl flex items-center justify-center font-display font-black text-lg shadow-sm">
                        {idx + 1}
                      </div>
                      <div className="absolute -bottom-1 -right-1">
                        {student.isOnline ? (
                          <div className="w-4 h-4 bg-emerald-500 rounded-full border-2 border-white flex items-center justify-center" title="온라인">
                            <Wifi size={8} className="text-white" />
                          </div>
                        ) : (
                          <div className="w-4 h-4 bg-zinc-500 rounded-full border-2 border-white flex items-center justify-center" title="오프라인">
                            <WifiOff size={8} className="text-white" />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col">
                      <span className="text-base font-black text-zinc-900 font-display">
                        {student.nickname}
                      </span>
                      <span className="text-xs text-zinc-400 font-mono">
                        최종 패킷 응답 완료 
                      </span>
                    </div>
                  </div>

                  {/* Mid elements: Progression level details */}
                  <div className="flex-1 flex flex-col justify-center max-w-md">
                    <div className="flex items-center justify-between text-xs text-zinc-700 mb-1.5 font-mono">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Layers size={13} className="text-zinc-900" />
                        <span>Level {student.level} - Stage {((student.solvedCount) % 5) + 1}/5</span>
                      </div>
                      <div className="font-bold text-zinc-800">
                        {student.solvedCount} / 25 완전 격파 ({currentPercent}%)
                      </div>
                    </div>

                    {/* Roster Progress meter bar */}
                    <div className="w-full h-2.5 bg-zinc-200 rounded-full overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-300 rounded-full ${
                          student.isOnline 
                            ? "bg-zinc-950" 
                            : "bg-zinc-400"
                        }`}
                        style={{ width: `${currentPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Right elements: Live Scoreboard */}
                  <div className="flex items-center justify-between md:justify-end gap-6 md:min-w-[150px] border-t md:border-t-0 border-zinc-200 pt-3 md:pt-0">
                    <div className="text-left md:text-right">
                      <span className="text-[10px] text-zinc-400 block font-bold font-display">총 획득 스코어</span>
                      <span className="text-2xl font-display font-black text-zinc-950 tracking-tight">
                        {student.score.toLocaleString()} <span className="text-xs text-zinc-500 font-sans font-semibold">점</span>
                      </span>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
