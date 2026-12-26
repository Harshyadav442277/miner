/** `work`, or `late` when it has not settled in `ms`. Never rejects for being late; the work itself is not cancelled. */
export async function within<T, L>(work: Promise<T>, ms: number, late: L): Promise<T | L> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<L>((done) => { timer = setTimeout(() => done(late), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}
