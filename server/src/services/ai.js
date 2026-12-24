const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), ms));
async function generateOnce(prompt) {
  const provider = process.env.AI_PROVIDER || 'gemini';
  if (provider === 'groq' && process.env.GROQ_API_KEY) {
    const r = await Promise.race([fetch('https://api.groq.com/openai/v1/chat/completions', {method:'POST', headers:{'Authorization':`Bearer ${process.env.GROQ_API_KEY}`,'Content-Type':'application/json'}, body:JSON.stringify({model:process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',messages:[{role:'user',content:prompt}],temperature:0.2})}), timeout(8000)]);
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'Groq request failed'); return j.choices?.[0]?.message?.content?.trim();
  }
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const r = await Promise.race([fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:180}})}), timeout(8000)]);
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'Gemini request failed'); return j.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  }
  throw new Error('AI provider is not configured');
}
async function generate(prompt) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await generateOnce(prompt); }
    catch (error) { lastError = error; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1))); }
  }
  throw lastError;
}
function validateCommentary(text) {
  return typeof text === 'string' && text.trim().length > 0 && text.trim().length <= 240;
}
export async function ballCommentary(ball, score) {
  try {
    const text = (await generate(`Write one short energetic cricket commentary line using ONLY these facts. Do not add players or events. Facts: ${JSON.stringify({runs:ball.runs,wicket:ball.wicket,over:ball.over,ball:ball.ball,score})}`))?.trim();
    if (validateCommentary(text)) return text.slice(0,240);
  }
  catch { return ball.wicket ? 'Wicket! A big moment in the match.' : `${ball.runs} run${ball.runs===1?'':'s'} from the delivery.`; }
  return ball.wicket ? 'Wicket! A big moment in the match.' : `${ball.runs} run${ball.runs===1?'':'s'} from the delivery.`;
}
export async function moderate(text) {
  // Deterministic baseline moderation is always available; an LLM is optional, not trusted as the only safety layer.
  const blocked = /(\b(kill yourself|racial slur|rape threat|send nudes)\b)/i;
  if (blocked.test(text)) return false;
  if (process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY) {
    try { const result = await generate(`Classify this fan chat message for targeted harassment, threats, hate or explicit abuse. Reply only ALLOW or BLOCK. Message: ${text}`); return /^ALLOW/i.test((result || '').trim()); }
    catch { return true; }
  }
  return true;
}
export async function answerQuestion(question, facts) {
  if (!facts || !facts.length) return "I don't have enough match data to answer that yet.";
  return deterministicAnswer(question, facts);
}
function deterministicAnswer(q, facts) {
  const s = facts[0];
  if (/top scorer|highest scorer|who scored the most/i.test(q)) return s.topScorer ? `${s.topScorer.name} is the top scorer with ${s.topScorer.runs} runs.` : "I can't determine the top scorer from available data.";
  if (/run rate|current rate/i.test(q)) return `The current run rate is ${s.runRate}.`;
  if (/how many overs|overs have|overs completed/i.test(q)) return `${s.overs} overs have been completed.`;
  if (/how many wickets|wickets have fallen/i.test(q)) return `${s.wickets} wicket${s.wickets===1?'':'s'} have fallen.`;
  if (/total|score|runs/i.test(q)) return `${s.runs}/${s.wickets} after ${s.overs} overs.`;
  return "I can't determine that from the available match data.";
}
export async function inningsSummary(balls) {
  if (!balls?.length) return {highlights:[],summary:'No innings data is available.'};
  const runs=balls.reduce((sum,b)=>sum+b.runs,0);
  const wickets=balls.filter(b=>b.wicket).length;
  const fours=balls.filter(b=>b.runs===4).length;
  const sixes=balls.filter(b=>b.runs===6).length;
  const legal=balls.filter(b=>b.legal).length;
  const overs=`${Math.floor(legal/6)}.${legal%6}`;
  const highlights=[
    `The innings reached ${runs}/${wickets} after ${overs} overs.`,
    `${fours} fours and ${sixes} sixes were scored.`,
    `${balls.filter(b=>b.wicket).length} wicket${wickets===1?'':'s'} fell across ${balls.length} deliveries.`,
  ];
  let summary=highlights.join(' ');
  if (process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY) {
    try {
      const text=(await generate(`Create exactly three short innings highlights from these verified facts only. Facts: ${JSON.stringify({runs,wickets,overs,fours,sixes,deliveries:balls.length})}`))?.trim();
      if(text) summary=text.slice(0,1200);
    } catch {}
  }
  return {highlights,summary};
}
