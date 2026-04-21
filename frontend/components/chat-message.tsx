"use client"

import type { ChatResponsePayload } from "@/lib/chat-types"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

interface ChatMessageProps {
  role: "user" | "assistant"
  content: string
  response?: ChatResponsePayload
  isTyping?: boolean
}

const URL_REGEX = /(https?:\/\/[^\s]+)/g
const URL_MATCH_ONLY_REGEX = /^https?:\/\/[^\s]+$/

function isSafeExternalUrl(value: string) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  }
  catch {
    return false
  }
}

function LinkifiedText({ text }: { text: string }) {
  const lines = text.split("\n")

  return (
    <span className="whitespace-pre-wrap">
      {lines.map((line, lineIdx) => (
        <span key={`line-${lineIdx}`}>
          {line.split(URL_REGEX).map((part, partIdx) => {
            if (URL_MATCH_ONLY_REGEX.test(part) && isSafeExternalUrl(part)) {
              return (
                <a
                  key={`part-${lineIdx}-${partIdx}`}
                  href={part}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 text-primary"
                >
                  {part}
                </a>
              )
            }
            return <span key={`part-${lineIdx}-${partIdx}`}>{part}</span>
          })}
          {lineIdx < lines.length - 1 ? "\n" : null}
        </span>
      ))}
    </span>
  )
}

function SectionList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null
  }

  return (
    <section className="space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">{title}</p>
      <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
        {items.map(item => (
          <li key={item}>
            <LinkifiedText text={item} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function StructuredAssistantMessage({ response }: { response: ChatResponsePayload }) {
  const { answer } = response

  if (answer.schema === "specific") {
    return (
      <div className="space-y-4 text-sm">
        <section className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Summary</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            <LinkifiedText text={answer.summary} />
          </p>
        </section>

        <section className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Direct answer</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            <LinkifiedText text={answer.directAnswer} />
          </p>
        </section>

        {(answer.matchedCourses ?? []).length > 0 ? (
          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Matched courses</p>
            <div className="space-y-2">
              {(answer.matchedCourses ?? []).map((item, index) => (
                <div key={`${item.url}-${index}`} className="rounded-md border border-border bg-background/60 p-3 space-y-1">
                  <p className="text-sm font-medium text-foreground">{item.title}</p>
                  {item.institution ? <p className="text-xs text-muted-foreground">{item.institution}</p> : null}
                  <p className="text-sm text-muted-foreground">{item.whyRelevant}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <SectionList title="Eligibility notes" items={answer.eligibilityNotes ?? []} />
        <SectionList title="Prerequisite notes" items={answer.prerequisiteNotes ?? []} />
        <SectionList title="Deadline notes" items={answer.deadlineNotes ?? []} />
        <SectionList title="Recommendations" items={answer.recommendations ?? []} />

        {answer.courseLinks.length > 0 ? (
          <section className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Course links</p>
            <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
              {answer.courseLinks.map(link => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 text-primary"
                  >
                    {link.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-4 text-sm">
      <section className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Summary</p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          <LinkifiedText text={answer.summary} />
        </p>
      </section>

      {response.clarifyingQuestion ? (
        <section className="rounded-md border border-border bg-background/60 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Clarifying question</p>
          <p className="mt-1 text-sm text-muted-foreground">{response.clarifyingQuestion}</p>
        </section>
      ) : null}

      <SectionList title="Insights" items={answer.insights} />
      <SectionList title="Evidence stats" items={answer.evidenceStats ?? []} />
      <SectionList title="Quantitative highlights" items={answer.quantitativeHighlights ?? []} />
      <SectionList title="Patterns" items={answer.patterns} />

      {answer.interpretation ? (
        <section className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Interpretation</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            <LinkifiedText text={answer.interpretation} />
          </p>
        </section>
      ) : null}

      {answer.implication ? (
        <section className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Implication</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            <LinkifiedText text={answer.implication} />
          </p>
        </section>
      ) : null}

      <SectionList title="Recommendations" items={answer.recommendations} />
      <SectionList title="Strategic recommendations" items={answer.strategicRecommendations} />

      {(answer.decisionActions ?? []).length > 0 ? (
        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Decision actions</p>
          <div className="space-y-2">
            {(answer.decisionActions ?? []).map((item, index) => (
              <div key={`${item.entity}-${index}`} className="rounded-md border border-border bg-background/60 p-3 space-y-1">
                <p className="text-sm font-medium text-foreground">{item.entity}</p>
                <p className="text-sm text-muted-foreground"><strong>Observation:</strong> <LinkifiedText text={item.observation} /></p>
                <p className="text-sm text-muted-foreground"><strong>Implication:</strong> <LinkifiedText text={item.implication} /></p>
                <p className="text-sm text-muted-foreground"><strong>Action:</strong> <LinkifiedText text={item.action} /></p>
                {item.evidenceRef ? (
                  <p className="text-xs text-muted-foreground/80"><strong>Evidence:</strong> {item.evidenceRef}</p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {answer.courseLinks.length > 0 ? (
        <section className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">Course links</p>
          <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
            {answer.courseLinks.map(link => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 text-primary"
                >
                  {link.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

export function ChatMessage({ role, content, response, isTyping }: ChatMessageProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 p-4 rounded-lg",
        role === "user" ? "bg-secondary" : "bg-muted/50"
      )}
    >
      <p className="text-sm font-medium text-foreground">
        {role === "user" ? "You" : "Assistant"}
      </p>
      {isTyping
        ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              <span>{content}</span>
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/70 animate-bounce [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/70 animate-bounce [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/70 animate-bounce [animation-delay:300ms]" />
              </span>
            </div>
          )
        : role === "assistant" && response
        ? <StructuredAssistantMessage response={response} />
        : (
            <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
              {content}
            </p>
          )}
    </div>
  )
}
