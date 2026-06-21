/* ===========================================================
   EMPIRE LANE — game engine
   Host-authoritative model over PeerJS. The host's browser
   runs all game logic; every other client renders whatever
   state the host broadcasts and sends back action requests
   for the seat(s) it controls.
=========================================================== */
(function(){
"use strict";

/* ---------------------------------------------------------
   BOARD DATA
--------------------------------------------------------- */
const GROUP_COLORS = {
  brown:"var(--g-brown)", skyblue:"var(--g-skyblue)", magenta:"var(--g-magenta)",
  orange:"var(--g-orange)", red:"var(--g-red)", yellow:"var(--g-yellow)",
  green:"var(--g-green)", blue:"var(--g-blue)"
};
const HOUSE_MULT = [1, 5, 15, 30, 45, 60];
const STATION_RENTS = [0, 25, 50, 100, 200];

function mkProperty(name, price, group, icon){
  const baseRent = Math.round(price * 0.08);
  return { name, type:"property", price, group, icon: icon||"🏢", baseRent,
           houseCost: Math.round(price*0.5), owner:null, houses:0 };
}
function mkStation(name, price){ return { name, type:"station", price, icon:"🚉", owner:null }; }
function mkUtility(name, price){ return { name, type:"utility", price, icon:"💡", owner:null }; }
function mkTax(name, amount){ return { name, type:"tax", amount, icon:"📜" }; }
function mkCard(deck){ return { name: deck==="fortune" ? "Fortune" : "Risk", type:"card-"+deck, icon: deck==="fortune"?"★":"⚠" }; }
function mkCorner(name, kind, icon){ return { name, type:"corner", kind, icon }; }

const BOARD_TEMPLATE = [
  mkCorner("Empire Lane", "go", "🚀"),
  mkProperty("Riverside Market", 60, "brown", "🏚️"),
  mkCard("fortune"),
  mkProperty("Old Town Bazaar", 80, "brown", "🏚️"),
  mkTax("Income Levy", 200),
  mkStation("Central Station", 150),
  mkProperty("Harbor Quay", 100, "skyblue", "🏠"),
  mkCard("risk"),
  mkProperty("Lighthouse Point", 100, "skyblue", "🏠"),
  mkProperty("Fisherman's Wharf", 120, "skyblue", "🏠"),
  mkCorner("County Jail", "jail", "⛓️"),
  mkProperty("Maple Street", 140, "magenta", "🏡"),
  mkUtility("Power Grid Co.", 150),
  mkProperty("Cedar Court", 140, "magenta", "🏡"),
  mkProperty("Birch Plaza", 160, "magenta", "🏡"),
  mkStation("North Yard", 150),
  mkProperty("Sunset Boulevard", 180, "orange", "🏢"),
  mkCard("fortune"),
  mkProperty("Palm Avenue", 180, "orange", "🏢"),
  mkProperty("Desert Springs", 200, "orange", "🏢"),
  mkCorner("Founders' Park", "parking", "🌳"),
  mkProperty("Crimson Heights", 220, "red", "🏰"),
  mkCard("risk"),
  mkProperty("Ruby Junction", 220, "red", "🏰"),
  mkProperty("Garnet Row", 240, "red", "🏰"),
  mkStation("Harbor Rail", 150),
  mkProperty("Goldfield", 260, "yellow", "🏬"),
  mkProperty("Amber Terrace", 260, "yellow", "🏬"),
  mkUtility("Waterworks Co.", 150),
  mkProperty("Sunflower Square", 280, "yellow", "🏬"),
  mkCorner("Go to Jail", "gotojail", "🚔"),
  mkProperty("Emerald Towers", 300, "green", "🏙️"),
  mkProperty("Jade Gardens", 300, "green", "🏙️"),
  mkCard("fortune"),
  mkProperty("Park Royale", 320, "green", "🏙️"),
  mkStation("Union Terminal", 150),
  mkCard("risk"),
  mkTax("Luxury Levy", 100),
  mkProperty("Sapphire Heights", 350, "blue", "🏛️"),
  mkProperty("Diamond Crest", 400, "blue", "🏛️"),
];

const GROUP_MEMBERS = {};
BOARD_TEMPLATE.forEach((t,i) => { if(t.type==="property"){ (GROUP_MEMBERS[t.group] = GROUP_MEMBERS[t.group] || []).push(i); } });

function freshBoard(){
  return BOARD_TEMPLATE.map(t => ({...t, owner:null, houses: t.type==="property" ? 0 : undefined}));
}

/* ---------------------------------------------------------
   CARD DECKS
--------------------------------------------------------- */
const FORTUNE_CARDS = [
  { text:"Your startup gets acquihired. Collect $150.", effect:{type:"cash", amount:150} },
  { text:"A glowing review goes viral. Collect $100.", effect:{type:"cash", amount:100} },
  { text:"Dividends from a forgotten investment arrive. Collect $80 from every rival.", effect:{type:"collectFromEach", amount:80} },
  { text:"You're named Tycoon of the Quarter. Collect $200.", effect:{type:"cash", amount:200} },
  { text:"A rival licenses your idea. Collect $120.", effect:{type:"cash", amount:120} },
  { text:"Tax rebate processed. Collect $60.", effect:{type:"cash", amount:60} },
  { text:"Advance straight to Empire Lane and collect $200.", effect:{type:"moveTo", dest:0} },
  { text:"An old favor is finally called in. Keep this Get-Out-of-Jail card until needed.", effect:{type:"getOutOfJail"} },
  { text:"A landslide vote names you Chair of Commerce. Advance to Founders' Park.", effect:{type:"moveTo", dest:20} },
  { text:"Crowdfunding exceeds its goal. Collect $90.", effect:{type:"cash", amount:90} },
  { text:"You win a logo design contest. Collect $50.", effect:{type:"cash", amount:50} },
  { text:"Inheritance from a distant uncle's vending-machine empire. Collect $180.", effect:{type:"cash", amount:180} },
];
const RISK_CARDS = [
  { text:"A warehouse fire damages your inventory. Pay $100.", effect:{type:"cash", amount:-100} },
  { text:"The board orders a safety audit. Pay $40 per house and $115 per hotel you own.", effect:{type:"repairs", house:40, hotel:115} },
  { text:"Your rival's lawyers find a loophole. Pay $150.", effect:{type:"cash", amount:-150} },
  { text:"A surprise audit costs you. Pay $75.", effect:{type:"cash", amount:-75} },
  { text:"Go directly to County Jail. Do not pass Empire Lane.", effect:{type:"jail"} },
  { text:"You're fined for late filings. Pay $80.", effect:{type:"cash", amount:-80} },
  { text:"A charity gala you can't skip. Pay $60 to every rival.", effect:{type:"payEach", amount:60} },
  { text:"Move back three spaces to inspect a supply chain issue.", effect:{type:"moveRelative", steps:-3} },
  { text:"A server outage costs you a contract. Pay $120.", effect:{type:"cash", amount:-120} },
  { text:"You owe back taxes from last fiscal year. Pay $100.", effect:{type:"cash", amount:-100} },
  { text:"Your yacht needs repairs. Pay $90.", effect:{type:"cash", amount:-90} },
  { text:"A whistleblower costs you dearly. Pay $130.", effect:{type:"cash", amount:-130} },
];

let fortuneDeck = [], riskDeck = [];
function shuffledCopy(arr){ const a=arr.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function drawCard(deck){
  if(deck==="fortune"){ if(!fortuneDeck.length) fortuneDeck = shuffledCopy(FORTUNE_CARDS); return fortuneDeck.pop(); }
  if(!riskDeck.length) riskDeck = shuffledCopy(RISK_CARDS); return riskDeck.pop();
}

const COLOR_PALETTE = [
  {hex:"#c9384b", name:"Ruby"}, {hex:"#2c5f8a", name:"Sapphire"},
  {hex:"#3f8a52", name:"Emerald"}, {hex:"#c9a227", name:"Brass"},
  {hex:"#8a4ec1", name:"Amethyst"}, {hex:"#d8792c", name:"Copper"},
];

function fmt(n){ return (n<0?"-$":"$") + Math.abs(Math.round(n)).toLocaleString(); }
function wait(ms){ return new Promise(r => setTimeout(r, ms)); }

/* ---------------------------------------------------------
   GRID POSITION MAPPING (11x11 perimeter)
--------------------------------------------------------- */
function gridPos(i){
  if(i===0) return {row:11,col:11};
  if(i<=9) return {row:11, col:11-i};
  if(i===10) return {row:11,col:1};
  if(i<=19) return {row:11-(i-10), col:1};
  if(i===20) return {row:1,col:1};
  if(i<=29) return {row:1, col:1+(i-20)};
  if(i===30) return {row:1,col:11};
  return {row:1+(i-30), col:11};
}
function tileSide(i){
  if(i===0||i===10||i===20||i===30) return "corner";
  if(i<=9) return "bottom";
  if(i<=19) return "left";
  if(i<=29) return "top";
  return "right";
}

/* ---------------------------------------------------------
   DOM REFS
--------------------------------------------------------- */
const $ = sel => document.querySelector(sel);
const screens = {
  home: $("#screen-home"), lobby: $("#screen-lobby"), game: $("#screen-game"),
};
function showScreen(name){
  Object.values(screens).forEach(s => s.classList.remove("is-active"));
  screens[name].classList.add("is-active");
}

const boardEl = $("#board");
const playersPanelEl = $("#players-panel");
const logBodyEl = $("#log-body");
const turnBannerName = $("#turn-banner-name");
const turnBannerLabel = $("#turn-banner-label");
const dieEls = [$("#die1"), $("#die2")];
const actionStack = $("#action-stack");
const modalBackdrop = $("#modal-backdrop");
const connDot = $("#conn-dot");

let tokensLayer = null;
let tileEls = [];
let boardShellBuilt = false;

/* ---------------------------------------------------------
   LOCAL SESSION VARS
--------------------------------------------------------- */
let myDisplayName = "Player";
let lobby = null;            // {code, fastRule, seats:[{name,color,isAI,claimedByConnId}]}
let state = null;            // authoritative game state (mirrored on guests)
let mySeatIds = new Set();
let lastLogSeq = 0;
let lastDiceSeq = 0;
let lastCardSeq = 0;
let prevMoney = {};
let gameOverShown = false;
let lastOpenPropertyReq = null;

/* ===========================================================
   HOME SCREEN
=========================================================== */
document.querySelectorAll(".tabbtn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tabbtn").forEach(b => b.setAttribute("aria-selected","false"));
    btn.setAttribute("aria-selected","true");
    $("#pane-host").hidden = btn.dataset.tab !== "host";
    $("#pane-join").hidden = btn.dataset.tab !== "join";
  });
});

