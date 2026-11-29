(function (root) {
  const peerIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const roomCodePattern = /^[A-Z]{3}[0-9]{4}$/;

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function hasOnlyKeys(value, allowed) {
    return Object.keys(value).every(key => allowed.includes(key));
  }

  function isValidRtcSignal(signal) {
    if (!isPlainObject(signal)) return false;
    if (signal.type === 'description') {
      return hasOnlyKeys(signal, ['type', 'description']) &&
        isPlainObject(signal.description) &&
        hasOnlyKeys(signal.description, ['type', 'sdp']) &&
        ['offer', 'answer'].includes(signal.description.type) &&
        typeof signal.description.sdp === 'string' &&
        signal.description.sdp.length > 0 &&
        signal.description.sdp.length <= 128 * 1024;
    }
    if (signal.type === 'candidate') {
      const candidate = signal.candidate;
      return hasOnlyKeys(signal, ['type', 'candidate']) &&
        isPlainObject(candidate) &&
        hasOnlyKeys(candidate, ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment']) &&
        typeof candidate.candidate === 'string' &&
        candidate.candidate.length <= 4096 &&
        (candidate.sdpMid === null || candidate.sdpMid === undefined ||
          (typeof candidate.sdpMid === 'string' && candidate.sdpMid.length <= 256)) &&
        (candidate.sdpMLineIndex === null || candidate.sdpMLineIndex === undefined ||
          (Number.isInteger(candidate.sdpMLineIndex) && candidate.sdpMLineIndex >= 0 && candidate.sdpMLineIndex <= 255)) &&
        (candidate.usernameFragment === null || candidate.usernameFragment === undefined ||
          (typeof candidate.usernameFragment === 'string' && candidate.usernameFragment.length <= 256));
    }
    return false;
  }

  function isValidSignalingMessage(message) {
    if (!isPlainObject(message) || typeof message.type !== 'string') return false;
    if (message.type === 'create' || message.type === 'join') {
      return hasOnlyKeys(message, ['type', 'roomCode']) &&
        typeof message.roomCode === 'string' && roomCodePattern.test(message.roomCode);
    }
    if (message.type === 'leave') return hasOnlyKeys(message, ['type']);
    if (message.type === 'kick') {
      return hasOnlyKeys(message, ['type', 'peerId']) &&
        typeof message.peerId === 'string' && peerIdPattern.test(message.peerId);
    }
    if (message.type === 'signal') {
      return hasOnlyKeys(message, ['type', 'to', 'signal']) &&
        typeof message.to === 'string' && peerIdPattern.test(message.to) && isValidRtcSignal(message.signal);
    }
    if (message.type === 'sharing-state') {
      return hasOnlyKeys(message, ['type', 'active', 'quality']) &&
        typeof message.active === 'boolean' &&
        (message.quality === undefined || ['standard', '1080p'].includes(message.quality));
    }
    if (message.type === 'screen-frame') {
      const maxLength = message.quality === '1080p' ? 480_000 : 80_000;
      return hasOnlyKeys(message, ['type', 'frameId', 'quality', 'data']) &&
        Number.isInteger(message.frameId) && message.frameId >= 0 && message.frameId <= 0xFFFFFFFF &&
        ['standard', '1080p'].includes(message.quality) &&
        typeof message.data === 'string' && message.data.length > 0 && message.data.length <= maxLength &&
        message.data.length % 4 === 0 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(message.data);
    }
    return false;
  }

  function isAuthorizedToKick(sender, targetPeerId) {
    return sender?.isCreator === true &&
      typeof targetPeerId === 'string' &&
      peerIdPattern.test(targetPeerId) &&
      sender.peerId !== targetPeerId;
  }

  const api = { isValidSignalingMessage, isAuthorizedToKick };
  root.EnlaceSignalingProtocol = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
