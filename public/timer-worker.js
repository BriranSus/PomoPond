// Dedicated Web Worker for unthrottled background Pomodoro timing
// Tracks absolute wall-clock endTime so hidden/minimized tabs fire on time.

let endTime = null;
let intervalId = null;

function stopLoop() {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function tick() {
  if (endTime === null) {
    stopLoop();
    return;
  }
  const remainingMs = endTime - Date.now();
  if (remainingMs <= 0) {
    const finishedAt = endTime;
    endTime = null;
    stopLoop();
    self.postMessage({ type: 'COMPLETE', finishedAt });
  } else {
    self.postMessage({ type: 'TICK', remainingMs });
  }
}

self.onmessage = (event) => {
  const { type, targetEndTime } = event.data || {};
  if (type === 'START' && typeof targetEndTime === 'number') {
    endTime = targetEndTime;
    stopLoop();
    tick();
    if (endTime !== null) {
      intervalId = setInterval(tick, 250);
    }
  } else if (type === 'STOP') {
    endTime = null;
    stopLoop();
  }
};
