// LLM for 한글 이름 (port of desktop core/llm.ts): Gemini or any
// OpenAI-compatible chat API, asked for JSON, which is dug out of whatever
// the model wraps it in (<think>, ``` fences, prose).
import type { Settings } from '../shared/types'
import { http } from './net'

export interface LlmImage {
  data: string // base64
  mime: string
}

const errorOf = (txt: string): string => {
  try {
    return JSON.parse(txt).error?.message ?? txt.slice(0, 300)
  } catch {
    return txt.slice(0, 300)
  }
}

// The first JSON object in the model's answer.
export function jsonOf(s: string): unknown {
  let t = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) t = fence[1].trim()
  const a = t.indexOf('{')
  const b = t.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('LLM 답에서 JSON을 찾지 못했습니다')
  return JSON.parse(t.slice(a, b + 1))
}

export const textJson = (s: Settings, prompt: string): Promise<unknown> => askJson(s, prompt, null)
export const visionJson = (s: Settings, image: LlmImage, prompt: string): Promise<unknown> => askJson(s, prompt, image)

async function askJson(s: Settings, prompt: string, image: LlmImage | null): Promise<unknown> {
  const key = (s.llmKeys[s.llmProvider] ?? '').trim()
  const model = s.llmModel.trim()
  if (!model) throw new Error('설정 → LLM에서 모델을 정해 주세요')
  if (!key && s.llmProvider !== 'ollama') throw new Error('설정 → LLM에서 API 키를 넣어 주세요')

  if (s.llmProvider === 'gemini') {
    const r = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      body: {
        contents: [{ parts: [...(image ? [{ inline_data: { mime_type: image.mime, data: image.data } }] : []), { text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          maxOutputTokens: 16000,
          // 2.5 Flash thinks by default: slower, and the budget eats the output
          ...(/gemini-2\.5-flash/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {})
        }
      }
    })
    if (r.status < 200 || r.status >= 300) throw new Error(`Gemini 실패 HTTP ${r.status}: ${errorOf(r.text)}`)
    const data = JSON.parse(r.text) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    return jsonOf(data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '')
  }

  const base = s.llmBaseUrl.trim().replace(/\/$/, '')
  if (!base) throw new Error('설정 → LLM에서 Base URL을 넣어 주세요')
  const r = await http(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
      // OpenRouter wants these (harmless for others)
      'HTTP-Referer': 'https://github.com/alterstare/Sorta',
      'X-Title': 'Sorta'
    },
    body: {
      model,
      temperature: 0,
      max_tokens: 16000,
      messages: [
        {
          role: 'user',
          content: image
            ? [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }
              ]
            : prompt
        }
      ]
    }
  })
  if (r.status < 200 || r.status >= 300) throw new Error(`LLM 실패 HTTP ${r.status}: ${errorOf(r.text)}`)
  const data = JSON.parse(r.text) as { choices?: { message?: { content?: string | { text?: string }[] } }[] }
  const content = data.choices?.[0]?.message?.content
  return jsonOf(Array.isArray(content) ? content.map((c) => c.text ?? '').join('') : String(content ?? ''))
}
