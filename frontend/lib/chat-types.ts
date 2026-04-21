export type QueryMode = "broad" | "specific"

export type ChatRequestPayload = {
  prompt: string
  mode?: QueryMode
  topK?: number
}

export type CandidateDocument = {
  kind: "chunk" | "organizationBrief" | "themeBrief"
  id: string
  text: string
  metadata: Record<string, unknown>
  cosineScore: number
  metadataPrior: number
  finalScore: number
}

export type PortfolioPattern = {
  observation: string
  implication: string
  riskOrOpportunity: string
}

export type StrategicAnswer = {
  schema: "broad"
  summary: string
  insights: string[]
  patterns: string[]
  interpretation: string
  implication: string
  recommendations: string[]
  evidenceStats?: string[]
  quantitativeHighlights?: string[]
  marketStructure: string[]
  portfolioPatterns: PortfolioPattern[]
  decisionActions?: Array<{
    entity: string
    observation: string
    implication: string
    action: string
    evidenceRef?: string
  }>
  competitivePositioning: string[]
  gapsAndRisks: {
    gaps: string[]
    risks: string[]
  }
  strategicRecommendations: string[]
  courseLinks: Array<{
    title: string
    url: string
  }>
}

export type SpecificAnswer = {
  schema: "specific"
  summary: string
  directAnswer: string
  matchedCourses: Array<{
    title: string
    url: string
    institution?: string
    whyRelevant: string
  }>
  eligibilityNotes: string[]
  prerequisiteNotes: string[]
  deadlineNotes: string[]
  recommendations: string[]
  courseLinks: Array<{
    title: string
    url: string
  }>
}

export type ChatResponsePayload = {
  mode: QueryMode
  confidence: number
  clarifyingQuestion?: string
  context: {
    selectedCount: number
    candidates: CandidateDocument[]
  }
  answer: StrategicAnswer | SpecificAnswer
}

function pushSection(lines: string[], title: string, values: string[]) {
  if (values.length === 0) {
    return
  }

  lines.push("")
  lines.push(`${title}:`)
  for (const value of values) {
    lines.push(`- ${value}`)
  }
}

export function formatChatResponse(response: ChatResponsePayload) {
  const lines: string[] = []
  lines.push(response.answer.summary)

  if (response.clarifyingQuestion) {
    lines.push("")
    lines.push(`Clarifying question: ${response.clarifyingQuestion}`)
  }

  if (response.answer.schema === "specific") {
    lines.push("")
    lines.push(`Direct answer: ${response.answer.directAnswer}`)
    if (response.answer.matchedCourses.length > 0) {
      lines.push("")
      lines.push("Matched courses:")
      for (const row of response.answer.matchedCourses) {
        lines.push(`- ${row.title}: ${row.url} (${row.whyRelevant})`)
      }
    }
  }
  else {
    pushSection(lines, "Insights", response.answer.insights)
    pushSection(lines, "Evidence stats", response.answer.evidenceStats ?? [])
    pushSection(lines, "Quantitative highlights", response.answer.quantitativeHighlights ?? [])
    pushSection(lines, "Recommendations", response.answer.recommendations)
    pushSection(lines, "Strategic recommendations", response.answer.strategicRecommendations)
    if ((response.answer.decisionActions ?? []).length > 0) {
      lines.push("")
      lines.push("Decision actions:")
      for (const row of response.answer.decisionActions ?? []) {
        lines.push(`- ${row.entity}: ${row.observation} -> ${row.implication} -> ${row.action}`)
      }
    }
  }

  if (response.answer.courseLinks.length > 0) {
    lines.push("")
    lines.push("Course links:")
    for (const link of response.answer.courseLinks) {
      lines.push(`- ${link.title}: ${link.url}`)
    }
  }

  return lines.join("\n")
}
