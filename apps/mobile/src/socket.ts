import { io, type Socket } from 'socket.io-client';
import type { AuthClient } from './auth';
import type { ClientToServerEvents, ServerToClientEvents } from './protocol';

export type StreetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createStreetSocket(apiUrl: string, auth: AuthClient): StreetSocket {
  return io(apiUrl, {
    autoConnect: false,
    auth: (callback: (data: { token: string | null }) => void) => {
      void auth.getToken().then((token) => callback({ token })).catch(() => callback({ token: null }));
    },
  }) as StreetSocket;
}
