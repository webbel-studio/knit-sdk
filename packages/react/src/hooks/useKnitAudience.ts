"use client";

import type { KnitAudienceCandidate, KnitAudienceMember } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { useKnitClient, useKnitMessages, useKnitSession } from "../context/KnitProvider";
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
 */
export function useKnitAudience({
  enabled = true,
}: UseKnitAudienceOptions = {}): UseKnitAudienceResult {
  const client = useKnitClient();
  const { canManageSite } = useKnitSession();
  const messages = useKnitMessages();
  const { errors } = messages;
  // Do not refetch when messages change (inline messages are a new object every render)
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const active = enabled && canManageSite;

  const [members, setMembers] = useState<KnitAudienceMember[] | null>(null);
  const [candidates, setCandidates] = useState<KnitAudienceCandidate[]>([]);
  const [query, setQuery] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const exclusive = useExclusiveRun();
  const candidatesSeq = useRef(0);
  const membersSeq = useRef(0);

  const loadCandidates = useCallback(
    async (q: string) => {
      const seq = ++candidatesSeq.current;
      try {
        const res = await client.listAudienceCandidates(q);
        if (seq === candidatesSeq.current) setCandidates(res.candidates);
      } catch (err) {
        if (seq === candidatesSeq.current) {
          setError(
            resolveKnitErrorMessage(err, messagesRef.current, {
              fallback: messagesRef.current.errors.audienceLoadFailed,
            }),
          );
        }
      }
    },
    [client],
  );

  const refresh = useCallback(async () => {
    if (!active) return;
    const seq = ++membersSeq.current;
    try {
      const res = await client.listAudience();
      if (seq === membersSeq.current) {
        setMembers(res.members);
        setError(null);
      }
    } catch (err) {
      if (seq === membersSeq.current) {
        setError(
          resolveKnitErrorMessage(err, messagesRef.current, {
            fallback: messagesRef.current.errors.audienceLoadFailed,
          }),
        );
      }
    }
    await loadCandidates(query);
  }, [active, client, loadCandidates, query]);

  useEffect(() => {
    // Once the user is no longer an admin (e.g. logged out), drop the previous member list and candidates
    if (!active) {
      membersSeq.current++;
      candidatesSeq.current++;
      setMembers(null);
      setCandidates([]);
      setError(null);
      return;
    }
    const seq = ++membersSeq.current;
    client
      .listAudience()
      .then((res) => {
        if (seq === membersSeq.current) setMembers(res.members);
      })
      .catch((err: unknown) => {
        if (seq === membersSeq.current) {
          setError(
            resolveKnitErrorMessage(err, messagesRef.current, {
              fallback: messagesRef.current.errors.audienceLoadFailed,
            }),
          );
        }
      });
  }, [active, client]);

  // When the search term changes, wait a moment and refetch candidates
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => void loadCandidates(query), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [active, loadCandidates, query]);

  const run = useCallback(
    async (userId: string, action: () => Promise<unknown>, fallback: string): Promise<boolean> => {
      if (!exclusive.enter()) return false;
      setBusyUserId(userId);
      setError(null);
      try {
        await action();
        await refresh();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messagesRef.current, { fallback }));
        return false;
      } finally {
        setBusyUserId(null);
        exclusive.leave();
      }
    },
    [exclusive, refresh],
  );

  const addMember = useCallback(
    (userId: string, expiresAt?: string | null) =>
      run(userId, () => client.addAudienceMember({ userId, expiresAt }), errors.audienceAddFailed),
    [client, errors, run],
  );
  const removeMember = useCallback(
    (userId: string) =>
      run(userId, () => client.removeAudienceMember(userId), errors.audienceRemoveFailed),
    [client, errors, run],
  );
  const setExpiry = useCallback(
    (userId: string, expiresAt: string | null) =>
      run(
        userId,
        () => client.updateAudienceExpiry(userId, expiresAt),
        errors.audienceUpdateFailed,
      ),
    [client, errors, run],
  );

  return {
    members,
    candidates,
    query,
    setQuery,
    busyUserId,
    error,
    addMember,
    removeMember,
    setExpiry,
    refresh,
  };
}
