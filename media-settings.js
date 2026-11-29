(function (root) {
  function getScreenShareSettings(quality = 'standard') {
    const highQuality = quality === '1080p';
    return {
      video: {
        width: highQuality ? { ideal: 1920, max: 1920 } : { ideal: 1280, max: 1600 },
        height: highQuality ? { ideal: 1080, max: 1080 } : { ideal: 720, max: 900 },
        frameRate: { ideal: 30, max: 30 }
      },
      maxBitrate: highQuality ? 3_500_000 : 1_500_000,
      maxFramerate: 30,
      fallbackInterval: highQuality ? 333 : 200,
      maxFrameBytes: highQuality ? 350_000 : 56_000
    };
  }

  const api = { getScreenShareSettings };
  root.EnlaceMediaSettings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
