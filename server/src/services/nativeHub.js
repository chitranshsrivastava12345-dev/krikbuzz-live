export const nativeClients = new Map();
export function broadcastNativeBall(matchId, event) {
  for (const client of nativeClients.get(matchId) || []) {
    if (client.replaying) { client.buffer.push(event); continue; }
    if (event.seq > client.lastSeq && client.ws.readyState === 1) {
      client.ws.send(JSON.stringify(event));
      client.lastSeq = event.seq;
    }
  }
}
