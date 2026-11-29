const test = require('node:test');
const assert = require('node:assert/strict');
const { getScreenShareSettings } = require('../media-settings.js');

test('standard sharing is capped to 720p at a stable 30 FPS', () => {
  assert.deepEqual(getScreenShareSettings('standard'), {
    video: {
      width: { ideal: 1280, max: 1600 },
      height: { ideal: 720, max: 900 },
      frameRate: { ideal: 30, max: 30 }
    },
    maxBitrate: 1_500_000,
    maxFramerate: 30,
    fallbackInterval: 200,
    maxFrameBytes: 56_000
  });
});

test('high quality sharing keeps 1080p with bounded bitrate and fallback rate', () => {
  assert.deepEqual(getScreenShareSettings('1080p'), {
    video: {
      width: { ideal: 1920, max: 1920 },
      height: { ideal: 1080, max: 1080 },
      frameRate: { ideal: 30, max: 30 }
    },
    maxBitrate: 3_500_000,
    maxFramerate: 30,
    fallbackInterval: 333,
    maxFrameBytes: 350_000
  });
});

test('unknown quality values use the standard profile', () => {
  assert.deepEqual(getScreenShareSettings('unknown'), getScreenShareSettings('standard'));
});