$("#btn-create-room").addEventListener("click", () => {
  myDisplayName = ($("#host-name").value || "Host").trim() || "Host";
  document.body.classList.remove("role-guest");
  document.body.classList.add("role-host");

  const code = Net.hostRoom({
    onOpen: () => {
      lobby = { code, fastRule:false, seats: defaultSeats(2) };
      lobby.seats[0].name = myDisplayName;
      showScreen("lobby");
      renderLobby();
    },
    onData: hostOnData,
    onConnChange: () => broadcastLobby(),
    onError: err => { alert("Could not open a table: " + (err && err.type ? err.type : err)); }
  });
});

$("#btn-join-room").addEventListener("click", () => {
  myDisplayName = ($("#join-name").value || "Player").trim() || "Player";
  const code = ($("#join-code").value || "").trim().toUpperCase();
  if(!code){ $("#join-status").textContent = "Enter a room code first."; return; }
  document.body.classList.remove("role-host");
  document.body.classList.add("role-guest");
  $("#join-status").textContent = "Connecting…";

  Net.joinRoom(code, {
    onOpen: () => {
      Net.sendToHost({ type:"join", name: myDisplayName });
      $("#join-status").textContent = "Connected. Pick your seat in the lobby.";
      showScreen("lobby");
    },
    onData: guestOnData,
    onError: err => { $("#join-status").textContent = "Couldn't reach that table. Check the room code and try again."; },
    onHostClose: () => { alert("The host closed the table."); location.reload(); }
  });
});

