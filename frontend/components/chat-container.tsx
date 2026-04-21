"use client"

import { useState } from "react"
import { parseInlineCommands } from "@/lib/chat-command-parser"
import { type ChatRequestPayload, type ChatResponsePayload } from "@/lib/chat-types"
import { ChatMessage } from "./chat-message"
import { ChatInput } from "./chat-input"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  response?: ChatResponsePayload
}

const API_URL = "http://localhost:3001/api/v1/chat"

function toOptionalNumber(value: string) {
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    return null
  }
  return parsed
}

export function ChatContainer() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [mode, setMode] = useState<"auto" | "broad" | "specific">("auto")
  const [topK, setTopK] = useState("")

  const handleClearOptions = () => {
    setMode("auto")
    setTopK("")
  }

  const handleSubmit = async () => {
    if (!input.trim()) return

    const rawInput = input.trim()
    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: rawInput,
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    const commandResult = parseInlineCommands(rawInput)
    if (commandResult.errors.length > 0) {
      const assistantMessage: Message = {
        id: `${Date.now()}-command-error`,
        role: "assistant",
        content: `I couldn't apply those inline instructions:\n- ${commandResult.errors.join("\n- ")}`,
      }
      setMessages((prev) => [...prev, assistantMessage])
      setIsLoading(false)
      return
    }

    const cleanPrompt = commandResult.cleanPrompt.trim()
    if (!cleanPrompt) {
      const assistantMessage: Message = {
        id: `${Date.now()}-empty-prompt`,
        role: "assistant",
        content: "Please include a prompt message after inline commands.",
      }
      setMessages((prev) => [...prev, assistantMessage])
      setIsLoading(false)
      return
    }

    const parsedTopK = toOptionalNumber(topK)
    if (parsedTopK === null || (typeof parsedTopK === "number" && (!Number.isInteger(parsedTopK) || parsedTopK < 1 || parsedTopK > 50))) {
      const assistantMessage: Message = {
        id: `${Date.now()}-topk-error`,
        role: "assistant",
        content: "Top K must be an integer from 1 to 50.",
      }
      setMessages((prev) => [...prev, assistantMessage])
      setIsLoading(false)
      return
    }

    const payload: ChatRequestPayload = {
      prompt: cleanPrompt,
      mode: mode === "auto" ? undefined : mode,
      topK: parsedTopK ?? undefined,
    }

    if (commandResult.overrides.mode) {
      payload.mode = commandResult.overrides.mode
    }
    if (typeof commandResult.overrides.topK === "number") {
      payload.topK = commandResult.overrides.topK
    }
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const body = await response.text()
        throw new Error(body || `Request failed with status ${response.status}`)
      }

      const data = (await response.json()) as ChatResponsePayload
      const assistantMessage: Message = {
        id: `${Date.now()}-assistant`,
        role: "assistant",
        content: data.answer.summary,
        response: data,
      }
      setMessages((prev) => [...prev, assistantMessage])
    }
    catch (error) {
      const assistantMessage: Message = {
        id: `${Date.now()}-error`,
        role: "assistant",
        content: error instanceof Error
          ? `Request failed: ${error.message}`
          : "Request failed unexpectedly.",
      }
      setMessages((prev) => [...prev, assistantMessage])
    }
    finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-screen bg-background">
      <header className="px-4 py-3 border-b border-border">
        <h1 className="text-lg font-medium text-foreground">Chat</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((message) => (
          <ChatMessage
            key={message.id}
            role={message.role}
            content={message.content}
            response={message.response}
          />
        ))}
        {isLoading ? (
          <ChatMessage
            key="assistant-typing"
            role="assistant"
            content="Analyzing your request"
            isTyping
          />
        ) : null}
      </div>

      <div className="border-t border-border p-4">
        <ChatInput
          value={input}
          onChange={setInput}
          onSubmit={handleSubmit}
          mode={mode}
          topK={topK}
          onModeChange={setMode}
          onTopKChange={setTopK}
          onClearOptions={handleClearOptions}
          isLoading={isLoading}
        />
      </div>
    </div>
  )
}
