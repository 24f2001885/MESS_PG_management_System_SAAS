import { create } from 'zustand';
import type { QueryClient } from '@tanstack/react-query';
import { get_me, type MembershipSummary, type UserProfile } from '../api/auth';
import { configure_http_auth, type TokenPair } from '../api/http';

const ACCESS_TOKEN_KEY = 'messmate.access_token';
const REFRESH_TOKEN_KEY = 'messmate.refresh_token';
const ACTIVE_MEMBERSHIP_KEY = 'messmate.active_membership_id';

export interface SecureStorageAdapter {
  get_item_async: (key: string) => Promise<string | null>;
  set_item_async: (key: string, value: string) => Promise<void>;
  delete_item_async: (key: string) => Promise<void>;
}

type ExpoSecureStoreModule = Record<string, (...args: string[]) => Promise<unknown>>;

const memory_fallback = new Map<string, string>();

let storage_adapter: SecureStorageAdapter = {
  async get_item_async(key: string) {
    return memory_fallback.get(key) ?? null;
  },

  async set_item_async(key: string, value: string) {
    memory_fallback.set(key, value);
  },

  async delete_item_async(key: string) {
    memory_fallback.delete(key);
  },
};

try {
  // Dynamically load expo-secure-store when installed in the Expo runtime.
  // Never falls back to AsyncStorage.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const secure_store = require('expo-secure-store') as ExpoSecureStoreModule;

  const get_item_async = secure_store['getItemAsync'];
  const set_item_async = secure_store['setItemAsync'];
  const delete_item_async = secure_store['deleteItemAsync'];

  if (
    typeof get_item_async === 'function' &&
    typeof set_item_async === 'function' &&
    typeof delete_item_async === 'function'
  ) {
    storage_adapter = {
      get_item_async: async (key) => (await get_item_async(key)) as string | null,

      set_item_async: async (key, value) => {
        await set_item_async(key, value);
      },

      delete_item_async: async (key) => {
        await delete_item_async(key);
      },
    };
  }
} catch {
  // Keep in-memory adapter in unit test environments without native module.
}

export function set_secure_storage_adapter(adapter: SecureStorageAdapter): void {
  storage_adapter = adapter;
}

let bound_query_client: QueryClient | null = null;

export function bind_query_client(client: QueryClient): void {
  bound_query_client = client;
}

export interface SessionState {
  hydrated: boolean;
  access_token: string | null;
  refresh_token: string | null;
  user: UserProfile | null;
  memberships: MembershipSummary[];
  active_membership_id: string | null;
  set_tokens: (tokens: TokenPair) => Promise<void>;
  set_active_membership: (membership_id: string | null) => Promise<void>;
  sign_in: (params: {
    access_token: string;
    refresh_token: string;
    user: UserProfile;
    memberships?: MembershipSummary[];
  }) => Promise<void>;
  restore: () => Promise<void>;
  sign_out: () => Promise<void>;
}

export const use_session_store = create<SessionState>((set, get) => ({
  hydrated: false,
  access_token: null,
  refresh_token: null,
  user: null,
  memberships: [],
  active_membership_id: null,

  async set_tokens(tokens: TokenPair) {
    await Promise.all([
      storage_adapter.set_item_async(ACCESS_TOKEN_KEY, tokens.access_token),
      storage_adapter.set_item_async(REFRESH_TOKEN_KEY, tokens.refresh_token),
    ]);

    set({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
  },

  async set_active_membership(membership_id: string | null) {
    if (membership_id) {
      await storage_adapter.set_item_async(ACTIVE_MEMBERSHIP_KEY, membership_id);
    } else {
      await storage_adapter.delete_item_async(ACTIVE_MEMBERSHIP_KEY);
    }

    set({ active_membership_id: membership_id });
  },

  async sign_in({ access_token, refresh_token, user, memberships = [] }) {
    const first_active =
      memberships.find((membership) => membership.status === 'active') ?? memberships[0] ?? null;

    await Promise.all([
      storage_adapter.set_item_async(ACCESS_TOKEN_KEY, access_token),
      storage_adapter.set_item_async(REFRESH_TOKEN_KEY, refresh_token),
      first_active
        ? storage_adapter.set_item_async(ACTIVE_MEMBERSHIP_KEY, first_active.id)
        : storage_adapter.delete_item_async(ACTIVE_MEMBERSHIP_KEY),
    ]);

    set({
      hydrated: true,
      access_token,
      refresh_token,
      user,
      memberships,
      active_membership_id: first_active?.id ?? null,
    });
  },

  async restore() {
    try {
      const [access_token, refresh_token, active_membership_id] = await Promise.all([
        storage_adapter.get_item_async(ACCESS_TOKEN_KEY),
        storage_adapter.get_item_async(REFRESH_TOKEN_KEY),
        storage_adapter.get_item_async(ACTIVE_MEMBERSHIP_KEY),
      ]);

      if (!access_token || !refresh_token) {
        set({ hydrated: true });
        return;
      }

      set({
        access_token,
        refresh_token,
        active_membership_id,
      });

      const me = await get_me();

      const resolved_active =
        me.memberships.find((membership) => membership.id === active_membership_id)?.id ??
        me.memberships.find((membership) => membership.status === 'active')?.id ??
        me.memberships[0]?.id ??
        null;

      set({
        hydrated: true,
        user: me.user,
        memberships: me.memberships,
        active_membership_id: resolved_active,
      });
    } catch {
      await get().sign_out();
      set({ hydrated: true });
    }
  },

  async sign_out() {
    await Promise.all([
      storage_adapter.delete_item_async(ACCESS_TOKEN_KEY),
      storage_adapter.delete_item_async(REFRESH_TOKEN_KEY),
      storage_adapter.delete_item_async(ACTIVE_MEMBERSHIP_KEY),
    ]);

    bound_query_client?.clear();

    set({
      access_token: null,
      refresh_token: null,
      user: null,
      memberships: [],
      active_membership_id: null,
    });
  },
}));

configure_http_auth({
  get_access_token: () => use_session_store.getState().access_token,
  get_refresh_token: () => use_session_store.getState().refresh_token,
  set_tokens: (tokens) => use_session_store.getState().set_tokens(tokens),
  on_auth_failure: () => use_session_store.getState().sign_out(),
});