function defaultSeats(n){
  const seats = [];
  for(let i=0;i<n;i++) seats.push({ name:"Player "+(i+1), color: COLOR_PALETTE[i%COLOR_PALETTE.length].hex, isAI:false, claimedByConnId:null });
  return seats;
}

/* ===========================================================
   LOBBY — shared render, host vs guest behaviors
=========================================================== */
function broadcastLobby(){
  renderLobby();
  if(Net.isHost) Net.broadcast({ type:"lobby", lobby });
}

document.querySelectorAll("#lobby-count-control .count-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    if(!Net.isHost || !lobby) return;
    const n = +btn.dataset.count;
    const seats = lobby.seats.slice(0, n);
    while(seats.length < n) seats.push({ name:"Player "+(seats.length+1), color: COLOR_PALETTE[seats.length%COLOR_PALETTE.length].hex, isAI:false, claimedByConnId:null });
    lobby.seats = seats;
    broadcastLobby();
  });
});

$("#toggle-fast").addEventListener("change", e => {
  if(!Net.isHost || !lobby) return;
  lobby.fastRule = e.target.checked;
  broadcastLobby();
});

$("#btn-start-game").addEventListener("click", () => {
  if(!Net.isHost || !lobby) return;
  startGameAsHost();
});

function renderLobby(){
  if(!lobby) return;
  $("#room-code-text").textContent = lobby.code;
  $("#toggle-fast").checked = !!lobby.fastRule;
  document.querySelectorAll("#lobby-count-control .count-btn").forEach(b => {
    b.setAttribute("aria-pressed", String(+b.dataset.count === lobby.seats.length));
  });

  const wrap = $("#lobby-seats");
  wrap.innerHTML = "";
  lobby.seats.forEach((seat, i) => {
    const isMine = !Net.isHost && seat.claimedByConnId === Net.myId();
    const statusText = seat.isAI ? "House (AI)" : (seat.claimedByConnId ? (isMine ? "You" : "Claimed") : "Open seat");
    const row = document.createElement("div");
    row.className = "seat-row";
    row.innerHTML = `
      <span class="swatch" style="background:${seat.color}">${(seat.name||"P").charAt(0).toUpperCase()}</span>
      <div class="seat-main">
        <span>${seat.name || "Player "+(i+1)}</span>
        <span class="seat-status">${statusText}</span>
        <div class="seat-color-row" data-editable="${Net.isHost || isMine}">
          ${COLOR_PALETTE.map(c => `<button class="color-dot" data-seat="${i}" data-hex="${c.hex}" aria-pressed="${c.hex===seat.color}" title="${c.name}"></button>`).join("")}
        </div>
      </div>
      <div class="seat-actions"></div>
    `;
    const actions = row.querySelector(".seat-actions");
    if(Net.isHost){
      if(!seat.claimedByConnId){
        const aiBtn = document.createElement("button");
        aiBtn.className = "ai-toggle"; aiBtn.setAttribute("aria-pressed", seat.isAI);
        aiBtn.textContent = seat.isAI ? "House (AI)" : "Human";
        aiBtn.addEventListener("click", () => { seat.isAI = !seat.isAI; broadcastLobby(); });
        actions.appendChild(aiBtn);
      } else {
        const kick = document.createElement("button");
        kick.className = "seat-claim-btn"; kick.textContent = "Free seat";
        kick.addEventListener("click", () => { seat.claimedByConnId = null; seat.name = "Player "+(i+1); broadcastLobby(); });
        actions.appendChild(kick);
      }
    } else {
      if(!seat.isAI && !seat.claimedByConnId){
        const sit = document.createElement("button");
        sit.className = "seat-claim-btn"; sit.textContent = "Sit here";
        sit.addEventListener("click", () => Net.sendToHost({ type:"claimSeat", seatIndex:i, name: myDisplayName }));
        actions.appendChild(sit);
      } else if(isMine){
        const leave = document.createElement("button");
        leave.className = "seat-claim-btn is-mine"; leave.textContent = "Leave seat";
        leave.addEventListener("click", () => Net.sendToHost({ type:"unclaimSeat" }));
        actions.appendChild(leave);
      }
    }
    wrap.appendChild(row);
  });

  wrap.querySelectorAll(".color-dot").forEach(dot => {
    const editable = dot.closest(".seat-color-row").dataset.editable === "true";
    if(!editable){ dot.disabled = true; dot.style.opacity = .3; return; }
    dot.addEventListener("click", () => {
      const i = +dot.dataset.seat, hex = dot.dataset.hex;
      if(Net.isHost){ swapSeatColor(i, hex); broadcastLobby(); }
      else { Net.sendToHost({ type:"setSeatColor", seatIndex:i, hex }); }
    });
  });
}
function swapSeatColor(i, hex){
  const other = lobby.seats.findIndex(s => s.color===hex);
  if(other>-1 && other!==i){ lobby.seats[other].color = lobby.seats[i].color; }
  lobby.seats[i].color = hex;
}

/* ---------------------------------------------------------
   HOST: incoming messages
--------------------------------------------------------- */
function hostOnData(msg, connId){
  if(!msg) return;
  switch(msg.type){
    case "join":
      break;
    case "claimSeat": {
      const seat = lobby.seats[msg.seatIndex];
      if(seat && !seat.isAI && !seat.claimedByConnId){
        seat.claimedByConnId = connId;
        seat.name = (msg.name || "Player").trim() || "Player";
        broadcastLobby();
      }
      break;
    }
    case "unclaimSeat": {
      const seat = lobby.seats.find(s => s.claimedByConnId===connId);
      if(seat){ const i = lobby.seats.indexOf(seat); seat.claimedByConnId = null; seat.name = "Player "+(i+1); broadcastLobby(); }
      break;
    }
    case "setSeatColor": {
      const seat = lobby.seats[msg.seatIndex];
      if(seat && seat.claimedByConnId===connId){ swapSeatColor(msg.seatIndex, msg.hex); broadcastLobby(); }
      break;
    }
    case "action": {
      if(!state || !state.pending || state.pending.requestId!==msg.requestId) return;
      const seat = state.players[msg.seatId];
      if(seat && seat.controllerConnId===connId){ resolvePending(msg.requestId, msg.value); }
      break;
    }
  }
}

