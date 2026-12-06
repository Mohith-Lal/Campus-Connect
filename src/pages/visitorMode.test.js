import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isVisitorApiPathAllowed } from '../api/client.js'
import {
  buildVisitorHistory,
  isVisitorPage,
  limitVisitorMessage,
  visitorAssistantErrorMessage,
  VISITOR_MESSAGE_LIMIT,
  VISITOR_PAGES,
  VISITOR_RATE_LIMIT_MESSAGE,
} from '../visitorMode.js'

test('visitor API guard permits only public paths with their public methods', () => {
  for (const path of ['/api/locations', '/locations?category=Facilities', '/api/locations/categories', '/public/events?limit=4']) {
    assert.equal(isVisitorApiPathAllowed(path, 'GET'), true, path)
  }
  assert.equal(isVisitorApiPathAllowed('/api/ai/public-chat', 'POST'), true)
  for (const path of ['/api/faculty', '/api/events', '/api/messages', '/api/ai/chat', '/api/locations/1']) {
    assert.equal(isVisitorApiPathAllowed(path, 'GET'), false, path)
  }
  assert.equal(isVisitorApiPathAllowed('/api/locations', 'POST'), false)
  assert.equal(isVisitorApiPathAllowed('/api/ai/public-chat', 'GET'), false)
})

test('visitor navigation is limited to Home, Campus Map, Events and Assistant', () => {
  assert.deepEqual(VISITOR_PAGES, ['Home', 'Campus Map', 'Events', 'Assistant'])
  assert.ok(VISITOR_PAGES.every(isVisitorPage))
  assert.equal(isVisitorPage('Faculty'), false)
  assert.equal(isVisitorPage('Announcements'), false)
  assert.equal(isVisitorPage('Settings'), false)
})

test('visitor assistant history uses only the latest four entries and 500 characters each', () => {
  const history = buildVisitorHistory([
    { role: 'user', content: 'old message' },
    { role: 'assistant', content: 'a'.repeat(700) },
    { role: 'user', content: 'second' },
    { role: 'assistant', content: 'third' },
    { role: 'user', content: 'failed', error: true },
    { role: 'assistant', content: 'fourth' },
    { role: 'user', content: 'fifth' },
  ])
  assert.deepEqual(history.map(({ content }) => content), [
    'a'.repeat(500), 'second', 'third', 'fourth', 'fifth',
  ].slice(-4))
  assert.ok(history.every(({ content }) => content.length <= 500))
})

test('visitor message input is limited to 300 characters', () => {
  assert.equal(VISITOR_MESSAGE_LIMIT, 300)
  assert.equal(limitVisitorMessage('x'.repeat(350)).length, 300)
  assert.equal(limitVisitorMessage('short message'), 'short message')
})

test('visitor 429 response maps to the visitor-specific message', () => {
  assert.equal(visitorAssistantErrorMessage({ status: 429, message: 'Visitor assistant limit reached' }), VISITOR_RATE_LIMIT_MESSAGE)
})
