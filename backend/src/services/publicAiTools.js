import { z } from 'zod'
import db from '../config/db.js'
import { searchKnowledge } from './knowledgeService.js'
import { listPublicEvents } from './publicEventsService.js'

const schemas = {
  searchCollegeInfo: z.object({ query: z.string().trim().min(2).max(200) }).strict(),
  searchCampusLocations: z.object({ query: z.string().trim().max(100).optional().default('') }).strict(),
  getPublicEvents: z.object({ limit: z.number().int().min(1).max(20).optional().default(10) }).strict(),
}

export const publicAiToolDefinitions = [
  {
    type: 'function',
    function: {
      name: 'searchCollegeInfo',
      description: 'Search information explicitly approved for public visitors.',
      parameters: {
        type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 200 } },
        required: ['query'], additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchCampusLocations',
      description: 'Search public campus places and whether they are on the map.',
      parameters: {
        type: 'object', properties: { query: { type: 'string', maxLength: 100 } },
        required: [], additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getPublicEvents',
      description: 'List upcoming public campus events.',
      parameters: {
        type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 20 } },
        required: [], additionalProperties: false,
      },
    },
  },
]

const allowedNames = new Set(publicAiToolDefinitions.map(({ function: tool }) => tool.name))

export async function executePublicAiTool(name, rawArguments, { now = new Date() } = {}) {
  if (!allowedNames.has(name)) return { error: 'Tool is not available to visitors' }
  let args
  try {
    args = schemas[name].parse(rawArguments)
  } catch {
    return { error: 'Invalid arguments for tool' }
  }

  if (name === 'searchCollegeInfo') {
    const results = searchKnowledge(args.query, 3, { audience: 'public' })
    return results.length ? { results } : { results: [], note: 'No matching public information found' }
  }
  if (name === 'searchCampusLocations') {
    const query = `%${args.query}%`
    const rows = db.prepare(`
      SELECT id, name, category, description, latitude, longitude FROM campus_locations
      WHERE is_active = 1 AND (? = '%%' OR name LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE OR description LIKE ? COLLATE NOCASE)
      ORDER BY name COLLATE NOCASE LIMIT 15
    `).all(query, query, query, query)
    return rows.map(({ latitude, longitude, ...location }) => ({
      ...location,
      onMap: latitude !== null && longitude !== null,
    }))
  }
  if (name === 'getPublicEvents') return listPublicEvents({ limit: args.limit, now })
  return { error: 'Tool is not available to visitors' }
}

export function isPublicAiTool(name) {
  return allowedNames.has(name)
}
