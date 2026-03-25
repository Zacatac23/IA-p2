// ============================================================
//  maze_solver — main.js
//  Algorithms: BFS, DFS, Greedy, A*
//  Heuristics:  Manhattan, Euclidean
// ============================================================

// ---------- CONSTANTS ----------
/** Movement order: Up, Right, Down, Left (as per project spec) */
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];

/** Cell type values read from the .txt file */
const CELL = { FREE: 0, WALL: 1, START: 2, END: 3 };

/** Per-algorithm canvas colors */
const COLORS = {
  wall:            '#1a1a2e',
  free:            '#0a0a0f',
  start:           '#ff6b35',
  end:             '#f59e0b',
  visited_bfs:     '#0e2a45',
  visited_dfs:     '#2d1b00',
  visited_greedy:  '#0a2010',
  visited_astar:   '#1a0a30',
  path_bfs:        '#0ea5e9',
  path_dfs:        '#f59e0b',
  path_greedy:     '#00ff9d',
  path_astar:      '#c4b5fd',
};

/** Accent colors used in the results table */
const ALGO_COLORS = {
  bfs:    '#0ea5e9',
  dfs:    '#f59e0b',
  greedy: '#00ff9d',
  astar:  '#c4b5fd',
};

/** ms delay per animation batch (index = speed slider value 0–5) */
const SPEED_DELAYS = [60, 30, 15, 5, 2, 0];

// ---------- STATE ----------
let maze       = null;   // 2-D array of cell values
let rows       = 0;
let cols       = 0;
let startPos   = null;   // [row, col]
let endPos     = null;   // [row, col]
let cellSize   = 8;      // px per cell on the canvas
let isRunning  = false;
let stopRequested = false;
let results    = {};     // accumulated run results for the comparison table
let visitedArr = null;   // flat cell keys visited in last run (for redraw)
let pathArr    = null;   // flat cell keys of solution path (for redraw)
let currentAlgo      = 'bfs';
let currentHeuristic = 'manhattan';
let animSpeed  = 3;      // 0–5
let skipAnim   = false;

// ---------- DOM REFS ----------
const canvas    = document.getElementById('mazeCanvas');
const ctx       = canvas.getContext('2d');

// ============================================================
//  CANVAS RENDERING
// ============================================================

/**
 * Renders the maze grid onto the canvas.
 * @param {Set<number>|null} visitedSet - flat cell keys that were explored
 * @param {Set<number>|null} pathSet    - flat cell keys on the solution path
 * @param {string|null}      algo       - algorithm name (drives color choice)
 */
function drawMaze(visitedSet, pathSet, algo) {
  if (!maze) return;

  const vc = algo ? COLORS[`visited_${algo}`] : '#1e3a5f';
  const pc = algo ? COLORS[`path_${algo}`]    : '#00ff9d';

  canvas.width  = cols * cellSize;
  canvas.height = rows * cellSize;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = r * cols + c;
      let color;

      if      (maze[r][c] === CELL.WALL)         color = COLORS.wall;
      else if (pathSet    && pathSet.has(key))    color = pc;
      else if (visitedSet && visitedSet.has(key)) color = vc;
      else if (maze[r][c] === CELL.START)         color = COLORS.start;
      else if (maze[r][c] === CELL.END)           color = COLORS.end;
      else                                        color = COLORS.free;

      ctx.fillStyle = color;
      ctx.fillRect(c * cellSize, r * cellSize, cellSize, cellSize);
    }
  }

  // Always draw start/end on top so they remain visible after animation
  if (startPos) {
    ctx.fillStyle = COLORS.start;
    ctx.fillRect(startPos[1] * cellSize, startPos[0] * cellSize, cellSize, cellSize);
  }
  if (endPos) {
    ctx.fillStyle = COLORS.end;
    ctx.fillRect(endPos[1] * cellSize, endPos[0] * cellSize, cellSize, cellSize);
  }
}

