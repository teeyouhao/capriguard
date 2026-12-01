/**
 * Clock abstraction so the app can run in "dataset" demo mode (time pinned to
 * the mock dataset's generated_at) or "system" mode with the real wall clock.
 */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class DatasetClock implements Clock {
  constructor(private reference: Date) {}
  now(): Date {
    return this.reference;
  }
}

export function createClock(mode: string, datasetReference?: string): Clock {
  if (mode === "system") return new SystemClock();
  const ref = datasetReference ? new Date(datasetReference) : new Date();
  return new DatasetClock(ref);
}
