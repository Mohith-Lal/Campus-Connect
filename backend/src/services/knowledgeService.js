import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../knowledge')
const stopwords = new Set([
  'a', 'about', 'above', 'after', 'again', 'all', 'am', 'an', 'and', 'any', 'are', 'as',
  'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but',
  'by', 'can', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for',
  'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'me', 'more', 'most',
  'my', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'our', 'out',
  'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to',
  'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'who', 'why', 'will', 'with', 'you', 'your', 'teaches', 'teach', 'taught',
])

function tokenize(value) {
  return [...new Set((value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((token) => !stopwords.has(token)))]
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsWholeWord(value, token) {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(token)}([^\\p{L}\\p{N}]|$)`, 'iu').test(value)
}

function parseMarkdown(content, source) {
  const lines = content.split(/\r?\n/)
  const title = lines.find((line) => line.startsWith('# '))?.slice(2).trim() || source
  const tagsLine = lines.find((line) => /^Tags:\s*/i.test(line)) || ''
  const tags = tagsLine.trim()
  const audienceLine = lines.find((line) => /^Audience:\s*/i.test(line)) || ''
  const audience = /^Audience:\s*public\s*$/i.test(audienceLine.trim()) ? 'public' : 'private'
  const body = lines
    .filter((line) => !line.startsWith('# ') && !/^Tags:\s*/i.test(line) && !/^Audience:\s*/i.test(line))
    .join('\n')
    .trim()
  const headings = [...body.matchAll(/^##\s+(.+)\s*$/gm)]

  if (headings.length === 0) {
    return [{ source: title, title, heading: '', tags, audience, text: body }]
  }

  return headings.map((match, index) => {
    const start = match.index + match[0].length
    const end = headings[index + 1]?.index ?? body.length
    return {
      source: title,
      title,
      heading: match[1].trim(),
      tags,
      audience,
      text: body.slice(start, end).trim(),
    }
  })
}

function loadChunks(directory, logger) {
  let files
  try {
    files = readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md') && entry.name.toLowerCase() !== 'readme.md')
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right))
  } catch {
    logger.warn(`College knowledge folder is missing: ${directory}`)
    return []
  }

  if (files.length === 0) {
    logger.warn(`College knowledge folder is empty: ${directory}`)
    return []
  }

  const chunks = files.flatMap((file) => parseMarkdown(readFileSync(join(directory, file), 'utf8'), file))
  logger.info(`Loaded ${chunks.length} college knowledge chunks`)
  return chunks
}

export function createKnowledgeService(directory = defaultDirectory, logger = console) {
  const chunks = loadChunks(directory, logger)
  return {
    chunks,
    searchKnowledge(query, limit = 3, { audience = 'all' } = {}) {
      const tokens = tokenize(String(query || ''))
      if (tokens.length === 0) return []
      const minimumScore = 2.5
      return chunks
        .filter((chunk) => audience !== 'public' || chunk.audience === 'public')
        .map((chunk) => {
          let score = 0
          for (const token of tokens) {
            for (const [value, wholeWeight, partialWeight] of [
              [chunk.title, 8, 4],
              [chunk.heading, 7, 3.5],
              [chunk.tags, 6, 3],
              [chunk.text, 3, 1],
            ]) {
              const field = value.toLowerCase()
              if (containsWholeWord(field, token)) score += wholeWeight
              else if (field.includes(token)) score += partialWeight
            }
          }
          return { chunk, score }
        })
        .filter(({ score }) => score >= minimumScore)
        .sort((left, right) => right.score - left.score || left.chunk.source.localeCompare(right.chunk.source))
        .slice(0, Math.max(0, Math.min(20, Number(limit) || 0)))
        .map(({ chunk }) => ({ source: chunk.source, heading: chunk.heading, text: chunk.text.slice(0, 1200) }))
    },
  }
}

const knowledgeService = createKnowledgeService()

export function searchKnowledge(query, limit = 3, options = {}) {
  return knowledgeService.searchKnowledge(query, limit, options)
}

export const loadedKnowledgeChunks = knowledgeService.chunks.length