/** Redraws using the stored last-run arrays (used after zoom changes). */
function drawFull() {
  drawMaze(
    visitedArr ? new Set(visitedArr) : null,
    pathArr    ? new Set(pathArr)    : null,
    currentAlgo
  );
}

// ============================================================
//  FILE LOADING
// ============================================================

document.getElementById('fileInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (file) loadFile(file);
});

const uploadZone = document.getElementById('uploadZone');

uploadZone.addEventListener('dragover', e => {
  e.preventDefault();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', () => {
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) loadFile(file);
});

function loadFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    parseMaze(e.target.result);
    document.getElementById('fileName').textContent = file.name;
  };
  reader.readAsText(file);
}

/**
 * Parses a maze text file into the global `maze` array.
 * Locates start ('2') and end ('3') positions automatically.
 * @param {string} text - raw file content
 */
function parseMaze(text) {
  const lines = text.trim().split('\n').map(l => l.trim()).filter(l => l.length > 0);
  rows = lines.length;
  cols = lines[0].length;
  maze = [];
  startPos = null;
  endPos   = null;

  for (let r = 0; r < rows; r++) {
    maze.push([]);
    for (let c = 0; c < cols; c++) {
      const ch = parseInt(lines[r][c]);
      maze[r].push(ch);
      if (ch === CELL.START) startPos = [r, c];
      if (ch === CELL.END)   endPos   = [r, c];
    }
  }

  visitedArr = null;
  pathArr    = null;

  // Auto-fit cell size to canvas wrapper
  const wrap = document.getElementById('canvasWrap');
  const maxW = wrap.clientWidth  - 32;
  const maxH = wrap.clientHeight - 32;
  cellSize = Math.max(1, Math.min(12, Math.floor(Math.min(maxW / cols, maxH / rows))));

  drawMaze(null, null, null);
  updateZoom();

  document.getElementById('runBtn').disabled    = false;
  document.getElementById('runAllBtn').disabled = false;
  document.getElementById('randomBtn').disabled = false;

  setStatus('idle', `Laberinto ${rows}×${cols} cargado. Inicio: ${startPos}, Meta: ${endPos}`);
  document.getElementById('mazeInfo').textContent =
    `${rows}×${cols} | Inicio: (${startPos?.[0]},${startPos?.[1]}) | Meta: (${endPos?.[0]},${endPos?.[1]})`;

  notify(`✓ Laberinto cargado: ${rows}×${cols}`);
}

// ============================================================
//  HEURISTICS
// ============================================================

/**
 * @param {number} r  - current row
 * @param {number} c  - current col
 * @param {number} er - goal row
 * @param {number} ec - goal col
 * @param {string} type - 'manhattan' | 'euclidean'
 * @returns {number}
 */
function heuristic(r, c, er, ec, type) {
  if (type === 'manhattan') return Math.abs(r - er) + Math.abs(c - ec);
  return Math.sqrt((r - er) ** 2 + (c - ec) ** 2);
}

// ============================================================
//  SEARCH ALGORITHMS
// ============================================================

/**
 * Breadth-First Search — guarantees shortest path (unweighted).
 * @returns {{ visited: number[], path: number[], time: number, found: boolean }}
 */
function runBFS(sr, sc, er, ec) {
  const t0         = performance.now();
  const visited    = [];
  const visitedSet = new Set();
  const parent     = new Map();
  const queue      = [[sr, sc]];
  const startKey   = sr * cols + sc;
  const endKey     = er * cols + ec;
  let   found      = false;

  visitedSet.add(startKey);

  while (queue.length > 0) {
    const [r, c] = queue.shift();
    const key    = r * cols + c;
    visited.push(key);

    if (key === endKey) { found = true; break; }

    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (maze[nr][nc] === CELL.WALL) continue;
      const nk = nr * cols + nc;
      if (visitedSet.has(nk)) continue;
      visitedSet.add(nk);
      parent.set(nk, key);
      queue.push([nr, nc]);
    }
  }

  return {
    visited,
    path: found ? reconstructPath(parent, startKey, endKey) : [],
    time: performance.now() - t0,
    found,
  };
}

