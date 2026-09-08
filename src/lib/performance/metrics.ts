export interface PerformanceSnapshot {
	fps: number;
	averageFrameMs: number;
	sampleCount: number;
}

export class FrameMetrics {
	private frameCount = 0;
	private elapsed = 0;
	private previousTimestamp: number | null = null;
	private snapshot: PerformanceSnapshot = { fps: 0, averageFrameMs: 0, sampleCount: 0 };

	record(timestamp = performance.now()): PerformanceSnapshot | null {
		if (this.previousTimestamp === null) {
			this.previousTimestamp = timestamp;
			return null;
		}

		const delta = timestamp - this.previousTimestamp;
		this.previousTimestamp = timestamp;
		if (delta <= 0 || delta > 1000) return null;

		this.frameCount += 1;
		this.elapsed += delta;
		if (this.elapsed < 1000) return null;

		this.snapshot = {
			fps: (this.frameCount * 1000) / this.elapsed,
			averageFrameMs: this.elapsed / this.frameCount,
			sampleCount: this.frameCount
		};
		this.frameCount = 0;
		this.elapsed = 0;
		return this.snapshot;
	}

	current(): PerformanceSnapshot {
		return this.snapshot;
	}

	reset(): void {
		this.frameCount = 0;
		this.elapsed = 0;
		this.previousTimestamp = null;
		this.snapshot = { fps: 0, averageFrameMs: 0, sampleCount: 0 };
	}
}
