/* ===========================================================
   EMPIRE LANE — networking (PeerJS, no server)
   Star topology: host holds one connection to each guest.
=========================================================== */
const Net = (() => {
  let peer = null;
  let hosting = false;
  let hostConn = null;          // guest's single connection up to the host
  const connections = new Map(); // host: connId -> DataConnection

  let onData = null;
  let onErrorCb = null;
  let onConnChangeCb = null;
  let onHostCloseCb = null;

  function randomCode(){
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for(let i=0;i<5;i++) s += letters[Math.floor(Math.random()*letters.length)];
    return s;
  }

  function hostRoom({ onOpen, onData: dataHandler, onConnChange, onError }){
    hosting = true;
    onData = dataHandler; onConnChangeCb = onConnChange; onErrorCb = onError;
    const code = "EL-" + randomCode();
    peer = new Peer(code, { debug: 0 });

    peer.on("open", id => onOpen && onOpen(id));
    peer.on("error", err => onErrorCb && onErrorCb(err));
    peer.on("connection", conn => {
      connections.set(conn.peer, conn);
      conn.on("data", data => onData && onData(data, conn.peer));
      conn.on("close", () => { connections.delete(conn.peer); onConnChangeCb && onConnChangeCb("left", conn.peer); });
      conn.on("open", () => onConnChangeCb && onConnChangeCb("joined", conn.peer));
    });
    return code;
  }

  function joinRoom(code, { onOpen, onData: dataHandler, onError, onHostClose }){
    hosting = false;
    onData = dataHandler; onErrorCb = onError; onHostCloseCb = onHostClose;
    peer = new Peer({ debug: 0 });

    peer.on("open", id => {
      hostConn = peer.connect(code.trim(), { reliable: true });
      hostConn.on("open", () => onOpen && onOpen(id));
      hostConn.on("data", data => onData && onData(data));
      hostConn.on("close", () => onHostCloseCb && onHostCloseCb());
      hostConn.on("error", err => onErrorCb && onErrorCb(err));
    });
    peer.on("error", err => onErrorCb && onErrorCb(err));
  }

  function broadcast(msg){
    connections.forEach(conn => { if(conn.open) conn.send(msg); });
  }
  function sendTo(connId, msg){
    const c = connections.get(connId);
    if(c && c.open) c.send(msg);
  }
  function sendToHost(msg){
    if(hostConn && hostConn.open) hostConn.send(msg);
  }
  function myId(){ return peer ? peer.id : null; }
  function connIds(){ return [...connections.keys()]; }
  function teardown(){
    try{ if(peer) peer.destroy(); }catch(e){}
    peer = null; hostConn = null; connections.clear();
  }

  return {
    hostRoom, joinRoom, broadcast, sendTo, sendToHost, myId, connIds, teardown,
    get isHost(){ return hosting; }
  };
})();