/**
 * Depth-First Search — not guaranteed to find shortest path.
 * @returns {{ visited: number[], path: number[], time: number, found: boolean }}
 */
function runDFS(sr, sc, er, ec) {
  const t0         = performance.now();
  const visited    = [];
  const visitedSet = new Set();
  const parent     = new Map();
  // We can store [row, col, parentKey] in the stack
  const stack      = [[sr, sc, null]];
  const startKey   = sr * cols + sc;
  const endKey     = er * cols + ec;
  let   found      = false;

  while (stack.length > 0) {
    const [r, c, pKey] = stack.pop();
    const key = r * cols + c;

    // Si ya lo visitamos desde otro camino más profundo, lo ignoramos
    if (visitedSet.has(key)) continue;

    visitedSet.add(key);
    visited.push(key);
    if (pKey !== null) {
      parent.set(key, pKey);
    }

    if (key === endKey) { found = true; break; }

    // Para que el orden visual sea Arriba, Derecha, Abajo, Izquierda (como en BFS)
    // necesitamos insertarlos en la pila en orden inverso.
    for (let i = DIRS.length - 1; i >= 0; i--) {
      const dr = DIRS[i][0];
      const dc = DIRS[i][1];
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (maze[nr][nc] === CELL.WALL) continue;
      const nk = nr * cols + nc;
      
      if (!visitedSet.has(nk)) {
        stack.push([nr, nc, key]);
      }
    }
  }

  return {
    visited,
    path: found ? reconstructPath(parent, startKey, endKey) : [],
    time: performance.now() - t0,
    found,
  };
}

/**
 * Greedy Best-First Search — expands node with lowest h(n).
 * Fast but not guaranteed to be optimal.
 * @param {string} h - heuristic type
 * @returns {{ visited: number[], path: number[], time: number, found: boolean }}
 */
function runGreedy(sr, sc, er, ec, h) {
  const t0         = performance.now();
  const visited    = [];
  const visitedSet = new Set();
  const parent     = new Map();
  const startKey   = sr * cols + sc;
  const endKey     = er * cols + ec;
  const open       = [[heuristic(sr, sc, er, ec, h), sr, sc]];
  let   found      = false;

  visitedSet.add(startKey);

  while (open.length > 0) {
    open.sort((a, b) => a[0] - b[0]);
    const [, r, c] = open.shift();
    const key      = r * cols + c;
    visited.push(key);

    if (key === endKey) { found = true; break; }

    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (maze[nr][nc] === CELL.WALL) continue;
      const nk = nr * cols + nc;
      if (visitedSet.has(nk)) continue;
      visitedSet.add(nk);
      parent.set(nk, key);
      open.push([heuristic(nr, nc, er, ec, h), nr, nc]);
    }
  }

  return {
    visited,
    path: found ? reconstructPath(parent, startKey, endKey) : [],
    time: performance.now() - t0,
    found,
  };
}

/**
 * A* Search — optimal when heuristic is admissible (both Manhattan and
 * Euclidean are admissible on a unit-cost grid).
 * @param {string} h - heuristic type
 * @returns {{ visited: number[], path: number[], time: number, found: boolean }}
 */