/* ---------------------------------------------------------
   GUEST: incoming messages
--------------------------------------------------------- */
function guestOnData(msg){
  if(!msg) return;
  if(msg.type==="lobby"){ lobby = msg.lobby; if(!screens.game.classList.contains("is-active")) { showScreen("lobby"); renderLobby(); } }
  else if(msg.type==="startGame"){ enterGame(msg.state); }
  else if(msg.type==="state"){ render(msg.state); }
  else if(msg.type==="kicked"){ alert("The host ended the table."); location.reload(); }
}

/* ===========================================================
   STARTING THE GAME
=========================================================== */
function startGameAsHost(){
  const board = freshBoard();
  fortuneDeck = shuffledCopy(FORTUNE_CARDS);
  riskDeck = shuffledCopy(RISK_CARDS);

  const players = lobby.seats.map((seat,i) => ({
    id:i, name: seat.name || ("Player "+(i+1)), color: seat.color,
    controller: seat.isAI ? "ai" : (seat.claimedByConnId ? "guest" : "host"),
    controllerConnId: seat.claimedByConnId || null,
    money: 1500, position: 0, properties: [], inJail: false, jailTurns: 0,
    getOutCards: 0, bankrupt: false, doublesStreak: 0,
  }));

  state = {
    board, players, current: 0, fastRule: !!lobby.fastRule,
    pending: null, dice: null, diceSeq: 0, cardReveal: null, gameOver: null,
    log: [],
  };
  logSeqCounter = 0;
  pendingResolvers = {}; reqSeq = 0;

  pushLog(`The deal is on. ${players.length} tycoons take their seats.`);
  Net.broadcast({ type:"startGame", state });
  enterGame(state);
  beginTurn().catch(err => console.error(err));
}

function enterGame(s){
  state = s;
  showScreen("game");
  if(!boardShellBuilt){ renderBoardShell(); boardShellBuilt = true; }
  prevMoney = {}; lastLogSeq = 0; lastDiceSeq = s.diceSeq||0; lastCardSeq = (s.cardReveal&&s.cardReveal.seq)||0; gameOverShown = false;
  render(s);
}

$("#btn-menu").addEventListener("click", () => {
  if(confirm("Leave this table?")) location.reload();
});
$("#btn-copy-code").addEventListener("click", () => {
  if(!lobby) return;
  navigator.clipboard && navigator.clipboard.writeText(lobby.code).catch(()=>{});
  const b = $("#btn-copy-code"); const old = b.textContent; b.textContent = "Copied!"; setTimeout(()=>b.textContent=old, 1200);
});
$("#btn-play-again").addEventListener("click", () => location.reload());

/* ===========================================================
   RENDER — BOARD SHELL (built once per session)
=========================================================== */
function renderBoardShell(){
  boardEl.querySelectorAll(".tile").forEach(n => n.remove());
  tileEls = [];

  BOARD_TEMPLATE.forEach((tile, i) => {
    const pos = gridPos(i), side = tileSide(i);
    const el = document.createElement("div");
    el.className = "tile" + (side==="corner" ? " corner" : "");
    el.dataset.side = side;
    el.style.gridRow = `${pos.row} / ${pos.row+1}`;
    el.style.gridColumn = `${pos.col} / ${pos.col+1}`;
    el.dataset.index = i;

    if(tile.type==="property"){
      el.innerHTML = `
        <div class="tile-band" style="background:${GROUP_COLORS[tile.group]}"></div>
        <div class="tile-houses" data-houses></div>
        <div class="tile-body"><div class="tile-name">${tile.name}</div><div class="tile-price">${fmt(tile.price)}</div></div>
        <div class="tile-owner-flags" data-flags></div>`;
    } else if(tile.type==="station" || tile.type==="utility"){
      el.classList.add(tile.type==="station" ? "tile-station" : "tile-utility");
      el.innerHTML = `
        <div class="tile-band" style="background:${tile.type==="station"?"#5a4a3a":"#3a5a4a"}"></div>
        <div class="tile-body"><div class="tile-icon">${tile.icon}</div><div class="tile-name">${tile.name}</div><div class="tile-price">${fmt(tile.price)}</div></div>
        <div class="tile-owner-flags" data-flags></div>`;
    } else if(tile.type==="tax"){
      el.classList.add("tile-tax");
      el.innerHTML = `<div class="tile-body"><div class="tile-icon">${tile.icon}</div><div class="tile-name">${tile.name}</div><div class="tile-price">${fmt(tile.amount)}</div></div>`;
    } else if(tile.type.startsWith("card")){
      el.classList.add("tile-card");
      el.innerHTML = `<div class="tile-body"><div class="tile-icon">${tile.icon}</div><div class="tile-name">${tile.name}</div></div>`;
    } else {
      el.innerHTML = `<div class="tile-body"><div class="tile-icon">${tile.icon}</div><div class="tile-name">${tile.name}</div></div>`;
    }
    boardEl.appendChild(el);
    tileEls[i] = el;
  });

  tokensLayer = document.createElement("div");
  tokensLayer.className = "tokens-layer";
  boardEl.appendChild(tokensLayer);
}

/* ===========================================================
   RENDER — driven entirely by `state`
=========================================================== */
function render(s){
  state = s;
  mySeatIds = computeMySeatIds(s);
  renderTilesOwnership();
  layoutTokens();
  renderPlayersPanel();
  renderLogFeed();
  renderTurnBanner();
  renderDice();
  renderCard();
  renderActionUI();
  renderCurrentHighlight();
  if(s.gameOver && !gameOverShown){ gameOverShown = true; showGameOver(s.gameOver); }
}

function renderCurrentHighlight(){
  tileEls.forEach(el => el && el.classList.remove("is-current"));
  if(state.gameOver) return;
  const p = state.players[state.current];
  if(p && !p.bankrupt && tileEls[p.position]) tileEls[p.position].classList.add("is-current");
}

function computeMySeatIds(s){
  const set = new Set();
  s.players.forEach(p => {
    if(Net.isHost && p.controller==="host") set.add(p.id);
    if(!Net.isHost && p.controllerConnId===Net.myId()) set.add(p.id);
  });
  return set;
}

