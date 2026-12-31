import type { KnitAudienceCandidate, KnitAudienceMember } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { useKnitClient, useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { useExclusiveRun } from "./useExclusiveRun";

export interface UseKnitAudienceOptions {
  /** Skip fetching while false (default: true) */
  enabled?: boolean;
}

export interface UseKnitAudienceResult {
  /** List of members (null before loading. Includes expired ones, told apart by `expired`) */
  members: KnitAudienceMember[] | null;
  /** Readers who can be added as members (have signed in to this site and are not members yet) */
  candidates: KnitAudienceCandidate[];
  query: string;
  setQuery: (query: string) => void;
  /** userId being added or removed */
  busyUserId: string | null;
  error: string | null;
  /** Add a member. `expiresAt` is ISO 8601 (omit for no expiry) */
  addMember: (userId: string, expiresAt?: string | null) => Promise<boolean>;
  removeMember: (userId: string) => Promise<boolean>;
  setExpiry: (userId: string, expiresAt: string | null) => Promise<boolean>;
  refresh: () => Promise<void>;
}

/**
 * Member management (for site admins).
 * For now, members are added only by picking from readers who have signed in to the site.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor.
 */
export function useKnitAudience(
  options: MaybeAccessor<UseKnitAudienceOptions> = {},
): UseKnitAudienceResult {
  const client = useKnitClient();
  const session = useKnitSession();
  const messages = useKnitMessages();
  const active = createMemo(
    () => (resolveAccessor(options).enabled ?? true) && session.canManageSite,
  );

  const [members, setMembers] = createSignal<KnitAudienceMember[] | null>(null);
  const [candidates, setCandidates] = createSignal<KnitAudienceCandidate[]>([]);
  const [query, setQuery] = createSignal("");
  const [busyUserId, setBusyUserId] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const exclusive = useExclusiveRun();
  let candidatesSeq = 0;
  let membersSeq = 0;

  const loadFailedMessage = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, { fallback: messages.errors.audienceLoadFailed });

  const loadCandidates = async (q: string) => {
    const seq = ++candidatesSeq;
    try {
      const res = await client.listAudienceCandidates(q);
      if (seq === candidatesSeq) setCandidates(res.candidates);
    } catch (err) {
      if (seq === candidatesSeq) setError(loadFailedMessage(err));
    }
  };

  const refresh = async () => {
    if (!active()) return;
    const seq = ++membersSeq;
    try {
      const res = await client.listAudience();
      if (seq === membersSeq) {
        batch(() => {
          setMembers(res.members);
          setError(null);
        });
      }
    } catch (err) {
      if (seq === membersSeq) setError(loadFailedMessage(err));
    }
    await loadCandidates(query());
  };

  createEffect(
    on(active, (isActive) => {
      // Once the user is no longer an admin (e.g. logged out), drop the previous member list and candidates
      if (!isActive) {
        membersSeq++;
        candidatesSeq++;
        batch(() => {
          setMembers(null);
          setCandidates([]);
          setError(null);
        });
        return;
      }
      const seq = ++membersSeq;
      client
        .listAudience()
        .then((res) => {
          if (seq === membersSeq) setMembers(res.members);
        })
        .catch((err: unknown) => {
          if (seq === membersSeq) setError(loadFailedMessage(err));
        });
    }),
  );

  // When the search term changes, wait a moment and refetch candidates
  createEffect(
    on([active, query], ([isActive, q]) => {
      if (!isActive) return;
      const timer = setTimeout(() => void loadCandidates(q), q ? 250 : 0);
      onCleanup(() => clearTimeout(timer));
    }),
  );

  const run = async (
    userId: string,
    action: () => Promise<unknown>,
    fallback: string,
  ): Promise<boolean> => {
    if (!exclusive.enter()) return false;
    setBusyUserId(userId);
    setError(null);
    try {
      await action();
      await refresh();
      return true;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback }));
      return false;
    } finally {
      setBusyUserId(null);
      exclusive.leave();
    }
  };

  return {
    get members() {
      return members();
    },
    get candidates() {
      return candidates();
    },
    get query() {
      return query();
    },
    setQuery: (value) => setQuery(() => value),
    get busyUserId() {
      return busyUserId();
    },
    get error() {
      return error();
    },
    addMember: (userId, expiresAt) =>
      run(
        userId,
        () => client.addAudienceMember({ userId, expiresAt }),
        messages.errors.audienceAddFailed,
      ),
    removeMember: (userId) =>
      run(userId, () => client.removeAudienceMember(userId), messages.errors.audienceRemoveFailed),
    setExpiry: (userId, expiresAt) =>
      run(
        userId,
        () => client.updateAudienceExpiry(userId, expiresAt),
        messages.errors.audienceUpdateFailed,
      ),
    refresh,
  };
}