function runAStar(sr, sc, er, ec, h) {
  const t0       = performance.now();
  const visited  = [];
  const parent   = new Map();
  const gScore   = new Map();
  const startKey = sr * cols + sc;
  const endKey   = er * cols + ec;
  const closedSet = new Set();
  let   found    = false;

  gScore.set(startKey, 0);
  const open = [[heuristic(sr, sc, er, ec, h), 0, sr, sc]];

  while (open.length > 0) {
    open.sort((a, b) => a[0] - b[0]);
    const [, g, r, c] = open.shift();
    const key          = r * cols + c;

    if (closedSet.has(key)) continue;
    closedSet.add(key);
    visited.push(key);

    if (key === endKey) { found = true; break; }

    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (maze[nr][nc] === CELL.WALL) continue;
      const nk = nr * cols + nc;
      if (closedSet.has(nk)) continue;

      const ng = g + 1; // uniform edge cost = 1
      if (!gScore.has(nk) || ng < gScore.get(nk)) {
        gScore.set(nk, ng);
        parent.set(nk, key);
        open.push([ng + heuristic(nr, nc, er, ec, h), ng, nr, nc]);
      }
    }
  }

  return {
    visited,
    path: found ? reconstructPath(parent, startKey, endKey) : [],
    time: performance.now() - t0,
    found,
  };
}

/**
 * Walks the parent map backwards from goal to start.
 * @returns {number[]} ordered array of flat cell keys (start → goal)
 */
function reconstructPath(parent, startKey, endKey) {
  const path = [];
  let cur = endKey;
  while (cur !== undefined && cur !== startKey) {
    path.unshift(cur);
    cur = parent.get(cur);
  }
  path.unshift(startKey);
  return path;
}

/**
 * Estimates effective branching factor using b^d ≈ N  →  b = N^(1/d).
 * @param {number[]} visited  - visited node list
 * @param {number}   pathLen  - solution path length
 * @returns {string}
 */
function computeBF(visited, pathLen) {
  if (!pathLen || pathLen < 2) return '—';
  const d = pathLen - 1;
  const n = visited.length;
  if (n <= 1) return '1.000';
  return Math.pow(n, 1 / d).toFixed(3);
}

// ============================================================
//  ANIMATION
// ============================================================

/**
 * Runs the selected algorithm and animates the exploration on the canvas.
 * @param {string} algo - 'bfs' | 'dfs' | 'greedy' | 'astar'
 * @param {string} h    - heuristic type
 */
async function animateAndRun(algo, h) {
  if (!maze || !startPos || !endPos) return;

  isRunning     = true;
  stopRequested = false;

  document.getElementById('runBtn').style.display  = 'none';
  document.getElementById('stopBtn').style.display = 'block';
  setStatus('running', `Ejecutando ${algo.toUpperCase()}…`);

  const [sr, sc] = startPos;
  const [er, ec] = endPos;
  let res;

  if (skipAnim) {
    // Compute instantly, then draw the final frame
    res = computeAlgo(algo, sr, sc, er, ec, h);
    visitedArr = res.visited;
    pathArr    = res.path;
    drawMaze(new Set(visitedArr), new Set(pathArr), algo);

  } else {
    const delay = SPEED_DELAYS[animSpeed];

    // Run algorithm first to get the full traversal order
    res = computeAlgo(algo, sr, sc, er, ec, h);
    visitedArr = res.visited;
    pathArr    = res.path;

    const visitedSet = new Set();
    const pathSet    = new Set();
    const batchSize  = Math.max(1, Math.floor(res.visited.length / 200));

    // --- Animate explored nodes ---
    for (let i = 0; i < res.visited.length; i += batchSize) {
      if (stopRequested) break;
      for (let j = i; j < Math.min(i + batchSize, res.visited.length); j++) {
        visitedSet.add(res.visited[j]);
      }
      drawMaze(visitedSet, null, algo);
      if (delay > 0) await sleep(delay);
      else if (i % 1000 === 0) await sleep(0); // yield to browser
    }

    // --- Animate solution path ---
    if (!stopRequested) {
      for (const k of res.path) {
        if (stopRequested) break;
        pathSet.add(k);
        drawMaze(visitedSet, pathSet, algo);
        if (delay > 0) await sleep(Math.max(1, delay / 2));
      }
    }
  }

  finishRun(algo, res);
}

