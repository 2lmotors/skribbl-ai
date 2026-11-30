import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  Bot,
  Sparkles,
  ArrowLeft,
  Settings,
  Clock,
  Trophy,
  Send,
} from 'lucide-react';
import Canvas from './Canvas.jsx';
import Toolbar from './Toolbar.jsx';
import { sound } from '../utils/sound.js';
import { socket } from '../utils/socket.js';
import { getWordForCategory } from '../utils/words.js';

function normalizeGuess(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function isGuessMatch(guess, secret) {
  const g = normalizeGuess(guess);
  const s = normalizeGuess(secret);
  if (!g || !s) return false;
  if (g === s || g === `${s}s` || `${g}s` === s) return true;
  if (s.length >= 4 && g.includes(s)) return true;
  return false;
}

export default function SoloAIMode({
  onBack,
  onOpenSettings,
  initialCategory = 'all',
  initialRounds = 3,
  initialDuration = 60,
  initialDifficulty = 'expert',
}) {
  const [category] = useState(initialCategory);
  const [totalRounds] = useState(initialRounds);
  const [roundDuration] = useState(initialDuration);
  const [difficulty, setDifficulty] = useState(initialDifficulty);

  // État du duel Solo (alternance : joueur dessine / IA dessine)
  const [currentRound, setCurrentRound] = useState(1);
  const [turnRole, setTurnRole] = useState('player_draw'); // 'player_draw' | 'ai_draw'
  const [totalScore, setTotalScore] = useState(0);
  const [roundScore, setRoundScore] = useState(0);
  const [currentWord, setCurrentWord] = useState('');
  const [timeLeft, setTimeLeft] = useState(initialDuration);
  const [isRoundActive, setIsRoundActive] = useState(true);
  const [isGameOver, setIsGameOver] = useState(false);
  const [wonRoundsCount, setWonRoundsCount] = useState(0);

  // Outils de dessin & synchronisation des tracés IA
  const [activeTool, setActiveTool] = useState('brush');
  const [activeColor, setActiveColor] = useState('#000000');
  const [brushSize, setBrushSize] = useState(8);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const [clearTrigger, setClearTrigger] = useState(0);
  const [externalDrawAction, setExternalDrawAction] = useState(null);

  // État de l'IA & devinette du joueur
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiGuesses, setAiGuesses] = useState([]);
  const [aiComment, setAiComment] = useState("Dessine ! J'observe en direct pour deviner...");
  const [hasWonCurrentRound, setHasWonCurrentRound] = useState(false);
  const [isPreparingAiDraw, setIsPreparingAiDraw] = useState(false);
  const [playerGuessText, setPlayerGuessText] = useState('');
  const [playerFeedback, setPlayerFeedback] = useState('');

  const autoAnalyzeTimerRef = useRef(null);
  const aiDrawTimersRef = useRef([]);
  const aiDetailStrokesRef = useRef([]);
  const detailTriggeredRef = useRef(false);
  const isAnalyzingRef = useRef(false);
  const hasWonRef = useRef(false);
  const currentWordRef = useRef('');
  const turnRoleRef = useRef('player_draw');

  isAnalyzingRef.current = isAnalyzing;
  hasWonRef.current = hasWonCurrentRound;
  currentWordRef.current = currentWord;
  turnRoleRef.current = turnRole;

  const clearAiDrawTimers = () => {
    aiDrawTimersRef.current.forEach((t) => clearTimeout(t));
    aiDrawTimersRef.current = [];
  };

  // Initialisation d'un tour (chaque manche = 1 tour Joueur + 1 tour IA)
  const startTurn = (roundNumber = 1, role = 'player_draw') => {
    clearAiDrawTimers();
    aiDetailStrokesRef.current = [];
    detailTriggeredRef.current = false;
    const nextWord = getWordForCategory(category);

    setTurnRole(role);
    setCurrentWord(nextWord);
    setCurrentRound(roundNumber);
    setTimeLeft(roundDuration);
    setHasWonCurrentRound(false);
    setIsRoundActive(true);
    setRoundScore(0);
    setAiGuesses([]);
    setPlayerGuessText('');
    setPlayerFeedback('');
    setClearTrigger((prev) => prev + 1);

    if (role === 'player_draw') {
      setIsPreparingAiDraw(false);
      setAiComment(`Manche ${roundNumber}/${totalRounds} — À toi de dessiner !`);
    } else {
      setIsPreparingAiDraw(true);
      setAiComment(`Manche ${roundNumber}/${totalRounds} — L'IA prépare son crayon...`);
      const apiKey = localStorage.getItem('GEMINI_API_KEY') || '';
      socket.emit('solo_ai_draw', { word: nextWord, apiKey, difficulty });
    }
  };

  const advanceNextStep = () => {
    if (turnRoleRef.current === 'player_draw') {
      startTurn(currentRound, 'ai_draw');
    } else if (currentRound < totalRounds) {
      startTurn(currentRound + 1, 'player_draw');
    } else {
      finishGame();
    }
  };

  useEffect(() => {
    startTurn(1, 'player_draw');
    return () => clearAiDrawTimers();
  }, [category, roundDuration]);

  // Chronomètre de manche (décrémente uniquement, la fin est gérée par useEffect dédié)
  useEffect(() => {
    if (!isRoundActive || hasWonCurrentRound || isGameOver || isPreparingAiDraw) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        if (prev - 1 <= 10) {
          sound.playTick(prev - 1);
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isRoundActive, hasWonCurrentRound, isGameOver, isPreparingAiDraw]);

  // Déclenchement propre à 0s : révèle le mot 3 secondes en haut avant de passer au tour suivant
  useEffect(() => {
    if (timeLeft === 0 && isRoundActive && !hasWonCurrentRound && !isGameOver && !isPreparingAiDraw) {
      handleTimeOut();
    }
  }, [timeLeft, isRoundActive, hasWonCurrentRound, isGameOver, isPreparingAiDraw]);

  const handleTimeOut = () => {
    clearAiDrawTimers();
    setIsRoundActive(false);
    setAiComment(`⏱️ Temps écoulé ! Le mot était : "${currentWordRef.current.toUpperCase()}".`);
    sound.playClose();

    setTimeout(() => {
      advanceNextStep();
    }, 3000);
  };

  const finishGame = () => {
    clearAiDrawTimers();
    setIsGameOver(true);
    sound.playVictory();
    confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
  };

  const triggerRoundWin = (label) => {
    clearAiDrawTimers();
    setHasWonCurrentRound(true);
    setIsRoundActive(false);

    const points = Math.max(120, Math.round(100 + (timeLeft / roundDuration) * 400));
    setRoundScore(points);
    setTotalScore((prev) => prev + points);
    setWonRoundsCount((prev) => prev + 1);
    setAiComment(label);

    sound.playCorrect();
    confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });

    setTimeout(() => {
      advanceNextStep();
    }, 3200);
  };

  // Réception des réponses de l'IA (quand le joueur dessine) + tracés de l'IA (quand l'IA dessine)
  useEffect(() => {
    const handleAiResult = (result) => {
      setIsAnalyzing(false);
      if (!result || turnRoleRef.current !== 'player_draw') return;

      const guesses = result.guesses || [];
      setAiGuesses(guesses);
      if (result.comment) {
        setAiComment(result.comment);
      }

      const found = guesses.some((g) => isGuessMatch(g, currentWordRef.current));

      if (found && !hasWonRef.current && isRoundActive) {
        triggerRoundWin(`🎯 J'ai trouvé ! C'était "${currentWordRef.current.toUpperCase()}" !`);
      }
    };

    const playStrokeSequence = (strokesList, startOffsetMs = 80) => {
      const stepDelay = difficulty === 'amateur' ? 110 : difficulty === 'pro' ? 35 : 65;
      let elapsed = startOffsetMs;

      strokesList.forEach((stroke) => {
        const pts = stroke?.points || [];
        if (pts.length === 0) return;
        const color = stroke.color || '#000000';
        const size = stroke.size || 8;

        pts.forEach((pt, idx) => {
          const x = Math.max(0.02, Math.min(0.98, (pt.x || 0) / 800));
          const y = Math.max(0.02, Math.min(0.98, (pt.y || 0) / 500));
          const type = idx === 0 ? 'start' : 'draw';

          const tid = setTimeout(() => {
            setExternalDrawAction({ type, x, y, color, size });
          }, elapsed);
          aiDrawTimersRef.current.push(tid);
          elapsed += stepDelay;
        });

        const endTid = setTimeout(() => {
          setExternalDrawAction({ type: 'end' });
        }, elapsed);
        aiDrawTimersRef.current.push(endTid);
        elapsed += 160;
      });
    };

    const handleAiDrawResult = ({ strokes, detailStrokes = [], actualWord }) => {
      if (!Array.isArray(strokes) || turnRoleRef.current !== 'ai_draw') return;
      if (actualWord && actualWord !== currentWordRef.current) {
        setCurrentWord(actualWord);
        currentWordRef.current = actualWord;
      }
      clearAiDrawTimers();
      setIsPreparingAiDraw(false);
      setAiComment("C'est à mon tour de dessiner ! Regarde le tableau et devine le mot.");
      aiDetailStrokesRef.current = Array.isArray(detailStrokes) ? detailStrokes : [];
      detailTriggeredRef.current = false;

      playStrokeSequence(strokes, 80);
    };

    socket.on('solo_ai_result', handleAiResult);
    socket.on('solo_ai_draw_result', handleAiDrawResult);
    return () => {
      socket.off('solo_ai_result', handleAiResult);
      socket.off('solo_ai_draw_result', handleAiDrawResult);
    };
  }, [roundDuration, timeLeft, isRoundActive, currentRound, totalRounds, difficulty]);

  // Analyse automatique du dessin du joueur selon la vitesse du niveau choisi
  const handleSnapshotReady = (dataUrl) => {
    setLastSnapshot(dataUrl);
    if (turnRoleRef.current !== 'player_draw') return;
    if (isAnalyzingRef.current || hasWonRef.current || !isRoundActive) return;

    if (autoAnalyzeTimerRef.current) {
      clearTimeout(autoAnalyzeTimerRef.current);
    }

    const analyzeDelay = difficulty === 'amateur' ? 3200 : difficulty === 'pro' ? 1200 : 2100;
    autoAnalyzeTimerRef.current = setTimeout(() => {
      triggerAiGuess(dataUrl);
    }, analyzeDelay);
  };

  const triggerAiGuess = (snap) => {
    const imageToSend = snap || lastSnapshot;
    if (!imageToSend || isAnalyzingRef.current || hasWonRef.current || !isRoundActive) return;

    setIsAnalyzing(true);
    const apiKey = localStorage.getItem('GEMINI_API_KEY') || '';

    socket.emit('solo_ai_guess', {
      imageBase64: imageToSend,
      apiKey,
      difficulty,
    });
  };

  // Ajout automatique de détails par l'IA si le joueur n'a pas encore trouvé à mi-temps
  useEffect(() => {
    if (
      turnRole !== 'ai_draw' ||
      !isRoundActive ||
      hasWonCurrentRound ||
      isPreparingAiDraw ||
      detailTriggeredRef.current
    ) {
      return;
    }

    const triggerAt = Math.floor(roundDuration * 0.55);
    if (timeLeft <= triggerAt && aiDetailStrokesRef.current.length > 0) {
      detailTriggeredRef.current = true;
      setAiComment("✏️ L'IA ajoute des détails pour t'aider à trouver !");
      const stepDelay = difficulty === 'amateur' ? 100 : difficulty === 'pro' ? 35 : 60;
      let elapsed = 100;
      aiDetailStrokesRef.current.forEach((stroke) => {
        const pts = stroke?.points || [];
        if (pts.length === 0) return;
        const color = stroke.color || '#000000';
        const size = stroke.size || 8;
        pts.forEach((pt, idx) => {
          const x = Math.max(0.02, Math.min(0.98, (pt.x || 0) / 800));
          const y = Math.max(0.02, Math.min(0.98, (pt.y || 0) / 500));
          const type = idx === 0 ? 'start' : 'draw';
          const tid = setTimeout(() => {
            setExternalDrawAction({ type, x, y, color, size });
          }, elapsed);
          aiDrawTimersRef.current.push(tid);
          elapsed += stepDelay;
        });
        const endTid = setTimeout(() => {
          setExternalDrawAction({ type: 'end' });
        }, elapsed);
        aiDrawTimersRef.current.push(endTid);
        elapsed += 140;
      });
    }
  }, [timeLeft, turnRole, isRoundActive, hasWonCurrentRound, isPreparingAiDraw, roundDuration, difficulty]);

  // Soumission de la devinette du joueur quand c'est l'IA qui dessine
  const handlePlayerGuessSubmit = (e) => {
    e.preventDefault();
    if (turnRole !== 'ai_draw' || !isRoundActive || hasWonCurrentRound) return;
    const guess = playerGuessText.trim();
    if (!guess) return;

    setPlayerGuessText('');
    if (isGuessMatch(guess, currentWord)) {
      setPlayerFeedback('');
      triggerRoundWin(`Bravo ! Tu as deviné mon dessin : "${currentWord.toUpperCase()}" !`);
    } else {
      sound.playClose();
      setPlayerFeedback(`"${guess}" ? Non, regarde encore le dessin !`);
    }
  };

  const revealCount =
    timeLeft <= Math.floor(roundDuration * 0.25)
      ? 2
      : timeLeft <= Math.floor(roundDuration * 0.5)
      ? 1
      : 0;

  const maskedWord = (() => {
    const chars = currentWord.split('');
    const letterIndices = chars
      .map((c, idx) => (/[a-zA-ZÀ-ÿ]/.test(c) ? idx : -1))
      .filter((idx) => idx !== -1);
    const revealed = new Set();
    for (let i = 0; i < Math.min(revealCount, Math.floor(letterIndices.length / 2)); i++) {
      revealed.add(letterIndices[(i * 3 + 1) % letterIndices.length]);
    }
    return chars
      .map((c, idx) => {
        if (c === ' ') return '  ';
        if (c === '-') return '-';
        return revealed.has(idx) ? c.toUpperCase() : '_';
      })
      .join(' ');
  })();

  const letterCount = currentWord.replace(/[^a-zA-ZÀ-ÿ]/g, '').length;

  const isUrgent = timeLeft <= 10 && timeLeft > 0;
  const isCritical = timeLeft <= 5 && timeLeft > 0;
  const timerStyle = isCritical
    ? 'text-white bg-rose-600 border-rose-400 animate-bounce ring-2 ring-rose-500'
    : isUrgent
    ? 'text-rose-400 bg-rose-950/90 border-rose-500 animate-pulse-fast'
    : timeLeft <= 20
    ? 'text-amber-400 bg-amber-950/60 border-amber-500/50'
    : 'text-indigo-300 bg-slate-900 border-slate-700';

  return (
    <div className="h-[100dvh] max-h-[100dvh] w-full flex flex-col justify-between overflow-hidden bg-slate-950 p-1 sm:p-2.5 select-none">
      {/* 1. HEADER */}
      <header className="bg-slate-900/90 backdrop-blur border border-slate-800 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 shadow-md">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={onBack}
            className="p-1.5 text-slate-300 hover:text-white bg-slate-800 rounded-lg transition shrink-0"
            title="Retour à l'accueil"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="px-2 py-0.5 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-bold text-slate-300 shrink-0">
            M.{currentRound}/{totalRounds} • {turnRole === 'player_draw' ? 'Toi' : 'IA'}
          </div>

          <div className="px-2 py-0.5 bg-indigo-950/60 border border-indigo-500/40 rounded-lg text-[11px] font-extrabold text-indigo-300 flex items-center gap-1 shrink-0">
            <Trophy className="w-3 h-3 text-amber-400" />
            <span>{totalScore} pts</span>
          </div>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="px-2 py-0.5 bg-slate-800 border border-slate-700 rounded-lg text-[11px] font-bold text-amber-300 focus:outline-none"
            title="Niveau de l'IA"
          >
            <option value="amateur">🌱 Amateur</option>
            <option value="expert">🎯 Expert</option>
            <option value="pro">🔥 Pro</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className={`px-2 py-1 rounded-lg border font-mono font-black text-xs sm:text-sm flex items-center gap-1 ${timerStyle}`}>
            <Clock className={`w-3.5 h-3.5 ${isUrgent ? 'animate-spin' : ''}`} />
            <span>{timeLeft}s</span>
          </div>

          <button
            onClick={onOpenSettings}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-lg transition"
            title="Réglages"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* BANNIÈRE MOT À DESSINER / INDICE / RÉVÉLATION 3s */}
      <div className="bg-gradient-to-r from-pink-500/20 via-indigo-500/20 to-purple-500/20 border border-indigo-400/40 px-3 py-1 rounded-xl text-center shrink-0 shadow-sm flex items-center justify-center gap-2 flex-wrap">
        <span className="text-[10px] sm:text-xs uppercase font-extrabold text-indigo-300 tracking-wider shrink-0">
          {turnRole === 'player_draw'
            ? 'Mot à dessiner :'
            : !isRoundActive && !hasWonCurrentRound
            ? '⏱️ Le mot était :'
            : "L'IA dessine :"}
        </span>
        <span
          className={`text-sm sm:text-xl font-black uppercase tracking-wider ${
            !isRoundActive && !hasWonCurrentRound && turnRole === 'ai_draw'
              ? 'text-amber-300 animate-pulse'
              : 'text-white'
          }`}
        >
          {turnRole === 'player_draw' || hasWonCurrentRound || !isRoundActive
            ? currentWord
            : maskedWord}
        </span>
        {turnRole === 'ai_draw' && isRoundActive && !hasWonCurrentRound && (
          <span className="text-[11px] font-bold text-indigo-200 bg-indigo-950/70 border border-indigo-500/40 px-2 py-0.5 rounded-full">
            {letterCount} lettres
          </span>
        )}
      </div>

      {/* 2. ZONE DE DESSIN */}
      <div className="flex-1 min-h-0 flex flex-col justify-center items-center py-1 overflow-hidden">
        <div className="w-full h-full max-h-[58vh] sm:max-h-[62vh] flex items-center justify-center">
          <Canvas
            key={clearTrigger}
            isDrawer={turnRole === 'player_draw' && isRoundActive && !hasWonCurrentRound}
            activeTool={activeTool}
            activeColor={activeColor}
            brushSize={brushSize}
            externalDrawAction={externalDrawAction}
            onSnapshotReady={handleSnapshotReady}
            onClear={() => setClearTrigger((prev) => prev + 1)}
          />
        </div>
      </div>

      {/* 3. BARRE D'OUTILS (si joueur dessine) OU CHAMP DEVINETTE (si IA dessine) */}
      {turnRole === 'player_draw' ? (
        <div className="shrink-0 mb-1">
          <Toolbar
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            brushSize={brushSize}
            setBrushSize={setBrushSize}
            onUndo={() => {}}
            onClear={() => setClearTrigger((prev) => prev + 1)}
            isDrawer={isRoundActive && !hasWonCurrentRound}
          />
        </div>
      ) : (
        <form onSubmit={handlePlayerGuessSubmit} className="shrink-0 mb-1 flex gap-2">
          <input
            type="text"
            value={playerGuessText}
            onChange={(e) => setPlayerGuessText(e.target.value)}
            disabled={!isRoundActive || hasWonCurrentRound}
            placeholder="Tape ce que l'IA dessine..."
            className="flex-1 px-4 py-2.5 bg-slate-900 border border-indigo-500/50 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:border-indigo-400"
          />
          <button
            type="submit"
            disabled={!isRoundActive || hasWonCurrentRound || !playerGuessText.trim()}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold rounded-xl flex items-center gap-1.5 text-sm transition"
          >
            <Send className="w-4 h-4" />
            <span>Deviner</span>
          </button>
        </form>
      )}

      {/* 4. DOCK IA EN DIRECT */}
      <footer className="bg-slate-900/95 backdrop-blur border border-slate-800 rounded-xl p-2 shrink-0 shadow-lg">
        <div className="flex items-center gap-2">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-md ${
              isAnalyzing ? 'bg-amber-500 animate-pulse' : 'bg-gradient-to-tr from-indigo-600 to-pink-600'
            }`}
          >
            <Bot className="w-5 h-5 text-white" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-extrabold text-amber-300 flex items-center gap-1 truncate">
                <Sparkles className="w-3 h-3 shrink-0" />
                {isAnalyzing ? "L'IA analyse ton dessin..." : playerFeedback || aiComment}
              </span>

              {hasWonCurrentRound && (
                <span className="text-[10px] font-black text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/40 shrink-0">
                  +{roundScore} pts 🎯
                </span>
              )}
            </div>

            {turnRole === 'player_draw' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {aiGuesses.length > 0 ? (
                  aiGuesses.map((guess, idx) => {
                    const isMatch = isGuessMatch(guess, currentWord);
                    return (
                      <span
                        key={idx}
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md capitalize shrink-0 ${
                          isMatch
                            ? 'bg-emerald-600 text-white animate-bounce ring-1 ring-emerald-300'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {guess} {isMatch ? '🎯' : ''}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-[10px] text-slate-500 italic">
                    Dessine un objet reconnaissable pour que l'IA devine...
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* 5. FIN DE PARTIE SOLO */}
      {isGameOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-sm bg-slate-900 border-2 border-indigo-500 rounded-3xl p-6 text-white text-center shadow-2xl">
            <div className="w-16 h-16 mx-auto mb-3 bg-gradient-to-tr from-amber-400 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg">
              <Trophy className="w-8 h-8 text-slate-950" />
            </div>

            <h3 className="text-2xl font-black mb-1">Défi Solo Terminé !</h3>
            <p className="text-xs text-slate-400 mb-6">
              Tours réussis : <strong className="text-emerald-400">{wonRoundsCount}</strong> / {totalRounds * 2}
            </p>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 mb-6">
              <span className="text-xs text-slate-400 uppercase font-bold tracking-wider block mb-1">
                Score Total
              </span>
              <span className="text-3xl font-black font-mono text-amber-400">
                {totalScore} pts
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setIsGameOver(false);
                  setTotalScore(0);
                  setWonRoundsCount(0);
                  startTurn(1, 'player_draw');
                }}
                className="py-3 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition"
              >
                Rejouer
              </button>
              <button
                onClick={onBack}
                className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition border border-slate-700"
              >
                Menu Principal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
