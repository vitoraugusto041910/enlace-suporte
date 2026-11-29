(function (root) {
  function sum(rows, key) {
    let total = 0;
    let found = false;
    for (const row of rows) {
      if (Number.isFinite(row[key])) {
        total += row[key];
        found = true;
      }
    }
    return found ? total : null;
  }

  function summarizeMedia(rows, direction, kind) {
    const mediaRows = rows.filter(row =>
      row.type === `${direction}-rtp` && (row.kind || row.mediaType) === kind
    );
    if (!mediaRows.length) return null;

    return {
      bytes: sum(mediaRows, direction === 'inbound' ? 'bytesReceived' : 'bytesSent'),
      packets: sum(mediaRows, direction === 'inbound' ? 'packetsReceived' : 'packetsSent'),
      frames: sum(mediaRows, direction === 'inbound' ? 'framesReceived' : 'framesSent'),
      decoded: direction === 'inbound' ? sum(mediaRows, 'framesDecoded') : null,
      dropped: direction === 'inbound' ? sum(mediaRows, 'framesDropped') : null,
      fps: sum(mediaRows, 'framesPerSecond'),
      packetsLost: direction === 'inbound' ? sum(mediaRows, 'packetsLost') : null,
      jitter: direction === 'inbound' ? sum(mediaRows, 'jitter') : null
    };
  }

  function summarizePeerStats(report) {
    const rows = [...report.values()];
    const byId = new Map(rows.map(row => [row.id, row]));
    const transport = rows.find(row => row.type === 'transport' && row.selectedCandidatePairId);
    const pair = byId.get(transport?.selectedCandidatePairId) ||
      rows.find(row => row.type === 'candidate-pair' && (row.selected || (row.nominated && row.state === 'succeeded')));
    const candidateTypes = pair
      ? [byId.get(pair.localCandidateId)?.candidateType, byId.get(pair.remoteCandidateId)?.candidateType]
      : [];
    const route = candidateTypes.includes('relay')
      ? 'relay'
      : candidateTypes.some(type => type === 'srflx' || type === 'prflx')
        ? 'direct'
        : candidateTypes.includes('host') ? 'local' : 'unknown';

    return {
      route,
      roundTripTime: pair?.currentRoundTripTime ?? null,
      videoIn: summarizeMedia(rows, 'inbound', 'video'),
      videoOut: summarizeMedia(rows, 'outbound', 'video'),
      audioIn: summarizeMedia(rows, 'inbound', 'audio'),
      audioOut: summarizeMedia(rows, 'outbound', 'audio')
    };
  }

  const api = { summarizePeerStats };
  root.EnlaceMediaStats = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