function renderTilesOwnership(){
  state.board.forEach((tile, i) => {
    const el = tileEls[i];
    if(!el) return;
    const flagsEl = el.querySelector("[data-flags]");
    if(flagsEl){
      flagsEl.innerHTML = "";
      if(tile.owner!=null){
        const dot = document.createElement("span");
        dot.className = "flag-dot"; dot.style.background = state.players[tile.owner].color;
        flagsEl.appendChild(dot);
      }
    }
    if(tile.type==="property"){
      el.classList.toggle("is-owned", tile.owner!=null);
      el.style.setProperty("--owner-color", tile.owner!=null ? state.players[tile.owner].color : "transparent");
      const hEl = el.querySelector("[data-houses]");
      if(hEl){
        hEl.innerHTML = "";
        if(tile.houses>0){
          if(tile.houses>=5) hEl.innerHTML = `<span class="house-pip is-hotel"></span>`;
          else for(let h=0;h<tile.houses;h++) hEl.innerHTML += `<span class="house-pip"></span>`;
        }
      }
    } else if(tile.owner!=null){
      el.classList.add("is-owned");
      el.style.setProperty("--owner-color", state.players[tile.owner].color);
    }
  });
}

function layoutTokens(){
  ensureTokenEls();
  const boardRect = boardEl.getBoundingClientRect();
  const byTile = {};
  state.players.forEach(p => { if(!p.bankrupt) (byTile[p.position] = byTile[p.position]||[]).push(p); });
  Object.keys(byTile).forEach(tileIndex => {
    const players = byTile[tileIndex];
    const tileEl = tileEls[+tileIndex];
    if(!tileEl) return;
    const r = tileEl.getBoundingClientRect();
    const cx = r.left - boardRect.left + r.width/2, cy = r.top - boardRect.top + r.height/2;
    const n = players.length;
    players.forEach((p, k) => {
      const angle = (k/n) * Math.PI * 2;
      const radius = n>1 ? Math.min(r.width,r.height)*0.18 : 0;
      const el = document.getElementById("token-"+p.id);
      if(!el) return;
      el.style.left = (cx + Math.cos(angle)*radius) + "px";
      el.style.top = (cy + Math.sin(angle)*radius) + "px";
    });
  });
}
function ensureTokenEls(){
  state.players.forEach(p => {
    let el = document.getElementById("token-"+p.id);
    if(!el){
      el = document.createElement("div");
      el.id = "token-"+p.id; el.className = "token"; el.style.background = p.color;
      el.textContent = (p.name||"P").trim().charAt(0).toUpperCase();
      tokensLayer.appendChild(el);
    }
    el.style.display = p.bankrupt ? "none" : "flex";
  });
}

function renderPlayersPanel(){
  playersPanelEl.querySelectorAll(".player-card").forEach(n => n.remove());
  state.players.forEach(p => {
    const card = document.createElement("div");
    card.className = "player-card" + (p.id===state.current?" is-turn":"") + (p.bankrupt?" is-bankrupt":"");
    card.id = "pcard-"+p.id;
    const tag = p.controller==="ai" ? '<span class="ai-tag">House</span>' : (mySeatIds.has(p.id) ? '<span class="ai-tag">You</span>' : "");
    card.innerHTML = `
      <div class="swatch" style="background:${p.color}">${(p.name||"P").charAt(0).toUpperCase()}</div>
      <div class="player-card-main">
        <div class="player-card-name">${p.name}${tag}</div>
        <div class="player-card-props">${p.properties.length ? p.properties.length+" held" : "No holdings yet"}</div>
        ${p.inJail ? `<div class="player-card-jail">In jail · turn ${p.jailTurns+1}/3</div>` : ""}
        ${p.bankrupt ? `<div class="player-card-jail">Bankrupt</div>` : ""}
      </div>
      <div class="player-card-cash" data-cash>${fmt(p.money)}</div>
    `;
    playersPanelEl.appendChild(card);

    const from = prevMoney[p.id]===undefined ? p.money : prevMoney[p.id];
    if(from !== p.money) animateCash(card.querySelector("[data-cash]"), from, p.money);
    prevMoney[p.id] = p.money;
  });
}
function animateCash(el, from, to){
  const dur = 500, start = performance.now();
  function step(now){
    const t = Math.min(1, (now-start)/dur);
    el.textContent = fmt(from + (to-from)*t);
    el.style.color = to<from ? "var(--ruby-hi)" : "var(--brass-hi)";
    if(t<1) requestAnimationFrame(step); else { el.textContent = fmt(to); el.style.color = ""; }
  }
  requestAnimationFrame(step);
}

function renderLogFeed(){
  const newEntries = state.log.filter(e => e.seq > lastLogSeq);
  newEntries.forEach(e => {
    const div = document.createElement("div");
    div.className = "log-entry is-new";
    div.innerHTML = e.html;
    logBodyEl.insertBefore(div, logBodyEl.firstChild);
  });
  if(newEntries.length) lastLogSeq = newEntries[newEntries.length-1].seq;
  while(logBodyEl.children.length > 80) logBodyEl.removeChild(logBodyEl.lastChild);
}

function renderTurnBanner(){
  if(state.gameOver){ turnBannerLabel.textContent = "Game over"; turnBannerName.textContent = "—"; return; }
  const p = state.players[state.current];
  turnBannerLabel.textContent = "On the clock";
  turnBannerName.textContent = p.name + (p.controller==="ai" ? " (House)" : "");
}

function renderDice(){
  if(state.dice && state.diceSeq !== lastDiceSeq){
    lastDiceSeq = state.diceSeq;
    animateDiceTo(state.dice.d1, state.dice.d2);
  }
}
function animateDiceTo(d1, d2){
  dieEls.forEach(d => d.classList.add("is-rolling"));
  let ticks = 0;
  const iv = setInterval(() => {
    dieEls[0].dataset.pips = 1+Math.floor(Math.random()*6);
    dieEls[1].dataset.pips = 1+Math.floor(Math.random()*6);
    ticks++;
    if(ticks>6){
      clearInterval(iv);
      dieEls[0].dataset.pips = d1; dieEls[1].dataset.pips = d2;
      setTimeout(() => dieEls.forEach(d=>d.classList.remove("is-rolling")), 200);
    }
  }, 70);
}

