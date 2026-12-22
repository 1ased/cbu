import test from 'node:test'
import assert from 'node:assert/strict'
import { isAgentEndpointAllowed } from '../src/endpointPolicy.ts'

test('accepts HTTPS and loopback HTTP without insecure opt-in', () => {
    assert.equal(isAgentEndpointAllowed('https://model.example/v1'), true)
    assert.equal(isAgentEndpointAllowed('http://localhost:15375/v1'), true)
    assert.equal(isAgentEndpointAllowed('http://127.0.0.1:15375/v1'), true)
    assert.equal(isAgentEndpointAllowed('http://[::1]:15375/v1'), true)
})

test('requires explicit opt-in for remote HTTP endpoints', () => {
    assert.equal(isAgentEndpointAllowed('http://model.example/v1'), false)
    assert.equal(isAgentEndpointAllowed('http://model.example/v1', true), true)
})

test('rejects credentials and query data even with insecure opt-in', () => {
    assert.equal(isAgentEndpointAllowed('http://user:secret@model.example/v1', true), false)
    assert.equal(isAgentEndpointAllowed('http://model.example/v1?token=secret', true), false)
})
