const test = require('node:test');
const assert = require('node:assert/strict');
const { getIceServerConfiguration } = require('../ice-config.js');

test('uses STUN alone when no TURN environment is configured', () => {
  assert.deepEqual(getIceServerConfiguration({}), {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    warning: null
  });
});

test('adds configured TURN URLs with credentials', () => {
  assert.deepEqual(getIceServerConfiguration({
    ENLACE_TURN_URLS: 'turn:turn.example.test:3478?transport=udp, turns:turn.example.test:5349',
    ENLACE_TURN_USERNAME: 'temporary-user',
    ENLACE_TURN_CREDENTIAL: 'temporary-secret'
  }), {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: ['turn:turn.example.test:3478?transport=udp', 'turns:turn.example.test:5349'],
        username: 'temporary-user',
        credential: 'temporary-secret'
      }
    ],
    warning: null
  });
});

test('rejects incomplete or non-TURN configuration instead of silently ignoring it', () => {
  const result = getIceServerConfiguration({
    ENLACE_TURN_URLS: 'https://turn.example.test',
    ENLACE_TURN_USERNAME: 'user',
    ENLACE_TURN_CREDENTIAL: 'secret'
  });
  assert.equal(result.iceServers.length, 1);
  assert.match(result.warning, /Configuração TURN inválida/);
});