function renderCard(){
  if(state.cardReveal && state.cardReveal.seq !== lastCardSeq){
    lastCardSeq = state.cardReveal.seq;
    const cr = state.cardReveal;
    $("#tycoon-card-deck").textContent = cr.deck==="fortune" ? "Fortune" : "Risk";
    $("#tycoon-card-icon").textContent = cr.deck==="fortune" ? "★" : "⚠";
    $("#tycoon-card-text").textContent = cr.text;
    $("#modal-card").classList.toggle("deck-risk", cr.deck==="risk");
    openModal("#modal-card");
    setTimeout(() => { if($("#modal-card").classList.contains("is-active")) closeModal(); }, 2000);
  }
}

function renderActionUI(){
  actionStack.innerHTML = "";
  const pending = state.pending;

  if(!pending || state.gameOver){
    if($("#modal-property").classList.contains("is-active")) closeModal();
    lastOpenPropertyReq = null;
    return;
  }

  const seat = state.players[pending.seatId];
  const mine = mySeatIds.has(pending.seatId) && !state.gameOver;

  if(pending.kind==="buyProperty"){
    if(mine){
      if(lastOpenPropertyReq !== pending.requestId){ lastOpenPropertyReq = pending.requestId; openPropertyPromptUI(pending); }
    } else if($("#modal-property").classList.contains("is-active")) closeModal();
    return;
  }
  if($("#modal-property").classList.contains("is-active")) closeModal();

  if(!mine){
    const note = document.createElement("div");
    note.className = "waiting-banner";
    note.textContent = pending.kind==="roll" ? `Waiting for ${seat.name} to roll…`
      : pending.kind==="jailChoice" ? `${seat.name} is stuck in jail…`
      : `${seat.name} is managing their empire…`;
    actionStack.appendChild(note);
    return;
  }

  if(pending.kind==="roll"){
    actionStack.appendChild(makeBtn(seat.inJail ? "Roll for doubles" : "Roll the dice", () => sendAction(true), true));
  } else if(pending.kind==="jailChoice"){
    if(pending.data.canPayBail) actionStack.appendChild(makeBtn("Pay $50 bail", () => sendAction("bail"), true));
    if(pending.data.hasCard) actionStack.appendChild(makeBtn("Use Get-Out-of-Jail card", () => sendAction("card"), false));
    actionStack.appendChild(makeBtn("Roll for doubles", () => sendAction("roll"), false));
  } else if(pending.kind==="postRoll"){
    const { buildable, canRollAgain } = pending.data;
    if(buildable.length){
      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;flex-direction:column;gap:6px;max-width:230px;";
      buildable.forEach(b => {
        const btn = document.createElement("button");
        btn.className = "btn-ghost"; btn.style.fontSize = ".74rem";
        btn.disabled = !b.canAfford;
        btn.textContent = `${b.houses>=4 ? "Hotel" : "House"} on ${b.name} (${fmt(b.cost)})`;
        btn.addEventListener("click", () => sendAction({ build: b.index }));
        wrap.appendChild(btn);
      });
      actionStack.appendChild(wrap);
    }
    if(canRollAgain) actionStack.appendChild(makeBtn("Roll again (doubles!)", () => sendAction({ rollAgain:true }), true));
    actionStack.appendChild(makeBtn("End turn", () => sendAction({ end:true }), !canRollAgain));
  }
}
function makeBtn(label, onClick, primary){
  const b = document.createElement("button");
  b.className = primary ? "btn-primary" : "btn-ghost";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}
function sendAction(value){
  if(!state.pending) return;
  const requestId = state.pending.requestId, seatId = state.pending.seatId;
  if(Net.isHost) resolvePending(requestId, value);
  else Net.sendToHost({ type:"action", requestId, seatId, value });
}

function openPropertyPromptUI(pending){
  const tile = state.board[pending.data.tileIndex];
  const seat = state.players[pending.seatId];
  $("#deed-band").style.background = tile.type==="property" ? GROUP_COLORS[tile.group] : (tile.type==="station" ? "#5a4a3a" : "#3a5a4a");
  $("#deed-name").textContent = tile.name;
  $("#deed-price").textContent = `Price: ${fmt(tile.price)}`;
  $("#deed-rents").innerHTML = rentsHtmlFor(tile);
  $("#property-question").textContent = `${seat.name}, buy ${tile.name} for ${fmt(tile.price)}?`;
  $("#property-actions").innerHTML = `<button class="btn-primary" id="buy-yes">Buy it</button><button class="btn-secondary" id="buy-no">Pass</button>`;
  openModal("#modal-property");
  $("#buy-yes").onclick = () => { closeModal(); sendAction(true); };
  $("#buy-no").onclick = () => { closeModal(); sendAction(false); };
}
function rentsHtmlFor(tile){
  if(tile.type==="property"){
    return `<div>Rent <span>${fmt(tile.baseRent)}</span></div>
      <div>+1 house <span>${fmt(tile.baseRent*HOUSE_MULT[1])}</span></div>
      <div>+4 houses <span>${fmt(tile.baseRent*HOUSE_MULT[4])}</span></div>
      <div>Hotel <span>${fmt(tile.baseRent*HOUSE_MULT[5])}</span></div>`;
  }
  if(tile.type==="station") return `<div>1 station <span>${fmt(STATION_RENTS[1])}</span></div><div>4 stations <span>${fmt(STATION_RENTS[4])}</span></div>`;
  return `<div>Rent <span>4× dice</span></div><div>Both owned <span>10× dice</span></div>`;
}

function openModal(sel){ modalBackdrop.classList.add("is-active"); document.querySelectorAll(".modal").forEach(m=>m.classList.remove("is-active")); $(sel).classList.add("is-active"); }
function closeModal(){ modalBackdrop.classList.remove("is-active"); document.querySelectorAll(".modal").forEach(m=>m.classList.remove("is-active")); }

function showGameOver(go){
  $("#gameover-body").textContent = go.winnerName ? `${go.winnerName} owns the board with ${fmt(go.winnerMoney)} in the vault.` : "Everyone went bust.";
  openModal("#modal-gameover");
}

