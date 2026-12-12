import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  FriendshipRecord,
  FriendshipWithProfile,
  UserProfile,
} from '../types';
import { formatFocusHours, UserAvatar } from './UserAvatar';

interface FriendsViewProps {
  currentUserId: string;
  onPendingCountChange?: (count: number) => void;
  /** Opens the friend's tank (accepted friends only) */
  onVisitTank: (friend: UserProfile) => void;
}

type FriendsSubTab = 'friends' | 'requests' | 'suggested';

export const FriendsView: React.FC<FriendsViewProps> = ({
  currentUserId,
  onPendingCountChange,
  onVisitTank,
}) => {
  const [subTab, setSubTab] = useState<FriendsSubTab>('friends');
  const [loading, setLoading] = useState(true);
  const [friends, setFriends] = useState<FriendshipWithProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendshipWithProfile[]>([]);
  const [outgoing, setOutgoing] = useState<FriendshipWithProfile[]>([]);
  const [suggested, setSuggested] = useState<UserProfile[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSocialData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Fetch all friendships involving currentUserId
      const { data: rawFriendships, error: fErr } = await supabase
        .from('friendships')
        .select('*')
        .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`)
        .order('created_at', { ascending: false });

      if (fErr) {
        setError(fErr.message);
        setLoading(false);
        return;
      }

      const rows = (rawFriendships || []) as FriendshipRecord[];
      const connectedUserIds = new Set<string>([currentUserId]);
      const otherIds = new Set<string>();

      for (const r of rows) {
        const otherId =
          r.requester_id === currentUserId ? r.addressee_id : r.requester_id;
        connectedUserIds.add(otherId);
        otherIds.add(otherId);
      }

      // 2. Fetch profiles for all related users in one query
      const profileMap = new Map<string, UserProfile>();
      if (otherIds.size > 0) {
        const { data: relatedProfiles } = await supabase
          .from('profiles')
          .select('*')
          .in('id', Array.from(otherIds));

        for (const p of (relatedProfiles || []) as UserProfile[]) {
          profileMap.set(p.id, p);
        }
      }

      const acceptedList: FriendshipWithProfile[] = [];
      const incomingList: FriendshipWithProfile[] = [];
      const outgoingList: FriendshipWithProfile[] = [];

      for (const r of rows) {
        const otherId =
          r.requester_id === currentUserId ? r.addressee_id : r.requester_id;
        const otherProfile = profileMap.get(otherId);
        if (!otherProfile) continue;

        const enriched: FriendshipWithProfile = { ...r, otherProfile };
        if (r.status === 'accepted') {
          acceptedList.push(enriched);
        } else if (r.status === 'pending') {
          if (r.addressee_id === currentUserId) {
            incomingList.push(enriched);
          } else {
            outgoingList.push(enriched);
          }
        }
      }

      setFriends(acceptedList);
      setIncoming(incomingList);
      setOutgoing(outgoingList);
      onPendingCountChange?.(incomingList.length);

      // 3. Suggested Friends: registered users not current user & no existing friendship row
      const { data: candidates } = await supabase
        .from('profiles')
        .select('*')
        .neq('id', currentUserId)
        .order('total_focus_minutes', { ascending: false })
        .limit(40);

      const filteredSuggested = ((candidates || []) as UserProfile[]).filter(
        (p) => !connectedUserIds.has(p.id)
      );

      // Shuffle slightly and cap at 10
      for (let i = filteredSuggested.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [filteredSuggested[i], filteredSuggested[j]] = [
          filteredSuggested[j],
          filteredSuggested[i],
        ];
      }
      setSuggested(filteredSuggested.slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load friends.');
    } finally {
      setLoading(false);
    }
  }, [currentUserId, onPendingCountChange]);

  useEffect(() => {
    loadSocialData();
  }, [loadSocialData]);

  const handleSendRequest = async (targetUserId: string) => {
    setBusyId(targetUserId);
    setError(null);
    try {
      const { error: insertErr } = await supabase.from('friendships').insert({
        requester_id: currentUserId,
        addressee_id: targetUserId,
        status: 'pending',
      });
      if (insertErr) {
        setError(insertErr.message);
      } else {
        await loadSocialData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondRequest = async (
    friendshipId: string,
    status: 'accepted' | 'declined'
  ) => {
    setBusyId(friendshipId);
    setError(null);
    try {
      const { error: updateErr } = await supabase
        .from('friendships')
        .update({ status })
        .eq('id', friendshipId);
      if (updateErr) {
        setError(updateErr.message);
      } else {
        await loadSocialData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteFriendship = async (friendshipId: string) => {
    setBusyId(friendshipId);
    setError(null);
    try {
      const { error: delErr } = await supabase
        .from('friendships')
        .delete()
        .eq('id', friendshipId);
      if (delErr) {
        setError(delErr.message);
      } else {
        setConfirmRemoveId(null);
        await loadSocialData();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 pb-24">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight">
              Friends &amp; Community
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Connect with fellow PomoPond focusers and track focus milestones together.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl bg-white/[0.04] p-1 border border-white/[0.06] text-xs">
              {(
                [
                  { id: 'friends', label: `My Friends (${friends.length})` },
                  {
                    id: 'requests',
                    label: `Requests (${incoming.length})`,
                    highlight: incoming.length > 0,
                  },
                  { id: 'suggested', label: 'Suggested' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`relative px-3 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                    subTab === tab.id
                      ? 'bg-teal-400/20 text-teal-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                  {'highlight' in tab && tab.highlight && subTab !== tab.id && (
                    <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-teal-400 align-middle" />
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadSocialData}
              disabled={loading}
              title="Refresh"
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl bg-[#0a1922]/70 border border-white/[0.06] p-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-teal-300" />
            Loading community...
          </div>
        ) : subTab === 'friends' ? (
          friends.length === 0 ? (
            <div className="rounded-2xl bg-[#0a1922]/70 border border-white/[0.06] p-10 text-center">
              <Users className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
              <div className="text-sm font-medium text-slate-300">
                No friends added yet
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Explore the Suggested tab to send friend requests to other PomoPond users.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('suggested')}
                className="mt-4 px-3.5 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/30 text-xs font-medium text-teal-100 cursor-pointer"
              >
                Browse Suggested Friends
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#0a1922]/85 border border-white/[0.07] p-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={f.otherProfile.avatar_url}
                      displayName={f.otherProfile.display_name}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {f.otherProfile.display_name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        <Clock className="w-3 h-3 text-teal-300/80" />
                        <span>{formatFocusHours(f.otherProfile.total_focus_minutes)}</span>
                        <span className="text-slate-600">·</span>
                        <span>{f.otherProfile.total_sessions_completed} sessions</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                  {confirmRemoveId !== f.id && (
                    <button
                      type="button"
                      onClick={() => onVisitTank(f.otherProfile)}
                      aria-label={`Visit ${f.otherProfile.display_name}'s tank`}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/30 text-[11px] font-medium text-teal-100 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Visit Tank
                    </button>
                  )}
                  {confirmRemoveId === f.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === f.id}
                        onClick={() => handleDeleteFriendship(f.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-[11px] font-medium text-rose-200 cursor-pointer"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(null)}
                        className="px-2 py-1 rounded-lg bg-white/[0.05] text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(f.id)}
                      title="Remove friend"
                      className="p-2 rounded-lg bg-white/[0.03] hover:bg-rose-500/15 border border-white/[0.06] hover:border-rose-400/30 text-slate-400 hover:text-rose-200 transition-colors cursor-pointer shrink-0"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : subTab === 'requests' ? (
          <div className="space-y-6">
            {/* Incoming */}
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Incoming Requests ({incoming.length})
              </h2>
              {incoming.length === 0 ? (
                <div className="rounded-xl bg-[#0a1922]/60 border border-white/[0.05] p-5 text-xs text-slate-500">
                  No incoming friend requests right now.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {incoming.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#0a1922]/85 border border-teal-400/20 p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          avatarUrl={req.otherProfile.avatar_url}
                          displayName={req.otherProfile.display_name}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {req.otherProfile.display_name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {formatFocusHours(req.otherProfile.total_focus_minutes)} focused
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleRespondRequest(req.id, 'accepted')}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleRespondRequest(req.id, 'declined')}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-400/30 text-xs text-slate-300 hover:text-rose-200 cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Outgoing */}
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Sent Requests ({outgoing.length})
              </h2>
              {outgoing.length === 0 ? (
                <div className="rounded-xl bg-[#0a1922]/60 border border-white/[0.05] p-5 text-xs text-slate-500">
                  No outgoing pending requests.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {outgoing.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#0a1922]/85 border border-white/[0.06] p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          avatarUrl={req.otherProfile.avatar_url}
                          displayName={req.otherProfile.display_name}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {req.otherProfile.display_name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Pending response...
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleDeleteFriendship(req.id)}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-slate-300 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : suggested.length === 0 ? (
          <div className="rounded-2xl bg-[#0a1922]/70 border border-white/[0.06] p-10 text-center">
            <Users className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
            <div className="text-sm font-medium text-slate-300">
              No new suggestions right now
            </div>
            <p className="text-xs text-slate-500 mt-1">
              You have already connected with all available users, or invite friends to sign up!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {suggested.map((person) => (
              <div
                key={person.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#0a1922]/85 border border-white/[0.07] p-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    avatarUrl={person.avatar_url}
                    displayName={person.display_name}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {person.display_name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      <Clock className="w-3 h-3 text-teal-300/75" />
                      <span>{formatFocusHours(person.total_focus_minutes)}</span>
                      <span className="text-slate-600">·</span>
                      <span>{person.total_sessions_completed} sessions</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId === person.id}
                  onClick={() => handleSendRequest(person.id)}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/30 text-xs font-medium text-teal-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {busyId === person.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  Send Request
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
