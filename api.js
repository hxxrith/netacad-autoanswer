const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";

function buildGeminiUrl(model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

async function getProviderConfig() {
  const stored = await chrome.storage.sync.get([
    "geminiApiKey", "geminiModel", "platformOverride", "platformMode",
  ]);
  return {
    apiKey: stored.geminiApiKey || "",
    model: stored.geminiModel || DEFAULT_GEMINI_MODEL,
    platformMode: stored.platformMode || "auto",
    platformOverride: stored.platformOverride || "custom",
  };
}

async function getAiAnswer(question, answers, apiKey, meta = {}) {
  const cfg = await getProviderConfig();
  const effectiveKey = apiKey || cfg.apiKey;
  if (!effectiveKey) {
    return "Error: Gemini API Key not available. Please set it in the extension popup.";
  }

  const platformHint = meta.platformLabel
    ? `Context: answering a question on ${meta.platformLabel}.`
    : "";

  let prompt = `${platformHint}
Answer the question shown on screen.
`;
  if (answers && answers.length) {
    prompt += `Choose the best answer(s) from the options below.
If multiple answers are correct ('select all that apply', 'choose N'), return ALL chosen answer texts, one per line.
Otherwise return only the text of the single best option.
Copy the option text exactly as written.
`;
  } else {
    prompt += `This is an open-ended question with no visible options. Give the direct answer only — no explanation, no preamble. Keep it short.
`;
  }
  prompt += `\nQuestion:\n${question}\n`;
  if (answers && answers.length) {
    prompt += "\nOptions:\n";
    answers.forEach((ans, i) => { prompt += `${i + 1}. ${ans}\n`; });
  }

  try {
    const response = await fetch(buildGeminiUrl(cfg.model), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": effectiveKey,
      },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("Gemini API Error:", errorData);
      return `Error calling Gemini API: ${response.status} ${response.statusText}.`;
    }
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return "Error: Could not extract answer from Gemini response.";
    return text.trim();
  } catch (error) {
    console.error("Error fetching from Gemini API:", error);
    return "Error connecting to Gemini API. Check console.";
  }
}

function buildBatchPrompt(questionsDataArray, meta = {}) {
  const platformHint = meta.platformLabel
    ? `These questions come from ${meta.platformLabel}.`
    : "";
  let prompt = `${platformHint}
You will receive a JSON array of questions scraped from a screen. Some are multiple-choice, some are matching, some are open-ended with no options.
`;
  prompt += `For multiple-choice: pick the best answer(s) from 'possible_answers'. If several are correct, join their exact texts with ' /// '. Otherwise return the single exact option text.
`;
  prompt += `For questions whose text starts with 'MATCHING QUESTION.': return 'A: <option text> /// B: <option text> ...' in category order, using exact option text.
`;
  prompt += `For open-ended questions (empty 'possible_answers'): give the short direct answer with no explanation.
`;
  prompt += `Return ONE JSON array of strings, same order and count as input. No extra text, no markdown fences.
`;
  prompt += `Example: ["Option text", "A: x /// B: y", "Short direct answer"].\n\n`;
  prompt += "Questions:\n```json\n";
  prompt += JSON.stringify(
    questionsDataArray.map((q, i) => ({
      id: `question_${i + 1}`,
      question_text: q.question,
      possible_answers: q.answers || [],
    })), null, 2,
  );
  prompt += "\n```";
  return prompt;
}

function parseBatchAnswers(rawText, expectedCount) {
  let txt = (rawText || "").trim();
  const fence = txt.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  if (fence) txt = fence[1];
  let parsed;
  try {
    parsed = JSON.parse(txt);
  } catch (e) {
    return { error: "Error: Could not parse AI response for batch. Raw: " + rawText };
  }
  if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) {
    return { error: "Error: AI response was not a valid JSON array of answer strings." };
  }
  if (parsed.length !== expectedCount) {
    return { error: "Error: Mismatch in number of answers from AI.", answers: parsed };
  }
  return { answers: parsed };
}

async function getAiAnswersForBatch(questionsDataArray, apiKey, meta = {}) {
  const cfg = await getProviderConfig();
  const effectiveKey = apiKey || cfg.apiKey;
  if (!effectiveKey) {
    return { error: "Error: Gemini API Key not available. Please set it in the extension popup." };
  }
  if (!questionsDataArray || questionsDataArray.length === 0) {
    return { answers: [] };
  }

  const prompt = buildBatchPrompt(questionsDataArray, meta);
  try {
    const response = await fetch(buildGeminiUrl(cfg.model), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": effectiveKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("Gemini Batch Error:", errorData);
      return {
        error: `Error calling Gemini API: ${response.status} ${response.statusText}. Details: ${JSON.stringify(errorData)}`,
      };
    }
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { error: "Error: Could not extract answers from Gemini batch response." };
    return parseBatchAnswers(text, questionsDataArray.length);
  } catch (error) {
    console.error("Error fetching from Gemini batch API:", error);
    return { error: "Error connecting to Gemini API for batch. Check console." };
  }
}