/* ===========================================================
   HOST-ONLY GAME ENGINE
=========================================================== */
let logSeqCounter = 0;
let pendingResolvers = {};
let reqSeq = 0;

function commit(){
  render(state);
  if(Net.isHost) Net.broadcast({ type:"state", state });
}
function pushLog(html){
  logSeqCounter++;
  state.log.push({ seq: logSeqCounter, html });
  if(state.log.length>80) state.log.shift();
}
function pay(player, amount, creditor){
  player.money -= amount;
  if(creditor) creditor.money += amount;
  if(player.money < 0) liquidateAndCheckBankrupt(player, creditor);
}
function credit(player, amount){ player.money += amount; }
function liquidateAndCheckBankrupt(player, creditor){
  let sold = true;
  while(player.money < 0 && sold){
    sold = false;
    let best = null;
    player.properties.forEach(i => { const t = state.board[i]; if(t.type==="property" && t.houses>0 && (!best || t.houses>best.houses)) best = t; });
    if(best){ player.money += Math.round(best.houseCost/2); best.houses--; sold = true; }
  }
  if(player.money < 0) bankruptPlayer(player, creditor);
}
function bankruptPlayer(player, creditor){
  if(player.bankrupt) return;
  player.bankrupt = true;
  pushLog(`<b>${player.name}</b> is bankrupt and exits the game.`);
  player.properties.forEach(i => {
    const t = state.board[i];
    t.owner = creditor ? creditor.id : null;
    t.houses = 0;
    if(creditor) creditor.properties.push(i);
  });
  player.properties = [];
  checkWin();
}
function checkWin(){
  const alive = state.players.filter(p => !p.bankrupt);
  if(alive.length<=1){
    state.gameOver = { winnerName: alive[0] ? alive[0].name : null, winnerMoney: alive[0] ? alive[0].money : 0 };
  }
}

function currentPlayer(){ return state.players[state.current]; }

async function ask(seatId, kind, data){
  const p = state.players[seatId];
  if(p.controller==="ai"){
    await wait(350);
    return aiDecide(kind, p, data);
  }
  return new Promise(resolve => {
    const requestId = ++reqSeq;
    state.pending = { seatId, kind, data, requestId };
    pendingResolvers[requestId] = resolve;
    commit();
  });
}
function resolvePending(requestId, value){
  if(!state.pending || state.pending.requestId !== requestId) return;
  const resolve = pendingResolvers[requestId];
  delete pendingResolvers[requestId];
  state.pending = null;
  if(resolve) resolve(value);
}
function aiDecide(kind, p, data){
  if(kind==="roll") return true;
  if(kind==="jailChoice"){
    if(data.hasCard) return "card";
    if(data.canPayBail && p.money>250) return "bail";
    return "roll";
  }
  if(kind==="buyProperty") return aiDecideBuy(p, state.board[data.tileIndex]);
  if(kind==="postRoll"){
    const opts = data.buildable.filter(b => b.canAfford);
    if(opts.length && p.money - opts[0].cost > 250) return { build: opts[0].index };
    if(data.canRollAgain) return { rollAgain:true };
    return { end:true };
  }
  return null;
}
function aiDecideBuy(player, tile){
  const reserve = 150;
  return player.money - tile.price >= reserve || (player.money>=tile.price && Math.random()<0.6);
}

async function beginTurn(){
  let p = currentPlayer();
  if(p.bankrupt){ advanceTurn(); return; }

  if(p.inJail){
    const choice = await ask(p.id, "jailChoice", { canPayBail: p.money>=50, hasCard: p.getOutCards>0 });
    if(choice==="card" && p.getOutCards>0){ p.getOutCards--; p.inJail=false; p.jailTurns=0; pushLog(`<b>${p.name}</b> plays a Get-Out-of-Jail card.`); }
    else if(choice==="bail"){ pay(p,50); p.inJail=false; p.jailTurns=0; pushLog(`<b>${p.name}</b> pays $50 bail and walks free.`); }
    else {
      const { d1, d2 } = await doDiceRoll(p);
      if(d1===d2){
        p.inJail=false; p.jailTurns=0;
        pushLog(`<b>${p.name}</b> rolls doubles and breaks out of jail!`);
        await moveAndResolve(p, d1+d2);
        await postRollPhase(p, true);
        return;
      } else {
        p.jailTurns++;
        pushLog(`<b>${p.name}</b> rolls ${d1}+${d2}. Still in jail (${p.jailTurns}/3).`);
        if(p.jailTurns>=3){ pay(p,50); p.inJail=false; p.jailTurns=0; pushLog(`<b>${p.name}</b> pays the $50 bail after three failed rolls.`); }
        else { commit(); await wait(400); advanceTurn(); return; }
      }
    }
  }

  const { d1, d2 } = await doDiceRoll(p);
  const isDouble = d1===d2;
  p.doublesStreak = isDouble ? (p.doublesStreak||0)+1 : 0;
  if(p.doublesStreak>=3){
    pushLog(`<b>${p.name}</b> rolls a third straight double — off to jail!`);
    sendToJail(p); p.doublesStreak=0; commit(); await wait(500); advanceTurn(); return;
  }
  pushLog(`<b>${p.name}</b> rolls ${d1} + ${d2} = ${d1+d2}${isDouble ? " (doubles!)" : ""}.`);
  await moveAndResolve(p, d1+d2);
  await postRollPhase(p, isDouble);
}

async function doDiceRoll(p){
  await ask(p.id, "roll", {});
  const d1 = 1+Math.floor(Math.random()*6), d2 = 1+Math.floor(Math.random()*6);
  state.dice = { d1, d2 };
  state.diceSeq = (state.diceSeq||0) + 1;
  commit();
  await wait(900);
  return { d1, d2 };
}

async function moveAndResolve(p, steps){
  const passedGo = p.position + steps >= 40;
  p.position = (p.position + steps) % 40;
  commit();
  await wait(500);
  if(passedGo){ credit(p,200); pushLog(`<b>${p.name}</b> passes Empire Lane and collects $200.`); commit(); await wait(250); }
  await resolveTile(p);
}
async function moveToAndResolve(p, dest){
  const passed = dest < p.position;
  p.position = dest;
  commit(); await wait(500);
  if(passed){ credit(p,200); pushLog(`<b>${p.name}</b> passes Empire Lane and collects $200.`); commit(); await wait(250); }
  await resolveTile(p);
}
function sendToJail(p){ p.position = 10; p.inJail = true; p.jailTurns = 0; }

