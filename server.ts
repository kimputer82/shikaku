/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import http from "http";
import { Server } from "socket.io";
import { RoomState, StudentProgress } from "./src/types";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  // Real-time state store (in-memory)
  const rooms: { [roomCode: string]: RoomState } = {};

  // Teacher API keys cached per room (server-side only, not broadcast to room)
  const roomApiKeys: { [roomCode: string]: string } = {};

  // Simple state lookup helpers
  const socketToUser: { [socketId: string]: { roomCode: string; nickname: string; role: 'student' | 'teacher' } } = {};

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Verify code/lobby existence
  app.get("/api/room/:roomCode", (req, res) => {
    const { roomCode } = req.params;
    const room = rooms[roomCode];
    if (!room) {
      return res.status(404).json({ error: "방을 찾을 수 없습니다." });
    }
    res.json(room);
  });

  // Socket.io Handlers
  io.on("connection", (socket) => {
    // Join room event
    socket.on("join-room", ({ roomCode, nickname, role }: { roomCode: string; nickname: string; role: 'student' | 'teacher' }) => {
      socket.join(`room:${roomCode}`);
      socketToUser[socket.id] = { roomCode, nickname, role };

      if (!rooms[roomCode]) {
        rooms[roomCode] = {
          roomCode,
          status: 'WAITING',
          students: {}
        };
      }

      const room = rooms[roomCode];

      if (role === 'student' && nickname) {
        // If student exists but went offline, reclaim or update
        if (room.students[nickname]) {
          room.students[nickname].isOnline = true;
          room.students[nickname].socketId = socket.id;
        } else {
          room.students[nickname] = {
            nickname,
            roomCode,
            level: 1,
            stage: 1,
            score: 0,
            solvedCount: 0,
            isOnline: true,
            socketId: socket.id
          };
        }
      }

      // Broadcast updated room state to all in the room
      io.to(`room:${roomCode}`).emit("room-state", room);
    });

    // Student progress updates
    socket.on("update-progress", ({ roomCode, nickname, level, stage, score, solvedCount }: {
      roomCode: string;
      nickname: string;
      level: number;
      stage: number;
      score: number;
      solvedCount: number;
    }) => {
      const room = rooms[roomCode];
      if (room) {
        if (!room.students[nickname]) {
          room.students[nickname] = {
            nickname,
            roomCode,
            level,
            stage,
            score,
            solvedCount,
            isOnline: true,
            socketId: socket.id
          };
        } else {
          room.students[nickname].level = level;
          room.students[nickname].stage = stage;
          room.students[nickname].score = score;
          room.students[nickname].solvedCount = solvedCount;
          room.students[nickname].isOnline = true;
          room.students[nickname].socketId = socket.id;
        }

        io.to(`room:${roomCode}`).emit("room-state", room);
      }
    });

    // Teacher triggers game start
    socket.on("start-game", ({ roomCode }: { roomCode: string }) => {
      const room = rooms[roomCode];
      if (room) {
        room.status = 'PLAYING';
        io.to(`room:${roomCode}`).emit("room-state", room);
        io.to(`room:${roomCode}`).emit("game-started", { roomCode });
      }
    });

    // Teacher resets game
    socket.on("reset-game", ({ roomCode }: { roomCode: string }) => {
      const room = rooms[roomCode];
      if (room) {
        room.status = 'WAITING';
        // Reset all students' stats
        for (const nick in room.students) {
          room.students[nick].level = 1;
          room.students[nick].stage = 1;
          room.students[nick].score = 0;
          room.students[nick].solvedCount = 0;
        }
        io.to(`room:${roomCode}`).emit("room-state", room);
        io.to(`room:${roomCode}`).emit("game-reset", { roomCode });
      }
    });

    // Teacher closes the room, booting all students
    socket.on("close-room", ({ roomCode }: { roomCode: string }) => {
      const room = rooms[roomCode];
      if (room) {
        io.to(`room:${roomCode}`).emit("room-destroyed");
        delete rooms[roomCode];
        delete roomApiKeys[roomCode];
      }
    });

    // Teacher updates the Gemini API Key
    socket.on("set-api-key", ({ roomCode, apiKey }: { roomCode: string; apiKey: string }) => {
      const userInfo = socketToUser[socket.id];
      if (userInfo && userInfo.role === 'teacher') {
        roomApiKeys[roomCode] = apiKey;
        socket.emit("set-api-key-success");
      }
    });

    // Student requests AI hint
    socket.on("request-ai-hint", async ({ roomCode, levelIdx, stageIdx, fixedRectangles, map, gridSize }) => {
      const key = roomApiKeys[roomCode] || process.env.GEMINI_API_KEY;
      if (!key) {
        socket.emit("ai-hint-response", { error: "API 키가 설정되어 있지 않습니다. 선생님께 문의하거나 서버 환경 변수를 설정해 주세요." });
        return;
      }

      try {
        const ai = new GoogleGenAI({ apiKey: key });
        const promptText = `
너는 네모네모 시카쿠 퍼즐 게임의 훌륭한 도우미 AI 교사야.
학생이 퍼즐을 해결하는 데 도움이 되는 힌트나 논리적인 다음 단계 1가지를 친절하고 명확하게 한국어로 제시해줘.

[시카쿠 퍼즐 규칙]
1. 격자 전체를 겹치지 않게 사각형들로 나누어야 합니다.
2. 각 사각형 안에는 반드시 숫자가 딱 하나만 포함되어야 합니다.
3. 그 사각형의 칸 수(넓이)는 사각형 안의 숫자와 일치해야 합니다.

[현재 퍼즐 정보]
- 격자 크기: \${gridSize}x\${gridSize}
- 숫자 배치 (0은 빈칸, 행렬 형식):
\${JSON.stringify(map)}
- 학생이 이미 그린 사각형들 (r1:시작행, c1:시작열, r2:끝행, c2:끝열, num:포함된숫자):
\${JSON.stringify(fixedRectangles)}

[답변 조건]
1. 구구절절 전체 풀이를 다 알려주지 말고, 학생이 다음에 시도해볼 수 있는 '특정 숫자'나 '특정 위치'에 대한 결정적 힌트 1가지를 제안해줘. (예: "우측 상단의 6은 가로 3칸, 세로 2칸 또는 가로 2칸, 세로 3칸이어야 하는데, 현재 그려진 사각형 때문에 ~ 모양으로만 그려질 수 있습니다.")
2. 마크다운 형식으로 가독성 좋고 친근하며 부드러운 교사 말투로 작성해줘.
3. 아주 간결하게(3~4문장 내외) 핵심만 설명해줘.
`;

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: promptText,
        });

        socket.emit("ai-hint-response", { text: response.text });
      } catch (error: any) {
        console.error("Gemini AI Hint generation error:", error);
        socket.emit("ai-hint-response", { error: "AI 힌트를 생성하는 데 실패했습니다: " + (error.message || error) });
      }
    });

    // Disconnect handling
    socket.on("disconnect", () => {
      const userInfo = socketToUser[socket.id];
      if (userInfo) {
        const { roomCode, nickname, role } = userInfo;
        const room = rooms[roomCode];
        if (room) {
          if (role === 'student' && room.students[nickname]) {
            room.students[nickname].isOnline = false;
          }
          // Notify remaining users
          io.to(`room:${roomCode}`).emit("room-state", room);
        }
        delete socketToUser[socket.id];
      }
    });
  });

  // Vite Integration
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT} in ${process.env.NODE_ENV || "development"} mode`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
