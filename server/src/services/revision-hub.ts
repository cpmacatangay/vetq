import 'fastify';

export class RevisionHub {
  private subscribers = new Set<(revision: number) => void>();

  subscribe(listener: (revision: number) => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  broadcast(revision: number): void {
    for (const listener of [...this.subscribers]) listener(revision);
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    hub: RevisionHub;
  }
}
