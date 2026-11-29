const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizePeerStats } = require('../media-stats.js');

test('summarizes inbound and outbound media and detects a TURN relay route', () => {
  const report = new Map([
    ['transport', { id: 'transport', type: 'transport', selectedCandidatePairId: 'pair' }],
    ['pair', { id: 'pair', type: 'candidate-pair', localCandidateId: 'local', remoteCandidateId: 'remote', currentRoundTripTime: 0.045 }],
    ['local', { id: 'local', type: 'local-candidate', candidateType: 'relay' }],
    ['remote', { id: 'remote', type: 'remote-candidate', candidateType: 'srflx' }],
    ['video-in', { id: 'video-in', type: 'inbound-rtp', kind: 'video', bytesReceived: 1200, framesReceived: 40, framesDecoded: 38, framesDropped: 2, framesPerSecond: 24 }],
    ['audio-out', { id: 'audio-out', type: 'outbound-rtp', kind: 'audio', bytesSent: 500, packetsSent: 20 }]
  ]);

  assert.deepEqual(summarizePeerStats(report), {
    route: 'relay',
    roundTripTime: 0.045,
    videoIn: { bytes: 1200, packets: null, frames: 40, decoded: 38, dropped: 2, fps: 24, packetsLost: null, jitter: null },
    videoOut: null,
    audioIn: null,
    audioOut: { bytes: 500, packets: 20, frames: null, decoded: null, dropped: null, fps: null, packetsLost: null, jitter: null }
  });
});

test('returns unknown route and missing metrics when no peer statistics are available', () => {
  assert.deepEqual(summarizePeerStats(new Map()), {
    route: 'unknown',
    roundTripTime: null,
    videoIn: null,
    videoOut: null,
    audioIn: null,
    audioOut: null
  });
});
