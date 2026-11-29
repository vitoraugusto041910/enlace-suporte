const test = require('node:test');
const assert = require('node:assert/strict');
const { isAuthorizedToKick, isValidSignalingMessage } = require('../signaling-protocol.js');

const peerId = 'c3b9ab17-1624-493e-9f4b-7ca3077ef7a2';

test('accepts supported room, WebRTC, sharing, and frame messages', () => {
  assert.equal(isValidSignalingMessage({ type: 'create', roomCode: 'ABC1234' }), true);
  assert.equal(isValidSignalingMessage({ type: 'join', roomCode: 'ABC1234' }), true);
  assert.equal(isValidSignalingMessage({
    type: 'signal',
    to: peerId,
    signal: { type: 'description', description: { type: 'offer', sdp: 'v=0' } }
  }), true);
  assert.equal(isValidSignalingMessage({
    type: 'signal',
    to: peerId,
    signal: { type: 'candidate', candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 } }
  }), true);
  assert.equal(isValidSignalingMessage({ type: 'sharing-state', active: true, quality: '1080p' }), true);
  assert.equal(isValidSignalingMessage({ type: 'screen-frame', frameId: 1, quality: 'standard', data: 'YWJj' }), true);
  assert.equal(isValidSignalingMessage({ type: 'kick', peerId }), true);
});

test('rejects malformed or oversized signaling payloads', () => {
  assert.equal(isValidSignalingMessage({ type: 'join', roomCode: 'abc1234' }), false);
  assert.equal(isValidSignalingMessage({ type: 'signal', to: 'not-a-peer', signal: {} }), false);
  assert.equal(isValidSignalingMessage({
    type: 'signal',
    to: peerId,
    signal: { type: 'description', description: { type: 'offer', sdp: 'x'.repeat(128 * 1024 + 1) } }
  }), false);
  assert.equal(isValidSignalingMessage({ type: 'sharing-state', active: 'true' }), false);
  assert.equal(isValidSignalingMessage({ type: 'screen-frame', frameId: -1, quality: 'standard', data: 'YWJj' }), false);
  assert.equal(isValidSignalingMessage({ type: 'kick', peerId: 'not-a-peer' }), false);
  assert.equal(isValidSignalingMessage({ type: 'leave', extra: 'unexpected' }), false);
  assert.equal(isValidSignalingMessage({ type: 'unexpected' }), false);
});

test('only the room creator can remove another participant', () => {
  assert.equal(isAuthorizedToKick({ isCreator: true, peerId: '4a3e18b2-3379-44f0-9140-6a0639245dd6' }, peerId), true);
  assert.equal(isAuthorizedToKick({ isCreator: false, peerId }, '4a3e18b2-3379-44f0-9140-6a0639245dd6'), false);
  assert.equal(isAuthorizedToKick({ isCreator: true, peerId }, peerId), false);
});