/**
 * Dispatches to the correct algorithm function.
 */
function computeAlgo(algo, sr, sc, er, ec, h) {
  if (algo === 'bfs')    return runBFS(sr, sc, er, ec);
  if (algo === 'dfs')    return runDFS(sr, sc, er, ec);
  if (algo === 'greedy') return runGreedy(sr, sc, er, ec, h);
  /* astar */            return runAStar(sr, sc, er, ec, h);
}

/** Called once a run (animated or instant) is complete. */
function finishRun(algo, res) {
  const bf = computeBF(res.visited, res.path.length);
  updateMetrics(res.visited.length, res.path.length, res.time, bf);

  results[algo] = {
    visited: res.visited.length,
    path:    res.path.length,
    time:    res.time.toFixed(1),
  };
  updateResultsTable();

  const label = algo.toUpperCase() +
    (algo === 'greedy' || algo === 'astar' ? ` (${currentHeuristic})` : '');

  setStatus(
    'done',
    res.found
      ? `✓ ${label}: ${res.path.length} pasos, ${res.visited.length} nodos, ${res.time.toFixed(1)}ms`
      : `✗ Sin solución`
  );

  isRunning = false;
  document.getElementById('runBtn').style.display  = 'block';
  document.getElementById('stopBtn').style.display = 'none';
}

/** Simple promise-based sleep. */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================
//  RUN ALL
// ============================================================

/** Runs all four algorithms in sequence with a brief pause between each. */
async function runAll() {
  if (!maze || !startPos || !endPos) return;
  results = {};
  updateResultsTable();

  for (const algo of ['bfs', 'dfs', 'greedy', 'astar']) {
    if (stopRequested) break;
    currentAlgo = algo;
    setAlgoActive(algo);
    await animateAndRun(algo, currentHeuristic);
    if (stopRequested) break;
    await sleep(300);
  }
}

// ============================================================
//  UI BINDINGS
// ============================================================

// Algorithm selector buttons
document.querySelectorAll('.algo-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    currentAlgo = btn.dataset.algo;
    setAlgoActive(currentAlgo);
  });
});

function setAlgoActive(algo) {
  document.querySelectorAll('.algo-btn').forEach(b => {
    b.className = 'algo-btn';
    if (b.dataset.algo === algo) b.classList.add(`active-${algo}`, 'active');
  });
}

// Heuristic selector
document.getElementById('heuristicSelect').addEventListener('change', e => {
  currentHeuristic = e.target.value;
});

// Speed slider
document.getElementById('speedRange').addEventListener('input', e => {
  animSpeed = parseInt(e.target.value);
});

// Skip animation checkbox
document.getElementById('skipAnim').addEventListener('change', e => {
  skipAnim = e.target.checked;
});

// Run button
document.getElementById('runBtn').addEventListener('click', () => {
  if (!isRunning) animateAndRun(currentAlgo, currentHeuristic);
});

// Stop button
document.getElementById('stopBtn').addEventListener('click', () => {
  stopRequested = true;
  isRunning     = false;
  document.getElementById('runBtn').style.display  = 'block';
  document.getElementById('stopBtn').style.display = 'none';
  setStatus('idle', 'Detenido por el usuario');
});

// Run all button
document.getElementById('runAllBtn').addEventListener('click', () => {
  if (!isRunning) runAll();
});

// Random start button
document.getElementById('randomBtn').addEventListener('click', () => {
  if (!maze) return;

  const freeCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (maze[r][c] === CELL.FREE || maze[r][c] === CELL.START) {
        freeCells.push([r, c]);
      }
    }
  }
  if (freeCells.length === 0) return;

  // Reset previous start cell
  if (startPos) maze[startPos[0]][startPos[1]] = CELL.FREE;

  const pick = freeCells[Math.floor(Math.random() * freeCells.length)];
  startPos = pick;
  maze[pick[0]][pick[1]] = CELL.START;

  visitedArr = null;
  pathArr    = null;
  drawMaze(null, null, null);

  setStatus('idle', `Nuevo inicio aleatorio: (${pick[0]},${pick[1]})`);
  document.getElementById('mazeInfo').textContent =
    `${rows}×${cols} | Inicio: (${pick[0]},${pick[1]}) | Meta: (${endPos?.[0]},${endPos?.[1]})`;
});

