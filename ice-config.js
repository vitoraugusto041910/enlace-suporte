function getIceServerConfiguration(environment = process.env) {
  const defaultIceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  const urls = (environment.ENLACE_TURN_URLS || '')
    .split(',')
    .map(url => url.trim())
    .filter(Boolean);
  if (!urls.length) return { iceServers: defaultIceServers, warning: null };

  const username = environment.ENLACE_TURN_USERNAME;
  const credential = environment.ENLACE_TURN_CREDENTIAL;
  const urlsAreValid = urls.every(url => /^turns?:[^,\s]+$/i.test(url));
  if (!urlsAreValid || typeof username !== 'string' || !username.length || username.length > 256 ||
      typeof credential !== 'string' || !credential.length || credential.length > 512) {
    return {
      iceServers: defaultIceServers,
      warning: 'Configuração TURN inválida; usando apenas STUN. Verifique ENLACE_TURN_URLS, ENLACE_TURN_USERNAME e ENLACE_TURN_CREDENTIAL.'
    };
  }

  return {
    iceServers: [...defaultIceServers, { urls, username, credential }],
    warning: null
  };
}

if (typeof module === 'object' && module.exports) module.exports = { getIceServerConfiguration };
