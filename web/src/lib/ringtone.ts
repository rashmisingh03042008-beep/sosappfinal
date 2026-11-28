/**
 * Synthesizes a realistic phone ringtone using Web Audio API
 * so the Fake Call feature works offline without external MP3 dependencies.
 */
class RingtonePlayer {
  private ctx: AudioContext | null = null;
  private intervalId: number | null = null;

  start(style: 'classic' | 'gentle' = 'classic'): void {
    this.stop();
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const playBurst = () => {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        if (style === 'classic') {
          osc1.frequency.setValueAtTime(440, now);
          osc2.frequency.setValueAtTime(480, now);
          osc1.type = 'sine';
          osc2.type = 'sine';
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.18, now + 0.06);
          gain.gain.setValueAtTime(0.18, now + 0.75);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
          osc1.connect(gain);
          osc2.connect(gain);
          gain.connect(this.ctx.destination);
          osc1.start(now);
          osc2.start(now);
          osc1.stop(now + 0.92);
          osc2.stop(now + 0.92);
        } else {
          osc1.frequency.setValueAtTime(523.25, now);
          osc2.frequency.setValueAtTime(659.25, now + 0.2);
          osc1.type = 'triangle';
          osc2.type = 'triangle';
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.14, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
          osc1.connect(gain);
          osc2.connect(gain);
          gain.connect(this.ctx.destination);
          osc1.start(now);
          osc2.start(now + 0.2);
          osc1.stop(now + 0.88);
          osc2.stop(now + 0.88);
        }
      };

      playBurst();
      this.intervalId = window.setInterval(playBurst, 2000);
    } catch {
      // AudioContext blocked or unsupported
    }
  }

  stop(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export const ringtonePlayer = new RingtonePlayer();
