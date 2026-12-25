/**
 * Play to earn. The arcade that shows this game may put a `PlayToEarn` object on
 * the page; the game only reports what happens and knows nothing about tokens,
 * addresses or amounts. Without the object every call is a no-op.
 *
 * One arcade round is one match: it opens when a match starts (also on restart and
 * rematch) and closes exactly once, whether the match is won, lost or left.
 */
interface PlayToEarnHost { start(): void; coin(): void; task(): void; end(): void }
declare global { interface Window { PlayToEarn?: PlayToEarnHost } }

export class Earn {
  private open = false;

  start() {
    this.end(); // a restarted match ends the one it replaces
    this.open = true;
    window.PlayToEarn?.start();
  }
  coin() { if (this.open) window.PlayToEarn?.coin(); }
  task() { if (this.open) window.PlayToEarn?.task(); }
  end() {
    if (!this.open) return;
    this.open = false;
    window.PlayToEarn?.end();
  }
}