// ---------- Zoom ----------
document.getElementById('zoomIn').addEventListener('click', () => {
  cellSize = Math.min(20, cellSize + 1);
  drawFull();
  updateZoom();
});

document.getElementById('zoomOut').addEventListener('click', () => {
  cellSize = Math.max(1, cellSize - 1);
  drawFull();
  updateZoom();
});

document.getElementById('zoomFit').addEventListener('click', () => {
  if (!maze) return;
  const wrap = document.getElementById('canvasWrap');
  const maxW = wrap.clientWidth  - 32;
  const maxH = wrap.clientHeight - 32;
  cellSize = Math.max(1, Math.min(12, Math.floor(Math.min(maxW / cols, maxH / rows))));
  drawFull();
  updateZoom();
});

function updateZoom() {
  document.getElementById('zoomLevel').textContent = `${cellSize}px`;
}

// ============================================================
//  STATUS & METRICS
// ============================================================

function setStatus(state, msg) {
  document.getElementById('statusDot').className = 'status-dot ' + state;
  document.getElementById('statusText').textContent = msg;
}

function updateMetrics(visited, path, time, bf) {
  document.getElementById('metVisited').textContent = visited.toLocaleString();
  document.getElementById('metPath').textContent    = path  || '—';
  document.getElementById('metTime').textContent    = time.toFixed(1);
  document.getElementById('metBF').textContent      = bf    || '—';
}

function updateResultsTable() {
  const tbody     = document.getElementById('resultsBody');
  const algos     = ['bfs', 'dfs', 'greedy', 'astar'];
  const hasResults = Object.keys(results).length > 0;

  if (!hasResults) {
    tbody.innerHTML =
      `<tr><td colspan="4" style="color:var(--muted);font-size:0.6rem">Sin resultados aún</td></tr>`;
    return;
  }

  // Find best values to highlight
  const best = { path: Infinity, visited: Infinity };
  for (const r of Object.values(results)) {
    if (r.path    && r.path    < best.path)    best.path    = r.path;
    if (r.visited && r.visited < best.visited) best.visited = r.visited;
  }

  tbody.innerHTML = algos
    .filter(a => results[a])
    .map(a => {
      const r          = results[a];
      const isBestPath = r.path    === best.path;
      const isBestVis  = r.visited === best.visited;
      return `<tr>
        <td style="color:${ALGO_COLORS[a]};font-weight:700">${a.toUpperCase()}</td>
        <td ${isBestVis  ? 'style="color:var(--accent)"' : ''}>${r.visited.toLocaleString()}${isBestVis  ? ' ★' : ''}</td>
        <td ${isBestPath ? 'style="color:var(--accent)"' : ''}>${r.path || '—'}${isBestPath ? ' ★' : ''}</td>
        <td>${r.time}ms</td>
      </tr>`;
    })
    .join('');
}

function notify(msg) {
  const n = document.getElementById('notif');
  n.textContent    = msg;
  n.style.display  = 'block';
  n.style.opacity  = '1';
  setTimeout(() => {
    n.style.opacity = '0';
    setTimeout(() => { n.style.display = 'none'; }, 300);
  }, 2500);
}

