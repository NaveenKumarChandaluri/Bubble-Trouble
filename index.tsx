import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Play, RotateCcw, Trophy, Heart, Shield, Skull } from "lucide-react";

// --- Game Constants ---
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const PLAYER_WIDTH = 40;
const PLAYER_HEIGHT = 40;
const PLAYER_SPEED = 6;
const HARPOON_SPEED = 16;
const GRAVITY = 0.22;

// Bubble configurations: r=radius, bounce=velocity Y on bounce
const BUBBLE_CONFIG = {
  3: { r: 45, bounce: -10, color: "#ef4444", points: 10, split: 2 }, // Red -> splits to Green
  2: { r: 30, bounce: -9, color: "#22c55e", points: 20, split: 1 },  // Green -> splits to Blue
  1: { r: 18, bounce: -8, color: "#3b82f6", points: 50, split: 0 },  // Blue -> splits to Yellow
  0: { r: 10, bounce: -7, color: "#facc15", points: 100, split: -1 }, // Yellow -> pops
};

type GameStatus = "MENU" | "PLAYING" | "GAME_OVER" | "VICTORY";

interface Entity {
  x: number;
  y: number;
}

interface Bubble extends Entity {
  id: number;
  level: number;
  vx: number;
  vy: number;
}

interface Harpoon extends Entity {
  height: number;
  active: boolean;
}

