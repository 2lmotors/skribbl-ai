// Module IA pour analyser et deviner les dessins en direct
import dns from 'dns';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch (e) {}

const GEMINI_VISION_MODELS = [
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
];

async function callGeminiWithFallback({
  apiKey,
  contents,
  temperature = 0.35,
  models = GEMINI_VISION_MODELS,
  timeoutMs = 7000,
}) {
  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            contents,
            generationConfig: {
              response_mime_type: 'application/json',
              temperature,
            },
          }),
        }
      );

      if (!response.ok) {
        console.warn(`Gemini ${model} -> HTTP ${response.status}`);
        continue;
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        return JSON.parse(rawText);
      }
    } catch (err) {
      console.warn(`Gemini ${model} erreur:`, err.message);
    }
  }
  return null;
}

export async function guessDrawingWithAI({ imageBase64, apiKey, difficulty = 'expert' }) {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY;

  const levelConfig = {
    amateur: { minGuesses: 2, maxGuesses: 3, temp: 0.75, hint: 'Tu es un joueur amateur attentif : propose des mots simples et courants.' },
    expert: { minGuesses: 3, maxGuesses: 4, temp: 0.4, hint: 'Tu es un bon joueur observateur : analyse bien la silhouette et les détails.' },
    pro: { minGuesses: 4, maxGuesses: 5, temp: 0.2, hint: 'Tu es un joueur pro très perspicace : identifie même les croquis rapides avec des synonymes précis.' },
  }[difficulty] || { minGuesses: 3, maxGuesses: 4, temp: 0.4, hint: '' };

  if (effectiveKey && effectiveKey.trim().length > 10) {
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const prompt = `Tu es un joueur dans le jeu LaPlume (Pictionary).
${levelConfig.hint}
Regarde ce dessin fait à la main (à la souris ou au doigt, donc parfois schématique).
Essaie d'identifier ce qu'il représente !
- Si la feuille est presque vide ou ne contient qu'un gribouillis informe sans objet reconnaissable, réponds "guesses": [] et dis que tu ne vois pas encore de forme claire.
- Sinon, donne entre ${levelConfig.minGuesses} et ${levelConfig.maxGuesses} propositions en français (noms communs au singulier, en minuscules, sans article, incluant des synonymes proches).
Ajoute une réaction courte et naturelle en français.

Réponds UNIQUEMENT en JSON valide :
{
  "guesses": ["mot1", "mot2", "mot3"],
  "comment": "Ta réaction courte en français"
}`;

    const parsed = await callGeminiWithFallback({
      apiKey: effectiveKey,
      temperature: levelConfig.temp,
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: 'image/png',
                data: cleanBase64,
              },
            },
          ],
        },
      ],
    });

    if (parsed) {
      return {
        success: true,
        provider: 'gemini',
        guesses: Array.isArray(parsed.guesses) ? parsed.guesses.slice(0, levelConfig.maxGuesses) : [],
        comment: parsed.comment || "Hmm, laisse-moi réfléchir...",
      };
    }
  }

  // Fallback honnête sans jamais tricher avec le mot secret
  const fallbackComments = [
    "Hmm... je ne distingue pas encore bien ce que c'est, ajoute des détails !",
    "J'hésite encore sur la forme... continue de dessiner !",
    "Pas sûr de reconnaître pour l'instant, précise un peu le dessin.",
  ];
  const randomPool = ["maison", "soleil", "arbre", "voiture", "chat", "poisson", "fleur", "nuage"];
  const randomGuesses = randomPool.sort(() => Math.random() - 0.5).slice(0, levelConfig.minGuesses);

  return {
    success: true,
    provider: 'local-simulated',
    guesses: randomGuesses,
    comment: fallbackComments[Math.floor(Math.random() * fallbackComments.length)],
    notice: !effectiveKey ? "Astuce: ajoute ta clé API Gemini dans les réglages pour activer la vision IA en temps réel !" : undefined
  };
}

