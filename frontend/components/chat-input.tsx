"use client"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ArrowUp, ChevronDown, ChevronUp } from "lucide-react"
import { KeyboardEvent, useRef, useState } from "react"

interface ChatInputProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  mode: "auto" | "broad" | "specific"
  topK: string
  onModeChange: (value: "auto" | "broad" | "specific") => void
  onTopKChange: (value: string) => void
  onClearOptions: () => void
  isLoading?: boolean
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  mode,
  topK,
  onModeChange,
  onTopKChange,
  onClearOptions,
  isLoading,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [isHelpOpen, setIsHelpOpen] = useState(false)

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (value.trim() && !isLoading) {
        onSubmit()
      }
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <Select value={mode} onValueChange={(next) => onModeChange(next as "auto" | "broad" | "specific")}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Mode" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Mode: auto</SelectItem>
            <SelectItem value="broad">Mode: broad</SelectItem>
            <SelectItem value="specific">Mode: specific</SelectItem>
          </SelectContent>
        </Select>

        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={50}
          value={topK}
          onChange={(event) => onTopKChange(event.target.value)}
          placeholder="Top K (1-50)"
        />

      </div>

      <div className="flex items-center justify-between gap-2">
        <Collapsible open={isHelpOpen} onOpenChange={setIsHelpOpen} className="flex-1">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs">
              How to use options
              {isHelpOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground space-y-2">
            <p>
              <strong>TopK</strong> controls how many context matches the backend retrieves. Lower values are
              more focused; higher values include broader context.
            </p>
            <p>
              Mode and TopK are optional. Empty values are omitted from the request.
            </p>
            <p>
              Inline overrides for one message:
              {" "}
              <code>/mode specific</code>, <code>/topk 6</code>.
            </p>
          </CollapsibleContent>
        </Collapsible>

        <Button type="button" variant="outline" size="sm" className="h-8" onClick={onClearOptions}>
          Clear options
        </Button>
      </div>

      <div className="relative">
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Send a message..."
          className="min-h-[60px] max-h-[200px] resize-none pr-14 bg-secondary border-border focus-visible:ring-1 focus-visible:ring-ring"
          rows={1}
        />
        <Button
          onClick={onSubmit}
          disabled={!value.trim() || isLoading}
          size="icon"
          className="absolute right-2 bottom-2 h-8 w-8 rounded-full"
        >
          <ArrowUp className="h-4 w-4" />
          <span className="sr-only">Send message</span>
        </Button>
      </div>
    </div>
  )
}