const App = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // React State for UI Overlays (Scoreboard, Menus)
  const [uiState, setUiState] = useState({
    score: 0,
    lives: 3,
    level: 1,
    status: "MENU" as GameStatus
  });

  // Mutable Game State (Source of Truth for Game Loop)
  const game = useRef({
    score: 0,
    lives: 3,
    level: 1,
    status: "MENU" as GameStatus,
    player: { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT - PLAYER_HEIGHT },
    harpoons: [] as Harpoon[],
    bubbles: [] as Bubble[],
    keys: { left: false, right: false, shoot: false, shootReleased: true },
    isInvulnerable: false,
    invulnerableTimer: 0,
    frameCount: 0,
    bubbleIdCounter: 0
  });

  const loopRef = useRef<number>(0);

  // --- Core Game Logic ---

  const spawnBubble = (x: number, y: number, level: number, vx: number, vy: number = 0) => {
    game.current.bubbles.push({
      x, y, level, vx, vy,
      id: game.current.bubbleIdCounter++
    });
  };

  const loadLevel = (lvl: number) => {
    const g = game.current;
    g.harpoons = [];
    g.player.x = CANVAS_WIDTH / 2 - PLAYER_WIDTH / 2;
    g.bubbles = [];
    g.isInvulnerable = true;
    g.invulnerableTimer = 60; // 1 second safety at start

    if (lvl === 1) {
      spawnBubble(200, 200, 2, 2);
    } else if (lvl === 2) {
      spawnBubble(100, 200, 3, 2);
    } else if (lvl === 3) {
      spawnBubble(100, 200, 2, 2);
      spawnBubble(700, 200, 2, -2);
    } else if (lvl === 4) {
      spawnBubble(400, 100, 3, 3);
      spawnBubble(400, 100, 3, -3);
    } else {
      // Random generation for higher levels
      const count = Math.min(lvl, 5);
      for (let i = 0; i < count; i++) {
        const size = Math.random() > 0.6 ? 3 : 2;
        const dir = Math.random() > 0.5 ? 2 : -2;
        spawnBubble(100 + Math.random() * 600, 100 + Math.random() * 100, size, dir);
      }
    }
  };

  const update = () => {
    const g = game.current;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || g.status !== "PLAYING") return;

    g.frameCount++;

    // --- 1. Physics ---

    // Player Movement
    if (g.keys.left) g.player.x -= PLAYER_SPEED;
    if (g.keys.right) g.player.x += PLAYER_SPEED;
    g.player.x = Math.max(0, Math.min(CANVAS_WIDTH - PLAYER_WIDTH, g.player.x));

    // Shooting
    if (g.keys.shoot && g.keys.shootReleased && g.harpoons.length === 0) {
      g.harpoons.push({
        x: g.player.x + PLAYER_WIDTH / 2,
        y: CANVAS_HEIGHT,
        height: 0,
        active: true
      });
      g.keys.shootReleased = false;
    }

    // Harpoon Physics
    for (let i = g.harpoons.length - 1; i >= 0; i--) {
      const h = g.harpoons[i];
      h.y -= HARPOON_SPEED;
      h.height += HARPOON_SPEED;
      if (h.y <= 0) g.harpoons.splice(i, 1);
    }

    // Bubble Physics
    for (const b of g.bubbles) {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += GRAVITY;

      const r = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG].r;

      // Walls
      if (b.x - r < 0) {
        b.x = r;
        b.vx = Math.abs(b.vx);
      } else if (b.x + r > CANVAS_WIDTH) {
        b.x = CANVAS_WIDTH - r;
        b.vx = -Math.abs(b.vx);
      }

      // Floor
      if (b.y + r > CANVAS_HEIGHT) {
        b.y = CANVAS_HEIGHT - r;
        const bounce = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG].bounce;
        b.vy = bounce; 
      }
    }

    // --- 2. Collisions ---
    
    // Harpoon vs Bubble
    let hitOccurred = false;
    // Iterate backwards to allow removal
    for (let hIdx = g.harpoons.length - 1; hIdx >= 0; hIdx--) {
      const h = g.harpoons[hIdx];
      let bubbleHitIndex = -1;

      for (let bIdx = 0; bIdx < g.bubbles.length; bIdx++) {
        const b = g.bubbles[bIdx];
        const r = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG].r;

        // Check intersection with harpoon line
        if (Math.abs(b.x - h.x) < r) {
          // Check if y intersects
          if (b.y + r > h.y) {
            bubbleHitIndex = bIdx;
            break; 
          }
        }
      }

      if (bubbleHitIndex !== -1) {
        const b = g.bubbles[bubbleHitIndex];
        const config = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG];
        
        // Remove Bubble & Harpoon
        g.bubbles.splice(bubbleHitIndex, 1);
        g.harpoons.splice(hIdx, 1);
        
        // Update Stats
        g.score += config.points;
        hitOccurred = true;

        // Split Logic
        if (config.split >= 0) {
          // Push bubbles up a bit so they don't get stuck in floor
          spawnBubble(b.x, b.y - 10, config.split, -2, -5);
          spawnBubble(b.x, b.y - 10, config.split, 2, -5);
        }
      }
    }

    // Player vs Bubble
    if (!g.isInvulnerable) {
      for (const b of g.bubbles) {
        const r = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG].r;
        
        // More forgiving hitbox for player
        const hitBoxPadding = 5;
        const closestX = Math.max(g.player.x + hitBoxPadding, Math.min(b.x, g.player.x + PLAYER_WIDTH - hitBoxPadding));
        const closestY = Math.max(g.player.y + hitBoxPadding, Math.min(b.y, g.player.y + PLAYER_HEIGHT));
        
        const dx = b.x - closestX;
        const dy = b.y - closestY;
        
        if ((dx * dx + dy * dy) < (r * r)) {
          // Hit!
          handlePlayerHit();
          break;
        }
      }
    } else {
      g.invulnerableTimer--;
      if (g.invulnerableTimer <= 0) g.isInvulnerable = false;
    }

    // Check Win
    if (g.bubbles.length === 0 && g.status === "PLAYING") {
      g.status = "VICTORY";
      syncUi(); // Final sync
    }

    if (hitOccurred) syncUi();

    // --- 3. Render ---
    draw(ctx);

    loopRef.current = requestAnimationFrame(update);
  };

  const handlePlayerHit = () => {
    const g = game.current;
    if (g.lives > 1) {
      g.lives--;
      g.isInvulnerable = true;
      g.invulnerableTimer = 180; // 3 seconds invulnerability
      g.player.x = CANVAS_WIDTH / 2 - PLAYER_WIDTH / 2;
      g.harpoons = []; // clear harpoons
      syncUi();
    } else {
      g.lives = 0;
      g.status = "GAME_OVER";
      syncUi();
    }
  };

  const draw = (ctx: CanvasRenderingContext2D) => {
    const g = game.current;

    // Background Clear
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Retro Grid
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for(let i = 0; i <= CANVAS_WIDTH; i += 40) { ctx.moveTo(i, 0); ctx.lineTo(i, CANVAS_HEIGHT); }
    for(let i = 0; i <= CANVAS_HEIGHT; i += 40) { ctx.moveTo(0, i); ctx.lineTo(CANVAS_WIDTH, i); }
    ctx.stroke();

    // Floor
    ctx.fillStyle = "#374151";
    ctx.fillRect(0, CANVAS_HEIGHT - 5, CANVAS_WIDTH, 5);

    // Harpoons
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const h of g.harpoons) {
      ctx.beginPath();
      // Draw wavy line
      ctx.moveTo(h.x, CANVAS_HEIGHT);
      const waveFreq = 0.15;
      const waveAmp = 3;
      for(let y = CANVAS_HEIGHT; y > h.y; y-=5) {
          const xOffset = Math.sin(y * waveFreq + g.frameCount * 0.8) * waveAmp;
          ctx.lineTo(h.x + xOffset, y);
      }
      ctx.stroke();
      
      // Harpoon Tip
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(h.x - 5, h.y + 10);
      ctx.lineTo(h.x, h.y);
      ctx.lineTo(h.x + 5, h.y + 10);
      ctx.fill();
    }

    // Bubbles
    for (const b of g.bubbles) {
      const config = BUBBLE_CONFIG[b.level as keyof typeof BUBBLE_CONFIG];
      const r = config.r;

      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fillStyle = config.color;
      ctx.shadowColor = config.color;
      ctx.shadowBlur = 15;
      ctx.fill();
      ctx.shadowBlur = 0; // reset

      // Shine reflection
      ctx.beginPath();
      ctx.ellipse(b.x - r * 0.3, b.y - r * 0.3, r * 0.2, r * 0.1, Math.PI / 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fill();

      // Border
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Player
    if (!g.isInvulnerable || Math.floor(g.frameCount / 4) % 2 === 0) {
      const px = g.player.x;
      const py = g.player.y;
      
      // Body
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(px, py + 10, PLAYER_WIDTH, PLAYER_HEIGHT - 10);
      
      // Helmet
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.arc(px + PLAYER_WIDTH/2, py + 10, 15, 0, Math.PI, true);
      ctx.fill();

      // Visor
      ctx.fillStyle = "#111827";
      ctx.fillRect(px + 8, py + 6, 24, 6);
      
      // Visor Glint
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(px + 10, py + 7, 4, 2);

      // Gun
      ctx.fillStyle = "#9ca3af";
      ctx.fillRect(px + PLAYER_WIDTH/2 - 2, py - 6, 4, 16);
    }
  };

  const syncUi = () => {
    setUiState({
      score: game.current.score,
      lives: game.current.lives,
      level: game.current.level,
      status: game.current.status
    });
  };

  // --- Input & Loop Management ---

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const k = game.current.keys;
      if (e.code === "ArrowLeft") k.left = true;
      if (e.code === "ArrowRight") k.right = true;
      if (e.code === "Space") k.shoot = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = game.current.keys;
      if (e.code === "ArrowLeft") k.left = false;
      if (e.code === "ArrowRight") k.right = false;
      if (e.code === "Space") {
        k.shoot = false;
        k.shootReleased = true;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      cancelAnimationFrame(loopRef.current);
    };
  }, []);

  // Trigger loop when status changes to PLAYING
  useEffect(() => {
    if (uiState.status === "PLAYING") {
      loopRef.current = requestAnimationFrame(update);
    }
    return () => cancelAnimationFrame(loopRef.current);
  }, [uiState.status]);

  // --- Game Control Functions ---

  const startGame = () => {
    const g = game.current;
    g.score = 0;
    g.lives = 3;
    g.level = 1;
    g.status = "PLAYING";
    loadLevel(1);
    syncUi();
  };

  const nextLevel = () => {
    const g = game.current;
    g.level++;
    g.status = "PLAYING";
    loadLevel(g.level);
    syncUi();
  };

  const restartGame = () => {
      startGame();
  };

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-4 font-sans select-none">
      
      {/* Header */}
      <div className="w-[800px] flex justify-between items-end mb-4 text-white">
        <div>
            <h1 className="text-4xl font-black italic tracking-tighter bg-gradient-to-r from-red-500 via-yellow-500 to-blue-500 bg-clip-text text-transparent filter drop-shadow-lg">
                BUBBLE TROUBLE
            </h1>
        </div>
        <div className="flex items-center gap-8 bg-gray-900 px-6 py-3 rounded-xl border border-gray-800 shadow-xl">
            <div className="flex flex-col items-end">
                <span className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Score</span>
                <span className="text-2xl font-mono text-yellow-400 leading-none">{uiState.score.toString().padStart(6, '0')}</span>
            </div>
            <div className="flex flex-col items-end">
                <span className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Level</span>
                <span className="text-2xl font-mono text-blue-400 leading-none">{uiState.level}</span>
            </div>
             <div className="flex flex-col items-end">
                <span className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Lives</span>
                <div className="flex gap-1 mt-1">
                    {[...Array(3)].map((_, i) => (
                        <Heart 
                            key={i} 
                            className={`w-5 h-5 ${i < uiState.lives ? "text-red-500 fill-red-500" : "text-gray-800"}`} 
                        />
                    ))}
                </div>
            </div>
        </div>
      </div>

      {/* Game Container */}
      <div className="relative group shadow-2xl shadow-blue-900/20 rounded-xl overflow-hidden border-4 border-gray-800 bg-black">
        <canvas 
            ref={canvasRef} 
            width={CANVAS_WIDTH} 
            height={CANVAS_HEIGHT}
            className="block cursor-none" 
        />
        
        {/* Retro CRT Overlays */}
        <div className="absolute inset-0 pointer-events-none bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-[0.03] mix-blend-overlay"></div>
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-white/5 to-black/40"></div>
        <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_100px_rgba(0,0,0,0.9)]"></div>

        {/* Menu Overlay */}
        {uiState.status === "MENU" && (
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center text-center">
                <div className="animate-bounce mb-8 relative">
                   <div className="absolute inset-0 bg-red-500 blur-2xl opacity-20 rounded-full"></div>
                   <div className="w-24 h-24 rounded-full bg-gradient-to-br from-red-400 to-red-600 shadow-inner flex items-center justify-center border-4 border-red-300">
                        <div className="w-8 h-8 bg-white/30 rounded-full absolute top-4 left-4"></div>
                   </div>
                </div>
                <h2 className="text-5xl font-black text-white mb-2 tracking-tighter">BUBBLE TROUBLE</h2>
                <p className="text-gray-400 mb-8 max-w-md font-medium">Arrow Keys to Move • Space to Shoot</p>
                <button 
                    onClick={startGame}
                    className="flex items-center gap-3 px-10 py-4 bg-gradient-to-r from-yellow-400 to-yellow-500 hover:from-yellow-300 hover:to-yellow-400 text-black font-black rounded-full transition-all transform hover:scale-110 hover:rotate-1 shadow-[0_0_30px_rgba(234,179,8,0.4)]"
                >
                    <Play size={24} fill="black" /> PLAY NOW
                </button>
            </div>
        )}

        {/* Game Over Overlay */}
        {uiState.status === "GAME_OVER" && (
            <div className="absolute inset-0 bg-red-950/90 backdrop-blur-md flex flex-col items-center justify-center text-center z-20">
                <Skull size={80} className="text-red-500 mb-4 animate-pulse" />
                <h2 className="text-7xl font-black text-white mb-2 tracking-tighter drop-shadow-[0_5px_5px_rgba(0,0,0,0.5)]">GAME OVER</h2>
                <div className="bg-black/40 px-8 py-4 rounded-xl mb-8 border border-white/10">
                     <p className="text-gray-400 text-sm uppercase tracking-widest mb-1">Final Score</p>
                     <p className="text-4xl font-mono text-white">{uiState.score}</p>
                </div>
                <button 
                    onClick={restartGame}
                    className="flex items-center gap-2 px-8 py-4 bg-white hover:bg-gray-200 text-red-900 font-bold rounded-full transition-all transform hover:scale-105 shadow-xl"
                >
                    <RotateCcw size={24} /> TRY AGAIN
                </button>
            </div>
        )}

        {/* Victory Overlay */}
        {uiState.status === "VICTORY" && (
            <div className="absolute inset-0 bg-green-900/90 backdrop-blur-md flex flex-col items-center justify-center text-center z-20">
                <Trophy size={80} className="text-yellow-400 mb-6 drop-shadow-xl animate-bounce" />
                <h2 className="text-6xl font-black text-white mb-2 tracking-tighter">STAGE CLEARED!</h2>
                <p className="text-green-200 mb-8 text-lg">Get ready for the next challenge</p>
                <button 
                    onClick={nextLevel}
                    className="flex items-center gap-2 px-10 py-4 bg-green-500 hover:bg-green-400 text-white font-bold rounded-full transition-all transform hover:scale-105 shadow-[0_0_30px_rgba(34,197,94,0.4)]"
                >
                    <Play size={24} fill="white" /> NEXT LEVEL
                </button>
            </div>
        )}
      </div>

      <div className="mt-6 flex gap-8 text-gray-600 text-xs font-medium uppercase tracking-widest">
          <span className="flex items-center gap-2"><div className="w-4 h-4 rounded border border-gray-600 flex items-center justify-center">←</div> Move Left</span>
          <span className="flex items-center gap-2"><div className="w-4 h-4 rounded border border-gray-600 flex items-center justify-center">→</div> Move Right</span>
          <span className="flex items-center gap-2"><div className="w-12 h-4 rounded border border-gray-600 flex items-center justify-center">Space</div> Shoot</span>
      </div>
    </div>
  );
};

const root = createRoot(document.getElementById("root")!);
root.render(<App />);