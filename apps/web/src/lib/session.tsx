import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from '@frame/contracts';
import { api, sessionEvents } from './api';
const SessionContext = createContext<{
  user: User | null;
  pending: boolean;
  error: Error | null;
  refresh: () => void;
}>({ user: null, pending: true, error: null, refresh: () => {} });
export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const session = useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) => api.me(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const user = session.data?.user ?? null;
  const previous = useRef<string | undefined>(undefined);
  const identity = session.error
    ? 'error'
    : session.isPending
      ? undefined
      : user
        ? `${user.id}:${user.role}:${user.dateOfBirth}`
        : 'public';
  useEffect(() => {
    if (identity !== undefined && previous.current !== identity) {
      const old = previous.current;
      if (old !== undefined) {
        void client.cancelQueries({ predicate: (q) => q.queryKey[1] === old });
        client.removeQueries({ predicate: (q) => q.queryKey[1] === old });
      }
      previous.current = identity;
    }
  }, [identity, client]);
  useEffect(() => {
    const expire = () => {
      void client.cancelQueries({
        predicate: (q) => q.queryKey[0] !== 'session',
      });
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      client.setQueryData(['session'], null);
    };
    sessionEvents.addEventListener('expired', expire);
    return () => sessionEvents.removeEventListener('expired', expire);
  }, [client]);
  return (
    <SessionContext.Provider
      value={{
        user,
        pending: session.isPending,
        error: session.error,
        refresh: () => void session.refetch(),
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
export const useSession = () => useContext(SessionContext);
export function useScope() {
  const { user } = useSession();
  return user ? `${user.id}:${user.role}:${user.dateOfBirth}` : 'public';
}