const BUILTIN_DRAWINGS = {
  soleil: [
    { color: '#f59e0b', size: 10, points: circlePts(400, 250, 75, 16) },
    { color: '#f59e0b', size: 8, points: [{ x: 400, y: 155 }, { x: 400, y: 95 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 400, y: 345 }, { x: 400, y: 405 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 305, y: 250 }, { x: 245, y: 250 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 495, y: 250 }, { x: 555, y: 250 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 332, y: 182 }, { x: 290, y: 140 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 468, y: 182 }, { x: 510, y: 140 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 332, y: 318 }, { x: 290, y: 360 }] },
    { color: '#f59e0b', size: 8, points: [{ x: 468, y: 318 }, { x: 510, y: 360 }] },
  ],
  maison: [
    { color: '#2563eb', size: 9, points: [{ x: 270, y: 240 }, { x: 270, y: 410 }, { x: 530, y: 410 }, { x: 530, y: 240 }, { x: 270, y: 240 }] },
    { color: '#dc2626', size: 10, points: [{ x: 245, y: 240 }, { x: 400, y: 110 }, { x: 555, y: 240 }] },
    { color: '#92400e', size: 8, points: [{ x: 370, y: 410 }, { x: 370, y: 315 }, { x: 430, y: 315 }, { x: 430, y: 410 }] },
    { color: '#38bdf8', size: 7, points: [{ x: 300, y: 275 }, { x: 345, y: 275 }, { x: 345, y: 315 }, { x: 300, y: 315 }, { x: 300, y: 275 }] },
  ],
  arbre: [
    { color: '#78350f', size: 14, points: [{ x: 380, y: 430 }, { x: 385, y: 270 }, { x: 415, y: 270 }, { x: 420, y: 430 }] },
    { color: '#16a34a', size: 11, points: circlePts(400, 195, 95, 16) },
    { color: '#22c55e', size: 9, points: circlePts(335, 225, 60, 12) },
    { color: '#22c55e', size: 9, points: circlePts(465, 225, 60, 12) },
  ],
  chat: [
    { color: '#111827', size: 8, points: circlePts(400, 265, 95, 18) },
    { color: '#111827', size: 8, points: [{ x: 325, y: 195 }, { x: 310, y: 105 }, { x: 370, y: 172 }] },
    { color: '#111827', size: 8, points: [{ x: 475, y: 195 }, { x: 490, y: 105 }, { x: 430, y: 172 }] },
    { color: '#111827', size: 7, points: circlePts(365, 245, 12, 8) },
    { color: '#111827', size: 7, points: circlePts(435, 245, 12, 8) },
    { color: '#ec4899', size: 7, points: [{ x: 390, y: 275 }, { x: 410, y: 275 }, { x: 400, y: 290 }, { x: 390, y: 275 }] },
    { color: '#4b5563', size: 5, points: [{ x: 340, y: 280 }, { x: 255, y: 265 }] },
    { color: '#4b5563', size: 5, points: [{ x: 340, y: 292 }, { x: 255, y: 300 }] },
    { color: '#4b5563', size: 5, points: [{ x: 460, y: 280 }, { x: 545, y: 265 }] },
    { color: '#4b5563', size: 5, points: [{ x: 460, y: 292 }, { x: 545, y: 300 }] },
  ],
  voiture: [
    { color: '#dc2626', size: 9, points: [{ x: 190, y: 320 }, { x: 190, y: 255 }, { x: 270, y: 250 }, { x: 320, y: 185 }, { x: 485, y: 185 }, { x: 535, y: 250 }, { x: 615, y: 260 }, { x: 615, y: 320 }, { x: 190, y: 320 }] },
    { color: '#111827', size: 10, points: circlePts(275, 330, 38, 12) },
    { color: '#111827', size: 10, points: circlePts(525, 330, 38, 12) },
    { color: '#38bdf8', size: 6, points: [{ x: 330, y: 245 }, { x: 345, y: 200 }, { x: 465, y: 200 }, { x: 495, y: 245 }, { x: 330, y: 245 }] },
  ],
  bateau: [
    { color: '#78350f', size: 10, points: [{ x: 210, y: 310 }, { x: 590, y: 310 }, { x: 530, y: 390 }, { x: 270, y: 390 }, { x: 210, y: 310 }] },
    { color: '#111827', size: 8, points: [{ x: 400, y: 310 }, { x: 400, y: 120 }] },
    { color: '#ef4444', size: 9, points: [{ x: 400, y: 130 }, { x: 535, y: 275 }, { x: 400, y: 275 }] },
    { color: '#2563eb', size: 6, points: [{ x: 150, y: 410 }, { x: 250, y: 395 }, { x: 350, y: 415 }, { x: 450, y: 395 }, { x: 550, y: 415 }, { x: 650, y: 400 }] },
  ],
  poisson: [
    { color: '#0284c7', size: 9, points: [{ x: 230, y: 250 }, { x: 320, y: 175 }, { x: 460, y: 175 }, { x: 540, y: 250 }, { x: 460, y: 325 }, { x: 320, y: 325 }, { x: 230, y: 250 }] },
    { color: '#0284c7', size: 9, points: [{ x: 540, y: 250 }, { x: 630, y: 185 }, { x: 630, y: 315 }, { x: 540, y: 250 }] },
    { color: '#111827', size: 8, points: circlePts(295, 235, 10, 8) },
  ],
  fleur: [
    { color: '#16a34a', size: 9, points: [{ x: 400, y: 270 }, { x: 400, y: 430 }] },
    { color: '#facc15', size: 10, points: circlePts(400, 210, 38, 12) },
    { color: '#ec4899', size: 9, points: circlePts(400, 140, 35, 10) },
    { color: '#ec4899', size: 9, points: circlePts(465, 185, 35, 10) },
    { color: '#ec4899', size: 9, points: circlePts(445, 260, 35, 10) },
    { color: '#ec4899', size: 9, points: circlePts(355, 260, 35, 10) },
    { color: '#ec4899', size: 9, points: circlePts(335, 185, 35, 10) },
  ],
  etoile: [
    {
      color: '#eab308',
      size: 10,
      points: [
        { x: 400, y: 95 },
        { x: 440, y: 205 },
        { x: 555, y: 205 },
        { x: 465, y: 275 },
        { x: 495, y: 385 },
        { x: 400, y: 320 },
        { x: 305, y: 385 },
        { x: 335, y: 275 },
        { x: 245, y: 205 },
        { x: 360, y: 205 },
        { x: 400, y: 95 },
      ],
    },
  ],
  coeur: [
    {
      color: '#e11d48',
      size: 11,
      points: [
        { x: 400, y: 400 },
        { x: 245, y: 265 },
        { x: 245, y: 175 },
        { x: 315, y: 125 },
        { x: 400, y: 185 },
        { x: 485, y: 125 },
        { x: 555, y: 175 },
        { x: 555, y: 265 },
        { x: 400, y: 400 },
      ],
    },
  ],
  fusee: [
    { color: '#64748b', size: 9, points: [{ x: 355, y: 335 }, { x: 355, y: 185 }, { x: 400, y: 95 }, { x: 445, y: 185 }, { x: 445, y: 335 }, { x: 355, y: 335 }] },
    { color: '#dc2626', size: 8, points: [{ x: 355, y: 275 }, { x: 305, y: 350 }, { x: 355, y: 335 }] },
    { color: '#dc2626', size: 8, points: [{ x: 445, y: 275 }, { x: 495, y: 350 }, { x: 445, y: 335 }] },
    { color: '#38bdf8', size: 8, points: circlePts(400, 225, 22, 10) },
    { color: '#f97316', size: 9, points: [{ x: 375, y: 340 }, { x: 400, y: 420 }, { x: 425, y: 340 }] },
  ],
  lunettes: [
    { color: '#111827', size: 9, points: circlePts(310, 250, 62, 14) },
    { color: '#111827', size: 9, points: circlePts(490, 250, 62, 14) },
    { color: '#111827', size: 8, points: [{ x: 372, y: 245 }, { x: 428, y: 245 }] },
    { color: '#111827', size: 7, points: [{ x: 248, y: 240 }, { x: 180, y: 195 }] },
    { color: '#111827', size: 7, points: [{ x: 552, y: 240 }, { x: 620, y: 195 }] },
  ],
};

