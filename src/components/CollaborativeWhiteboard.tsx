import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Pencil, Eraser, Trash2, RotateCcw, Sparkles, ShieldAlert, Check, X } from 'lucide-react';
import { WhiteboardStroke, WhiteboardPoint } from '../types';
import { 
  subscribeToWhiteboardStrokes, 
  saveWhiteboardStroke, 
  deleteWhiteboardStroke, 
  clearWhiteboardStrokes,
  RoomAuthUser as User
} from '../lib/firebase';

interface CollaborativeWhiteboardProps {
  roomId: string;
  currentUser: User | null;
  isOwner?: boolean;
  isGuest?: boolean;
  onClose?: () => void;
}

const PRESET_COLORS = [
  '#f26419', // ROOM Brand Orange
  '#0070f3', // Electric Blue
  '#10b981', // Emerald Green
  '#ec4899', // Pink
  '#eab308', // Amber
  '#a855f7', // Purple
  '#ffffff', // Pure White
  '#94a3b8'  // Cool Slate
];

const STROKE_WIDTHS = [2, 4, 8, 16];

export const CollaborativeWhiteboard: React.FC<CollaborativeWhiteboardProps> = ({
  roomId,
  currentUser,
  isOwner = false,
  isGuest = false,
  onClose
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Drawing state
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [color, setColor] = useState<string>('#f26419');
  const [width, setWidth] = useState<number>(4);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [guestNotice, setGuestNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Real-time strokes from Firestore
  const [syncedStrokes, setSyncedStrokes] = useState<WhiteboardStroke[]>([]);
  // Optimistic strokes currently being drawn or pending save
  const optimisticStrokesRef = useRef<Map<string, WhiteboardStroke>>(new Map());

  // Current stroke pointer tracking
  const isDrawingRef = useRef<boolean>(false);
  const currentPointsRef = useRef<WhiteboardPoint[]>([]);
  const [isActivelyDrawing, setIsActivelyDrawing] = useState<boolean>(false);
  const [activeDrawers, setActiveDrawers] = useState<string[]>([]);

  // 1. Subscribe to Firestore whiteboard strokes
  useEffect(() => {
    if (!roomId) return;
    const unsubscribe = subscribeToWhiteboardStrokes(
      roomId,
      (strokes) => {
        setSyncedStrokes(strokes);
        // Clear optimistic strokes that are now confirmed in Firestore
        const syncedIds = new Set(strokes.map((s) => s.id));
        optimisticStrokesRef.current.forEach((_, id) => {
          if (syncedIds.has(id)) {
            optimisticStrokesRef.current.delete(id);
          }
        });
      },
      (err) => {
        console.warn('Whiteboard subscription error:', err);
        setErrorNotice('Unable to sync whiteboard data in real-time.');
      }
    );

    return () => {
      unsubscribe();
    };
  }, [roomId]);

  // Combine synced strokes and remaining local optimistic strokes
  const getAllStrokes = useCallback((): WhiteboardStroke[] => {
    const combinedMap = new Map<string, WhiteboardStroke>();
    syncedStrokes.forEach((stroke) => combinedMap.set(stroke.id, stroke));
    optimisticStrokesRef.current.forEach((stroke, id) => combinedMap.set(id, stroke));
    return Array.from(combinedMap.values()).sort((a, b) => a.createdAt - b.createdAt);
  }, [syncedStrokes]);

  // Render all strokes onto canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    // Adjust canvas resolution matching device pixel ratio
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const w = rect.width;
    const h = rect.height;

    // Draw grid background guide lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    const gridSize = 30;
    for (let x = 0; x < w; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Helper to draw a single stroke
    const drawStroke = (stroke: WhiteboardStroke) => {
      if (!stroke.points || stroke.points.length === 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = stroke.width;

      if (stroke.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = stroke.color;
      }

      const p0 = stroke.points[0];
      ctx.moveTo(p0.x * w, p0.y * h);

      if (stroke.points.length === 1) {
        ctx.arc(p0.x * w, p0.y * h, stroke.width / 2, 0, Math.PI * 2);
        ctx.fillStyle = stroke.color;
        ctx.fill();
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          const pt = stroke.points[i];
          ctx.lineTo(pt.x * w, pt.y * h);
        }
        ctx.stroke();
      }

      ctx.restore();
    };

    // Draw persisted & synced strokes
    const allStrokes = getAllStrokes();
    allStrokes.forEach(drawStroke);

    // Draw active in-progress local stroke
    if (isDrawingRef.current && currentPointsRef.current.length > 0 && tool === 'pen') {
      drawStroke({
        id: 'in_progress',
        userId: currentUser?.uid || '',
        displayName: currentUser?.displayName || 'You',
        color,
        width,
        tool: 'pen',
        points: currentPointsRef.current,
        createdAt: Date.now()
      });
    }

    ctx.restore();
  }, [getAllStrokes, color, width, tool, currentUser]);

  // Trigger re-render whenever strokes or canvas size changes
  useEffect(() => {
    renderCanvas();
  }, [renderCanvas, syncedStrokes]);

  // Handle ResizeObserver to maintain crisp render on screen resize
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      renderCanvas();
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [renderCanvas]);

  // Eraser collision detection helper
  const eraseStrokesAtPoint = (ex: number, ey: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const eraserRadiusNorm = Math.max(0.015, 12 / rect.width);

    const allStrokes = getAllStrokes();
    const strokesToDelete: string[] = [];

    allStrokes.forEach((stroke) => {
      // Permission check: stroke creator or room owner can delete
      const canDelete = isOwner || (currentUser && stroke.userId === currentUser.uid);
      if (!canDelete) return;

      const hit = stroke.points.some((pt) => {
        const dx = pt.x - ex;
        const dy = pt.y - ey;
        return Math.sqrt(dx * dx + dy * dy) <= eraserRadiusNorm;
      });

      if (hit) {
        strokesToDelete.push(stroke.id);
      }
    });

    if (strokesToDelete.length > 0) {
      strokesToDelete.forEach((id) => {
        // Optimistically remove
        setSyncedStrokes((prev) => prev.filter((s) => s.id !== id));
        optimisticStrokesRef.current.delete(id);
        deleteWhiteboardStroke(roomId, id).catch((err) => {
          console.warn('Error deleting stroke:', err);
        });
      });
      renderCanvas();
    }
  };

  // Pointer event handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isGuest || !currentUser) {
      setGuestNotice('Please sign in with an account to draw on the whiteboard.');
      setTimeout(() => setGuestNotice(null), 4000);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    isDrawingRef.current = true;
    setIsActivelyDrawing(true);
    currentPointsRef.current = [{ x, y }];

    if (tool === 'eraser') {
      eraseStrokesAtPoint(x, y);
    } else {
      renderCanvas();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    // Limit points per stroke to 1000 max to safeguard memory
    if (currentPointsRef.current.length < 1000) {
      currentPointsRef.current.push({ x, y });
    }

    if (tool === 'eraser') {
      eraseStrokesAtPoint(x, y);
    } else {
      renderCanvas();
    }
  };

  const handlePointerUpOrLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setIsActivelyDrawing(false);

    if (tool === 'pen' && currentPointsRef.current.length > 0 && currentUser) {
      const strokeId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11);
      const newStroke: WhiteboardStroke = {
        id: strokeId,
        userId: currentUser.uid,
        displayName: currentUser.displayName || 'Member',
        color,
        width,
        tool: 'pen',
        points: [...currentPointsRef.current],
        createdAt: Date.now()
      };

      // Optimistic local update
      optimisticStrokesRef.current.set(strokeId, newStroke);
      renderCanvas();

      // Persist ONE stroke document to Firestore on release
      saveWhiteboardStroke(roomId, newStroke).catch((err) => {
        console.error('Failed to save whiteboard stroke:', err);
        optimisticStrokesRef.current.delete(strokeId);
        setErrorNotice('Failed to persist stroke to Firestore.');
        renderCanvas();
      });
    }

    currentPointsRef.current = [];
  };

  // Collaborative Undo: Delete user's own last stroke
  const handleUndo = async () => {
    if (!currentUser) return;
    const allStrokes = getAllStrokes();
    const myStrokes = allStrokes.filter((s) => s.userId === currentUser.uid);
    if (myStrokes.length === 0) return;

    const strokeToUndo = myStrokes[myStrokes.length - 1];
    setSyncedStrokes((prev) => prev.filter((s) => s.id !== strokeToUndo.id));
    optimisticStrokesRef.current.delete(strokeToUndo.id);
    renderCanvas();

    try {
      await deleteWhiteboardStroke(roomId, strokeToUndo.id);
    } catch (err) {
      console.warn('Undo error:', err);
    }
  };

  // Collaborative Clear Board
  const handleConfirmClear = async () => {
    setShowClearConfirm(false);
    if (!currentUser) return;

    try {
      const res = await clearWhiteboardStrokes(roomId, currentUser.uid, isOwner);
      setSyncedStrokes([]);
      optimisticStrokesRef.current.clear();
      renderCanvas();
    } catch (err) {
      console.error('Error clearing whiteboard:', err);
      setErrorNotice('Unable to clear whiteboard strokes.');
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col bg-[#07080d] border border-[#1b1b1b] rounded-xl overflow-hidden shadow-2xl">
      {/* Header Toolbar */}
      <div className="bg-[#0c0d14] border-b border-[#1b1b1b] px-4 py-2.5 flex items-center justify-between flex-wrap gap-2 z-20">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono uppercase tracking-widest text-[#f26419] flex items-center gap-1.5 font-semibold">
            <Pencil className="w-3.5 h-3.5" />
            <span>Collaborative Whiteboard</span>
          </span>
          {syncedStrokes.length > 0 && (
            <span className="bg-[#1b1b1b] text-gray-400 text-[10px] font-mono px-2 py-0.5 rounded-full border border-white/5">
              {syncedStrokes.length} stroke{syncedStrokes.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {/* Toolbar Controls */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Tool selector */}
          <div className="flex bg-[#11131f] border border-[#1b1b1b] p-1 rounded-lg">
            <button
              onClick={() => setTool('pen')}
              className={`px-2.5 py-1 rounded-md text-xs font-mono flex items-center gap-1.5 transition-all ${
                tool === 'pen' ? 'bg-[#f26419] text-black font-semibold' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Draw</span>
            </button>
            <button
              onClick={() => setTool('eraser')}
              className={`px-2.5 py-1 rounded-md text-xs font-mono flex items-center gap-1.5 transition-all ${
                tool === 'eraser' ? 'bg-[#f26419] text-black font-semibold' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Erase</span>
            </button>
          </div>

          {/* Color Palette (Pen mode) */}
          {tool === 'pen' && (
            <div className="flex items-center gap-1.5 bg-[#11131f] border border-[#1b1b1b] p-1 rounded-lg">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-5 h-5 rounded-full border transition-transform ${
                    color === c ? 'ring-2 ring-white scale-110 border-transparent' : 'border-white/20 hover:scale-105'
                  }`}
                  title={c}
                />
              ))}
            </div>
          )}

          {/* Stroke Width Selector */}
          <div className="flex items-center gap-1.5 bg-[#11131f] border border-[#1b1b1b] px-2 py-1 rounded-lg">
            <span className="text-[10px] font-mono text-gray-400">Width:</span>
            {STROKE_WIDTHS.map((sw) => (
              <button
                key={sw}
                onClick={() => setWidth(sw)}
                className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono transition-all ${
                  width === sw ? 'bg-[#f26419] text-black font-bold' : 'text-gray-400 hover:text-white'
                }`}
              >
                {sw}
              </button>
            ))}
          </div>

          {/* Actions: Undo & Clear */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleUndo}
              disabled={!currentUser || syncedStrokes.filter((s) => s.userId === currentUser.uid).length === 0}
              className="px-2.5 py-1 bg-[#11131f] hover:bg-[#1b1b1b] disabled:opacity-40 disabled:hover:bg-[#11131f] border border-[#1b1b1b] text-xs text-gray-300 hover:text-white rounded-lg flex items-center gap-1 font-mono transition-all"
              title="Undo my last stroke"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>

            <button
              onClick={() => setShowClearConfirm(true)}
              className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/60 border border-red-500/30 text-xs text-red-300 hover:text-white rounded-lg flex items-center gap-1 font-mono transition-all"
              title="Clear board"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      </div>

      {/* Guest or Error Alert Banner */}
      {guestNotice && (
        <div className="bg-amber-950/90 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-200 flex items-center justify-between z-30">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>{guestNotice}</span>
          </div>
          <button onClick={() => setGuestNotice(null)} className="text-amber-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorNotice && (
        <div className="bg-red-950/90 border-b border-red-500/40 px-4 py-2 text-xs text-red-200 flex items-center justify-between z-30">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-400" />
            <span>{errorNotice}</span>
          </div>
          <button onClick={() => setErrorNotice(null)} className="text-red-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Canvas Area */}
      <div ref={containerRef} className="relative flex-grow w-full h-full bg-[#07080d] overflow-hidden select-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrLeave}
          onPointerLeave={handlePointerUpOrLeave}
          onPointerCancel={handlePointerUpOrLeave}
          className={`w-full h-full block ${tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'}`}
          style={{ touchAction: 'none' }}
        />

        {/* Transient Drawing Status Badge */}
        {isActivelyDrawing && (
          <div className="absolute bottom-3 left-3 bg-black/80 backdrop-blur-md border border-white/10 px-3 py-1 rounded-full text-[10px] font-mono text-[#f26419] flex items-center gap-1.5 shadow-lg pointer-events-none">
            <span className="w-2 h-2 rounded-full bg-[#f26419] animate-pulse" />
            <span>You are drawing...</span>
          </div>
        )}
      </div>

      {/* Confirmation Modal for Clear Board */}
      {showClearConfirm && (
        <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#0f111a] border border-[#262626] rounded-xl p-5 max-w-sm w-full space-y-4 shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-950/60 border border-red-500/30 flex items-center justify-center text-red-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">Clear Whiteboard?</h4>
                <p className="text-xs text-gray-400 mt-0.5">
                  {isOwner 
                    ? 'This will erase all strokes on the shared whiteboard for all participants.' 
                    : 'This will clear strokes created by you on the shared whiteboard.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-3 py-1.5 bg-[#1a1d2d] hover:bg-[#25283c] text-xs font-mono text-gray-300 rounded-lg transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmClear}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-xs font-mono text-white font-semibold rounded-lg shadow-lg transition-all"
              >
                Clear Board
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
