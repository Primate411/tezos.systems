// Drive only the shared Chamber timer. Leave requestAnimationFrame, request
// deadlines, wallet controls and unrelated dashboard clocks on real time.
export async function installChamberClock(context) {
  await context.addInitScript(() => {
    const timers = new Map();
    let serial = 0;
    const schedule = window.setInterval.bind(window);
    const cancel = window.clearInterval.bind(window);
    window.setInterval = (handler, ms, ...args) => {
      if (handler.name !== 'chamberPollTick') return schedule(handler, ms, ...args);
      timers.set(--serial, { handler, ms });
      return serial;
    };
    window.clearInterval = id => {
      if (!timers.delete(id)) cancel(id);
    };
    window.__pollChamber = async ms => {
      const matching = [...timers.values()].filter(timer => ms == null || timer.ms === ms);
      await Promise.all(matching.map(timer => timer.handler()));
      return matching.length;
    };
    window.__setChamberVisible = visible => {
      Object.defineProperties(document, {
        hidden: { configurable: true, value: !visible },
        visibilityState: { configurable: true, value: visible ? 'visible' : 'hidden' }
      });
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
}
