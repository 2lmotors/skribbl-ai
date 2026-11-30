// Module IA pour analyser et deviner les dessins en direct
import dns from 'dns';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch (e) {}

export async function guessDrawingWithAI({ imageBase64, apiKey, difficulty = 'expert' }) {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY;

  const levelConfig = {
    amateur: { minGuesses: 1, maxGuesses: 2, temp: 0.85, hint: 'Tu es un joueur débutant un peu distrait : fais des suppositions simples et parfois approximatives.' },
    expert: { minGuesses: 2, maxGuesses: 3, temp: 0.45, hint: 'Tu es un bon joueur attentif : propose des mots cohérents avec ce que tu vois.' },
    pro: { minGuesses: 3, maxGuesses: 4, temp: 0.2, hint: 'Tu es un joueur très observateur et rapide : analyse chaque détail du dessin.' },
  }[difficulty] || { minGuesses: 2, maxGuesses: 3, temp: 0.45, hint: '' };

  if (effectiveKey && effectiveKey.trim().length > 10) {
    try {
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

      const prompt = `Tu es un joueur humain dans le jeu LaPlume (Pictionary).
${levelConfig.hint}
Regarde UNIQUEMENT cette image de dessin à main levée.
RÈGLE CRUCIALE : Si le dessin est vide, un simple gribouillis incompréhensible, ou juste quelques traits sans forme claire, NE DEVINE PAS AU HASARD un mot parfait — dis honnêtement que tu ne reconnais pas encore et mets "guesses": [].
Sinon, donne entre ${levelConfig.minGuesses} et ${levelConfig.maxGuesses} propositions de mots en français (noms communs au singulier, tout en minuscules, sans article).
Ajoute aussi une petite réaction courte et humaine en français.

Réponds UNIQUEMENT avec un objet JSON valide au format :
{
  "guesses": ["mot1", "mot2"],
  "comment": "Ta réaction courte en français"
}`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${effectiveKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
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
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: levelConfig.temp,
            },
          }),
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        console.warn('Erreur API Gemini:', response.status, errText);
        throw new Error(`API Gemini status ${response.status}`);
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        const parsed = JSON.parse(rawText);
        return {
          success: true,
          provider: 'gemini',
          guesses: Array.isArray(parsed.guesses) ? parsed.guesses.slice(0, levelConfig.maxGuesses) : [],
          comment: parsed.comment || "Hmm, laisse-moi réfléchir...",
        };
      }
    } catch (err) {
      console.error('Erreur lors de l\'appel Gemini:', err.message);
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

/**
 * Génère une séquence de coups de pinceau vectoriels (800x500) pour que l'IA dessine elle-même en Solo.
 */
export async function generateAIDrawing({ word, apiKey, difficulty = 'expert' }) {
  const effectiveKey = apiKey || process.env.GEMINI_API_KEY;

  if (effectiveKey && effectiveKey.trim().length > 10 && word) {
    try {
      const detailHint =
        difficulty === 'amateur'
          ? 'Dessin simple et un peu maladroit avec 4 à 6 tracés basiques.'
          : difficulty === 'pro'
          ? 'Dessin détaillé, propre et très reconnaissable avec 8 à 14 tracés.'
          : 'Dessin clair et reconnaissable avec 6 à 10 tracés.';

      const prompt = `Tu es un joueur qui dessine le mot "${word}" sur un tableau blanc de taille 800x500 pixels (x de 80 à 720, y de 60 à 440).
${detailHint}
N'écris JAMAIS aucune lettre ni aucun texte. Dessine uniquement des formes visuelles.
Retourne UNIQUEMENT un JSON valide avec une liste de tracés ("strokes") :
{
  "strokes": [
    {
      "color": "#000000",
      "size": 8,
      "points": [{"x": 200, "y": 200}, {"x": 300, "y": 250}, {"x": 400, "y": 200}]
    }
  ]
}`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${effectiveKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: difficulty === 'amateur' ? 0.7 : 0.3,
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (Array.isArray(parsed.strokes) && parsed.strokes.length > 0) {
            return { strokes: parsed.strokes };
          }
        }
      }
    } catch (err) {
      console.warn('Erreur génération dessin IA:', err.message);
    }
  }

  // Dessin de secours propre (soleil / maison / étoile) si pas de clé API
  return {
    strokes: [
      {
        color: '#2563eb',
        size: 8,
        points: [
          { x: 280, y: 240 },
          { x: 520, y: 240 },
          { x: 520, y: 400 },
          { x: 280, y: 400 },
          { x: 280, y: 240 },
        ],
      },
      {
        color: '#dc2626',
        size: 8,
        points: [
          { x: 260, y: 240 },
          { x: 400, y: 120 },
          { x: 540, y: 240 },
        ],
      },
      {
        color: '#92400e',
        size: 8,
        points: [
          { x: 375, y: 400 },
          { x: 375, y: 315 },
          { x: 425, y: 315 },
          { x: 425, y: 400 },
        ],
      },
    ],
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

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${effectiveKey.trim()}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    if (!response.ok) {
      return { hasText: false, detectedText: '' };
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return { hasText: false, detectedText: '' };

    const parsed = JSON.parse(rawText);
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