async function resolveTile(p){
  const tile = state.board[p.position];

  if(tile.type==="corner"){
    if(tile.kind==="gotojail"){ pushLog(`<b>${p.name}</b> lands on Go to Jail.`); sendToJail(p); commit(); await wait(400); }
    return;
  }
  if(tile.type==="tax"){
    pushLog(`<b>${p.name}</b> owes ${tile.name}: ${fmt(tile.amount)}.`);
    pay(p, tile.amount); commit(); await wait(300);
    return;
  }
  if(tile.type.startsWith("card")){
    const deck = tile.type==="card-fortune" ? "fortune" : "risk";
    const card = drawCard(deck);
    state.cardReveal = { deck, text: card.text, seq: ((state.cardReveal&&state.cardReveal.seq)||0)+1 };
    commit();
    await wait(2200);
    await applyCardEffect(p, card.effect);
    return;
  }

  if(tile.owner==null){
    let wantsBuy;
    if(p.controller==="ai"){ wantsBuy = aiDecideBuy(p, tile); await wait(500); }
    else wantsBuy = !!(await ask(p.id, "buyProperty", { tileIndex: p.position }));
    if(wantsBuy && p.money>=tile.price){
      pay(p, tile.price); tile.owner = p.id; p.properties.push(p.position);
      pushLog(`<b>${p.name}</b> buys ${tile.name} for ${fmt(tile.price)}.`);
    } else {
      pushLog(`<b>${p.name}</b> passes on ${tile.name}.`);
    }
    commit();
  } else if(tile.owner!==p.id){
    const owner = state.players[tile.owner];
    const rent = computeRent(tile, p);
    pushLog(`<b>${p.name}</b> owes <b>${owner.name}</b> ${fmt(rent)} rent for ${tile.name}.`);
    pay(p, rent, owner);
    commit();
  }
  await wait(300);
}

function computeRent(tile, player){
  if(tile.type==="property") return tile.baseRent * HOUSE_MULT[tile.houses] * (state.fastRule?2:1);
  if(tile.type==="station"){
    const n = state.board.filter(t => t.type==="station" && t.owner===tile.owner).length;
    return STATION_RENTS[n];
  }
  if(tile.type==="utility"){
    const n = state.board.filter(t => t.type==="utility" && t.owner===tile.owner).length;
    const total = state.dice ? state.dice.d1+state.dice.d2 : 7;
    return total * (n>=2 ? 10 : 4);
  }
  return 0;
}

async function applyCardEffect(p, effect){
  switch(effect.type){
    case "cash":
      if(effect.amount>=0) credit(p, effect.amount); else pay(p, -effect.amount);
      commit(); await wait(300); break;
    case "collectFromEach":
      state.players.forEach(o => { if(o!==p && !o.bankrupt) pay(o, effect.amount, p); });
      commit(); await wait(300); break;
    case "payEach":
      state.players.forEach(o => { if(o!==p && !o.bankrupt) pay(p, effect.amount, o); });
      commit(); await wait(300); break;
    case "moveTo": await moveToAndResolve(p, effect.dest); break;
    case "moveRelative":
      p.position = (p.position + effect.steps + 40) % 40;
      commit(); await wait(450);
      await resolveTile(p); break;
    case "jail": sendToJail(p); commit(); await wait(300); break;
    case "getOutOfJail": p.getOutCards = (p.getOutCards||0)+1; commit(); await wait(200); break;
    case "repairs": {
      let total = 0;
      p.properties.forEach(i => { const t = state.board[i]; if(t.type==="property") total += t.houses>=5 ? effect.hotel : t.houses*effect.house; });
      if(total>0) pay(p, total);
      commit(); await wait(300); break;
    }
  }
}

function computeBuildable(p){
  const result = [];
  Object.keys(GROUP_MEMBERS).forEach(g => {
    const members = GROUP_MEMBERS[g];
    if(members.every(i => state.board[i].owner===p.id)){
      members.forEach(i => {
        const t = state.board[i];
        if(t.houses<5) result.push({ index:i, name:t.name, houses:t.houses, cost:t.houseCost, canAfford: p.money>=t.houseCost });
      });
    }
  });
  return result;
}
function doBuild(p, idx){
  const t = state.board[idx];
  if(!t || t.type!=="property" || t.owner!==p.id || t.houses>=5 || p.money<t.houseCost) return;
  pay(p, t.houseCost); t.houses++;
  pushLog(`<b>${p.name}</b> builds on ${t.name}.`);
  commit();
}

async function postRollPhase(p, isDoubleSoFar){
  if(p.bankrupt){ advanceTurn(); return; }
  let isDouble = isDoubleSoFar;
  while(true){
    const buildable = computeBuildable(p);
    const canRollAgain = isDouble && !p.inJail;
    const choice = await ask(p.id, "postRoll", { buildable, canRollAgain });
    if(p.bankrupt) break;
    if(choice && choice.build!=null){ doBuild(p, choice.build); continue; }
    if(choice && choice.rollAgain && canRollAgain){
      const { d1, d2 } = await doDiceRoll(p);
      const nowDouble = d1===d2;
      p.doublesStreak = nowDouble ? (p.doublesStreak||0)+1 : 0;
      if(p.doublesStreak>=3){
        pushLog(`<b>${p.name}</b> rolls a third straight double — off to jail!`);
        sendToJail(p); p.doublesStreak=0; commit(); await wait(500); advanceTurn(); return;
      }
      pushLog(`<b>${p.name}</b> rolls again: ${d1} + ${d2}${nowDouble ? " (doubles!)" : ""}.`);
      await moveAndResolve(p, d1+d2);
      isDouble = nowDouble;
      continue;
    }
    break;
  }
  advanceTurn();
}

function advanceTurn(){
  const n = state.players.length;
  let next = state.current;
  for(let k=0;k<n;k++){ next = (next+1)%n; if(!state.players[next].bankrupt) break; }
  state.current = next;
  commit();
  beginTurn().catch(err => console.error(err));
}

})();