// ============================================================
//  AUTO-LOAD TEST MAZE (embedded for convenience)
// ============================================================
(function autoLoad() {
  const txt = `0000000000000000000000000000000000000000000000000000000000000000
0211111111111111111111111111110111111111100000000000000000000000
0100000000000000000000000000010100000000101111111101111100000000
0101111111111111111111111111010101111111101000000101010000000000
0101000000000000000000000000010101000000101001010101011111111110
0101011111111111111111111100010101011100101001010101010000000000
0101010000000000000000000111110101010100101001010101010000000000
0101111111111111111100000100000101010100101001010101010000000000
0101010000000000000000000100100101010100101001010101011111111110
0101010000000000000000000100100101010100101001010101010000000000
0101011111111111111111111111100101010100101001010101000000000000
0101000000000000000000000100100101010100101001010101111111111100
0101111111111111111111100100100101010100101001010100000000000100
0100010000000000000000000100100101010100101111011111111111110100
0100010111111111111111000100100101010100100001000000000000100100
0100010100000000000001000100100101010100100101000000000000100100
0100010100000000000101000100100101010100100111111111111100100100
0100010111111111110101000100100101010100100100000000000000100100
0100010000000000010101111100100101010100100101111111111110111100
0100011111111111011101000100100101010100100101000000000010100000
0100010000000000000001000100100101010100100101011110111010101000
0100010111111111111111000100100101010100100101010000100010101110
0100010000000000100001000100100101010100100101010000101010101010
0101111111111000100001000100100101010100100101011111101010101010
0100010000000000100001000100100101010100100101000000101010101010
0100010000000000100001000100100101010100100101111110101010101010
0101111111111000100001000100100101010100111100000010101010101010
0100010000000000100001000100100101010100000000000010101010101010
0100011111111111111111111111100101010100000000000010101010101010
0100010000000000100001000100000101010100111111111110101010101010
0100010000001111111111000100000101010100100000000000101010101010
0101111111111000101001000100000101010100100000000000101010101010
0100000000000000101001000100000101010100100111111110101011111110
0100000000000000101001000100000101010100100101000000101010100010
0101111111111111101001000100000101010100100101000000101010100010
0101000000000000001001000100111101010100100101011111111010100010
0101011111111111111111111100100101010100100101000000001010000010
0101000000000000001001000000100101010100100101000000001010111110
0101011111111110001001000000100101010100100101111111111010100000
0101000000000010001001000100100101110100100100000000000010100010
0101000000000010001001000100100100000100100111111111111110100010
0101111111111010001001000100100100000100100100000000000000111010
0101000000000010001000000100100101111100100100000000000000100010
0101000000000010001000000100100101000000100101031111111111101010
0111111111111111111111111111100101011111100101000000000000101010
0100000000000000000010000100100101010000000111111111111110101010
0101111111111111111010000100100101010000000000000000000000001010
0101000000000000001010000100100101011111111111111111111111101010
0101111111111111101010000100100101000000000000000000000000101010
0100000000000000001011110100100101011111111111111111111111101010
0100000000000010001010000100100101000000000000000000100000101010
0100000000000010001000000100100101011111111111111110100000101010
0100111111111111111111111100100101010000000000000010111110111010
0100000000000010000000000100100101011111111111111010000000100010
0100000000000010000000000100100101010000000000001011111111100010
0101111111111111111111111100100101010000000000101000000000000010
0100000000001010000000000100100101011111111111101111111111111110
0100000000001010000000000000100101000000000000000000000000000010
0101111111111011111111111111100101111111111111111111111111111110
0100000000001010000000000000100100000000000000000000000000000000
0101111111111010000011111111100111111111111111111111111111111110
0100000000000000000000000000000000000000000000000000000000000010
0111111111111111111111111111111111111111111111111111111111111110
0000000000000000000000000000000000000000000000000000000000000000`;

  setTimeout(() => {
    try {
      parseMaze(txt);
      document.getElementById('fileName').textContent = 'test_maze.txt (preloaded)';
    } catch (e) {
      console.warn('Auto-load failed:', e);
    }
  }, 100);
})();

// ============================================================
//  INITIAL STATE
// ============================================================
setAlgoActive('bfs');
updateZoom();
drawMaze(null, null, null);
