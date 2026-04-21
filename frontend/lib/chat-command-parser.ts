import type { ChatRequestPayload, QueryMode } from "./chat-types"

type ParseResult = {
  cleanPrompt: string
  overrides: Partial<Omit<ChatRequestPayload, "prompt">>
  errors: string[]
}

function normalizeSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function parseInteger(raw: string) {
  const parsed = Number(raw)
  return Number.isInteger(parsed) ? parsed : null
}

export function parseInlineCommands(input: string): ParseResult {
  const errors: string[] = []
  const overrides: Partial<Omit<ChatRequestPayload, "prompt">> = {}
  let commandStripped = input

  commandStripped = commandStripped.replace(/\/mode\s+(broad|specific)\b/gi, (_match, mode: string) => {
    overrides.mode = mode.toLowerCase() as QueryMode
    return " "
  })

  commandStripped = commandStripped.replace(/\/topk\s+([^\s]+)/gi, (_match, rawTopK: string) => {
    const parsed = parseInteger(rawTopK)
    if (parsed == null || parsed < 1 || parsed > 50) {
      errors.push("`/topk` must be an integer from 1 to 50.")
      return " "
    }
    overrides.topK = parsed
    return " "
  })

  commandStripped = commandStripped.replace(/\/filter\s+[^\s]+/gi, () => {
    errors.push("`/filter` is no longer supported. Use `/mode` and `/topk`.")
    return " "
  })

  return {
    cleanPrompt: normalizeSpaces(commandStripped),
    overrides,
    errors,
  }
}