function circlePts(cx, cy, r, steps = 14) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ x: Math.round(cx + Math.cos(a) * r), y: Math.round(cy + Math.sin(a) * r) });
  }
  return pts;
}

function subdivideStrokes(strokes) {
  return strokes.map((s) => {
    const pts = s.points || [];
    if (pts.length < 2) return s;
    const dense = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      dense.push({
        x: Math.round((a.x + b.x) / 2),
        y: Math.round((a.y + b.y) / 2),
      });
      dense.push(b);
    }
    return { ...s, points: dense };
  });
}

/**
 * Génère une séquence de coups de pinceau vectoriels (800x500) pour que l'IA dessine elle-même en Solo.
 */
export async function generateAIDrawing({ word, apiKey, difficulty = 'expert' }) {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY;
  const cleanKey = (word || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  // 1. Si le mot est dans notre bibliothèque de dessins précis, on l'utilise directement (0 latence, 100% net !)
  if (BUILTIN_DRAWINGS[cleanKey]) {
    return { strokes: subdivideStrokes(BUILTIN_DRAWINGS[cleanKey]), actualWord: word };
  }

  if (effectiveKey && effectiveKey.trim().length > 10 && word) {
    const detailHint =
      difficulty === 'amateur'
        ? 'Dessin simple avec 4 à 6 tracés basiques.'
        : difficulty === 'pro'
        ? 'Dessin détaillé et très reconnaissable avec 8 à 14 tracés.'
        : 'Dessin clair et reconnaissable avec 6 à 10 tracés.';

    const prompt = `Tu es un joueur doué qui dessine le mot "${word}" sur un tableau blanc de taille 800x500 pixels (x de 80 à 720, y de 60 à 440).
${detailHint}
RÈGLES IMPORTANTES :
- N'écris JAMAIS aucune lettre, aucun chiffre ni aucun texte.
- Utilise UNIQUEMENT des couleurs foncées ou bien visibles sur fond blanc (#000000, #dc2626, #2563eb, #16a34a, #d97706, #9333ea, #78350f) — JAMAIS de jaune très pâle ni de blanc.
- Sépare ton dessin en 2 étapes :
  1) "strokes" : la silhouette principale claire et reconnaissable du mot.
  2) "detailStrokes" : 5 à 8 traits supplémentaires de détails ou de contexte (ex: décor, accessoires, ombres, éléments caractéristiques) qui rendent le mot évident si le joueur n'a pas encore trouvé.

Retourne UNIQUEMENT un JSON valide :
{
  "strokes": [
    {
      "color": "#000000",
      "size": 8,
      "points": [{"x": 200, "y": 200}, {"x": 300, "y": 250}, {"x": 400, "y": 200}]
    }
  ],
  "detailStrokes": [
    {
      "color": "#d97706",
      "size": 7,
      "points": [{"x": 250, "y": 300}, {"x": 350, "y": 320}]
    }
  ]
}`;

    const parsed = await callGeminiWithFallback({
      apiKey: effectiveKey,
      temperature: difficulty === 'amateur' ? 0.65 : 0.25,
      models: ['gemini-3.1-flash-lite-preview', 'gemini-flash-lite-latest', 'gemini-3-flash-preview'],
      timeoutMs: 8500,
      contents: [{ parts: [{ text: prompt }] }],
    });

    if (parsed && Array.isArray(parsed.strokes) && parsed.strokes.length > 0) {
      return {
        strokes: subdivideStrokes(parsed.strokes),
        detailStrokes: Array.isArray(parsed.detailStrokes)
          ? subdivideStrokes(parsed.detailStrokes)
          : [],
        actualWord: word,
      };
    }
  }

  // 2. Fallback varié (plus jamais toujours le même dessin) : choisit un dessin aléatoire et met à jour le mot secret
  const keys = Object.keys(BUILTIN_DRAWINGS);
  const pickedKey = keys[Math.floor(Math.random() * keys.length)];
  const displayMap = { etoile: 'étoile', coeur: 'cœur', fusee: 'fusée' };
  return {
    strokes: subdivideStrokes(BUILTIN_DRAWINGS[pickedKey]),
    actualWord: displayMap[pickedKey] || pickedKey,
  };
}

/**
 * Anti-triche : détecte si le dessinateur a écrit des lettres de l'alphabet ou des mots sur le dessin.
 */
export async function detectTextInDrawing({ imageBase64, secretWord, apiKey }) {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY;
  if (!effectiveKey || effectiveKey.trim().length <= 10 || !imageBase64) {
    return { hasText: false, detectedText: '' };
  }

  try {
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const prompt = `Tu es le système anti-triche d'un jeu de dessin (Pictionary).
Examine attentivement cette image de dessin à main levée.
Le mot secret à dessiner est : "${secretWord || ''}".
Détermine si le joueur a ÉCRIT intentionnellement un MOT, plusieurs LETTRES alignées, ou un indice textuel pour tricher.

RÈGLES STRICTES POUR ÉVITER LES FAUX POSITIFS (TRÈS IMPORTANT) :
- Un dessin, animal, objet ou symbole dont la silhouette ressemble à une lettre N'EST PAS de la triche (paréidolie interdite) :
  * Un hippocampe, serpent, cygne ou route en courbe qui ressemble à un "S" -> PAS DU TEXTE (hasText: false).
  * Le symbole Bluetooth, un papillon, des lunettes ou des cœurs qui ressemblent à un "B" -> PAS DU TEXTE (hasText: false).
  * Un croissant de lune ("C"), un hameçon ("J"), un éclair ("Z"/"N"), une échelle ("H"), un soleil/roue ("O"), un toit ("A"/"V"), une croix/mât ("X"/"T"/"I") -> PAS DU TEXTE (hasText: false).
- En cas de moindre doute entre un objet/symbole dessiné et une lettre écrite, réponds TOUJOURS "hasText": false.
- Réponds "hasText": true UNIQUEMENT si tu vois avec une certitude >= 90% de l'écriture manuscrite délibérée (un mot lisible, une suite d'au moins 2 lettres écrites pour épeler un indice, ou des caractères clairement écrits à côté du dessin).

Réponds UNIQUEMENT en JSON valide :
{
  "hasText": true ou false,
  "confidence": nombre entre 0.0 et 1.0,
  "detectedText": "texte ou lettres détectées si hasText=true, sinon chaîne vide"
}`;

    const parsed = await callGeminiWithFallback({
      apiKey: effectiveKey,
      temperature: 0.1,
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: 'image/png',
                data: cleanBase64,
              },
            },
          ],
        },
      ],
    });

    if (!parsed) {
      return { hasText: false, detectedText: '' };
    }
    const detected = typeof parsed.detectedText === 'string' ? parsed.detectedText.trim() : '';
    const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0.9;
    return {
      hasText: Boolean(parsed.hasText) && confidence >= 0.85 && detected.replace(/\s+/g, '').length >= 2,
      confidence,
      detectedText: detected,
    };
  } catch (err) {
    console.warn('Erreur anti-triche vision:', err.message);
    return { hasText: false, detectedText: '' };
  }
}
