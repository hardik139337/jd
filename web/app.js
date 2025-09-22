const els = {

  video: document.getElementById('video'),
  start: document.getElementById('startBtn'),
  stop: document.getElementById('stopBtn'),
  restart: document.getElementById('restartBtn'),
};

let ws = null, pc = null, sessionId = null, handleId = null, keepaliveTimer = null;

const tx = () => Math.random().toString(36).slice(2);

function log(msg) { }
function setStatus(text, cls = 'info') { }
function setButtons(active) { els.start.disabled = active; els.stop.disabled = !active; }

function send(msg) { if (!ws || ws.readyState !== WebSocket.OPEN) return; msg.transaction = tx(); ws.send(JSON.stringify(msg)); }

function startKeepalive() { stopKeepalive(); keepaliveTimer = setInterval(() => { if (sessionId) send({ janus: 'keepalive', session_id: sessionId }); }, 25000); }
function stopKeepalive() { if (keepaliveTimer) clearInterval(keepaliveTimer), keepaliveTimer = null; }

async function start() {
  if (ws && ws.readyState === WebSocket.OPEN) { return; }

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${location.hostname}:8188/janus`;



  ws = new WebSocket(wsUrl, 'janus-protocol');

  ws.onopen = () => { send({ janus: 'create' }); startKeepalive(); };

  ws.onmessage = async ev => {
    const msg = JSON.parse(ev.data);

    if (msg.janus === 'success' && msg.data?.id && !sessionId) {
      sessionId = msg.data.id;
      send({ janus: 'attach', session_id: sessionId, plugin: 'janus.plugin.streaming' });

    } else if (msg.janus === 'success' && msg.data?.id && sessionId && !handleId) {
      handleId = msg.data.id;
      send({ janus: 'message', session_id: sessionId, handle_id: handleId, body: { request: 'watch', id: 1 } });

    } else if (msg.jsep?.type === 'offer') {
      await handleOffer(msg.jsep);

    } else if (msg.janus === 'error') {

    }
  };

  ws.onerror = () => { };
  ws.onclose = () => {
    stopKeepalive(); ws = null;
  };
}

async function handleOffer(jsep) {


  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });

  pc.ontrack = e => { els.video.srcObject = e.streams[0]; setButtons(true); };

  pc.onicecandidate = e => {
    if (!sessionId || !handleId) return;
    if (e.candidate) {
      send({
        janus: 'trickle', session_id: sessionId, handle_id: handleId,
        candidate: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex }
      });
    } else {
      send({ janus: 'trickle', session_id: sessionId, handle_id: handleId, candidate: { completed: true } });
    }
  };

  await pc.setRemoteDescription(jsep);
  const ans = await pc.createAnswer();
  await pc.setLocalDescription(ans);
  send({ janus: 'message', session_id: sessionId, handle_id: handleId, body: { request: 'start' }, jsep: pc.localDescription });
}

function stopAll() {
  if (pc) { try { pc.close(); } catch { } pc = null; }
  if (ws) { try { ws.close(); } catch { } ws = null; }
  stopKeepalive();
  els.video.srcObject = null; sessionId = null; handleId = null;
  setButtons(false);
}

els.start.onclick = start;
els.stop.onclick = stopAll;
els.restart.onclick = () => { stopAll(); setTimeout(start, 800); };


window.addEventListener('load', () => setTimeout(start, 800));